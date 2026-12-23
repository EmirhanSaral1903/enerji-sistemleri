import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { DEFAULT_BEAM, type Pt } from './beam'
import type { BodyDef } from './bodies'
import { download } from './compare'
import { sampleIce, type NasaData } from './data'
import type { EarthVisibility } from './earth'
import { fmtYears, stationMass, sunOnlyPanelKg } from './economics'
import type { HorizonProfile } from './horizon'
import { fmt, fmtHours, fmtLatLon, fmtMass, fmtMoney, getLang, pct, tt } from './i18n'
import { DEFAULT_ISRU, waterEnergy, type IceSpot } from './isru'
import { analyzeMarsSite } from './marsIce'
import { simulateMission } from './mission'
import { drawReport, jpegToPdf, loadReportFonts, PAGE_H, PAGE_W, type Report, type ReportSection } from './report'
import { PANEL_LABELS, type SimOptions, type SimResult, type Sizing } from './solar'
import { simulateStation, type StationInput, type StationResult } from './station'
import { run } from './workerClient'

interface Props {
  body: BodyDef
  pick: Pt & { name?: string }
  opts: SimOptions
  res: SimResult
  size: Sizing
  loadKW: number
  costPerKg: number
  elevationM: number | null
  measuredVis: number | null
  horizon: HorizonProfile | null
  groundHorizon: HorizonProfile | null
  slope: { slopeRad: number; aspectRad: number } | null
  earth: EarthVisibility | null
  data: NasaData | null
  /** Ay: ışınla ulaşılan en yakın buz */
  target: IceSpot | null
  waterWt: number
  onClose: () => void
}

const START = Date.UTC(2027, 0, 1)
const degC = (k: number) => `${fmt(k - 273.15)} °C`

/** Analiz panelindeki sonuçları tek sayfalık rapora dönüştürür; önizleme, PNG ve PDF indirme */
export function ReportModal(p: Props) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    let live = true
    ;(async () => {
      const report = await buildReport(p)
      await loadReportFonts()
      if (!live) return
      const c = drawReport(report)
      setCanvas(c)
      setUrl(c.toDataURL('image/png'))
      setBusy(false)
    })()
    return () => {
      live = false
    }
    // Rapor açıldığı andaki sonuçların fotoğrafıdır
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const base = `${tt('gorev-raporu', 'mission-report')}-${p.body.id}-${p.pick.lat.toFixed(2)}_${p.pick.lon.toFixed(2)}`
  const savePng = () => canvas?.toBlob((b) => b && download(`${base}.png`, b), 'image/png')
  const savePdf = () =>
    canvas?.toBlob(
      async (b) => {
        if (!b) return
        const pdf = jpegToPdf(new Uint8Array(await b.arrayBuffer()), PAGE_W, PAGE_H, `${tt('Görev raporu', 'Mission report')} · ${p.pick.name ?? fmtLatLon(p.pick.lat, p.pick.lon)}`)
        download(`${base}.pdf`, pdf)
      },
      'image/jpeg',
      0.92,
    )

  // Panel kendi yerleşim bağlamını kurduğu için pencere doğrudan sayfaya (body) çizilir
  return createPortal(
    <div className="report-backdrop" role="dialog" aria-label={tt('Görev raporu', 'Mission report')} onClick={p.onClose}>
      <div className="report-box" onClick={(e) => e.stopPropagation()}>
        <div className="report-bar">
          <b>{tt('Görev raporu', 'Mission report')}</b>
          <button onClick={savePng} disabled={busy}>⬇ PNG</button>
          <button onClick={savePdf} disabled={busy} className="primary">⬇ PDF</button>
          <button className="close" onClick={p.onClose} aria-label={tt('Kapat', 'Close')}>×</button>
        </div>
        <div className="report-page">
          {url ? <img src={url} alt={tt('Görev raporu önizlemesi', 'Mission report preview')} /> : <p className="muted">{tt('Rapor hazırlanıyor…', 'Preparing the report…')}</p>}
        </div>
      </div>
    </div>,
    document.body,
  )
}

async function buildReport(p: Props): Promise<Report> {
  const { body, pick, opts, res, size, loadKW, costPerKg } = p
  const isMars = body.id === 'mars'
  const lang = getLang()
  const dateFmt = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  const sections: ReportSection[] = []

  // Güneş
  const sun: ReportSection = {
    title: tt('Güneş', 'Sunlight'),
    rows: [
      {
        label: tt('Panelin üretim yaptığı zaman', 'Time the panel produces'),
        value: pct(res.sunFraction),
        note: p.measuredVis !== null ? `${tt('LRO ölçümü (zemin)', 'LRO measured (ground)')} ${pct(p.measuredVis)}` : undefined,
      },
      { label: tt('Panele düşen ortalama güç', 'Mean power on the panel'), value: `${fmt(res.meanIncident)} W/m²` },
      { label: tt('Günlük enerji', 'Daily energy'), value: `${fmt(res.dailyKWh, 2)} kWh/m²` },
      { label: tt('En uzun karanlık', 'Longest darkness'), value: fmtHours(res.longestDarkH) },
    ],
  }
  if (isMars) sun.rows.push({ label: tt('Toz optik derinliği', 'Dust optical depth'), value: `${fmt(res.tauMean, 2)} · ${tt('en çok', 'max')} ${fmt(res.tauMax, 1)}` })
  sections.push(sun)

  // Sıcaklık
  const temp: ReportSection = { title: tt('Sıcaklık', 'Temperature'), rows: [] }
  if (res.minSurfK != null && res.maxSurfK != null) temp.rows.push({ label: tt('Zemin, yıl boyunca', 'Ground over the year'), value: `${fmt(res.minSurfK - 273.15)} … ${degC(res.maxSurfK)}` })
  temp.rows.push({ label: tt('Karanlıkta ortalama zemin', 'Mean ground in the dark'), value: degC(res.nightTempK) })
  temp.rows.push({ label: tt('En yüksek panel sıcaklığı', 'Peak panel temperature'), value: degC(res.panelTempMaxK) })
  if (size.heaterW > 0) temp.rows.push({ label: tt('Depo ısıtıcısı (karanlıkta)', 'Storage heater (in the dark)'), value: `${fmt(size.heaterW)} W` })
  const measured = !isMars && p.data ? sampleIce(p.data, pick.lat, pick.lon) : null
  if (measured && measured.tavgK > 0)
    temp.rows.push({
      label: tt('Diviner ölçümü, zemin', 'Diviner measured ground'),
      value: `${degC(measured.tavgK)}`,
      note: tt(`yıllık ortalama · en yüksek ${degC(measured.tmaxK)}`, `annual mean · peak ${degC(measured.tmaxK)}`),
    })
  sections.push(temp)

  // Güç sistemi
  const finite = Number.isFinite(size.panelAreaM2)
  sections.push({
    title: tt(`${fmt(loadKW)} kW sürekli güç`, `${fmt(loadKW)} kW continuous power`),
    rows: finite
      ? [
          { label: tt('Panel alanı', 'Panel area'), value: `${fmt(size.panelAreaM2)} m²` },
          { label: tt('Gece deposu', 'Night storage'), value: `${fmt(size.storageKWh)} kWh` },
          { label: tt('Güneş sistemi kütlesi', 'Solar system mass'), value: fmtMass(size.panelMassKg + size.rfcMassKg), note: tt('panel + rejeneratif yakıt hücresi', 'panels + regenerative fuel cell') },
          { label: tt('Yüzeye taşıma', 'Delivery to the surface'), value: fmtMoney((size.panelMassKg + size.rfcMassKg) * costPerKg), note: `${fmtMoney(costPerKg)}/kg` },
          { label: tt(`Alternatif: ${size.fissionUnits} × 40 kWe fisyon`, `Alternative: ${size.fissionUnits} × 40 kWe fission`), value: fmtMass(size.fissionMassKg) },
        ]
      : [{ label: tt('Güneşle sürekli güç', 'Continuous solar power'), value: tt('mümkün değil', 'not possible'), tone: 'bad' }],
  })

  // Gerçek takvim
  if (finite) {
    const m = simulateMission({
      body: body.id,
      lat: pick.lat,
      lon: pick.lon,
      startMs: START,
      days: isMars ? 687 : 365,
      panel: opts.panel,
      efficiency: opts.efficiency,
      thermalFactor: 1 - res.thermalLoss,
      horizon: p.horizon,
      groundHorizon: p.groundHorizon,
      slope: p.slope,
      horizonDeg: -res.horizonDipDeg,
      elevationM: opts.heightM,
      dust: opts.dust,
      tau: opts.tau,
      loadKW,
      panelAreaM2: size.panelAreaM2,
      storageKWh: size.storageKWh,
      heaterW: size.heaterW,
      thermal: true,
      boxAreaM2: size.boxAreaM2,
      stepH: isMars ? 1 : 2,
    })
    sections.push({
      title: tt(`Gerçek takvim (${isMars ? '2027–2028' : '2027'})`, `Real calendar (${isMars ? '2027–2028' : '2027'})`),
      rows: [
        { label: tt('Güneşte geçen zaman', 'Time in sunlight'), value: pct(m.sunFraction) },
        {
          label: tt('Yükün karşılanamadığı süre', 'Time the load is not met'),
          value: m.unmetH > 0 ? fmtHours(m.unmetH) : tt('yok', 'none'),
          tone: m.unmetH > 0 ? 'bad' : 'good',
        },
        ...(m.longestDark
          ? [{ label: tt('En uzun karanlık', 'Longest darkness'), value: fmtHours(m.longestDark.hours), note: dateFmt.format(m.longestDark.atMs) }]
          : []),
        { label: tt('En düşük batarya', 'Lowest battery'), value: pct(m.minSoc) },
      ],
      note:
        m.unmetH > 0
          ? tt('Yıllık ortalamayla boyutlanan sistem gerçek takvimde kesinti yaşıyor; panel ve depo büyütülmeli (uygulamada “Kesintisiz en hafif sistemi bul”).', 'The system sized on the annual mean has outages on the real calendar; panels and storage should grow (“Find the lightest outage-free system” in the app).')
          : undefined,
    })
  }

  // Dünya ile iletişim (Ay)
  if (p.earth) {
    sections.push({
      title: tt('Dünya ile iletişim', 'Contact with Earth'),
      rows: [
        { label: tt('Dünya’nın görünme oranı', 'Earth visible'), value: pct(p.earth.fraction) },
        { label: tt('En uzun kesinti', 'Longest outage'), value: p.earth.longestOutage ? fmtHours(p.earth.longestOutage.hours) : tt('yok', 'none') },
      ],
    })
  }

  // Su
  if (!isMars && p.data && p.target) {
    const t = p.target
    const w = waterEnergy(t.depthM, t.tavgK, { ...DEFAULT_ISRU, waterWt: p.waterWt })
    const args: StationInput = {
      tower: pick,
      ice: t.pt,
      iceDepthM: t.depthM,
      iceTavgK: t.tavgK,
      cfg: { ...DEFAULT_BEAM, towerM: 50, powerKW: 10 },
      towerStorage: false,
      startMs: START,
      days: 365,
      isru: { ...DEFAULT_ISRU, waterWt: p.waterWt },
    }
    const st: StationResult = await run('station', args, () => simulateStation(p.data!, args))
    const mass = stationMass({ towerM: 50, laserKW: 10, plantKW: st.deliveredKW, powerSystemKg: sunOnlyPanelKg(10), rovers: st.haul.roversNeeded })
    const yrs = st.totalWaterKg > 0 ? mass.totalKg / st.totalWaterKg : Infinity
    sections.push({
      title: tt('Su buzu ve üretim', 'Water ice and production'),
      rows: [
        { label: tt('Işınla ulaşılan en yakın buz', 'Nearest beam-reachable ice'), value: `${fmt(t.km, 1)} km`, note: t.depthM > 0 ? `${fmt(t.depthM * 100)} cm ${tt('derinde', 'deep')}` : tt('yüzeyde', 'at the surface') },
        { label: tt('1 kg su', '1 kg of water'), value: `${fmt(w.kWhPerKg, 1)} kWh`, note: `${tt('su oranı', 'water content')} ${pct(p.waterWt, 1)}` },
        { label: tt('10 kW lazerli istasyon', '10 kW laser station'), value: `${fmt(st.totalWaterKg / 1000, 1)} t/${tt('yıl', 'yr')}`, note: `${fmt(st.haul.trips)} ${tt('sefer', 'trips')}, ${st.haul.roversNeeded} ${tt('gezgin', 'rover(s)')}` },
        { label: tt('İstasyon kütlesi', 'Station mass'), value: fmtMass(mass.totalKg) },
        { label: tt('Başa baş (su olarak)', 'Break-even (as water)'), value: fmtYears(yrs), tone: yrs < 2 ? 'good' : yrs > 10 ? 'bad' : undefined },
      ],
    })
  } else if (isMars && p.data?.marsIce) {
    const a = analyzeMarsSite(p.data, { id: 'pick', name: pick.name ?? '', pt: pick, note: '' })
    const c = (v: number | null | undefined) => (v == null ? '—' : `${v >= 0 ? '+' : '−'}${fmt(Math.abs(v), 2)}`)
    const near = a.survey?.nearest ?? a.survey?.nearestDeep ?? null
    sections.push({
      title: tt('Su buzu (NASA SWIM)', 'Water ice (NASA SWIM)'),
      rows: [
        { label: tt('Buz tutarlılığı 0–1 m / 1–5 m', 'Ice consistency 0–1 m / 1–5 m'), value: `${c(a.here?.c01)} / ${c(a.here?.c15)}` },
        { label: tt('En yakın güçlü buz', 'Nearest strong ice'), value: near ? `${fmt(near.km)} km` : tt('100 km içinde yok', 'none within 100 km'), note: near ? (a.survey?.nearest ? tt('kazıyla (0–1 m)', 'diggable (0–1 m)') : tt('sondajla (1–5 m)', 'drill (1–5 m)')) : undefined },
        ...(a.waterKWhPerKg !== null ? [{ label: tt('1 kg su', '1 kg of water'), value: `${fmt(a.waterKWhPerKg, 2)} kWh` }] : []),
        ...(a.station
          ? [
              { label: tt('10 kW güneş enerjili fabrika', '10 kW solar plant'), value: `${fmt(a.station.waterKgYr / 1000, 1)} t/${tt('yıl', 'yr')}` },
              { label: tt('Başa baş (su olarak)', 'Break-even (as water)'), value: fmtYears(a.station.paybackYears), tone: 'good' as const },
            ]
          : []),
      ],
    })
  }

  // Haritayı paneldeki haritadan al (Ay kutbu ya da Mars buz haritası)
  const src = document.querySelector<HTMLCanvasElement>('aside.panel .polar-map canvas')
  let map: HTMLCanvasElement | null = null
  let mapCaption = ''
  if (src && src.width > 0) {
    map = document.createElement('canvas')
    map.width = src.width
    map.height = src.height
    map.getContext('2d')!.drawImage(src, 0, 0)
    mapCaption = src.parentElement?.querySelector('.cap')?.textContent ?? ''
  }

  const panelLabel = PANEL_LABELS[opts.panel]
  return {
    kicker: tt(`${body.name.toLocaleUpperCase('tr')} · GÖREV RAPORU`, `${body.name.toUpperCase()} · MISSION REPORT`),
    title: pick.name ?? tt('Seçilen bölge', 'Selected site'),
    subtitle: `${fmtLatLon(pick.lat, pick.lon)}${p.elevationM !== null ? ` · ${isMars ? 'MOLA' : 'LOLA'} ${fmt(p.elevationM)} m` : ''}`,
    meta: `${panelLabel} · ${isMars ? tt('rakım', 'elevation') : tt('direk', 'mast')} ${fmt(opts.heightM)} m · ${tt('verim', 'efficiency')} ${pct(opts.efficiency)} · ${dateFmt.format(Date.now())}`,
    sections,
    seasonal: res.seasonal,
    seasonalLabels: res.seasonal.map((_, i) => (isMars ? `${i * 30}°` : String(i + 1))),
    seasonalTitle: isMars ? tt('Mevsimsel güneş (Ls)', 'Seasonal sunlight (Ls)') : tt('Yıl içinde güneş (ay ay)', 'Sunlight through the year (monthly)'),
    map,
    mapCaption,
    footnotes: [
      isMars
        ? tt('Veri: MGS MOLA yükseklik, NASA SWIM 2.0 buz tutarlılığı (Morgan vd. 2021); toz iklimi rover ölçümlerine uydurulmuş analitik model.', 'Data: MGS MOLA elevation, NASA SWIM 2.0 ice consistency (Morgan et al. 2021); dust climate is an analytic fit to rover measurements.')
        : tt('Veri: LRO LOLA yükseklik ve güneş görünürlüğü (Mazarico vd. 2011), LRO Diviner buz kararlılığı (Paige vd. 2010); sıcaklık Hayne vd. 2017 regolit modeli.', 'Data: LRO LOLA elevation and sun visibility (Mazarico et al. 2011), LRO Diviner ice stability (Paige et al. 2010); temperature from the Hayne et al. 2017 regolith model.'),
      tt(
        'Birimler metrik (SI): sıcaklık °C, güç kW, enerji kWh, kütle t (1000 kg), para ABD doları. Takvim UTC; "ay ay" grafiği Dünya takvim aylarıdır. Ay kutuplarında zemin sıcaklığı modeli, 119 bağımsız noktada Diviner ölçümüyle karşılaştırıldı (yıllık ortalamada ortalama mutlak fark ~23 K).',
        'Units are metric (SI): temperature °C, power kW, energy kWh, mass t (1000 kg), money US dollars. Calendar in UTC; the "monthly" chart uses Earth calendar months. At the lunar poles the ground temperature model was compared with Diviner at 119 independent points (mean absolute error ~23 K for the annual mean).',
      ),
      tt('Kütle ve maliyetler kaba varsayımlardır; yalnızca Dünya’dan yüzeye taşıma sayılır. Buz haritaları buzun nerede bulunabileceğini gösterir, miktarını değil.', 'Masses and costs are rough assumptions; only delivery from Earth to the surface is counted. Ice maps show where ice may be, not how much.'),
    ],
  }
}
