import { useMemo, useState } from 'react'
import type { BodyDef } from './bodies'
import { calibrateHorizon, EARTH_ISTANBUL_KWH, moonSunTrack, PANEL_LABELS, simulate, sizeSystem, type PanelType, type SimOptions } from './solar'
import { sampleElevation, sampleIllumination, type NasaData } from './data'
import { PolarMap } from './PolarMap'
import { computeHorizon, type HorizonProfile } from './horizon'
import { fmt, fmtLatLon, fmtMass, getLang, pct, tt } from './i18n'

interface Props {
  body: BodyDef
  pick: { lat: number; lon: number; name?: string; note?: string }
  opts: SimOptions
  setOpts: (o: SimOptions) => void
  onClose: () => void
  data: NasaData | null
  onPick: (lat: number, lon: number) => void
}

function fmtDuration(h: number) {
  if (h < 48) return `${fmt(h, 1)} ${tt('saat', 'h')}`
  return `${fmt(h / 24, 1)} ${tt('gün', 'days')}`
}

export function AnalysisPanel({ body, pick, opts, setOpts, onClose, data, onPick }: Props) {
  const [loadKW, setLoadKW] = useState(10)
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
  const simOpts = useMemo(
    () => (horizon ? { ...opts, horizonDeg: null, horizonProfile: horizon, years: 3 } : { ...opts, horizonDeg }),
    [opts, horizon, horizonDeg],
  )
  const res = useMemo(() => simulate(body.id, pick.lat, simOpts), [body.id, pick.lat, simOpts])
  const size = useMemo(() => sizeSystem(loadKW, res), [loadKW, res])
  const seasonMax = Math.max(...res.seasonal, 1)
  const earthRatio = res.dailyKWh / EARTH_ISTANBUL_KWH
  const isMars = body.id === 'mars'
  const dustLoss100 = 1 - Math.pow(1 - 0.0028, 100)

  return (
    <aside className="panel">
      <button className="close" onClick={onClose} aria-label={tt('Kapat', 'Close')}>×</button>
      <div className="panel-eyebrow">{body.name} · {tt('Bölge analizi', 'Site analysis')}</div>
      <h2>{pick.name ?? tt('Seçilen bölge', 'Selected site')}</h2>
      <div className="coords">
        {fmtLatLon(pick.lat, pick.lon)}
      </div>
      {pick.note && <p className="note">{pick.note}</p>}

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
            <small>{tt('gece zemin sıcaklığı', 'night ground temperature')}</small>
          </div>
        </div>
        <p className="muted">
          {tt(
            'Panel sıcaklığı ışınım dengesinden (Mars’ta ince atmosferle taşınım dahil) hesaplanır; hücre verimi 28 °C üstündeki her derece için %0,25 düşer. Gece, depolama sistemi 0 °C’de tutulmalıdır: Ay’da vakum ve çok katmanlı yalıtım ısı kaybını küçük tutar, Mars’ta CO₂ gazı yalıtımı zayıflatır.',
            'Panel temperature comes from a radiative balance (plus convection in the thin Martian air); cell efficiency drops 0.25% for every degree above 28 °C. At night the storage system must be kept at 0 °C: on the Moon vacuum and multilayer insulation keep losses small, on Mars CO₂ gas weakens the insulation.',
          )}
        </p>
      </section>

      {horizon && (
        <section>
          <h3>{tt('Ufuk profili', 'Horizon profile')}</h3>
          <HorizonChart horizon={horizon} lat={pick.lat} />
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
          <h3>{tt('Kutup aydınlanma haritası', 'Polar illumination map')}</h3>
          <PolarMap
            data={data}
            center={pick}
            markers={[{ lat: pick.lat, lon: pick.lon, color: '#00e5ff' }]}
            onPick={onPick}
            caption={tt('tıklayarak nokta seç', 'click to pick a point')}
          />
        </section>
      )}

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
        <p className="muted">
          {size.panelMassKg + size.rfcMassKg < size.fissionMassKg
            ? tt('Bu bölgede güneş sistemi nükleerden daha hafif.', 'Here a solar system is lighter than nuclear.')
            : tt('Bu bölgede nükleer güç daha hafif bir seçenek.', 'Here nuclear power is the lighter option.')}
        </p>
      </section>
    </aside>
  )
}


function HorizonChart({ horizon, lat }: { horizon: HorizonProfile; lat: number }) {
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

  return (
    <svg className="profile" viewBox={`0 0 ${W} ${H}`} width="100%">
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
      <path d={path} fill="#3a3f55" fillOpacity={0.92} stroke="#8c93a8" strokeWidth={1} />
      {[[tt('K', 'N'), 0], [tt('D', 'E'), 90], [tt('G', 'S'), 180], [tt('B', 'W'), 270], [tt('K', 'N'), 360]].map(([l, a]) => (
        <text key={`${l}${a}`} x={x(a as number)} y={H - 6} fontSize="9" textAnchor="middle" fill="#8c93a8">{l}</text>
      ))}
    </svg>
  )
}
