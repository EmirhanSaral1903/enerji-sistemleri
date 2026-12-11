import { useMemo, useState } from 'react'
import type { BodyDef } from './bodies'
import { calibrateHorizon, EARTH_ISTANBUL_KWH, PANEL_LABELS, simulate, sizeSystem, type PanelType, type SimOptions } from './solar'
import { sampleElevation, sampleIllumination, type NasaData } from './data'
import { PolarMap } from './PolarMap'

interface Props {
  body: BodyDef
  pick: { lat: number; lon: number; name?: string; note?: string }
  opts: SimOptions
  setOpts: (o: SimOptions) => void
  onClose: () => void
  data: NasaData | null
  onPick: (lat: number, lon: number) => void
}

const fmt = (v: number, d = 0) =>
  Number.isFinite(v) ? v.toLocaleString('tr-TR', { maximumFractionDigits: d, minimumFractionDigits: d }) : '∞'

const fmtMass = (kg: number) => (kg >= 1000 ? `${fmt(kg / 1000, 1)} t` : `${fmt(kg)} kg`)

function fmtDuration(h: number) {
  if (h < 48) return `${fmt(h, 1)} saat`
  return `${fmt(h / 24, 1)} gün`
}

export function AnalysisPanel({ body, pick, opts, setOpts, onClose, data, onPick }: Props) {
  const [loadKW, setLoadKW] = useState(10)
  const elevation = data ? sampleElevation(data, body.id, pick.lat, pick.lon) : null
  const measuredVis = data && body.id === 'moon' ? sampleIllumination(data, pick.lat, pick.lon) : null
  const horizonDeg = useMemo(
    () => (measuredVis !== null ? calibrateHorizon(pick.lat, measuredVis) : null),
    [measuredVis, pick.lat],
  )
  const simOpts = useMemo(() => ({ ...opts, horizonDeg }), [opts, horizonDeg])
  const res = useMemo(() => simulate(body.id, pick.lat, simOpts), [body.id, pick.lat, simOpts])
  const size = useMemo(() => sizeSystem(loadKW, res), [loadKW, res])
  const seasonMax = Math.max(...res.seasonal, 1)
  const earthRatio = res.dailyKWh / EARTH_ISTANBUL_KWH
  const isMars = body.id === 'mars'
  const dustLoss100 = 1 - Math.pow(1 - 0.0028, 100)

  const ns = pick.lat >= 0 ? 'K' : 'G'
  const ew = pick.lon >= 0 ? 'D' : 'B'

  return (
    <aside className="panel">
      <button className="close" onClick={onClose} aria-label="Kapat">×</button>
      <div className="panel-eyebrow">{body.name} · Bölge analizi</div>
      <h2>{pick.name ?? 'Seçilen bölge'}</h2>
      <div className="coords">
        {fmt(Math.abs(pick.lat), 2)}° {ns}, {fmt(Math.abs(pick.lon), 2)}° {ew}
      </div>
      {pick.note && <p className="note">{pick.note}</p>}

      <section>
        <h3>Sistem ayarları</h3>
        <label>
          Panel tipi
          <select value={opts.panel} onChange={(e) => setOpts({ ...opts, panel: e.target.value as PanelType })}>
            {(Object.keys(PANEL_LABELS) as PanelType[]).map((p) => (
              <option key={p} value={p}>{PANEL_LABELS[p]}</option>
            ))}
          </select>
        </label>
        {elevation !== null && (
          <div className="muted" style={{ marginBottom: 10 }}>
            {isMars ? 'MOLA' : 'LOLA'} rakımı: <b>{fmt(elevation)} m</b>
            <span className="data-badge">NASA verisi</span>
          </div>
        )}
        {measuredVis !== null ? (
          <div className="muted" style={{ marginBottom: 12 }}>
            LRO ölçümü: bu noktada Güneş zamanın <b>%{fmt(measuredVis * 100)}</b>'inde görünüyor
            <span className="data-badge">LRO LOLA</span>
            <br />
            Model buna göre kalibre edildi (eşdeğer ufuk açısı{' '}
            {horizonDeg !== null && horizonDeg >= 45 ? 'tamamen kapalı' : `${fmt(horizonDeg ?? 0, 2)}°`}).
          </div>
        ) : (
          <label title={body.heightHelp}>
            {body.heightLabel}: <b>{fmt(opts.heightM)} m</b>
            {isMars && elevation !== null && Math.round(elevation) !== opts.heightM && (
              <button className="link" onClick={() => setOpts({ ...opts, heightM: Math.round(elevation) })}>
                MOLA değerine dön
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
            Toz optik derinliği τ: <b>{fmt(opts.tau, 1)}</b>
            <span className="muted"> {opts.tau >= 2 ? '(toz fırtınası)' : opts.tau >= 1 ? '(tozlu)' : '(açık)'}</span>
            <input type="range" min={0.2} max={5} step={0.1} value={opts.tau} onChange={(e) => setOpts({ ...opts, tau: +e.target.value })} />
          </label>
        )}
        <label>
          Panel verimi: <b>%{fmt(opts.efficiency * 100)}</b>
          <input type="range" min={0.15} max={0.4} step={0.01} value={opts.efficiency} onChange={(e) => setOpts({ ...opts, efficiency: +e.target.value })} />
        </label>
      </section>

      <section>
        <h3>Güneş potansiyeli (yıllık ortalama)</h3>
        <div className="stats">
          <div className="stat"><span>{fmt(res.dailyKWh, 1)}</span><small>kWh/m²/gün (panele düşen)</small></div>
          <div className="stat"><span>{fmt(res.meanElectric, 0)}</span><small>W/m² ortalama elektrik</small></div>
          <div className="stat"><span>%{fmt(res.sunFraction * 100)}</span><small>güneş alan süre</small></div>
          <div className="stat"><span>{fmtDuration(res.longestDarkH)}</span><small>en uzun karanlık{measuredVis !== null && measuredVis > 0.002 ? ' (üst sınır*)' : ''}</small></div>
        </div>
        <p className="muted">
          Dünya kıyası: İstanbul'daki yatay bir çatının (≈{fmt(EARTH_ISTANBUL_KWH, 1)} kWh/m²/gün) <b>{fmt(earthRatio, 2)} katı</b>.
          {res.horizonDipDeg > 0 && <> Zirve etkisiyle ufuk {fmt(res.horizonDipDeg, 2)}° aşağıda.</>}
        </p>
        {measuredVis !== null && measuredVis > 0.002 && (
          <p className="muted">
            * LRO verisi yalnızca ortalama görünürlüğü veriyor. Model ufku her yönde aynı açıda kabul ettiği için karanlığı tek
            bir uzun döneme topluyor. Gerçek ufuk yöne göre değiştiğinden karanlık genelde birkaç günlük parçalara bölünür, bu
            yüzden depolama ihtiyacı burada olduğundan büyük çıkar.
          </p>
        )}

        <div className="season-title">{isMars ? 'Mevsimsel değişim (Ls, 30° dilimler)' : 'Yıl içindeki değişim (ay ay)'}</div>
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
            Toz birikimi: panel 100 sol boyunca temizlenmezse yaklaşık <b>%{fmt(dustLoss100 * 100)}</b> güç kaybeder (Spirit ve Opportunity'de ölçülen ~%0,28/sol hızıyla).
          </p>
        )}
      </section>

      {data && body.id === 'moon' && Math.abs(pick.lat) >= 85 && (
        <section>
          <h3>Kutup aydınlanma haritası</h3>
          <PolarMap
            data={data}
            center={pick}
            markers={[{ lat: pick.lat, lon: pick.lon, color: '#00e5ff' }]}
            onPick={onPick}
            caption="tıklayarak nokta seç"
          />
        </section>
      )}

      <section>
        <h3>Görev tasarımı</h3>
        <label>
          Sürekli güç ihtiyacı: <b>{fmt(loadKW)} kW</b>
          <input type="range" min={1} max={200} step={1} value={loadKW} onChange={(e) => setLoadKW(+e.target.value)} />
        </label>
        <table>
          <tbody>
            <tr><td>Gerekli panel alanı</td><td>{fmt(size.panelAreaM2)} m²</td></tr>
            <tr><td>Panel kütlesi (≈2,5 kg/m²)</td><td>{fmtMass(size.panelMassKg)}</td></tr>
            <tr><td>Gece için depolama</td><td>{fmt(size.storageKWh)} kWh</td></tr>
            <tr><td>· Li-ion batarya (150 Wh/kg)</td><td>{fmtMass(size.liionMassKg)}</td></tr>
            <tr><td>· Rejeneratif yakıt hücresi (600 Wh/kg)</td><td>{fmtMass(size.rfcMassKg)}</td></tr>
            <tr className="total"><td>Güneş toplamı (panel + yakıt hücresi)</td><td>{fmtMass(size.panelMassKg + size.rfcMassKg)}</td></tr>
            <tr className="alt"><td>Alternatif: {size.fissionUnits} × 40 kWe fisyon reaktörü</td><td>{fmtMass(size.fissionMassKg)}</td></tr>
          </tbody>
        </table>
        <p className="muted">
          {size.panelMassKg + size.rfcMassKg < size.fissionMassKg
            ? 'Bu bölgede güneş sistemi nükleerden daha hafif.'
            : 'Bu bölgede nükleer güç daha hafif bir seçenek.'}
        </p>
      </section>
    </aside>
  )
}

