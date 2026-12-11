import { useMemo } from 'react'
import type { Pt } from './beam'
import type { NasaData } from './data'
import { analyzeRegion, ARTEMIS_REGIONS, type RegionAnalysis } from './artemis'
import { fmt, fmtLatLon, pct, tt } from './i18n'
import { PolarMap } from './PolarMap'

interface Props {
  data: NasaData
  onAnalyze: (p: Pt, name: string, note: string) => void
  onBeam: (tx: Pt, rx: Pt) => void
  onClose: () => void
}

export const ARTEMIS_COLOR = '#7fd1ff'

export function ArtemisPanel({ data, onAnalyze, onBeam, onClose }: Props) {
  const rows = useMemo(() => {
    const all = ARTEMIS_REGIONS.map((r) => analyzeRegion(data, r))
    return all.sort((a, b) => Number(b.covered) - Number(a.covered) || b.bestSun - a.bestSun)
  }, [data])
  const bestSun = Math.max(...rows.map((r) => r.bestSun))
  const bestPsr = Math.max(...rows.map((r) => r.psrKm2))

  return (
    <aside className="panel">
      <button className="close" onClick={onClose} aria-label={tt('Kapat', 'Close')}>×</button>
      <div className="panel-eyebrow">{tt('Ay · Güney Kutbu', 'Moon · South Pole')}</div>
      <h2>🚀 {tt('Artemis III aday bölgeleri', 'Artemis III candidate regions')}</h2>
      <p className="note">
        {tt(
          "NASA'nın Ekim 2024'te açıkladığı dokuz aday iniş bölgesi. Her bölge için LRO verisiyle en aydınlık düz nokta (eğim ≤ 10°), çevredeki kalıcı gölge ve 50 m kuleden ışınla ulaşılabilen en yakın gölge hesaplanır.",
          'The nine candidate landing regions NASA announced in October 2024. For each, LRO data gives the best-lit flat spot (slope ≤ 10°), the permanent shadow around it, and the nearest shadow a 50 m tower can beam into.',
        )}
      </p>

      <PolarMap
        data={data}
        center={{ lat: -90, lon: 0 }}
        winPx={1264}
        markers={rows
          .filter((r) => r.best)
          .map((r) => ({ ...r.best!, color: ARTEMIS_COLOR, label: String(ARTEMIS_REGIONS.indexOf(r.region) + 1) }))}
        onPick={() => {}}
        caption={tt('numaralar aşağıdaki bölgeler', 'numbers match the regions below')}
      />

      <ol className="site-list" style={{ marginTop: 12 }}>
        {rows.map((r) => (
          <RegionCard key={r.region.id} r={r} topSun={r.bestSun === bestSun} topPsr={r.psrKm2 === bestPsr} onAnalyze={onAnalyze} onBeam={onBeam} />
        ))}
      </ol>
      <p className="muted">
        {tt(
          'NASA bölgeleri yalnızca harita üzerinde sınır olarak yayımladı. Buradaki noktalar açık kaynaklı bir sayısallaştırmadan (Team AFUQ, lunar-lookout) alınan yaklaşık temsilî noktalardır; resmi iniş noktası değildir. 85° G’den uzaktaki iki bölge 240 m’lik LRO kutup haritasının dışında kalır.',
          'NASA published the regions only as outlines on a map. These are approximate representative points from an open-source digitisation (Team AFUQ, lunar-lookout), not official landing sites. Two regions far from 85° S fall outside the 240 m LRO polar map.',
        )}
      </p>
    </aside>
  )
}

function RegionCard({ r, topSun, topPsr, onAnalyze, onBeam }: { r: RegionAnalysis; topSun: boolean; topPsr: boolean; onAnalyze: Props['onAnalyze']; onBeam: Props['onBeam'] }) {
  const n = ARTEMIS_REGIONS.indexOf(r.region) + 1
  const note = tt(
    `Artemis III aday bölgesi. LRO'ya göre bölgedeki en aydınlık düz nokta (eğim ${fmt(r.bestSlopeDeg, 1)}°).`,
    `Artemis III candidate region. The best-lit flat spot in the region according to LRO (slope ${fmt(r.bestSlopeDeg, 1)}°).`,
  )
  return (
    <li>
      <div className="site-head">
        <span className="rank" style={{ background: ARTEMIS_COLOR }}>{n}</span>
        <b>{r.region.name}</b>
        {r.covered && <b className="mass">{pct(r.bestSun)}</b>}
      </div>
      {!r.covered ? (
        <>
          <div className="muted">
            {fmtLatLon(r.region.pt.lat, r.region.pt.lon)} · {tt('LRO kutup haritasının dışında; küresel modelle incelenebilir.', 'Outside the LRO polar map; can be explored with the global model.')}
          </div>
          <div className="site-actions" style={{ marginTop: 6 }}>
            <button onClick={() => onAnalyze(r.region.pt, r.region.name, tt('Artemis III aday bölgesi (yaklaşık nokta).', 'Artemis III candidate region (approximate point).'))}>
              {tt('İncele', 'Analyse')}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="site-facts">
            <span className="coords">{r.best && fmtLatLon(r.best.lat, r.best.lon)}</span>
            <span>{tt('Güneş görme (LRO)', 'Sun visibility (LRO)')}: <b>{pct(r.bestSun)}</b>{topSun ? ' ★' : ''} · {tt('eğim', 'slope')} {fmt(r.bestSlopeDeg, 1)}°</span>
            <span>{tt('15 km içinde kalıcı gölge', 'Permanent shadow within 15 km')}: <b>{fmt(r.psrKm2, 1)} km²</b>{topPsr ? ' ★' : ''}</span>
            <span>
              {Number.isFinite(r.reachablePsrKm) ? (
                <><b>{fmt(r.reachablePsrKm, 1)} km</b> {tt('ışınla ulaşılan gölge', 'to beam-reachable shadow')}</>
              ) : r.psrKm2 > 0 ? (
                tt('yakındaki gölgeler kuleden görünmüyor', 'nearby shadows are hidden from the tower')
              ) : (
                tt('yakında kalıcı gölge yok', 'no permanent shadow nearby')
              )}
            </span>
          </div>
          <div className="site-actions">
            {r.best && <button onClick={() => onAnalyze(r.best!, r.region.name, note)}>{tt('İncele', 'Analyse')}</button>}
            {r.best && r.reachablePsr && <button onClick={() => onBeam(r.best!, r.reachablePsr!)}>⚡ {tt('Gölgeye ışınla', 'Beam into the shadow')}</button>}
          </div>
        </>
      )}
    </li>
  )
}
