import { useMemo, useState } from 'react'
import type { BodyDef } from './bodies'
import { calibrateHorizon, EARTH_ISTANBUL_KWH, moonSunTrack, PANEL_LABELS, simulate, sizeSystem, type PanelType, type SimOptions } from './solar'
import { sampleElevation, sampleIce, sampleIllumination, type NasaData } from './data'
import { DEFAULT_ISRU, surveyIce, waterEnergy } from './isru'
import { beamBudget, DEFAULT_BEAM } from './beam'
import { PolarMap } from './PolarMap'
import { computeHorizon, horizonAt, surfaceSlope, type HorizonProfile } from './horizon'
import { earthAltAz, moonGeometry, sunAltAz, type SunPoint } from './ephemeris'
import { earthVisibility } from './earth'
import { fmt, fmtHours, fmtLatLon, fmtMass, fmtMoney, getLang, pct, tt } from './i18n'
import { COST_STEPS, costNote } from './cost'
import { MissionTimeline } from './MissionTimeline'
import { StationBlock } from './StationBlock'
import { MarsIceBlock } from './MarsIceBlock'
import { ReportModal } from './ReportModal'
import { ValidationBlock } from './ValidationBlock'
import type { Pt } from './beam'
import type { CompareRow } from './compare'

interface Props {
  body: BodyDef
  pick: { lat: number; lon: number; name?: string; note?: string }
  opts: SimOptions
  setOpts: (o: SimOptions) => void
  onClose: () => void
  data: NasaData | null
  onPick: (lat: number, lon: number) => void
  /** Yüzeye taşıma maliyeti, $/kg */
  costPerKg: number
  setCostPerKg: (v: number) => void
  /** Güneş zamanı açıksa o anki subsolar nokta */
  sunNow?: { sun: SunPoint; timeMs: number } | null
  /** Görev takviminden güneş zamanına atlama */
  onJumpTime?: (ms: number) => void
  /** Karşılaştırma listesine ekleme */
  onCompare?: (row: CompareRow) => void
  /** Su üretim istasyonunu ışınlama modunda aç */
  onOpenBeam?: (tx: Pt, rx: Pt, route: Pt[]) => void
}

function fmtDuration(h: number) {
  if (h < 48) return `${fmt(h, 1)} ${tt('saat', 'h')}`
  return `${fmt(h / 24, 1)} ${tt('gün', 'days')}`
}

export function AnalysisPanel({ body, pick, opts, setOpts, onClose, data, onPick, sunNow, costPerKg, setCostPerKg, onJumpTime, onCompare, onOpenBeam }: Props) {
  const [loadKW, setLoadKW] = useState(10)
  const [added, setAdded] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const elevation = data ? sampleElevation(data, body.id, pick.lat, pick.lon) : null
  const measuredVis = data && body.id === 'moon' ? sampleIllumination(data, pick.lat, pick.lon) : null
  // Ay kutupları: NASA arazisinden gerçek ufuk profili (yoksa LRO ölçümüne kalibre edilen tek açı)
  const mastM = Math.max(2, opts.heightM)
  const horizon = useMemo(
    () => (data?.polarDem && body.id === 'moon' ? computeHorizon(data, pick.lat, pick.lon, mastM) : null),
    [data, body.id, pick.lat, pick.lon, mastM],
  )
  const horizonDeg = useMemo(
    () => (!horizon && measuredVis !== null ? calibrateHorizon(pick.lat, measuredVis) : null),
    [horizon, measuredVis, pick.lat],
  )
  // Zeminin eğimi ve çevre arazinin ışınımı: Diviner ölçümleriyle doğrulanan zemin sıcaklığı modeli (src/validation.ts)
  const slope = useMemo(
    () => (horizon && data ? surfaceSlope(data, pick.lat, pick.lon) : null),
    [horizon, data, pick.lat, pick.lon],
  )
  // Zemin sıcaklığı zeminin kendi ufkuyla hesaplanır (direk tepesinden değil)
  const groundHorizon = useMemo(
    () => (horizon && data ? computeHorizon(data, pick.lat, pick.lon, 0, true) : null),
    [horizon, data, pick.lat, pick.lon],
  )
  const simOpts = useMemo(
    () =>
      horizon
        ? { ...opts, horizonDeg: null, horizonProfile: horizon, groundHorizonProfile: groundHorizon, years: 3, regolith: true, slope, terrainIR: true }
        : { ...opts, horizonDeg, regolith: true },
    [opts, horizon, horizonDeg, slope, groundHorizon],
  )
  const res = useMemo(() => simulate(body.id, pick.lat, simOpts), [body.id, pick.lat, simOpts])
  const size = useMemo(() => sizeSystem(loadKW, res), [loadKW, res])
  const seasonMax = Math.max(...res.seasonal, 1)
  const earthRatio = res.dailyKWh / EARTH_ISTANBUL_KWH
  const isMars = body.id === 'mars'
  // Güneş zamanı: bu noktada güneş şu an nerede, arazinin arkasında mı
  const now = sunNow ? sunAltAz(sunNow.sun, pick.lat, pick.lon) : null
  const nowHorizon = now && horizon ? horizonAt(horizon, (now.az * Math.PI) / 180) * (180 / Math.PI) : null
  const nowState = !now
    ? null
    : nowHorizon !== null
      ? now.el > nowHorizon + 0.27
        ? 'lit'
        : now.el > nowHorizon - 0.27
          ? 'partial'
          : now.el > 0
            ? 'terrain'
            : 'below'
      : now.el > 0
        ? 'lit'
        : 'below'
  const dustLoss100 = 1 - Math.pow(1 - 0.0028, 100)
  // Ay: Dünya'nın görünürlüğü (iki yıllık librasyon döngüsü) ve o anki durumu
  const [earthStart] = useState(() => Math.floor((sunNow?.timeMs ?? Date.now()) / 86400e3) * 86400e3)
  const earth = useMemo(
    () => (body.id === 'moon' ? earthVisibility(pick.lat, pick.lon, horizon, earthStart) : null),
    [body.id, pick.lat, pick.lon, horizon, earthStart],
  )
  const geo = sunNow && body.id === 'moon' ? moonGeometry(sunNow.timeMs) : null
  const earthNow = geo ? earthAltAz(geo, pick.lat, pick.lon) : null
  const earthNowHorizon = earthNow && horizon ? horizonAt(horizon, (earthNow.az * Math.PI) / 180) * (180 / Math.PI) : 0
  const dateFmt = new Intl.DateTimeFormat(getLang() === 'en' ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  // Su buzu (LRO Diviner): noktada ve 15 km çevrede; noktaya 50 m kule kurulursa ışınla ulaşılan buz
  const [mapLayer, setMapLayer] = useState<'illum' | 'ice'>('illum')
  const [waterWt, setWaterWt] = useState(DEFAULT_ISRU.waterWt)
  const iceHere = data && body.id === 'moon' ? sampleIce(data, pick.lat, pick.lon) : null
  const survey = useMemo(
    () => (data && body.id === 'moon' && data.diviner ? surveyIce(data, pick, { cfg: { ...DEFAULT_BEAM, towerM: 50 } }) : null),
    [data, body.id, pick],
  )
  const target = survey?.nearestReachable ?? null
  const water = target ? waterEnergy(target.depthM, target.tavgK, { ...DEFAULT_ISRU, waterWt }) : null
  const beamKW = target ? beamBudget('moon', target.km, { ...DEFAULT_BEAM, towerM: 50 }).deliveredKW : 0

  return (
    <aside className="panel">
      <button className="close" onClick={onClose} aria-label={tt('Kapat', 'Close')}>×</button>
      <div className="panel-eyebrow">{body.name} · {tt('Bölge analizi', 'Site analysis')}</div>
      <h2>{pick.name ?? tt('Seçilen bölge', 'Selected site')}</h2>
      <div className="coords">
        {fmtLatLon(pick.lat, pick.lon)}
      </div>
      {pick.note && <p className="note">{pick.note}</p>}
      {onCompare && Number.isFinite(size.panelAreaM2) && (
        <button
          className="compare-add"
          onClick={() => {
            onCompare({
              id: `${body.id}:${pick.lat.toFixed(3)},${pick.lon.toFixed(3)}:${opts.panel}:${opts.heightM}:${loadKW}`,
              body: body.id,
              name: pick.name ?? '',
              lat: pick.lat,
              lon: pick.lon,
              panel: opts.panel,
              heightM: opts.heightM,
              loadKW,
              sunFraction: res.sunFraction,
              longestDarkH: res.longestDarkH,
              meanElectric: res.meanElectric,
              dailyKWh: res.dailyKWh,
              panelAreaM2: size.panelAreaM2,
              storageKWh: size.storageKWh,
              solarMassKg: size.panelMassKg + size.rfcMassKg,
              fissionMassKg: size.fissionMassKg,
              costPerKg,
            })
            setAdded(true)
            setTimeout(() => setAdded(false), 1500)
          }}
        >
          {added ? tt('✓ Eklendi', '✓ Added') : tt('⚖ Karşılaştırmaya ekle', '⚖ Add to comparison')}
        </button>
      )}
      <button className="compare-add" onClick={() => setReportOpen(true)} title={tt('Bu yerin analizini tek sayfalık rapor olarak indir', 'Download this site’s analysis as a one-page report')}>
        📄 {tt('Görev raporu', 'Mission report')}
      </button>
      {reportOpen && (
        <ReportModal
          body={body}
          pick={pick}
          opts={opts}
          res={res}
          size={size}
          loadKW={loadKW}
          costPerKg={costPerKg}
          elevationM={elevation}
          measuredVis={measuredVis}
          horizon={horizon}
          groundHorizon={groundHorizon}
          slope={slope}
          earth={earth}
          data={data}
          target={target}
          waterWt={waterWt}
          onClose={() => setReportOpen(false)}
        />
      )}

      {now && (
        <div className={`now ${nowState}`}>
          {nowState === 'lit'
            ? tt('☀ Şu an güneş görünüyor', '☀ The Sun is visible now')
            : nowState === 'partial'
              ? tt('🌗 Güneş diski arazinin kenarında, kısmen görünüyor', '🌗 The solar disc is partly behind terrain')
              : nowState === 'terrain'
                ? tt('⛰ Güneş ufkun üstünde ama arazinin arkasında: gölgede', '⛰ The Sun is above the horizon but hidden by terrain: in shadow')
                : tt('🌑 Gece: güneş ufkun altında', '🌑 Night: the Sun is below the horizon')}
          <small>
            {tt('yükseklik', 'elevation')} {fmt(now.el, 2)}° · {tt('azimut', 'azimuth')} {fmt(now.az)}°
            {nowHorizon !== null && ` · ${tt('o yönde arazi ufku', 'terrain horizon there')} ${fmt(nowHorizon, 2)}°`}
          </small>
          {geo && geo.sunVisible < 1 && (
            <small>🌘 {geo.sunVisible === 0 ? tt('Ay tutulması: Güneş tamamen Dünya’nın arkasında', 'Lunar eclipse: the Sun is fully behind Earth') : tt('Ay tutulması: Güneş kısmen Dünya’nın arkasında', 'Lunar eclipse: the Sun is partly behind Earth')}</small>
          )}
          {earthNow && (
            <small>
              🌍{' '}
              {earthNow.el > earthNowHorizon
                ? tt('Dünya görünüyor: doğrudan iletişim açık', 'Earth is visible: direct communication possible')
                : earthNow.el > 0
                  ? tt('Dünya arazinin arkasında: iletişim kesik', 'Earth is behind terrain: no direct link')
                  : tt('Dünya ufkun altında: iletişim kesik', 'Earth is below the horizon: no direct link')}{' '}
              ({fmt(earthNow.el, 1)}°, {tt('azimut', 'azimuth')} {fmt(earthNow.az)}°)
            </small>
          )}
        </div>
      )}

      <section>
        <h3>{tt('Sistem ayarları', 'System settings')}</h3>
        <label>
          {tt('Panel tipi', 'Panel type')}
          <select value={opts.panel} onChange={(e) => setOpts({ ...opts, panel: e.target.value as PanelType })}>
            {(Object.keys(PANEL_LABELS) as PanelType[]).map((p) => (
              <option key={p} value={p}>{PANEL_LABELS[p]}</option>
            ))}
          </select>
        </label>
        {Math.abs(pick.lat) >= 75 && opts.panel === 'yatay' && (
          <p className="warn">
            {tt(
              'Kutup bölgesinde güneş ufkun birkaç derece üstüne çıkar; yatay panel neredeyse hiç üretmez. Dikey panel seç.',
              'Near the poles the Sun stays a few degrees above the horizon, so a horizontal panel produces almost nothing. Choose a vertical panel.',
            )}
          </p>
        )}
        {elevation !== null && (
          <div className="muted" style={{ marginBottom: 10 }}>
            {isMars ? 'MOLA' : 'LOLA'} {tt('rakımı', 'elevation')}: <b>{fmt(elevation)} m</b>
            <span className="data-badge">{tt('NASA verisi', 'NASA data')}</span>
          </div>
        )}
        {horizon ? (
          <>
            <label title={tt('Panel ya da kule ne kadar yüksekse çevredeki tepeler o kadar az gölge yapar.', 'The taller the panel or tower, the less the surrounding hills shade it.')}>
              {tt('Panel / kule yüksekliği (zeminden)', 'Panel / tower height (above ground)')}: <b>{fmt(mastM)} m</b>
              <input type="range" min={2} max={200} step={1} value={mastM} onChange={(e) => setOpts({ ...opts, heightM: +e.target.value })} />
            </label>
            <div className="muted" style={{ marginBottom: 12 }}>
              {tt('Arazi ufkundan hesaplanan güneş görme oranı', 'Sun visibility from the terrain horizon')}: <b>{pct(res.visibleFraction)}</b>
              <span className="data-badge">{tt('LOLA arazi', 'LOLA terrain')}</span>
              {measuredVis !== null && (
                <>
                  <br />
                  {tt('LRO ölçümü (zemin seviyesi)', 'LRO measurement (ground level)')}: <b>{pct(measuredVis)}</b>
                  <span className="data-badge">LRO LOLA</span>
                  {mastM > 5 && res.visibleFraction - measuredVis > 0.02 && (
                    <> · {tt('kule sayesinde yaklaşık', 'the tower adds about')} <b>+{fmt((res.visibleFraction - measuredVis) * 100)} {tt('puan', 'points')}</b></>
                  )}
                </>
              )}
            </div>
          </>
        ) : measuredVis !== null ? (
          <div className="muted" style={{ marginBottom: 12 }}>
            {tt('LRO ölçümü: bu noktada Güneş zamanın', 'LRO measurement: the Sun is visible here')} <b>{pct(measuredVis)}</b>{tt("'inde görünüyor", ' of the time')}
            <span className="data-badge">LRO LOLA</span>
            <br />
            {tt('Model buna göre kalibre edildi (eşdeğer ufuk açısı', 'The model is calibrated to it (equivalent horizon angle')}{' '}
            {horizonDeg !== null && horizonDeg >= 45 ? tt('tamamen kapalı', 'fully blocked') : `${fmt(horizonDeg ?? 0, 2)}°`}).
          </div>
        ) : (
          <label title={body.heightHelp}>
            {body.heightLabel}: <b>{fmt(opts.heightM)} m</b>
            {isMars && elevation !== null && Math.round(elevation) !== opts.heightM && (
              <button className="link" onClick={() => setOpts({ ...opts, heightM: Math.round(elevation) })}>
                {tt('MOLA değerine dön', 'Reset to MOLA')}
              </button>
            )}
            <input
              type="range"
              min={body.heightMin}
              max={body.heightMax}
              step={100}
              value={opts.heightM}
              onChange={(e) => setOpts({ ...opts, heightM: +e.target.value })}
            />
          </label>
        )}
        {isMars && (
          <label>
            {tt('Toz modeli', 'Dust model')}
            <select value={opts.dust ?? 'iklim'} onChange={(e) => setOpts({ ...opts, dust: e.target.value as 'iklim' | 'sabit' })}>
              <option value="iklim">{tt('Toz iklimi (enlem + mevsim)', 'Dust climate (latitude + season)')}</option>
              <option value="sabit">{tt('Elle τ gir (ör. küresel fırtına)', 'Manual τ (e.g. global storm)')}</option>
            </select>
          </label>
        )}
        {isMars && opts.dust !== 'sabit' && (
          <div className="muted" style={{ marginBottom: 12 }}>
            {tt('Bu noktada gündüz toz optik derinliği', 'Daytime dust optical depth here')}: <b>τ ≈ {fmt(res.tauMean, 2)}</b>{' '}
            ({tt('yıl içinde', 'over the year')} {fmt(res.tauMin, 2)}–{fmt(res.tauMax, 2)})
            <br />
            {tt(
              'Rover ölçümlerine uydurulmuş yaklaşık iklim: afel mevsimi açık, perihel mevsimi ve güney yarıküre tozlu, kutuplarda kış örtüsü. Küresel fırtına yılları dahil değil.',
              'Approximate climate fitted to rover measurements: clear aphelion season, dusty perihelion season and southern hemisphere, polar winter haze. Global storm years are not included.',
            )}
          </div>
        )}
        {isMars && opts.dust === 'sabit' && (
          <label>
            {tt('Toz optik derinliği τ', 'Dust optical depth τ')}: <b>{fmt(opts.tau, 1)}</b>
            <span className="muted"> {opts.tau >= 2 ? tt('(toz fırtınası)', '(dust storm)') : opts.tau >= 1 ? tt('(tozlu)', '(dusty)') : tt('(açık)', '(clear)')}</span>
            <input type="range" min={0.2} max={5} step={0.1} value={opts.tau} onChange={(e) => setOpts({ ...opts, tau: +e.target.value })} />
          </label>
        )}
        <label>
          {tt('Panel verimi', 'Panel efficiency')}: <b>{pct(opts.efficiency)}</b>
          <input type="range" min={0.15} max={0.4} step={0.01} value={opts.efficiency} onChange={(e) => setOpts({ ...opts, efficiency: +e.target.value })} />
        </label>
      </section>

      <section>
        <h3>{tt('Güneş potansiyeli (yıllık ortalama)', 'Solar potential (annual mean)')}</h3>
        <div className="stats">
          <div className="stat"><span>{fmt(res.dailyKWh, 1)}</span><small>{tt('kWh/m²/gün (panele düşen)', 'kWh/m²/day (on panel)')}</small></div>
          <div className="stat"><span>{fmt(res.meanElectric, 0)}</span><small>{tt('W/m² ortalama elektrik', 'W/m² mean electric')}</small></div>
          <div className="stat"><span>{pct(res.sunFraction)}</span><small>{tt('güneş alan süre', 'time in sunlight')}</small></div>
          <div className="stat"><span>{fmtDuration(res.longestDarkH)}</span><small>{tt('en uzun karanlık', 'longest darkness')}{!horizon && measuredVis !== null && measuredVis > 0.002 ? tt(' (üst sınır*)', ' (upper bound*)') : ''}</small></div>
        </div>
        <p className="muted">
          {getLang() === 'en' ? (
            <>Earth comparison: <b>{fmt(earthRatio, 2)} times</b> a flat rooftop in Istanbul (≈{fmt(EARTH_ISTANBUL_KWH, 1)} kWh/m²/day).</>
          ) : (
            <>Dünya kıyası: İstanbul'daki yatay bir çatının (≈{fmt(EARTH_ISTANBUL_KWH, 1)} kWh/m²/gün) <b>{fmt(earthRatio, 2)} katı</b>.</>
          )}
          {res.horizonDipDeg > 0 && <> {tt(`Zirve etkisiyle ufuk ${fmt(res.horizonDipDeg, 2)}° aşağıda.`, `The peak lowers the horizon by ${fmt(res.horizonDipDeg, 2)}°.`)}</>}
        </p>
        {!horizon && measuredVis !== null && measuredVis > 0.002 && (
          <p className="muted">
            {tt(
              '* LRO verisi yalnızca ortalama görünürlüğü veriyor. Model ufku her yönde aynı açıda kabul ettiği için karanlığı tek bir uzun döneme topluyor. Gerçek ufuk yöne göre değiştiğinden karanlık genelde birkaç günlük parçalara bölünür, bu yüzden depolama ihtiyacı burada olduğundan büyük çıkar.',
              '* LRO data only gives the mean visibility. The model assumes the same horizon angle in every direction, so it lumps the darkness into one long period. The real horizon varies with direction and usually splits darkness into shorter spells, so storage is overestimated here.',
            )}
          </p>
        )}

        <div className="season-title">{isMars ? tt('Mevsimsel değişim (Ls, 30° dilimler)', 'Seasonal variation (Ls, 30° bins)') : tt('Yıl içindeki değişim (ay ay)', 'Variation through the year (monthly)')}</div>
        <div className="bars">
          {res.seasonal.map((v, i) => (
            <div key={i} className="bar-wrap" title={`${fmt(v)} W/m²`}>
              <div className="bar" style={{ height: `${(v / seasonMax) * 100}%` }} />
              <small>{isMars ? i * 30 : i + 1}</small>
            </div>
          ))}
        </div>
        {isMars && (
          <p className="muted">
            {tt('Toz birikimi: panel 100 sol boyunca temizlenmezse yaklaşık', 'Dust deposition: an uncleaned panel loses about')} <b>{pct(dustLoss100)}</b>{' '}
            {tt("güç kaybeder (Spirit ve Opportunity'de ölçülen ~%0,28/sol hızıyla).", 'of its power over 100 sols (at the ~0.28%/sol rate measured by Spirit and Opportunity).')}
          </p>
        )}
      </section>

      <section>
        <h3>{tt('Sıcaklık', 'Temperature')}</h3>
        <div className="stats">
          <div className="stat">
            <span>{fmt(res.panelTempMeanK - 273.15)} °C</span>
            <small>{tt('güneşte ortalama panel sıcaklığı', 'mean panel temperature in sunlight')}</small>
          </div>
          <div className="stat">
            <span>{fmt(res.panelTempMaxK - 273.15)} °C</span>
            <small>{tt('en yüksek panel sıcaklığı', 'peak panel temperature')}</small>
          </div>
          <div className="stat">
            <span className={res.thermalLoss > 0.005 ? 'loss' : 'gain'}>
              {res.thermalLoss >= 0 ? '−' : '+'}
              {pct(Math.abs(res.thermalLoss), 1)}
            </span>
            <small>{res.thermalLoss >= 0 ? tt('ısınma yüzünden elektrik kaybı', 'electricity lost to heating') : tt('soğuk panel sayesinde verim kazancı', 'gain from a cold panel')}</small>
          </div>
          <div className="stat">
            <span>{fmt(res.nightTempK - 273.15)} °C</span>
            <small>{tt('karanlıkta ortalama zemin sıcaklığı', 'mean ground temperature in the dark')}</small>
          </div>
          {res.minSurfK != null && res.maxSurfK != null && (
            <div className="stat">
              <span>
                {fmt(res.minSurfK - 273.15)} … {fmt(res.maxSurfK - 273.15)} °C
              </span>
              <small>{tt('yıl boyunca zemin sıcaklığı aralığı', 'ground temperature range over the year')}</small>
            </div>
          )}
          {iceHere && iceHere.tavgK > 0 && (
            <div className="stat measured">
              <span>
                {fmt(iceHere.tavgK - 273.15)} °C
              </span>
              <small>
                {tt('Diviner ölçümü: yıllık ortalama zemin', 'Diviner measured: annual mean ground')} · {tt('en yüksek', 'peak')} {fmt(iceHere.tmaxK - 273.15)} °C
                {slope && ` · ${tt('eğim', 'slope')} ${fmt((slope.slopeRad * 180) / Math.PI)}°`}
              </small>
            </div>
          )}
          {size.heaterW > 0 && (
            <div className="stat">
              <span>{fmt(size.heaterW)} W</span>
              <small>
                {tt('karanlıkta depo ısıtıcısı', 'storage heater in the dark')}
                {res.heaterLitWPerM2 > 0.01 && ` · ${tt('aydınlıkta', 'in daylight')} ${fmt(size.boxAreaM2 * res.heaterLitWPerM2)} W`}
              </small>
            </div>
          )}
        </div>
        <p className="muted">
          {tt(
            'Zemin sıcaklığı yıl boyunca saat saat regolit ısı iletim modeliyle hesaplanır (Ay: Hayne vd. 2017; Mars: ısıl eylemsizlik 250), görev takvimiyle aynı modeldir. Panel sıcaklığı ışınım dengesinden (Mars’ta ince atmosferle taşınım dahil) bulunur; hücre verimi 28 °C üstündeki her derece için %0,25 düşer. Depolama sistemi 0 °C’de tutulur: Ay’da vakum ve çok katmanlı yalıtım ısı kaybını küçük tutar, Mars’ta CO₂ gazı yalıtımı zayıflatır.',
            'Ground temperature is computed hour by hour over the year with a regolith heat-conduction model (Moon: Hayne et al. 2017; Mars: thermal inertia 250), the same model as the mission timeline. Panel temperature comes from a radiative balance (plus convection in the thin Martian air); cell efficiency drops 0.25% for every degree above 28 °C. The storage system is kept at 0 °C: on the Moon vacuum and multilayer insulation keep losses small, on Mars CO₂ gas weakens the insulation.',
          )}
          {horizon &&
            tt(
              ' Ay kutuplarında zeminin eğimi ve çevredeki güneşli krater duvarlarının ışınımı da hesaba katılır.',
              ' At the lunar poles the ground slope and radiation from sunlit crater walls nearby are included too.',
            )}
        </p>
        {body.id === 'moon' && (
          <ValidationBlock data={data} lat={pick.lat} lon={pick.lon} />
        )}
      </section>

      {earth && (
        <section>
          <h3>{tt('Dünya ve iletişim', 'Earth and communication')}</h3>
          <div className="stats">
            <div className="stat">
              <span>{pct(earth.fraction)}</span>
              <small>{tt('Dünya’nın ufkun üstünde olduğu süre', 'time Earth is above the horizon')}</small>
            </div>
            <div className="stat">
              <span>{earth.longestOutage ? fmtHours(earth.longestOutage.hours) : '—'}</span>
              <small>
                {earth.longestOutage
                  ? `${tt('en uzun iletişim kesintisi', 'longest communication outage')} · ${dateFmt.format(new Date(earth.longestOutage.atMs))}`
                  : tt('kesinti yok', 'no outage')}
              </small>
            </div>
          </div>
          <p className="muted">
            {earth.fraction >= 0.999
              ? tt('Yakın yüzde Dünya gökyüzünden hiç ayrılmaz; doğrudan iletişim her zaman mümkün.', 'On the near side Earth never leaves the sky; direct communication is always possible.')
              : earth.fraction <= 0.001
                ? tt('Arka yüzde Dünya hiç görünmez: iletişim için röle uydusu gerekir (Chang’e 4 ve Queqiao gibi).', 'On the far side Earth is never visible: a relay satellite is needed (like Chang’e 4 and Queqiao).')
                : tt(
                    `Librasyon yüzünden Dünya gökyüzünde ~±7° sallanır. İki yılda ${earth.outages} kesinti dönemi var; bu sürelerde iniş aracı Dünya ile ancak röle uydusu üzerinden konuşabilir. NASA Artemis iniş yerlerini seçerken bu ölçütü de kullanır.`,
                    `Libration makes Earth wobble ~±7° in the sky. There are ${earth.outages} outage periods in two years; during them the lander can only talk to Earth through a relay satellite. NASA uses this criterion when choosing Artemis landing sites.`,
                  )}
            {horizon && earth.fraction > 0.001 && earth.fraction < 0.999 && tt(' Mavi noktalar ufuk grafiğinde Dünya’nın izidir.', ' Blue dots on the horizon chart trace Earth.')}
          </p>
        </section>
      )}

      {horizon && (
        <section>
          <h3>{tt('Ufuk profili', 'Horizon profile')}</h3>
          <HorizonChart horizon={horizon} lat={pick.lat} now={now} earthTrack={earth?.track} earthNow={earthNow} />
          <p className="muted">
            {tt(
              'Gri alan, LOLA yükseklik verisinden hesaplanan arazi siluetidir. Sarı noktalar güneşin üç yıl boyunca gökyüzündeki izidir; arazinin arkasında kalan konumlar soluk gösterilir. Güneş kutupta ufkun hemen üstünde döner, bu yüzden birkaç metrelik kule bile sonucu belirgin şekilde değiştirir.',
              'The grey area is the terrain silhouette computed from LOLA elevation data. Yellow dots trace the Sun across the sky over three years; positions behind terrain are dimmed. At the pole the Sun circles just above the horizon, so even a few metres of tower changes the result noticeably.',
            )}
            {horizon.truncatedFraction > 0.2 &&
              tt(
                ` Yönlerin ${pct(horizon.truncatedFraction)}'inde harita kenarına ulaşıldı; o yönlerde daha uzaktaki arazi hesaba katılmadı.`,
                ` In ${pct(horizon.truncatedFraction)} of directions the map edge was reached; terrain farther away was not included there.`,
              )}
          </p>
        </section>
      )}

      {data && body.id === 'moon' && Math.abs(pick.lat) >= 85 && (
        <section>
          <h3>{mapLayer === 'ice' ? tt('Kutup su buzu haritası', 'Polar water ice map') : tt('Kutup aydınlanma haritası', 'Polar illumination map')}</h3>
          {data.diviner && (
            <div className="seg" style={{ marginTop: 0, marginBottom: 8 }}>
              <button className={mapLayer === 'illum' ? 'on' : ''} onClick={() => setMapLayer('illum')}>☀ {tt('Aydınlanma', 'Illumination')}</button>
              <button className={mapLayer === 'ice' ? 'on' : ''} onClick={() => setMapLayer('ice')}>❄ {tt('Su buzu', 'Water ice')}</button>
            </div>
          )}
          <PolarMap
            data={data}
            center={pick}
            layer={mapLayer}
            markers={[
              { lat: pick.lat, lon: pick.lon, color: '#00e5ff' },
              ...(mapLayer === 'ice' && target ? [{ ...target.pt, color: '#ffffff', label: tt('buz', 'ice') }] : []),
            ]}
            line={mapLayer === 'ice' && target ? { a: pick, b: target.pt, color: '#ffcc4d' } : null}
            onPick={onPick}
            caption={tt('tıklayarak nokta seç', 'click to pick a point')}
          />
        </section>
      )}

      {survey && (
        <section>
          <h3>{tt('Su buzu ve yerinde üretim (ISRU)', 'Water ice and in-situ production (ISRU)')}</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            {tt('Bu noktada', 'At this spot')}: {tt('yıllık en yüksek yüzey sıcaklığı', 'annual peak surface temperature')} <b>{fmt((iceHere?.tmaxK ?? 0) - 273.15)} °C</b> ({fmt(iceHere?.tmaxK ?? 0)} K) ·{' '}
            {iceHere?.iceDepthM === null || !iceHere
              ? tt('su buzu burada kararlı değil.', 'water ice is not stable here.')
              : iceHere.iceDepthM === 0
                ? tt('su buzu yüzeyde bile kararlı (soğuk tuzak).', 'water ice is stable even at the surface (cold trap).')
                : tt(`su buzu ${fmt(iceHere.iceDepthM * 100)} cm derinlikten itibaren kararlı.`, `water ice is stable from ${fmt(iceHere.iceDepthM * 100)} cm down.`)}
          </p>
          <div className="stats">
            <div className="stat">
              <span>{fmt(survey.iceKm2)} km²</span>
              <small>{tt('15 km içinde buzun 1 m’den sığda kararlı olduğu alan', 'area within 15 km with ice stable shallower than 1 m')} ({tt('yüzeyde', 'at surface')} {fmt(survey.surfaceIceKm2)} km²)</small>
            </div>
            <div className="stat">
              <span>{survey.nearest ? `${fmt(survey.nearest.km, 1)} km` : '—'}</span>
              <small>{tt('ilk 10 cm’de buz olan en yakın yer', 'nearest ice within the top 10 cm')}{survey.nearest && ` · ${fmt(survey.nearest.depthM * 100)} cm ${tt('derinde', 'deep')}`}</small>
            </div>
            <div className="stat">
              <span>{fmt(survey.reachableIceKm2)} km²</span>
              <small>{tt('buraya kurulan 50 m kuleden ışınla görülen buzlu alan', 'icy area seen by a 50 m tower here')}</small>
            </div>
            <div className="stat">
              <span>{target ? `${fmt(target.km, 1)} km` : '—'}</span>
              <small>{tt('ışınla ulaşılan en yakın (≤10 cm) buz', 'nearest beam-reachable ice (≤10 cm)')}{target && ` · ${fmt(target.depthM * 100)} cm, ${tt('en çok', 'max')} ${fmt(target.tmaxK)} K`}</small>
            </div>
          </div>
          {water && target && (
            <>
              <label>
                {tt('Regolitteki su (ağırlıkça)', 'Water in regolith (by mass)')}: <b>%{fmt(waterWt * 100, 1)}</b>
                <input type="range" min={0.01} max={0.15} step={0.002} value={waterWt} onChange={(e) => setWaterWt(+e.target.value)} />
              </label>
              <table>
                <tbody>
                  <tr><td>{tt('1 kg su için kazılan regolit', 'Regolith dug per kg of water')}</td><td>{fmt(water.regolithKg)} kg{water.overburdenKg > 0.5 && ` + ${fmt(water.overburdenKg)} kg ${tt('örtü', 'overburden')}`}</td></tr>
                  <tr><td>{tt('· ısıtma', '· heating')} ({fmt(target.tavgK)} → 373 K)</td><td>{fmt(water.heatKWh, 2)} kWh</td></tr>
                  <tr><td>{tt('· süblimleşme', '· sublimation')}</td><td>{fmt(water.sublimationKWh, 2)} kWh</td></tr>
                  <tr><td>{tt('· kazı ve taşıma', '· excavation')}</td><td>{fmt(water.excavationKWh, 3)} kWh</td></tr>
                  <tr className="total"><td>{tt('1 kg su', '1 kg of water')}</td><td>{fmt(water.kWhPerKg, 1)} kWh</td></tr>
                  <tr><td>{tt('Elektrolizle roket yakıtına (O₂ + H₂)', 'Electrolysed into rocket propellant (O₂ + H₂)')}</td><td>{fmt(water.withElectrolysisKWh, 1)} kWh/kg</td></tr>
                </tbody>
              </table>
              <div className="los ok" style={{ marginTop: 10 }}>
                {tt(
                  `10 kW'lık lazerle ${fmt(target.km, 1)} km öteye ${fmt(beamKW, 2)} kW ulaşır. Bu güçle yılda yaklaşık ${fmt((beamKW * 8766) / water.kWhPerKg / 1000, 1)} ton su ya da ${fmt((beamKW * 8766) / water.withElectrolysisKWh / 1000, 1)} ton roket yakıtı üretilir.`,
                  `A 10 kW laser delivers ${fmt(beamKW, 2)} kW over ${fmt(target.km, 1)} km. That yields about ${fmt((beamKW * 8766) / water.kWhPerKg / 1000, 1)} t of water or ${fmt((beamKW * 8766) / water.withElectrolysisKWh / 1000, 1)} t of propellant per year.`,
                )}
              </div>
              {data && <StationBlock data={data} tower={pick} target={target} waterWt={waterWt} res={res} costPerKg={costPerKg} onOpenBeam={onOpenBeam} />}
            </>
          )}
          <p className="muted">
            {tt(
              'Buz haritası LRO Diviner’ın ölçtüğü sıcaklıklardan hesaplanır (Paige vd. 2010): suyun milyarlarca yıl buharlaşmadan kalabileceği yerleri gösterir, ne kadar buz olduğunu değil. Miktar için LCROSS’un Cabeus’ta ölçtüğü %5,6 ± 2,9 varsayılır. Enerji: fırında 373 K’e ısıtma ve süblimleşme (%50 verim), kazı 2 kJ/kg; elektroliz %70 verim.',
              'The ice map comes from temperatures measured by LRO Diviner (Paige et al. 2010): it shows where water could survive for billions of years, not how much is there. For quantity the 5.6 ± 2.9% LCROSS measured at Cabeus is assumed. Energy: oven heating to 373 K and sublimation (50% efficiency), excavation 2 kJ/kg; electrolysis 70% efficiency.',
            )}
          </p>
        </section>
      )}

      {data?.marsIce && isMars && <MarsIceBlock data={data} pick={pick} res={res} onPick={onPick} />}

      <section>
        <h3>{tt('Görev tasarımı', 'Mission design')}</h3>
        <label>
          {tt('Sürekli güç ihtiyacı', 'Continuous power need')}: <b>{fmt(loadKW)} kW</b>
          <input type="range" min={1} max={200} step={1} value={loadKW} onChange={(e) => setLoadKW(+e.target.value)} />
        </label>
        <table>
          <tbody>
            <tr><td>{tt('Gerekli panel alanı', 'Required panel area')}</td><td>{fmt(size.panelAreaM2)} m²</td></tr>
            <tr><td>{tt('Panel kütlesi (≈2,5 kg/m²)', 'Panel mass (≈2.5 kg/m²)')}</td><td>{fmtMass(size.panelMassKg)}</td></tr>
            <tr><td>{tt('Gece için depolama', 'Night storage')}</td><td>{fmt(size.storageKWh)} kWh</td></tr>
            {size.heaterW > 0 && (
              <tr><td>{tt('· gece ısıtıcısı dahil', '· incl. night heater')}</td><td>{fmt(size.heaterW)} W</td></tr>
            )}
            <tr><td>{tt('· Li-ion batarya (150 Wh/kg)', '· Li-ion battery (150 Wh/kg)')}</td><td>{fmtMass(size.liionMassKg)}</td></tr>
            <tr><td>{tt('· Rejeneratif yakıt hücresi (600 Wh/kg)', '· Regenerative fuel cell (600 Wh/kg)')}</td><td>{fmtMass(size.rfcMassKg)}</td></tr>
            <tr className="total"><td>{tt('Güneş toplamı (panel + yakıt hücresi)', 'Solar total (panels + fuel cell)')}</td><td>{fmtMass(size.panelMassKg + size.rfcMassKg)}</td></tr>
            <tr className="alt"><td>{tt('Alternatif', 'Alternative')}: {size.fissionUnits} × {tt('40 kWe fisyon reaktörü', '40 kWe fission reactor')}</td><td>{fmtMass(size.fissionMassKg)}</td></tr>
          </tbody>
        </table>
        <label style={{ marginTop: 14 }}>
          {tt('Yüzeye taşıma maliyeti', 'Delivery cost to the surface')}: <b>{fmtMoney(costPerKg)}/kg</b>
          <input
            type="range"
            min={0}
            max={COST_STEPS.length - 1}
            step={1}
            value={Math.max(0, COST_STEPS.indexOf(costPerKg))}
            onChange={(e) => setCostPerKg(COST_STEPS[+e.target.value])}
          />
        </label>
        <table>
          <tbody>
            <tr className="total"><td>{tt('Güneş sistemini taşıma', 'Delivering the solar system')}</td><td>{fmtMoney((size.panelMassKg + size.rfcMassKg) * costPerKg)}</td></tr>
            <tr className="alt"><td>{tt('Fisyon reaktörünü taşıma', 'Delivering the fission reactor')}</td><td>{fmtMoney(size.fissionMassKg * costPerKg)}</td></tr>
            <tr><td>{tt('· yalnız Li-ion depolamayla', '· with Li-ion storage instead')}</td><td>{fmtMoney((size.panelMassKg + size.liionMassKg) * costPerKg)}</td></tr>
          </tbody>
        </table>
        <p className="muted">
          {costNote(body.id, costPerKg)}{' '}
          {tt('Yalnızca taşıma maliyetidir; donanımın üretim maliyeti dahil değildir.', 'Delivery cost only; hardware manufacturing is not included.')}
        </p>
        <p className="muted">
          {size.panelMassKg + size.rfcMassKg < size.fissionMassKg
            ? tt('Bu bölgede güneş sistemi nükleerden daha hafif.', 'Here a solar system is lighter than nuclear.')
            : tt('Bu bölgede nükleer güç daha hafif bir seçenek.', 'Here nuclear power is the lighter option.')}
        </p>
      </section>

      <MissionTimeline
        body={body.id}
        lat={pick.lat}
        lon={pick.lon}
        opts={opts}
        horizon={horizon}
        groundHorizon={groundHorizon}
        slope={slope}
        horizonDeg={-res.horizonDipDeg}
        elevationM={opts.heightM}
        res={res}
        size={size}
        loadKW={loadKW}
        sunTimeMs={sunNow?.timeMs}
        onJumpTime={onJumpTime}
      />
    </aside>
  )
}


function HorizonChart({
  horizon,
  lat,
  now,
  earthTrack,
  earthNow,
}: {
  horizon: HorizonProfile
  lat: number
  now?: { el: number; az: number } | null
  earthTrack?: { az: number; el: number }[]
  earthNow?: { el: number; az: number } | null
}) {
  const track = useMemo(() => moonSunTrack(lat, 1800), [lat])
  const W = 340
  const H = 150
  const pad = { l: 30, r: 6, t: 8, b: 20 }
  const n = horizon.angles.length
  let maxA = 1
  let minA = -1
  for (let i = 0; i < n; i++) {
    maxA = Math.max(maxA, horizon.angles[i])
    minA = Math.min(minA, horizon.angles[i])
  }
  for (const p of track) {
    maxA = Math.max(maxA, p.el)
    minA = Math.min(minA, p.el)
  }
  for (const p of earthTrack ?? []) {
    maxA = Math.max(maxA, p.el)
    minA = Math.min(minA, p.el)
  }
  maxA = Math.ceil(maxA + 0.3)
  minA = Math.floor(minA - 0.3)
  const x = (az: number) => pad.l + (az / 360) * (W - pad.l - pad.r)
  const y = (a: number) => pad.t + ((maxA - a) / (maxA - minA)) * (H - pad.t - pad.b)
  let path = `M${x(0)},${y(minA)}`
  for (let i = 0; i <= n; i++) path += ` L${x((i / n) * 360)},${y(horizon.angles[i % n])}`
  path += ` L${x(360)},${y(minA)} Z`
  const hAt = (az: number) => {
    const f = (az / 360) * n
    const i = Math.floor(f) % n
    const j = (i + 1) % n
    return horizon.angles[i] + (horizon.angles[j] - horizon.angles[i]) * (f - Math.floor(f))
  }
  const ticks: number[] = []
  const stepT = maxA - minA > 8 ? 2 : 1
  for (let a = Math.ceil(minA); a <= maxA; a += stepT) ticks.push(a)

  // Sabit kısım (silüet ve 3 yıllık güneş izi) yalnızca profil değişince yeniden çizilir; güneş zamanı oynarken
  // her karede binlerce noktayı yeniden kurmamak için
  const staticPart = useMemo(
    () => (
      <>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#2f3657' : '#1a1f33'} />
          <text x={pad.l - 4} y={y(t) + 3} fontSize="9" textAnchor="end" fill="#6d7490">{t}°</text>
        </g>
      ))}
      {track.map((p, i) => {
        const vis = p.el > hAt(p.az)
        return <circle key={i} cx={x(p.az)} cy={y(p.el)} r={1.1} fill={vis ? '#ffcc4d' : '#7a5a20'} opacity={vis ? 0.9 : 0.35} />
      })}
      {earthTrack?.map((p, i) => {
        const vis = p.el > hAt(p.az)
        return <circle key={`e${i}`} cx={x(p.az)} cy={y(p.el)} r={1.2} fill={vis ? '#5fb4ff' : '#2a4a78'} opacity={vis ? 0.9 : 0.4} />
      })}
      <path d={path} fill="#3a3f55" fillOpacity={0.92} stroke="#8c93a8" strokeWidth={1} />
      {[[tt('K', 'N'), 0], [tt('D', 'E'), 90], [tt('G', 'S'), 180], [tt('B', 'W'), 270], [tt('K', 'N'), 360]].map(([l, a]) => (
        <text key={`${l}${a}`} x={x(a as number)} y={H - 6} fontSize="9" textAnchor="middle" fill="#8c93a8">{l}</text>
      ))}
      </>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [horizon, track, earthTrack],
  )
  const nowY = now ? Math.max(minA, Math.min(maxA, now.el)) : 0

  return (
    <svg className="profile" viewBox={`0 0 ${W} ${H}`} width="100%">
      {staticPart}
      {now && (
        <g>
          <circle cx={x(now.az)} cy={y(nowY)} r={5.5} fill={now.el > hAt(now.az) ? '#fff3b0' : 'none'} stroke="#fff3b0" strokeWidth={1.5} />
          {now.el !== nowY && <text x={x(now.az)} y={y(nowY) + (now.el < nowY ? 14 : -8)} fontSize="9" textAnchor="middle" fill="#fff3b0">{now.el < nowY ? '▼' : '▲'}</text>}
        </g>
      )}
      {earthNow && earthNow.el >= minA && earthNow.el <= maxA && (
        <circle cx={x(earthNow.az)} cy={y(earthNow.el)} r={5.5} fill={earthNow.el > hAt(earthNow.az) ? '#5fb4ff' : 'none'} stroke="#5fb4ff" strokeWidth={1.5} />
      )}
    </svg>
  )
}
