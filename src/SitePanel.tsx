import { useEffect, useRef, useState } from 'react'
import type { NasaData } from './data'
import { DEFAULT_BEAM, type Pt } from './beam'
import { call, hasWorker } from './workerClient'
import { PolarMap, type MapMarker } from './PolarMap'
import { runSiteSearch, SITE_TARGETS, type SearchProgress, type SiteQuery, type SiteResult } from './siteFinder'
import { fmt, fmtHours, fmtLatLon, fmtMass, fmtMoney, pct, tt } from './i18n'

export const SITE_COLORS = ['#ffcc4d', '#ff9f43', '#ff6b9a', '#b18cff', '#7fd1ff']
const TARGET_COLOR = '#00e5ff'

interface Props {
  data: NasaData
  query: SiteQuery
  setQuery: (q: SiteQuery) => void
  results: SiteResult[]
  setResults: (r: SiteResult[]) => void
  onShowSite: (r: SiteResult) => void
  onBeamSite: (r: SiteResult) => void
  onClose: () => void
  costPerKg: number
}

export const DEFAULT_SITE_QUERY: SiteQuery = {
  pole: 's',
  loadKW: 10,
  towerM: 20,
  target: SITE_TARGETS.s[0].pt,
  radiusKm: 30,
  requireLos: true,
  maxSlopeDeg: 15,
}

const TARGET_NAMES_EN: Record<string, string> = {
  'Shackleton krateri tabanı (buz)': 'Shackleton crater floor (ice)',
  'de Gerlache krateri tabanı': 'de Gerlache crater floor',
  'Faustini krateri tabanı': 'Faustini crater floor',
  'Haworth krateri tabanı': 'Haworth crater floor',
  'Whipple krateri tabanı': 'Whipple crater floor',
}

export function SitePanel({ data, query: q, setQuery, results, setResults, onShowSite, onBeamSite, onClose, costPerKg }: Props) {
  const [progress, setProgress] = useState<SearchProgress | null>(null)
  const cancel = useRef<(() => void) | null>(null)
  useEffect(() => () => cancel.current?.(), [])

  const set = (patch: Partial<SiteQuery>) => {
    setQuery({ ...q, ...patch })
  }
  const run = () => {
    cancel.current?.()
    setResults([])
    const show = (p: SearchProgress) => {
      setProgress(p)
      setResults(p.results.slice(0, 5))
    }
    if (!hasWorker()) {
      cancel.current = runSiteSearch(data, q, show)
      return
    }
    // Arka plan işçisinde: arayüz arama boyunca akıcı kalır
    let live = true
    cancel.current = () => {
      live = false
    }
    show({ done: 0, total: q.candidates ?? 30, results: [], finished: false })
    call<SearchProgress>('siteSearch', { q, cfg: DEFAULT_BEAM }, (p) => live && show(p as SearchProgress)).then(
      (p) => live && show(p),
      () => {
        if (live) cancel.current = runSiteSearch(data, q, show)
      },
    )
  }
  const running = progress !== null && !progress.finished
  const targets = SITE_TARGETS[q.pole]
  const targetIdx = q.target ? targets.findIndex((t) => t.pt.lat === q.target!.lat && t.pt.lon === q.target!.lon) : -1

  const center: Pt = q.target ?? { lat: q.pole === 's' ? -89.9 : 89.9, lon: 0 }
  const markers: MapMarker[] = results.map((r, i) => ({ lat: r.lat, lon: r.lon, color: SITE_COLORS[i], label: String(i + 1) }))
  if (q.target) markers.push({ lat: q.target.lat, lon: q.target.lon, color: TARGET_COLOR, label: tt('hedef', 'target') })

  return (
    <aside className="panel">
      <button className="close" onClick={onClose} aria-label={tt('Kapat', 'Close')}>×</button>
      <div className="panel-eyebrow">{tt('Ay kutupları · yer seçimi', 'Lunar poles · site selection')}</div>
      <h2>🔍 {tt('En iyi yeri bul', 'Find the best site')}</h2>
      <p className="muted">
        {tt(
          'İhtiyacını gir; sistem LRO aydınlanma haritasındaki en parlak noktalardan aday seçer, her biri için kule yüksekliğinde arazi ufkunu ve 3 yıllık güneş hareketini hesaplar, gereken panel + depolama kütlesine göre sıralar.',
          'Enter your requirements. The finder takes the brightest spots on the LRO illumination map as candidates, computes the terrain horizon at tower height and three years of sun motion for each, and ranks them by required panel + storage mass.',
        )}
      </p>

      <section>
        <h3>{tt('İhtiyaç', 'Requirements')}</h3>
        <div className="seg">
          {(['s', 'n'] as const).map((p) => (
            <button
              key={p}
              className={q.pole === p ? 'active tx' : ''}
              onClick={() => set({ pole: p, target: SITE_TARGETS[p][0].pt })}
            >
              {p === 's' ? tt('Güney kutbu', 'South pole') : tt('Kuzey kutbu', 'North pole')}
            </button>
          ))}
        </div>
        <label style={{ marginTop: 12 }}>
          {tt('Gücün kullanılacağı yer', 'Where the power is used')}
          <select
            value={q.target ? (targetIdx >= 0 ? String(targetIdx) : 'custom') : 'local'}
            onChange={(e) => {
              const v = e.target.value
              if (v === 'local') set({ target: null })
              else if (v !== 'custom') set({ target: targets[+v].pt })
            }}
          >
            <option value="local">{tt('Santralin kendisinde (ışınlama yok)', 'At the plant itself (no beaming)')}</option>
            {targets.map((t, i) => (
              <option key={t.name} value={i}>
                {tt(t.name, TARGET_NAMES_EN[t.name] ?? t.name)} · {tt('lazerle', 'by laser')}
              </option>
            ))}
            {q.target && targetIdx < 0 && <option value="custom">{tt('Haritadan seçilen nokta', 'Point picked on map')}</option>}
          </select>
        </label>
        <Slider label={tt('Sürekli yük', 'Continuous load')} unit="kW" min={1} max={100} step={1} value={q.loadKW} onChange={(v) => set({ loadKW: v })} />
        <Slider label={tt('Kule yüksekliği', 'Tower height')} unit="m" min={2} max={100} step={1} value={q.towerM} onChange={(v) => set({ towerM: v })} />
        <Slider
          label={q.target ? tt('Hedefe en fazla uzaklık', 'Max distance to target') : tt('Kutba en fazla uzaklık', 'Max distance from pole')}
          unit="km"
          min={5}
          max={60}
          step={1}
          value={q.radiusKm}
          onChange={(v) => set({ radiusKm: v })}
        />
        <Slider label={tt('En fazla eğim', 'Max slope')} unit="°" min={3} max={30} step={1} value={q.maxSlopeDeg} onChange={(v) => set({ maxSlopeDeg: v })} />
        {q.target && (
          <label className="check">
            <input type="checkbox" checked={q.requireLos} onChange={(e) => set({ requireLos: e.target.checked })} />
            {tt('Hedefi doğrudan görmeli (görüş hattı)', 'Must see the target directly (line of sight)')}
          </label>
        )}
        <p className="muted" style={{ marginTop: 0 }}>
          {tt('Hedefi değiştirmek için aşağıdaki haritaya tıkla.', 'Click the map below to move the target.')}
        </p>
        <button className="primary" onClick={run} disabled={running}>
          {running
            ? `${tt('Aranıyor', 'Searching')}… ${progress!.done}/${progress!.total}`
            : tt('En iyi yerleri bul', 'Find best sites')}
        </button>
        {running && (
          <div className="progress">
            <div style={{ width: `${(100 * progress!.done) / Math.max(1, progress!.total)}%` }} />
          </div>
        )}
      </section>

      <section>
        <h3>{tt('Harita', 'Map')}</h3>
        <PolarMap
          data={data}
          center={center}
          markers={markers}
          winPx={Math.min(1260, ((q.radiusKm * 2.3) * 1000) / data.meta.moonIllum.pixelM)}
          onPick={(lat, lon) => set({ target: { lat, lon } })}
          caption={tt('numaralar = sıralama', 'numbers = rank')}
        />
      </section>

      {progress && (
        <section>
          <h3>{tt('Sonuçlar', 'Results')}</h3>
          {results.length === 0 && progress.finished && (
            <div className="los bad">
              {tt(
                'Şartlara uyan yer bulunamadı. Mesafeyi, eğimi ya da kule yüksekliğini artırmayı dene.',
                'No site meets the requirements. Try a larger distance, slope limit or tower height.',
              )}
            </div>
          )}
          <ol className="site-list">
            {results.map((r, i) => (
              <li key={`${r.lat},${r.lon}`}>
                <div className="site-head">
                  <span className="rank" style={{ background: SITE_COLORS[i] }}>{i + 1}</span>
                  <span className="coords">{fmtLatLon(r.lat, r.lon)}</span>
                  <b className="mass" title={tt('kütle · taşıma maliyeti', 'mass · delivery cost')}>
                    {fmtMass(r.totalMassKg)} · {fmtMoney(r.totalMassKg * costPerKg)}
                  </b>
                </div>
                <div className="site-facts">
                  <span>☀ {tt('güneş', 'sun')} {pct(r.visibleFraction)}</span>
                  <span>🌑 {tt('en uzun gece', 'longest night')} {fmtHours(r.longestDarkH)}</span>
                  <span>⛰ {fmt(r.elevM)} m · {tt('eğim', 'slope')} {fmt(r.slopeDeg, 1)}°</span>
                  {r.distanceKm !== null && (
                    <span>
                      ⚡ {fmt(r.distanceKm, 1)} km · {tt('verim', 'efficiency')} {pct(r.beamEff ?? 0)} ·{' '}
                      {tt('santral', 'plant')} {fmt(r.sourceKW, 0)} kW
                    </span>
                  )}
                  <span className="muted">
                    {tt('panel', 'panels')} {fmt(r.panelAreaM2, 0)} m² ({fmtMass(r.panelMassKg)}) · {tt('depolama', 'storage')}{' '}
                    {fmtMass(r.storageMassKg)}
                  </span>
                </div>
                <div className="site-actions">
                  <button onClick={() => onShowSite(r)}>{tt('Git ve incele', 'Fly there')}</button>
                  {q.target && <button onClick={() => onBeamSite(r)}>⚡ {tt('Işınlamayı kur', 'Set up beaming')}</button>}
                </div>
              </li>
            ))}
          </ol>
          {progress.finished && results.length > 0 && (
            <p className="muted">
              {tt(
                `${progress.done} aday değerlendirildi. Toplam kütle = dikey takipli panel (2,5 kg/m², %30) + en uzun geceyi karşılayan rejeneratif yakıt hücresi (600 Wh/kg). Işınlamada lazer zinciri verimi (≈%20) santralin üretmesi gereken gücü büyütür. Kule kütlesi dahil değildir.`,
                `${progress.done} candidates evaluated. Total mass = sun-tracking vertical panels (2.5 kg/m², 30%) + regenerative fuel cells sized for the longest night (600 Wh/kg). With beaming, the laser chain efficiency (≈20%) raises the power the plant must generate. Tower mass is not included.`,
              )}
            </p>
          )}
        </section>
      )}
    </aside>
  )
}

function Slider(props: { label: string; unit: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void }) {
  return (
    <label>
      {props.label}: <b>{fmt(props.value)} {props.unit}</b>
      <input type="range" min={props.min} max={props.max} step={props.step} value={props.value} onChange={(e) => props.onChange(+e.target.value)} />
    </label>
  )
}
