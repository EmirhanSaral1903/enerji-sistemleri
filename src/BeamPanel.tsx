import { useMemo, useState } from 'react'
import type { BodyDef } from './bodies'
import {
  BEAM_SCENARIOS,
  beamBudget,
  lineOfSight,
  slerp,
  TECH_DEFAULTS,
  type BeamConfig,
  type BeamScenario,
  type BeamTech,
  type LosResult,
  type Pt,
} from './beam'
import { sampleIllumination, type NasaData } from './data'
import { simulate } from './solar'
import { PolarMap } from './PolarMap'
import { computeViewshed } from './horizon'

interface Props {
  body: BodyDef
  data: NasaData | null
  tx: Pt | null
  rx: Pt | null
  next: 'tx' | 'rx'
  setNext: (n: 'tx' | 'rx') => void
  cfg: BeamConfig
  setCfg: (c: BeamConfig) => void
  onPick: (lat: number, lon: number) => void
  onScenario: (s: BeamScenario) => void
  onClose: () => void
}

const fmt = (v: number, d = 0) =>
  Number.isFinite(v) ? v.toLocaleString('tr-TR', { maximumFractionDigits: d, minimumFractionDigits: d }) : '∞'

const fmtKW = (kw: number) => (kw >= 1 ? `${fmt(kw, 2)} kW` : `${fmt(kw * 1000, 0)} W`)

const fmtPt = (p: Pt) => `${fmt(Math.abs(p.lat), 2)}° ${p.lat >= 0 ? 'K' : 'G'}, ${fmt(Math.abs(p.lon), 2)}° ${p.lon >= 0 ? 'D' : 'B'}`

export const TX_COLOR = '#ffcc4d'
export const RX_COLOR = '#00e5ff'

/** Noktada Güneş'in görünme oranı: Ay kutuplarında LRO ölçümü, diğer yerlerde model */
function sunFraction(body: BodyDef, data: NasaData | null, p: Pt, tau: number): { value: number; measured: boolean } {
  if (body.id === 'moon' && data) {
    const v = sampleIllumination(data, p.lat, p.lon)
    if (v !== null) return { value: v, measured: true }
  }
  const r = simulate(body.id, p.lat, { panel: 'takip', heightM: 0, tau, efficiency: 1 }, 3)
  return { value: r.sunFraction, measured: false }
}

export function BeamPanel({ body, data, tx, rx, next, setNext, cfg, setCfg, onPick, onScenario, onClose }: Props) {
  const isMars = body.id === 'mars'
  const los = useMemo(() => (data && tx && rx ? lineOfSight(data, body.id, tx, rx, cfg) : null), [data, body.id, tx, rx, cfg])
  const budget = useMemo(() => (los ? beamBudget(body.id, los.distanceKm, cfg) : null), [los, body.id, cfg])
  const sunTx = useMemo(() => (tx ? sunFraction(body, data, tx, cfg.tau) : null), [body, data, tx, cfg.tau])
  const sunRx = useMemo(() => (rx ? sunFraction(body, data, rx, cfg.tau) : null), [body, data, rx, cfg.tau])

  const demInfo = useMemo(() => {
    const polarOk =
      body.id === 'moon' && data?.polarDem && tx && rx && Math.abs(tx.lat) >= 85 && Math.abs(rx.lat) >= 85
    if (polarOk) return { fine: true, label: 'LRO LOLA kutup haritası, 240 m' }
    const pxKm = (2 * Math.PI * body.radiusKm) / (data?.meta.elev.width ?? 1440)
    return { fine: false, label: `${isMars ? 'MGS MOLA' : 'LRO LOLA'} küresel harita, piksel ≈ ${fmt(pxKm, 1)} km` }
  }, [body, data, tx, rx, isMars])

  const [showCoverage, setShowCoverage] = useState(true)
  const [rangeKm, setRangeKm] = useState(25)
  const txPolar = !!(data?.polarDem && body.id === 'moon' && tx && Math.abs(tx.lat) >= 85)
  const coverage = useMemo(
    () =>
      showCoverage && txPolar && data && tx
        ? computeViewshed(data, tx.lat, tx.lon, cfg.towerM, cfg.receiverM, rangeKm)
        : null,
    [showCoverage, txPolar, data, tx, cfg.towerM, cfg.receiverM, rangeKm],
  )

  const delivered = los && budget ? (los.clear ? budget.deliveredKW : 0) : 0
  const isLaser = cfg.tech === 'lazer'
  const polar = data && body.id === 'moon' && tx && Math.abs(tx.lat) >= 85
  const mid = tx && rx ? slerp(tx, rx, 0.5) : null

  return (
    <aside className="panel beam-panel">
      <button className="close" onClick={onClose} aria-label="Kapat">×</button>
      <div className="panel-eyebrow">{body.name} · Kablosuz enerji iletimi</div>
      <h2>⚡ Enerji ışınlama</h2>
      <p className="note">
        Güneş alan bir noktaya kule kur, enerjiyi lazer ya da mikrodalga ile gölgedeki bir alıcıya gönder. Işının
        araziye çarpıp çarpmadığı NASA yükseklik verisiyle kontrol edilir.
      </p>

      <div className="seg">
        <button className={next === 'tx' ? 'active tx' : 'tx'} onClick={() => setNext('tx')}>
          <span className="dot" style={{ background: TX_COLOR }} /> Verici kule {tx ? '✓' : ''}
        </button>
        <button className={next === 'rx' ? 'active rx' : 'rx'} onClick={() => setNext('rx')}>
          <span className="dot" style={{ background: RX_COLOR }} /> Alıcı {rx ? '✓' : ''}
        </button>
      </div>
      <div className="muted" style={{ marginTop: 6 }}>
        Gezegende {next === 'tx' ? 'vericinin' : 'alıcının'} yerine tıkla{polar ? ' (ya da aşağıdaki kutup haritasına)' : ''}.
      </div>

      <section>
        <h3>Hazır senaryolar</h3>
        <div className="scenarios">
          {BEAM_SCENARIOS[body.id].map((s) => (
            <button key={s.name} onClick={() => onScenario(s)} title={s.note}>
              {s.name}
            </button>
          ))}
        </div>
      </section>

      {tx && rx && los && budget && (
        <>
          <section>
            <h3>Sonuç</h3>
            <div className={los.clear ? 'los ok' : 'los bad'}>
              {los.clear
                ? `✓ Görüş hattı açık. Işın araziden en az ${fmt(los.minClearanceM)} m yukarıdan geçiyor.`
                : `✗ Işın ${fmt(los.blockedAtKm ?? 0, 1)}. km'de araziye çarpıyor. Kuleyi yükselt ya da yerini değiştir.`}
            </div>
            <p className="muted" style={{ marginTop: 0 }}>
              Arazi verisi:{' '}
              {demInfo.fine ? (
                <b>{demInfo.label}</b>
              ) : (
                <>
                  <b>{demInfo.label}</b>. Bu çözünürlükte birkaç km'lik tepe ve krater kenarları görünmez; sonuç yalnızca büyük
                  ölçekli engelleri ve gezegen eğriliğini yansıtır.
                </>
              )}
            </p>
            <div className="stats">
              <div className="stat"><span>{fmt(los.distanceKm, 1)} km</span><small>mesafe</small></div>
              <div className="stat"><span>{fmtKW(delivered)}</span><small>alıcıya ulaşan güç</small></div>
              <div className="stat"><span>%{fmt(budget.total * 100, 1)}</span><small>toplam verim</small></div>
              <div className="stat">
                <span>{budget.spotDiameterM < 10 ? `${fmt(budget.spotDiameterM, 2)} m` : `${fmt(budget.spotDiameterM)} m`}</span>
                <small>{isLaser ? 'ışın lekesi çapı' : 'ana lob çapı'}</small>
              </div>
            </div>
            <table>
              <tbody>
                <tr><td><span className="dot" style={{ background: TX_COLOR }} /> Verici</td><td>{fmtPt(tx)}</td></tr>
                <tr><td>· rakım + kule</td><td>{fmt(los.txElevM)} m + {fmt(cfg.towerM)} m</td></tr>
                {sunTx && (
                  <tr><td>· güneş görme oranı</td><td>%{fmt(sunTx.value * 100)}{sunTx.measured ? ' (LRO)' : ''}</td></tr>
                )}
                <tr><td><span className="dot" style={{ background: RX_COLOR }} /> Alıcı</td><td>{fmtPt(rx)}</td></tr>
                <tr><td>· rakım + direk</td><td>{fmt(los.rxElevM)} m + {fmt(cfg.receiverM)} m</td></tr>
                {sunRx && (
                  <tr><td>· güneş görme oranı</td><td>%{fmt(sunRx.value * 100)}{sunRx.measured ? ' (LRO)' : ''}</td></tr>
                )}
              </tbody>
            </table>
            {sunTx && los.clear && (
              <p className="muted">
                Kule depolamasız, yalnızca güneşle çalışırsa yıllık ortalama ulaşan güç <b>{fmtKW(delivered * sunTx.value)}</b> olur.
                {sunRx && sunRx.value < 0.05 && ' Alıcı noktası neredeyse hiç güneş görmüyor; burada ışınlama tek pratik güneş kaynağı.'}
              </p>
            )}
          </section>

          <section>
            <h3>Arazi profili</h3>
            <Profile los={los} />
            <p className="muted">
              Pürüzsüz bir kürede bu kule ve direk yüksekliğiyle en fazla <b>{fmt(los.smoothHorizonKm, 1)} km</b> uzağa
              ulaşılabilir (ufuk sınırı).
            </p>
          </section>

          <section>
            <h3>Verim zinciri</h3>
            <table>
              <tbody>
                {budget.stages.map((s) => (
                  <tr key={s.name}>
                    <td>
                      {s.name}
                      {s.note && <div className="sub">{s.note}</div>}
                    </td>
                    <td>%{fmt(s.eff * 100, 1)}</td>
                  </tr>
                ))}
                <tr className="total"><td>Toplam</td><td>%{fmt(budget.total * 100, 1)}</td></tr>
              </tbody>
            </table>
            {budget.total > 0 && (
              <p className="muted">
                Alıcıda 1 kW elde etmek için vericiye <b>{fmtKW(1 / budget.total)}</b> elektrik gerekir.
              </p>
            )}
          </section>
        </>
      )}

      {txPolar && data && tx && (
        <section>
          <h3>Kapsama haritası</h3>
          <label className="check">
            <input type="checkbox" checked={showCoverage} onChange={(e) => setShowCoverage(e.target.checked)} />
            Kulenin görebildiği alanı göster
          </label>
          {showCoverage && (
            <Slider label="Kapsama yarıçapı" unit="km" min={5} max={60} step={1} value={rangeKm} onChange={setRangeKm} />
          )}
          {coverage && (
            <div className="stats">
              <div className="stat">
                <span>{fmt(coverage.visibleKm2)} km²</span>
                <small>{fmt(rangeKm)} km içinde görünür alan</small>
              </div>
              <div className="stat">
                <span>{coverage.psrKm2 > 0 ? `%${fmt((coverage.psrVisibleKm2 / coverage.psrKm2) * 100)}` : '—'}</span>
                <small>
                  kalıcı gölgenin ulaşılabilen kısmı ({fmt(coverage.psrVisibleKm2, 1)} / {fmt(coverage.psrKm2, 1)} km²)
                </small>
              </div>
            </div>
          )}
          <PolarMap
            data={data}
            center={coverage ? tx : mid ?? tx}
            markers={[
              { ...tx, color: TX_COLOR, label: 'Verici' },
              ...(rx ? [{ ...rx, color: RX_COLOR, label: 'Alıcı' }] : []),
            ]}
            line={rx ? { a: tx, b: rx, color: los?.clear ? '#3ddc84' : '#ff5252' } : null}
            winPx={
              coverage
                ? coverage.size
                : Math.max(120, ((los?.distanceKm ?? 20) * 1000 * 1.8) / data.meta.moonIllum.pixelM)
            }
            overlay={coverage}
            onPick={onPick}
            caption={`${coverage ? 'yeşil = alıcının ışını görebileceği alan · ' : ''}tıklayınca ${next === 'tx' ? 'verici' : 'alıcı'} taşınır`}
          />
        </section>
      )}

      <section>
        <h3>Sistem ayarları</h3>
        <label>
          Teknoloji
          <select
            value={cfg.tech}
            onChange={(e) => {
              const tech = e.target.value as BeamTech
              setCfg({ ...cfg, tech, ...TECH_DEFAULTS[tech] })
            }}
          >
            <option value="lazer">Lazer (1070 nm)</option>
            <option value="mikrodalga">Mikrodalga (5,8 GHz)</option>
          </select>
        </label>
        <Slider label="Vericiye giren güç" unit="kW" min={1} max={100} step={1} value={cfg.powerKW} onChange={(v) => setCfg({ ...cfg, powerKW: v })} />
        <Slider label="Kule yüksekliği" unit="m" min={2} max={200} step={1} value={cfg.towerM} onChange={(v) => setCfg({ ...cfg, towerM: v })} />
        <Slider label="Alıcı direk yüksekliği" unit="m" min={1} max={30} step={1} value={cfg.receiverM} onChange={(v) => setCfg({ ...cfg, receiverM: v })} />
        <Slider
          label={isLaser ? 'Lazer optiği çapı' : 'Verici anten çapı'}
          unit="m"
          min={isLaser ? 0.05 : 1}
          max={isLaser ? 1 : 60}
          step={isLaser ? 0.05 : 1}
          digits={isLaser ? 2 : 0}
          value={cfg.txApertureM}
          onChange={(v) => setCfg({ ...cfg, txApertureM: v })}
        />
        <Slider
          label={isLaser ? 'Alıcı PV paneli çapı' : 'Rectenna çapı'}
          unit="m"
          min={isLaser ? 0.2 : 2}
          max={isLaser ? 5 : 150}
          step={isLaser ? 0.1 : 1}
          digits={isLaser ? 1 : 0}
          value={cfg.rxSizeM}
          onChange={(v) => setCfg({ ...cfg, rxSizeM: v })}
        />
        {isLaser && (
          <Slider label="Yönlendirme titreşimi" unit="µrad" min={0.5} max={20} step={0.5} digits={1} value={cfg.jitterUrad} onChange={(v) => setCfg({ ...cfg, jitterUrad: v })} />
        )}
        {isMars && (
          <Slider label="Toz optik derinliği τ" unit="" min={0.2} max={5} step={0.1} digits={1} value={cfg.tau} onChange={(v) => setCfg({ ...cfg, tau: v })} />
        )}
      </section>
    </aside>
  )
}

function Slider(props: { label: string; unit: string; min: number; max: number; step: number; value: number; digits?: number; onChange: (v: number) => void }) {
  return (
    <label>
      {props.label}: <b>{fmt(props.value, props.digits ?? 0)} {props.unit}</b>
      <input type="range" min={props.min} max={props.max} step={props.step} value={props.value} onChange={(e) => props.onChange(+e.target.value)} />
    </label>
  )
}

function Profile({ los }: { los: LosResult }) {
  const W = 340
  const H = 150
  const pad = { l: 44, r: 8, t: 8, b: 22 }
  const pts = los.profile
  const maxX = pts[pts.length - 1].distKm || 1
  let minY = Infinity
  let maxY = -Infinity
  for (const p of pts) {
    minY = Math.min(minY, p.terrainM, p.rayM)
    maxY = Math.max(maxY, p.terrainM, p.rayM)
  }
  const span = Math.max(50, maxY - minY)
  minY -= span * 0.08
  maxY += span * 0.12
  const x = (d: number) => pad.l + (d / maxX) * (W - pad.l - pad.r)
  const y = (h: number) => pad.t + (1 - (h - minY) / (maxY - minY)) * (H - pad.t - pad.b)
  const terrain = `M${x(0)},${y(minY)} ` + pts.map((p) => `L${x(p.distKm)},${y(p.terrainM)}`).join(' ') + ` L${x(maxX)},${y(minY)} Z`
  const blockIdx = los.blockedAtKm === null ? pts.length - 1 : pts.findIndex((p) => p.distKm >= (los.blockedAtKm ?? 0))
  const rayOk = pts.slice(0, blockIdx + 1).map((p, i) => `${i ? 'L' : 'M'}${x(p.distKm)},${y(p.rayM)}`).join(' ')
  const rayBad = los.clear ? '' : pts.slice(blockIdx).map((p, i) => `${i ? 'L' : 'M'}${x(p.distKm)},${y(p.rayM)}`).join(' ')
  const ticks = [minY + (maxY - minY) * 0.1, (minY + maxY) / 2, maxY - (maxY - minY) * 0.1]

  return (
    <svg className="profile" viewBox={`0 0 ${W} ${H}`} width="100%">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#1d2238" />
          <text x={pad.l - 4} y={y(t) + 3} textAnchor="end" fontSize="9" fill="#6d7490">
            {fmt(t / 1000, 1)} km
          </text>
        </g>
      ))}
      <path d={terrain} fill="#3a3f55" stroke="#8c93a8" strokeWidth="1" />
      <path d={rayOk} fill="none" stroke={los.clear ? '#3ddc84' : '#ffcc4d'} strokeWidth="2" />
      {rayBad && <path d={rayBad} fill="none" stroke="#ff5252" strokeWidth="2" strokeDasharray="4 3" />}
      {los.blockedAtKm !== null && (
        <circle cx={x(los.blockedAtKm)} cy={y(pts[blockIdx].terrainM)} r="4" fill="#ff5252" />
      )}
      <circle cx={x(0)} cy={y(pts[0].rayM)} r="4" fill={TX_COLOR} />
      <circle cx={x(maxX)} cy={y(pts[pts.length - 1].rayM)} r="4" fill={RX_COLOR} />
      <text x={pad.l} y={H - 6} fontSize="9" fill="#6d7490">0 km</text>
      <text x={W - pad.r} y={H - 6} fontSize="9" fill="#6d7490" textAnchor="end">{fmt(maxX, 1)} km</text>
    </svg>
  )
}
