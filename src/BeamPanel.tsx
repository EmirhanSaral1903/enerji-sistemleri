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
import { marsFineCovers, polarPixel, sampleIllumination, type NasaData } from './data'
import { simulate } from './solar'
import { PolarMap } from './PolarMap'
import { computeViewshed } from './horizon'
import { SAMPLE_ROUTES, suggestTower, type RouteCoverage, type TowerSuggestion } from './route'
import { planRoute, routeProfile, type PlannedRoute } from './pathfind'
import { fmt, fmtLatLon, pct, tt } from './i18n'
import { TraverseBlock } from './TraverseBlock'
import { run } from './workerClient'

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
  /** Mars ayrıntılı harita parçaları yüklendikçe artar (hesapları tazelemek için) */
  tileVer?: number
  route?: Pt[]
  setRoute?: (r: Pt[]) => void
  extraTowers?: Pt[]
  setExtraTowers?: (t: Pt[]) => void
  routeEdit?: boolean
  setRouteEdit?: (v: boolean) => void
  coverage?: RouteCoverage | null
  routePaths?: { pts: Pt[]; color: string }[]
  sunTimeMs?: number | null
  onJumpTime?: (ms: number) => void
}


const fmtKW = (kw: number) => (kw >= 1 ? `${fmt(kw, 2)} kW` : `${fmt(kw * 1000, 0)} W`)

const fmtPt = (p: Pt) => fmtLatLon(p.lat, p.lon)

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

export function BeamPanel(props: Props) {
  const { body, data, tx, rx, next, setNext, cfg, setCfg, onPick, onScenario, onClose, tileVer = 0 } = props
  const isMars = body.id === 'mars'
  const los = useMemo(
    () => (data && tx && rx ? lineOfSight(data, body.id, tx, rx, cfg) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, body.id, tx, rx, cfg, tileVer],
  )
  const budget = useMemo(() => (los ? beamBudget(body.id, los.distanceKm, cfg) : null), [los, body.id, cfg])
  const sunTx = useMemo(() => (tx ? sunFraction(body, data, tx, cfg.tau) : null), [body, data, tx, cfg.tau])
  const sunRx = useMemo(() => (rx ? sunFraction(body, data, rx, cfg.tau) : null), [body, data, rx, cfg.tau])

  const demInfo = useMemo(() => {
    const polarOk =
      body.id === 'moon' && data?.polarDem && tx && rx && Math.abs(tx.lat) >= 85 && Math.abs(rx.lat) >= 85
    if (polarOk) return { fine: true, label: tt('LRO LOLA kutup haritası, 240 m', 'LRO LOLA polar map, 240 m') }
    if (isMars && data && tx && rx && marsFineCovers(data, tx, rx))
      return { fine: false, label: tt('MGS MOLA 16 piksel/derece, piksel ≈ 3,7 km', 'MGS MOLA 16 px/degree, pixel ≈ 3.7 km') }
    const pxKm = (2 * Math.PI * body.radiusKm) / (data?.meta.elev.width ?? 1440)
    return { fine: false, label: `${isMars ? 'MGS MOLA' : 'LRO LOLA'} ${tt('küresel harita, piksel', 'global map, pixel')} ≈ ${fmt(pxKm, 1)} km` }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [body, data, tx, rx, isMars, tileVer])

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
      <button className="close" onClick={onClose} aria-label={tt('Kapat', 'Close')}>×</button>
      <div className="panel-eyebrow">{body.name} · {tt('Kablosuz enerji iletimi', 'Wireless power transmission')}</div>
      <h2>⚡ {tt('Enerji ışınlama', 'Power beaming')}</h2>
      <p className="note">
        {tt(
          'Güneş alan bir noktaya kule kur, enerjiyi lazer ya da mikrodalga ile gölgedeki bir alıcıya gönder. Işının araziye çarpıp çarpmadığı NASA yükseklik verisiyle kontrol edilir.',
          'Build a tower on a sunlit spot and send power by laser or microwave to a receiver in shadow. NASA elevation data checks whether the beam hits the terrain.',
        )}
      </p>

      <div className="seg">
        <button className={next === 'tx' ? 'active tx' : 'tx'} onClick={() => setNext('tx')}>
          <span className="dot" style={{ background: TX_COLOR }} /> {tt('Verici kule', 'Transmitter')} {tx ? '✓' : ''}
        </button>
        <button className={next === 'rx' ? 'active rx' : 'rx'} onClick={() => setNext('rx')}>
          <span className="dot" style={{ background: RX_COLOR }} /> {tt('Alıcı', 'Receiver')} {rx ? '✓' : ''}
        </button>
      </div>
      <div className="muted" style={{ marginTop: 6 }}>
        {next === 'tx'
          ? tt('Gezegende vericinin yerine tıkla', 'Click the planet where the transmitter goes')
          : tt('Gezegende alıcının yerine tıkla', 'Click the planet where the receiver goes')}
        {polar ? tt(' (ya da aşağıdaki kutup haritasına)', ' (or the polar map below)') : ''}.
      </div>

      <section>
        <h3>{tt('Hazır senaryolar', 'Scenarios')}</h3>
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
            <h3>{tt('Sonuç', 'Result')}</h3>
            <div className={los.clear ? 'los ok' : 'los bad'}>
              {los.clear
                ? tt(
                    `✓ Görüş hattı açık. Işın araziden en az ${fmt(los.minClearanceM)} m yukarıdan geçiyor.`,
                    `✓ Clear line of sight. The beam passes at least ${fmt(los.minClearanceM)} m above the terrain.`,
                  )
                : tt(
                    `✗ Işın ${fmt(los.blockedAtKm ?? 0, 1)}. km'de araziye çarpıyor. Kuleyi yükselt ya da yerini değiştir.`,
                    `✗ The beam hits the terrain at ${fmt(los.blockedAtKm ?? 0, 1)} km. Raise the tower or move it.`,
                  )}
            </div>
            <p className="muted" style={{ marginTop: 0 }}>
              {tt('Arazi verisi', 'Terrain data')}:{' '}
              {demInfo.fine ? (
                <b>{demInfo.label}</b>
              ) : (
                <>
                  <b>{demInfo.label}</b>.{' '}
                  {tt(
                    "Bu çözünürlükte birkaç km'lik tepe ve krater kenarları görünmez; sonuç yalnızca büyük ölçekli engelleri ve gezegen eğriliğini yansıtır.",
                    'Hills and crater rims a few km across are invisible at this resolution; the result only reflects large-scale obstacles and planetary curvature.',
                  )}
                </>
              )}
            </p>
            <div className="stats">
              <div className="stat"><span>{fmt(los.distanceKm, 1)} km</span><small>{tt('mesafe', 'distance')}</small></div>
              <div className="stat"><span>{fmtKW(delivered)}</span><small>{tt('alıcıya ulaşan güç', 'delivered power')}</small></div>
              <div className="stat"><span>{pct(budget.total, 1)}</span><small>{tt('toplam verim', 'total efficiency')}</small></div>
              <div className="stat">
                <span>{budget.spotDiameterM < 10 ? `${fmt(budget.spotDiameterM, 2)} m` : `${fmt(budget.spotDiameterM)} m`}</span>
                <small>{isLaser ? tt('ışın lekesi çapı', 'spot diameter') : tt('ana lob çapı', 'main lobe diameter')}</small>
              </div>
            </div>
            <table>
              <tbody>
                <tr><td><span className="dot" style={{ background: TX_COLOR }} /> {tt('Verici', 'Transmitter')}</td><td>{fmtPt(tx)}</td></tr>
                <tr><td>{tt('· rakım + kule', '· elevation + tower')}</td><td>{fmt(los.txElevM)} m + {fmt(cfg.towerM)} m</td></tr>
                {sunTx && (
                  <tr><td>{tt('· güneş görme oranı', '· sun visibility')}</td><td>{pct(sunTx.value)}{sunTx.measured ? ' (LRO)' : ''}</td></tr>
                )}
                <tr><td><span className="dot" style={{ background: RX_COLOR }} /> {tt('Alıcı', 'Receiver')}</td><td>{fmtPt(rx)}</td></tr>
                <tr><td>{tt('· rakım + direk', '· elevation + mast')}</td><td>{fmt(los.rxElevM)} m + {fmt(cfg.receiverM)} m</td></tr>
                {sunRx && (
                  <tr><td>{tt('· güneş görme oranı', '· sun visibility')}</td><td>{pct(sunRx.value)}{sunRx.measured ? ' (LRO)' : ''}</td></tr>
                )}
              </tbody>
            </table>
            {sunTx && los.clear && (
              <p className="muted">
                {tt('Kule depolamasız, yalnızca güneşle çalışırsa yıllık ortalama ulaşan güç', 'If the tower runs on sunlight alone with no storage, the annual mean delivered power is')}{' '}
                <b>{fmtKW(delivered * sunTx.value)}</b>.
                {sunRx && sunRx.value < 0.05 && tt(' Alıcı noktası neredeyse hiç güneş görmüyor; burada ışınlama tek pratik güneş kaynağı.', ' The receiver site sees almost no sun; beaming is the only practical solar source here.')}
              </p>
            )}
          </section>

          <section>
            <h3>{tt('Arazi profili', 'Terrain profile')}</h3>
            <Profile los={los} />
            <p className="muted">
              {tt('Pürüzsüz bir kürede bu kule ve direk yüksekliğiyle en fazla', 'On a smooth sphere this tower and mast can reach at most')}{' '}
              <b>{fmt(los.smoothHorizonKm, 1)} km</b> {tt('uzağa ulaşılabilir (ufuk sınırı).', '(horizon limit).')}
            </p>
          </section>

          <section>
            <h3>{tt('Verim zinciri', 'Efficiency chain')}</h3>
            <table>
              <tbody>
                {budget.stages.map((s) => (
                  <tr key={s.name}>
                    <td>
                      {s.name}
                      {s.note && <div className="sub">{s.note}</div>}
                    </td>
                    <td>{pct(s.eff, 1)}</td>
                  </tr>
                ))}
                <tr className="total"><td>{tt('Toplam', 'Total')}</td><td>{pct(budget.total, 1)}</td></tr>
              </tbody>
            </table>
            {budget.total > 0 && (
              <p className="muted">
                {tt('Alıcıda 1 kW elde etmek için vericiye', 'Delivering 1 kW at the receiver takes')} <b>{fmtKW(1 / budget.total)}</b>{' '}
                {tt('elektrik gerekir.', 'of electricity at the transmitter.')}
              </p>
            )}
          </section>
        </>
      )}

      {txPolar && data && tx && (
        <section>
          <h3>{tt('Kapsama haritası', 'Coverage map')}</h3>
          <label className="check">
            <input type="checkbox" checked={showCoverage} onChange={(e) => setShowCoverage(e.target.checked)} />
            {tt('Kulenin görebildiği alanı göster', 'Show the area the tower can see')}
          </label>
          {showCoverage && (
            <Slider label={tt('Kapsama yarıçapı', 'Coverage radius')} unit="km" min={5} max={60} step={1} value={rangeKm} onChange={setRangeKm} />
          )}
          {coverage && (
            <div className="stats">
              <div className="stat">
                <span>{fmt(coverage.visibleKm2)} km²</span>
                <small>{tt(`${fmt(rangeKm)} km içinde görünür alan`, `visible area within ${fmt(rangeKm)} km`)}</small>
              </div>
              <div className="stat">
                <span>{coverage.psrKm2 > 0 ? pct(coverage.psrVisibleKm2 / coverage.psrKm2) : '—'}</span>
                <small>
                  {tt('kalıcı gölgenin ulaşılabilen kısmı', 'share of permanent shadow reached')} ({fmt(coverage.psrVisibleKm2, 1)} / {fmt(coverage.psrKm2, 1)} km²)
                </small>
              </div>
            </div>
          )}
          <PolarMap
            data={data}
            center={coverage ? tx : mid ?? tx}
            markers={[
              { ...tx, color: TX_COLOR, label: tt('Verici', 'Transmitter') },
              ...(rx ? [{ ...rx, color: RX_COLOR, label: tt('Alıcı', 'Receiver') }] : []),
            ]}
            line={rx ? { a: tx, b: rx, color: los?.clear ? '#3ddc84' : '#ff5252' } : null}
            winPx={
              coverage
                ? coverage.size
                : Math.max(120, ((los?.distanceKm ?? 20) * 1000 * 1.8) / data.meta.moonIllum.pixelM)
            }
            overlay={coverage}
            onPick={onPick}
            caption={`${coverage ? tt('yeşil = alıcının ışını görebileceği alan · ', 'green = where a receiver can see the beam · ') : ''}${
              next === 'tx' ? tt('tıklayınca verici taşınır', 'click to move the transmitter') : tt('tıklayınca alıcı taşınır', 'click to move the receiver')
            }`}
          />
        </section>
      )}

      {body.id === 'moon' && data?.polarDem && props.setRoute && <RouteSection {...props} data={data} />}

      <section>
        <h3>{tt('Sistem ayarları', 'System settings')}</h3>
        <label>
          {tt('Teknoloji', 'Technology')}
          <select
            value={cfg.tech}
            onChange={(e) => {
              const tech = e.target.value as BeamTech
              setCfg({ ...cfg, tech, ...TECH_DEFAULTS[tech] })
            }}
          >
            <option value="lazer">{tt('Lazer (1070 nm)', 'Laser (1070 nm)')}</option>
            <option value="mikrodalga">{tt('Mikrodalga (5,8 GHz)', 'Microwave (5.8 GHz)')}</option>
          </select>
        </label>
        <Slider label={tt('Vericiye giren güç', 'Transmitter input power')} unit="kW" min={1} max={100} step={1} value={cfg.powerKW} onChange={(v) => setCfg({ ...cfg, powerKW: v })} />
        <Slider label={tt('Kule yüksekliği', 'Tower height')} unit="m" min={2} max={200} step={1} value={cfg.towerM} onChange={(v) => setCfg({ ...cfg, towerM: v })} />
        <Slider label={tt('Alıcı direk yüksekliği', 'Receiver mast height')} unit="m" min={1} max={30} step={1} value={cfg.receiverM} onChange={(v) => setCfg({ ...cfg, receiverM: v })} />
        <Slider
          label={isLaser ? tt('Lazer optiği çapı', 'Laser optics diameter') : tt('Verici anten çapı', 'Transmit antenna diameter')}
          unit="m"
          min={isLaser ? 0.05 : 1}
          max={isLaser ? 1 : 60}
          step={isLaser ? 0.05 : 1}
          digits={isLaser ? 2 : 0}
          value={cfg.txApertureM}
          onChange={(v) => setCfg({ ...cfg, txApertureM: v })}
        />
        <Slider
          label={isLaser ? tt('Alıcı PV paneli çapı', 'Receiver PV panel diameter') : tt('Rectenna çapı', 'Rectenna diameter')}
          unit="m"
          min={isLaser ? 0.2 : 2}
          max={isLaser ? 5 : 150}
          step={isLaser ? 0.1 : 1}
          digits={isLaser ? 1 : 0}
          value={cfg.rxSizeM}
          onChange={(v) => setCfg({ ...cfg, rxSizeM: v })}
        />
        {isLaser && (
          <Slider label={tt('Yönlendirme titreşimi', 'Pointing jitter')} unit="µrad" min={0.5} max={20} step={0.5} digits={1} value={cfg.jitterUrad} onChange={(v) => setCfg({ ...cfg, jitterUrad: v })} />
        )}
        {isMars && (
          <Slider label={tt('Toz optik derinliği τ', 'Dust optical depth τ')} unit="" min={0.2} max={5} step={0.1} digits={1} value={cfg.tau} onChange={(v) => setCfg({ ...cfg, tau: v })} />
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

/** Gezgin rotası ve çoklu kule: rota boyunca ışının kesintisiz ulaşıp ulaşmadığı */
function RouteSection({ data, tx, cfg, route = [], setRoute, extraTowers = [], setExtraTowers, routeEdit, setRouteEdit, coverage, routePaths = [], onScenario, sunTimeMs, onJumpTime }: Props & { data: NasaData }) {
  const [suggestion, setSuggestion] = useState<TowerSuggestion | null | 'none'>(null)
  const [busy, setBusy] = useState(false)
  const towers = tx ? [tx, ...extraTowers] : extraTowers
  // Eğime duyarlı planlama: önceki rota geri almak ve karşılaştırmak için saklanır
  const [maxSlope, setMaxSlope] = useState(15)
  const [planBusy, setPlanBusy] = useState(false)
  const [plan, setPlan] = useState<{ prev: Pt[]; prevCov: number | null; prevMax: number; prevKm: number; result: PlannedRoute; pts: Pt[] } | 'fail' | null>(null)
  const profile = useMemo(() => (route.length > 1 ? routeProfile(data, route) : null), [data, route])
  const planNow = plan && plan !== 'fail' && plan.pts === route ? plan : null
  const runPlan = () => {
    if (!profile) return
    setPlanBusy(true)
    const opts = { maxSlopeDeg: maxSlope, towers, cfg }
    const prev = route
    const prevCov = coverage?.coveredFrac ?? null
    run('planRoute', { waypoints: route, opts }, () => planRoute(data, route, opts)).then((res) => {
      setPlanBusy(false)
      if (!res || res.pts.length < 2) return setPlan('fail')
      setPlan({ prev, prevCov, prevMax: profile.maxSlopeDeg, prevKm: profile.lengthKm, result: res, pts: res.pts })
      setRoute?.(res.pts)
      setSuggestion(null)
    })
  }
  const all = [...towers, ...route]
  const mid = all.length ? all.reduce((a, p) => slerp(a, p, 0.5)) : null
  const center = route.length ? slerp(route[0], route[route.length - 1], 0.5) : (tx ?? mid)
  let spanPx = 120
  if (center) {
    const pc = polarPixel(data, center.lat, center.lon)
    for (const p of all) {
      const q = polarPixel(data, p.lat, p.lon)
      if (pc && q && q.pole === pc.pole) spanPx = Math.max(spanPx, 2.4 * Math.max(Math.abs(q.line - pc.line), Math.abs(q.samp - pc.samp)) + 40)
    }
  }
  const sug = suggestion && suggestion !== 'none' ? suggestion : null

  const runSuggest = () => {
    setBusy(true)
    run('suggestTower', { towers, route, cfg }, () => suggestTower(data, towers, route, cfg)).then((s) => {
      setSuggestion(s ?? 'none')
      setBusy(false)
    })
  }

  return (
    <section>
      <h3>{tt('Gezgin rotası ve çoklu kule', 'Rover route and multiple towers')}</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        {tt(
          'Gerçek görevde alıcı, krater tabanında buz arayan bir gezgindir. Rota boyunca ~100 m aralıkla her noktada kulelerden en az birinin ışını görüp görmediği hesaplanır.',
          'In a real mission the receiver is a rover hunting for ice on the crater floor. Every ~100 m along the route the tool checks whether at least one tower can see it.',
        )}
      </p>
      <div className="seg" style={{ marginTop: 0 }}>
        <button className={routeEdit ? 'active rx' : ''} onClick={() => setRouteEdit?.(!routeEdit)}>
          ✏ {routeEdit ? tt('Çizimi bitir', 'Finish drawing') : tt('Rota çiz', 'Draw route')}
        </button>
        <button
          onClick={() => {
            const r = SAMPLE_ROUTES[0]
            setRoute?.(r.pts)
            setSuggestion(null)
            if (!tx) onScenario(BEAM_SCENARIOS.moon[0])
          }}
        >
          {tt('Örnek', 'Example')}: {tt(...SAMPLE_ROUTES[0].name)}
        </button>
        <button
          onClick={() => {
            setRoute?.([])
            setExtraTowers?.([])
            setSuggestion(null)
          }}
          disabled={!route.length && !extraTowers.length}
        >
          {tt('Temizle', 'Clear')}
        </button>
      </div>
      {routeEdit && (
        <div className="muted" style={{ marginTop: 6 }}>
          {tt('Gezegene ya da aşağıdaki haritaya tıklayarak ara nokta ekle', 'Click the planet or the map below to add waypoints')} ({route.length})
          {route.length > 0 && (
            <button className="link" onClick={() => setRoute?.(route.slice(0, -1))}>
              {tt('son noktayı sil', 'undo last point')}
            </button>
          )}
        </div>
      )}

      {coverage && (
        <div className="stats" style={{ marginTop: 10 }}>
          <div className="stat">
            <span>{pct(coverage.coveredFrac)}</span>
            <small>{tt('rotanın ışın alan kısmı', 'share of route reached')}</small>
          </div>
          <div className="stat">
            <span>{fmt(coverage.longestGapKm, 1)} km</span>
            <small>{tt('en uzun kör parça', 'longest blind stretch')} / {fmt(coverage.lengthKm, 1)} km</small>
          </div>
          {profile && (
            <div className="stat">
              <span className={profile.maxSlopeDeg > 20 ? 'loss' : undefined}>{fmt(profile.maxSlopeDeg, 1)}°</span>
              <small>{tt('en dik eğim', 'steepest slope')} · {tt('tırmanış', 'climb')} {fmt(profile.climbM)} m</small>
            </div>
          )}
        </div>
      )}
      {route.length > 1 && !routeEdit && (
        <div className="plan-row">
          <label>
            {tt('En büyük eğim', 'Max slope')}
            <select value={maxSlope} onChange={(e) => setMaxSlope(+e.target.value)}>
              {[10, 15, 20, 25].map((v) => (
                <option key={v} value={v}>{v}°{v === 15 ? ' (VIPER)' : ''}</option>
              ))}
            </select>
          </label>
          <button className="primary" onClick={runPlan} disabled={planBusy}>
            {planBusy ? tt('Planlanıyor…', 'Planning…') : `⛰ ${tt('Eğime ve ışına göre planla', 'Plan by slope and beam')}`}
          </button>
        </div>
      )}
      {plan === 'fail' && <div className="los bad">{tt('Bu noktalar arasında rota bulunamadı.', 'No route found between these points.')}</div>}
      {planNow && (
        <div className={planNow.result.failedLeg === null ? 'los ok' : 'los bad'}>
          {planNow.result.failedLeg === null
            ? tt(`✓ Rota ${maxSlope}°’den dik yerlerden kaçınacak şekilde yeniden çizildi.`, `✓ Route redrawn to avoid slopes steeper than ${maxSlope}°.`)
            : tt(
                `✗ ${planNow.result.failedLeg + 1}. bacakta ${maxSlope}° sınırıyla geçiş yok; o bacak düz bırakıldı. Sınırı artır ya da ara nokta ekle.`,
                `✗ Leg ${planNow.result.failedLeg + 1} cannot be crossed within ${maxSlope}°; it was left straight. Raise the limit or add a waypoint.`,
              )}{' '}
          {tt('Uzunluk', 'Length')} {fmt(planNow.prevKm, 1)} → <b>{fmt(planNow.result.profile.lengthKm, 1)} km</b>, {tt('en dik', 'steepest')} {fmt(planNow.prevMax, 1)}° →{' '}
          <b>{fmt(planNow.result.profile.maxSlopeDeg, 1)}°</b>
          {planNow.prevCov !== null && coverage && (
            <>
              , {tt('kapsama', 'coverage')} {pct(planNow.prevCov)} → <b>{pct(coverage.coveredFrac)}</b>
            </>
          )}
          .{' '}
          <button
            className="link"
            onClick={() => {
              setRoute?.(planNow.prev)
              setPlan(null)
            }}
          >
            {tt('Geri al', 'Undo')}
          </button>
        </div>
      )}
      {route.length > 1 && !tx && <p className="muted">{tt('Kapsama için önce bir verici kule yerleştir.', 'Place a transmitter tower first.')}</p>}

      {towers.length > 0 && route.length > 1 && (
        <table>
          <tbody>
            {towers.map((t, i) => (
              <tr key={`${t.lat},${t.lon}`}>
                <td>
                  <span className="dot" style={{ background: i === 0 ? TX_COLOR : EXTRA_COLOR }} /> {tt('Kule', 'Tower')} {i + 1}
                  {i === 0 && <span className="sub"> {tt('verici', 'transmitter')}</span>}
                  {coverage && <div className="sub">{tt('rota örneklerinin', 'reaches')} {pct(coverage.samples.filter((s) => s.by === i).length / Math.max(1, coverage.samples.length))}{tt("'ine ilk ulaşan", ' of route samples first')}</div>}
                </td>
                <td>
                  {fmtLatLon(t.lat, t.lon)}
                  {i > 0 && (
                    <button className="link" onClick={() => setExtraTowers?.(extraTowers.filter((_, k) => k !== i - 1))}>
                      ✕
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {coverage && coverage.coveredFrac < 0.999 && (
        <button className="primary" style={{ marginTop: 10 }} onClick={runSuggest} disabled={busy}>
          {busy ? tt('Aranıyor…', 'Searching…') : tt('En iyi ek kuleyi öner', 'Suggest the best extra tower')}
        </button>
      )}
      {suggestion === 'none' && (
        <div className="los bad" style={{ marginTop: 10 }}>
          {tt('40 km içinde kör parçaları gören, güneş alan bir yer bulunamadı.', 'No sunlit spot within 40 km sees the blind stretches.')}
        </div>
      )}
      {sug && (
        <div className="los ok" style={{ marginTop: 10 }}>
          {tt('Öneri', 'Suggestion')}: {fmtLatLon(sug.pt.lat, sug.pt.lon)} · {tt('güneş', 'sun')} {pct(sug.sunFraction)} (LRO)
          <br />
          {tt('Kapsama', 'Coverage')} {pct(coverage?.coveredFrac ?? 0)} → <b>{pct(sug.coverage.coveredFrac)}</b>
          <div style={{ marginTop: 6 }}>
            <button
              className="link"
              style={{ marginLeft: 0 }}
              onClick={() => {
                setExtraTowers?.([...extraTowers, sug.pt])
                setSuggestion(null)
              }}
            >
              {tt('Bu kuleyi ekle', 'Add this tower')}
            </button>
          </div>
        </div>
      )}

      {center && (route.length > 0 || routeEdit) && (
        <PolarMap
          data={data}
          center={center}
          winPx={Math.min(1260, spanPx)}
          markers={[
            ...towers.map((t, i) => ({ ...t, color: i === 0 ? TX_COLOR : EXTRA_COLOR, label: `K${i + 1}` })),
            ...(sug ? [{ ...sug.pt, color: '#ffffff', label: tt('öneri', 'suggested') }] : []),
            ...(routeEdit ? route.map((p, i) => ({ ...p, color: '#9aa6d6', label: String(i + 1) })) : []),
          ]}
          paths={routePaths.map((p) => ({ ...p, width: 4 }))}
          onPick={(lat, lon) => routeEdit && setRoute?.([...route, { lat, lon }])}
          caption={tt('yeşil = ışın ulaşıyor, kırmızı = kör parça', 'green = beam reaches, red = blind')}
        />
      )}
      {coverage && tx && route.length > 1 && !routeEdit && (
        <TraverseBlock data={data} towers={towers} route={route} cfg={cfg} sunTimeMs={sunTimeMs} onJumpTime={onJumpTime} />
      )}
    </section>
  )
}

const EXTRA_COLOR = '#ff9f43'
