import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { SheetHandle, type SheetStop } from './MobileSheet'
import { CameraControls, Stars } from '@react-three/drei'
import { BODIES, type BodyId, type Preset } from './bodies'
import { Planet } from './Planet'
import { AnalysisPanel } from './Panel'
import { PANEL_LABELS, type SimOptions } from './solar'
import { colorScale, elevationTexture } from './textures'
import { ensureMarsTiles, loadNasaData, loadPolarData, sampleElevation, type NasaData } from './data'
import { buildHeatMap } from './heatmap'
import { buildIceLayer } from './iceLayer'
import { swimColor } from './MarsIceMap'
import { iceColor } from './PolarMap'
import { angularDistance, BEAM_SCENARIOS, DEFAULT_BEAM, lineOfSight, slerp, TECH_DEFAULTS, type BeamConfig, type BeamScenario, type Pt } from './beam'
import { BeamPanel } from './BeamPanel'
import { getLang, setLang, tt } from './i18n'
import { subsolarPoint } from './ephemeris'
import { TimeBar } from './SunTime'
import { DEFAULT_COST } from './cost'
import { routeCoverage, SAMPLE_ROUTES, type RouteCoverage } from './route'
import { Tour, TourOffer, type TourStep } from './Tour'
import { startWorker } from './workerClient'
import { DEFAULT_SITE_QUERY, SITE_COLORS, SitePanel } from './SitePanel'
import { ARTEMIS_COLOR, ArtemisPanel } from './ArtemisPanel'
import { ARTEMIS_REGIONS } from './artemis'
import { MARS_SITE_COLOR, MarsSitesPanel } from './MarsSitesPanel'
import { MARS_SITES } from './marsIce'
import { ComparePanel, MAX_COMPARE } from './ComparePanel'
import type { CompareRow } from './compare'
import type { SiteQuery, SiteResult } from './siteFinder'

interface Pick {
  lat: number
  lon: number
  name?: string
  note?: string
}

const DEFAULT_OPTS: Record<BodyId, SimOptions> = {
  moon: { panel: 'yatay', heightM: 0, tau: 0, efficiency: 0.3 },
  mars: { panel: 'yatay', heightM: 0, tau: 0.5, efficiency: 0.3, dust: 'iklim' },
}

/** Gezegen etiketlerini her karede ekran koordinatına taşır (drei Html yerine) */
function LabelTracker({ refs }: { refs: Record<BodyId, React.RefObject<HTMLDivElement | null>> }) {
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, size }) => {
    for (const id of Object.keys(refs) as BodyId[]) {
      const el = refs[id].current
      if (!el) continue
      const b = BODIES[id]
      v.set(b.position[0], b.position[1] - b.sceneRadius - 0.3, b.position[2]).project(camera)
      el.style.transform = `translate(-50%, -50%) translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px)`
    }
  })
  return null
}

/** Paylaşılabilir bağlantı: görünüm durumu adres satırında tutulur */
interface UrlState {
  route?: Pt[]
  towers?: Pt[]
  t?: number
  body?: BodyId
  mode?: 'beam' | 'site' | 'artemis' | 'landing'
  pick?: Pt
  tx?: Pt
  rx?: Pt
  h?: number
  panel?: SimOptions['panel']
  tech?: BeamConfig['tech']
  tower?: number
}

function parsePt(v: string | null): Pt | undefined {
  if (!v) return undefined
  const [a, b] = v.split(',').map(Number)
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 ? { lat: a, lon: b } : undefined
}

function readUrl(): UrlState {
  const q = new URLSearchParams(window.location.search)
  const body = q.get('b')
  const num = (k: string) => (q.get(k) !== null && Number.isFinite(+q.get(k)!) ? +q.get(k)! : undefined)
  const panel = q.get('panel')
  const tech = q.get('tech')
  const mode = q.get('mode')
  const t = q.get('t') ? Date.parse(q.get('t')!) : NaN
  const ptList = (v: string | null) => (v ? v.split(';').map(parsePt).filter((p): p is Pt => !!p) : undefined)
  return {
    route: ptList(q.get('r')),
    towers: ptList(q.get('tw')),
    t: Number.isFinite(t) ? t : undefined,
    body: body === 'moon' || body === 'mars' ? body : undefined,
    mode: mode === 'beam' || mode === 'site' || mode === 'artemis' || mode === 'landing' ? mode : undefined,
    pick: parsePt(q.get('p')),
    tx: parsePt(q.get('tx')),
    rx: parsePt(q.get('rx')),
    h: num('h'),
    panel: panel === 'yatay' || panel === 'dikey' || panel === 'takip' ? panel : undefined,
    tech: tech === 'lazer' || tech === 'mikrodalga' ? tech : undefined,
    tower: num('tower'),
  }
}

const ptStr = (p: Pt) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`

/**
 * Mobilde panel ekranın alt yarısını kaplar: görüntü yukarı kaydırılır ki odaklanan nokta görünür kalsın.
 * Projeksiyon üzerinden yapıldığı için tıklama (ışın izleme) doğru kalır.
 */
function ViewShift({ stop }: { stop: SheetStop | null }) {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    // Tam açık panelde küre zaten görünmez; yarım konumdaki kaydırma korunur
    const shift = stop && size.width <= 760 ? Math.round(stop === 'peek' ? 40 : size.height * 0.24) : 0
    if (shift) cam.setViewOffset(size.width, size.height, 0, shift, size.width, size.height)
    else cam.clearViewOffset()
    cam.updateProjectionMatrix()
  }, [camera, size, stop])
  return null
}

/** Dar ekranda gezegen yanlardan taşmasın: kamera uzaklığı en-boy oranına göre artar (yakın planlar hariç) */
const fitDist = (factor: number) => {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight)
  return factor >= 3 ? Math.max(factor, 2.75 / aspect) : factor
}
/** İpucu metinleri: dokunmatik ekranda tekerlek yok */
const TOUCH = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches

/** Genel görünüm: dar (dikey) ekranda iki gezegen de sığsın diye kamera geri çekilir */
const homeView = (): [number, number, number, number, number, number] => {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight)
  // Yatay görüş açısına iki gezegen (x = ±4,05) sığmalı: z = 4,4 / (tan(22,5°) · en-boy)
  return [0, 1.2, Math.max(9, 10.6 / aspect), 0, 0, 0]
}

export default function App() {
  const controls = useRef<CameraControls>(null)
  const [focus, setFocus] = useState<BodyId | null>(null)
  const [picks, setPicks] = useState<Record<BodyId, Pick | null>>({ moon: null, mars: null })
  const [opts, setOptsState] = useState(DEFAULT_OPTS)
  const [showHeat, setShowHeat] = useState(false)
  const [showIce, setShowIce] = useState(false)
  const [iceDepth, setIceDepth] = useState<'0_1' | '1_5'>('1_5')
  const [rotTarget, setRotTarget] = useState<number | null>(null)
  const moonLabel = useRef<HTMLDivElement>(null)
  const marsLabel = useRef<HTMLDivElement>(null)

  const [beamMode, setBeamMode] = useState(false)
  const [beamPts, setBeamPts] = useState<Record<BodyId, { tx: Pt | null; rx: Pt | null }>>({
    moon: { tx: null, rx: null },
    mars: { tx: null, rx: null },
  })
  const [beamNext, setBeamNext] = useState<'tx' | 'rx'>('tx')
  const [beamCfg, setBeamCfg] = useState<BeamConfig>(DEFAULT_BEAM)
  // Gezgin rotası ve ek kuleler (Ay kutupları)
  const [route, setRoute] = useState<Pt[]>([])
  const [extraTowers, setExtraTowers] = useState<Pt[]>([])
  const [routeEdit, setRouteEdit] = useState(false)
  // Gerçek zamanlı güneş
  const [sunMode, setSunMode] = useState(false)
  const [timeMs, setTimeMs] = useState(() => Date.now())
  const [playing, setPlaying] = useState(false)
  const [speedH, setSpeedH] = useState(6)
  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const dt = Math.min(0.1, (t - last) / 1000)
      last = t
      setTimeMs((v) => v + dt * speedH * 3600000)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, speedH])
  const sunPoint = useMemo(() => (sunMode && focus ? subsolarPoint(focus, timeMs) : null), [sunMode, focus, timeMs])

  /** Grafiklerden güneş zamanına atla */
  const jumpTime = (ms: number) => {
    setSunMode(true)
    setPlaying(false)
    setTimeMs(ms)
  }

  const [costPerKg, setCostPerKg] = useState<Record<BodyId, number>>(DEFAULT_COST)

  const [siteMode, setSiteMode] = useState(false)
  const [artemisMode, setArtemisMode] = useState(false)
  // Karşılaştırma listesi tarayıcıda saklanır
  const [compareOpen, setCompareOpen] = useState(false)
  const [compareRows, setCompareRowsState] = useState<CompareRow[]>(() => {
    try {
      const v = JSON.parse(window.localStorage.getItem('compare') ?? '[]')
      return Array.isArray(v) ? v : []
    } catch {
      return []
    }
  })
  const setCompareRows = (rows: CompareRow[]) => {
    setCompareRowsState(rows)
    try {
      window.localStorage.setItem('compare', JSON.stringify(rows))
    } catch {
      /* depolama kapalı olabilir */
    }
  }
  const addCompare = (row: CompareRow) => {
    const rest = compareRows.filter((r) => r.id !== row.id)
    setCompareRows([...rest, row].slice(-MAX_COMPARE))
  }
  const [siteQuery, setSiteQuery] = useState<SiteQuery>(DEFAULT_SITE_QUERY)
  const [siteResults, setSiteResults] = useState<SiteResult[]>([])
  const [data, setData] = useState<NasaData | null>(null)
  const [dataError, setDataError] = useState(false)

  // Açılışta adres satırındaki durumu uygula
  useEffect(() => {
    const u = readUrl()
    if (u.t !== undefined) {
      setSunMode(true)
      setTimeMs(u.t)
    }
    if (!u.body) return
    // Kamera kontrolü tuval kurulunca hazır olur; o zamana kadar bekle
    const later = (fn: () => void) => {
      const t = () => (controls.current ? setTimeout(fn, 100) : setTimeout(t, 100))
      t()
    }
    const id = u.body
    setFocus(id)
    if (u.mode === 'beam') {
      setBeamMode(true)
      setBeamPts((s) => ({ ...s, [id]: { tx: u.tx ?? null, rx: u.rx ?? null } }))
      if (u.route) setRoute(u.route)
      if (u.towers) setExtraTowers(u.towers)
      setBeamCfg((c) => ({
        ...c,
        ...(u.tech ? { tech: u.tech, ...TECH_DEFAULTS[u.tech] } : {}),
        ...(u.tower !== undefined ? { towerM: u.tower } : {}),
      }))
      if (u.tx && u.rx) {
        const mid = slerp(u.tx, u.rx, 0.5)
        later(() => flyTo(id, mid.lat, mid.lon, 1 + Math.max(0.03, angularDistance(u.tx!, u.rx!) * 3)))
      }
    } else if (u.mode === 'site' && id === 'moon') {
      setSiteMode(true)
      later(() => flyTo('moon', -89.5, 0, 1.6))
    } else if (u.mode === 'artemis' && id === 'moon') {
      setArtemisMode(true)
      later(() => flyTo('moon', -87, 0, 1.6))
    } else if (u.mode === 'landing' && id === 'mars') {
      setArtemisMode(true)
      later(() => flyTo('mars', 35, 120, 3.4))
    } else if (u.pick) {
      const p = u.pick
      setPicks((s) => ({ ...s, [id]: { lat: p.lat, lon: p.lon } }))
      setOptsState((s) => ({ ...s, [id]: { ...s[id], ...(u.h !== undefined ? { heightM: u.h } : {}), ...(u.panel ? { panel: u.panel } : {}) } }))
      later(() => flyTo(id, p.lat, p.lon, Math.abs(p.lat) > 80 ? 1.25 : 3))
    } else {
      later(() => flyTo(id, 15, 0, 3.4))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Durumu adres satırına yaz (geçmişe yeni kayıt eklemeden)
  useEffect(() => {
    const q = new URLSearchParams()
    const lang = new URLSearchParams(window.location.search).get('lang')
    if (lang) q.set('lang', lang)
    if (sunMode && !playing) q.set('t', new Date(Math.round(timeMs / 60000) * 60000).toISOString().slice(0, 16) + 'Z')
    if (focus) {
      q.set('b', focus)
      if (beamMode) {
        q.set('mode', 'beam')
        const { tx, rx } = beamPts[focus]
        if (tx) q.set('tx', ptStr(tx))
        if (rx) q.set('rx', ptStr(rx))
        q.set('tech', beamCfg.tech)
        q.set('tower', String(beamCfg.towerM))
        if (focus === 'moon' && route.length) q.set('r', route.map(ptStr).join(';'))
        if (focus === 'moon' && extraTowers.length) q.set('tw', extraTowers.map(ptStr).join(';'))
      } else if (siteMode) {
        q.set('mode', 'site')
      } else if (artemisMode) {
        q.set('mode', focus === 'moon' ? 'artemis' : 'landing')
      } else if (picks[focus]) {
        q.set('p', ptStr(picks[focus]!))
        q.set('h', String(opts[focus].heightM))
        q.set('panel', opts[focus].panel)
      }
    }
    const str = q.toString().replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/%3B/g, ';')
    const url = `${window.location.pathname}${str ? `?${str}` : ''}`
    if (url !== window.location.pathname + window.location.search) window.history.replaceState(null, '', url)
  }, [focus, beamMode, siteMode, artemisMode, beamPts, beamCfg.tech, beamCfg.towerM, picks, opts, sunMode, playing, timeMs, route, extraTowers])

  const [copied, setCopied] = useState(false)
  const copyLink = () => {
    navigator.clipboard?.writeText(window.location.href).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  useEffect(() => {
    loadNasaData().then(
      (d) => {
        // Küre ve analiz temel veriyle hemen açılır; kutup haritaları arkadan gelir
        setData(d)
        loadPolarData(d).then(
          (full) => {
            setData(full)
            startWorker(full)
          },
          () => startWorker(d),
        )
      },
      (e) => {
        console.warn('NASA verisi yüklenemedi, tahmini modele dönülüyor:', e)
        setDataError(true)
      },
    )
  }, [])

  const setOpts = (id: BodyId, o: SimOptions) => setOptsState((s) => ({ ...s, [id]: o }))

  const bumps = useMemo(() => {
    if (!data) return null
    const { width, height } = data.meta.elev
    return { moon: elevationTexture(data.elev.moon, width, height), mars: elevationTexture(data.elev.mars, width, height) }
    // Kutup verisi gelince data nesnesi değişir ama küresel yükseklik aynıdır
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.elev])

  // Isı haritası: panel tipi ve τ'ya göre; rakım ve kutup aydınlanması veriden gelir
  const iceTex = useMemo(() => (showIce && focus && data ? buildIceLayer(focus, data, iceDepth) : null), [showIce, focus, data, iceDepth])
  const iceAvailable = !!data && (focus === 'moon' ? !!data.diviner : focus === 'mars' ? !!data.marsIce : false)
  const heatPanel = focus ? opts[focus].panel : 'yatay'
  const heatTau = focus ? (opts[focus].dust === 'sabit' ? opts[focus].tau : -1) : 0
  const heat = useMemo(() => {
    if (!showHeat || !focus || !data) return null
    return buildHeatMap(focus, { ...opts[focus], panel: heatPanel }, data)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showHeat, focus, heatPanel, heatTau, data])

  /** Seçilen noktayı kaydeder; Mars'ta rakımı MOLA'dan alır */
  const applyPick = (id: BodyId, p: Pick, fallbackHeight?: number) => {
    setPicks((s) => ({ ...s, [id]: p }))
    if (id === 'mars') {
      const h = data ? Math.round(sampleElevation(data, 'mars', p.lat, p.lon)) : fallbackHeight
      if (h !== undefined) setOptsState((s) => ({ ...s, mars: { ...s.mars, heightM: h } }))
    } else {
      // Kutupta güneş ufkun hemen üstünde döner: yatay panel neredeyse hiç üretmez, dikey panele geç
      setOptsState((s) => ({
        ...s,
        moon: {
          ...s.moon,
          heightM: fallbackHeight ?? s.moon.heightM,
          panel: Math.abs(p.lat) >= 80 && s.moon.panel === 'yatay' ? 'dikey' : s.moon.panel,
        },
      }))
    }
  }

  useEffect(() => {
    const c = controls.current
    if (!c) return
    if (!focus) {
      c.setLookAt(...homeView(), true)
      return
    }
    const b = BODIES[focus]
    const [x, y, z] = b.position
    c.setLookAt(x, y + b.sceneRadius * 0.4, z + b.sceneRadius * fitDist(3.4), x, y, z, true)
  }, [focus])

  /** Gezegeni noktayı kameraya çevirecek şekilde döndürür ve kamerayı o noktaya uçurur */
  const flyTo = (id: BodyId, lat: number, lon: number, distFactor = 3) => {
    const b = BODIES[id]
    const phi = ((lon + 180) / 360) * 2 * Math.PI
    setRotTarget(-Math.atan2(-Math.cos(phi), Math.sin(phi)))
    const la = (lat * Math.PI) / 180
    const dist = b.sceneRadius * fitDist(distFactor)
    const [x, y, z] = b.position
    controls.current?.setLookAt(x, y + Math.sin(la) * dist, z + Math.cos(la) * dist, x, y, z, true)
  }

  const goToPreset = (id: BodyId, p: Preset) => {
    applyPick(id, { lat: p.lat, lon: p.lon, name: p.name, note: p.note }, p.heightM)
    flyTo(id, p.lat, p.lon)
  }

  const setBeamPoint = (id: BodyId, which: 'tx' | 'rx', p: Pt) => {
    setBeamPts((s) => ({ ...s, [id]: { ...s[id], [which]: p } }))
    setBeamNext(which === 'tx' ? 'rx' : 'tx')
  }

  const runScenario = (id: BodyId, sc: BeamScenario) => {
    setBeamPts((s) => ({ ...s, [id]: { tx: sc.tx, rx: sc.rx } }))
    if (sc.cfg) setBeamCfg((c) => ({ ...c, ...sc.cfg }))
    setBeamNext('rx')
    const mid = slerp(sc.tx, sc.rx, 0.5)
    const ang = angularDistance(sc.tx, sc.rx)
    flyTo(id, mid.lat, mid.lon, 1 + Math.max(0.03, ang * 3))
  }

  /** Su üretim istasyonunu ışınlama modunda aç: kule, fabrika ve taşıma rotasıyla */
  const stationBeam = (tx: Pt, rx: Pt, r: Pt[]) => {
    setBeamMode(true)
    setSiteMode(false)
    setBeamCfg((c) => ({ ...c, towerM: 50 }))
    runScenario('moon', { name: '', note: '', tx, rx })
    setRoute(r)
    setExtraTowers([])
  }

  /** Bulunan yere uç ve noktayı analiz panelinde aç (kule yüksekliğiyle) */
  const showSite = (r: SiteResult, rank: number) => {
    setSiteMode(false)
    setBeamMode(false)
    setPicks((s) => ({ ...s, moon: { lat: r.lat, lon: r.lon, name: tt(`En iyi yer #${rank}`, `Best site #${rank}`), note: tt(`${siteQuery.towerM} m kuleyle arama sonucu.`, `Search result for a ${siteQuery.towerM} m tower.`) } }))
    setOptsState((s) => ({ ...s, moon: { ...s.moon, heightM: siteQuery.towerM, panel: 'dikey' } }))
    flyTo('moon', r.lat, r.lon, 1.25)
  }

  /** Artemis bölgesini analiz panelinde aç (kutup için dikey panel, 10 m direk) */
  const artemisAnalyze = (p: Pt, name: string, note: string) => {
    setArtemisMode(false)
    setPicks((s) => ({ ...s, moon: { lat: p.lat, lon: p.lon, name, note } }))
    setOptsState((s) => ({ ...s, moon: { ...s.moon, heightM: 10, panel: 'dikey' } }))
    flyTo('moon', p.lat, p.lon, 1.25)
  }
  /** Mars iniş adayını analiz panelinde aç (panel rakımı MOLA'dan) */
  const marsSiteAnalyze = (p: Pt, name: string, note: string, elevationM: number) => {
    setArtemisMode(false)
    setPicks((s) => ({ ...s, mars: { lat: p.lat, lon: p.lon, name, note } }))
    setOptsState((s) => ({ ...s, mars: { ...s.mars, heightM: Math.round(elevationM) } }))
    flyTo('mars', p.lat, p.lon, 3)
  }
  const artemisBeam = (tx: Pt, rx: Pt) => {
    setArtemisMode(false)
    setSiteMode(false)
    setBeamMode(true)
    setBeamCfg((c) => ({ ...c, towerM: 50 }))
    runScenario('moon', { name: '', note: '', tx, rx })
  }

  // Tanıtım turu
  const [tourStep, setTourStep] = useState<number | null>(null)
  const [tourOffer, setTourOffer] = useState(() => {
    try {
      return !window.location.search.replace(/^\?lang=\w+$/, '') && !window.localStorage.getItem('tourSeen')
    } catch {
      return false
    }
  })
  const markTourSeen = () => {
    setTourOffer(false)
    try {
      window.localStorage.setItem('tourSeen', '1')
    } catch {
      /* yok say */
    }
  }
  const closeModes = () => {
    setBeamMode(false)
    setSiteMode(false)
    setArtemisMode(false)
    setCompareOpen(false)
    setRouteEdit(false)
    setPlaying(false)
  }
  const scrollPanelTo = (match: RegExp) =>
    setTimeout(() => {
      const h = [...document.querySelectorAll('.panel h3')].find((e) => match.test(e.textContent ?? ''))
      h?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 900)
  const ridge = BODIES.moon.presets[0]
  const opportunity = BODIES.mars.presets.find((p) => p.lat === -2.28) ?? BODIES.mars.presets[0]
  const tourSteps: TourStep[] = [
    {
      title: tt('Ay ve Mars', 'The Moon and Mars'),
      text: tt(
        'Bu atlas, Ay ve Mars’ta güneş santrali kurmak için en iyi yerleri gerçek NASA verisiyle gösterir. İki gökcismi gerçek oranlarına yakın ölçekte; birine tıklayınca yakınlaşırsın.',
        'This atlas shows the best places for solar power on the Moon and Mars using real NASA data. Both bodies are close to true scale; click one to zoom in.',
      ),
      run: () => {
        closeModes()
        setSunMode(false)
        setFocus(null)
      },
    },
    {
      title: tt('Ay’ın güney kutbu', 'The lunar south pole'),
      text: tt(
        'Connecting ridge, LRO ölçümlerine göre güney kutbunun en aydınlık yeri: zamanın ~%90’ında güneş görür. Panel, LOLA arazisinden hesaplanan gerçek ufku, sıcaklığı, kütleyi ve maliyeti gösterir.',
        'Connecting ridge is the best-lit spot at the south pole according to LRO: the Sun is up ~90% of the time. The panel shows the real horizon from LOLA terrain, temperature, mass and cost.',
      ),
      run: () => {
        closeModes()
        setSunMode(false)
        setFocus('moon')
        applyPick('moon', { lat: ridge.lat, lon: ridge.lon, name: ridge.name, note: ridge.note }, 10)
        setOptsState((s) => ({ ...s, moon: { ...s.moon, heightM: 10, panel: 'dikey' } }))
        setTimeout(() => flyTo('moon', ridge.lat, ridge.lon, 1.25), 300)
      },
    },
    {
      title: tt('Güneşi oynat', 'Play the Sun'),
      text: tt(
        'Güneş zamanı açıkken Ay gerçek tarihteki gibi aydınlanır. Kutupta güneş ufkun hemen üstünde döner; ufuk grafiğindeki sarı nokta arazinin arkasına geçince sırt gölgede kalır. Mavi iz Dünya’dır: arazinin arkasına geçince iletişim kesilir.',
        'With sun time on, the Moon is lit as on the real date. At the pole the Sun circles just above the horizon; when the yellow dot on the horizon chart slips behind terrain, the ridge is in shadow. The blue track is Earth: behind terrain, the link is lost.',
      ),
      run: () => {
        closeModes()
        setSunMode(true)
        setTimeMs(Date.parse('2026-12-11T12:00:00Z'))
        setSpeedH(24)
        setPlaying(true)
        scrollPanelTo(/Ufuk profili|Horizon profile/i)
      },
    },
    {
      title: tt('Gerçek takvimle görev', 'A mission on the real calendar'),
      text: tt(
        'Yıllık ortalamayla boyutlanan sistem, gerçek tarihlerde arka arkaya gelen karanlıklarda yetmeyebilir. Görev takvimi bataryayı saat saat izler; “Kesintisiz en hafif sistemi bul” düzeltmeyi önerir.',
        'A system sized on annual averages can fall short when dark spells come back to back. The mission timeline tracks the battery hour by hour; “Find the lightest gap-free system” suggests the fix.',
      ),
      run: () => {
        setPlaying(false)
        scrollPanelTo(/Görev takvimi|Mission timeline/i)
      },
    },
    {
      title: tt('Gölgeye enerji ışınla', 'Beam power into the shadow'),
      text: tt(
        'Shackleton kraterinin tabanı hiç güneş görmez ama su buzu barındırır. Kenardaki kule lazerle gezgine güç gönderir; yeşil rota ışının ulaştığı, kırmızı kör parçalardır. Zamanlı gezinti, kulenin karanlıkta kaldığı saatleri de hesaba katar.',
        'The floor of Shackleton crater never sees the Sun but holds water ice. A rim tower beams power to a rover by laser; green route parts are reached, red ones are blind. The timed traverse also accounts for hours when the tower is dark.',
      ),
      run: () => {
        closeModes()
        setSunMode(false)
        setFocus('moon')
        setBeamMode(true)
        setRoute(SAMPLE_ROUTES[0].pts)
        setExtraTowers([])
        runScenario('moon', BEAM_SCENARIOS.moon[0])
        scrollPanelTo(/Gezgin rotası|Rover route/i)
      },
    },
    {
      title: tt('Artemis III bölgeleri', 'Artemis III regions'),
      text: tt(
        'NASA’nın dokuz aday iniş bölgesi; güneş, Dünya ile iletişim ve ışınla ulaşılabilen buza yakınlığa göre puanlanır. Malapert’te Dünya hiç kaybolmaz, Slater Ovası’nda en geniş kalıcı gölge var.',
        'NASA’s nine candidate landing regions, scored on sunlight, communication with Earth and closeness to beam-reachable ice. Earth never sets at Malapert; Slater Plain has the most permanent shadow.',
      ),
      run: () => {
        closeModes()
        setFocus('moon')
        setArtemisMode(true)
        setTimeout(() => flyTo('moon', -87, 0, 1.6), 300)
      },
    },
    {
      title: tt('Mars ve toz fırtınası', 'Mars and the dust storm'),
      text: tt(
        'Opportunity 15 yıl Meridiani’de çalıştı; Haziran 2018’de küresel toz fırtınası (τ ≈ 10,8) panellerini karartınca sustu. Görev takviminde “2018 küresel toz fırtınasını oynat” kutusunu işaretle ve sistemin dayanıp dayanmadığını gör.',
        'Opportunity worked at Meridiani for 15 years and fell silent when the June 2018 global dust storm (τ ≈ 10.8) darkened its panels. Tick “Replay the 2018 global dust storm” in the mission timeline to see whether your system survives.',
      ),
      run: () => {
        closeModes()
        setSunMode(false)
        setFocus('mars')
        setTimeout(() => goToPreset('mars', opportunity), 300)
        scrollPanelTo(/Görev takvimi|Mission timeline/i)
      },
    },
    {
      title: tt('Mars’ta su buzu ve insanlı iniş', 'Water ice and human landing on Mars'),
      text: tt(
        'NASA SWIM haritası buzun nerede aranması gerektiğini gösterir. İnsanlı iniş adayları buza yakınlık, güneş ve toza göre puanlanır: 40° K civarındaki buz ovaları, ekvatordaki gezgin bölgelerinden öndedir.',
        'The NASA SWIM map shows where to look for ice. Human landing candidates are scored on nearby ice, sunlight and dust: the ice plains near 40° N rank ahead of the equatorial rover sites.',
      ),
      run: () => {
        closeModes()
        setSunMode(false)
        setFocus('mars')
        setArtemisMode(true)
        setTimeout(() => flyTo('mars', 35, 120, 3.4), 300)
      },
    },
    {
      title: tt('Karşılaştır ve paylaş', 'Compare and share'),
      text: tt(
        'Analiz ettiğin yerleri “Karşılaştırmaya ekle” ile yan yana koy, tabloyu CSV ya da görsel olarak indir. “Paylaş” düğmesi görünümün bağlantısını kopyalar; bağlantıyı açan kişi aynı yeri ve ayarları görür. İyi keşifler!',
        'Put the sites you analyse side by side with “Add to comparison” and download the table as CSV or an image. “Share” copies a link to the current view; whoever opens it sees the same place and settings. Happy exploring!',
      ),
      run: () => {
        closeModes()
        setCompareOpen(true)
      },
    },
  ]
  const startTour = () => {
    markTourSeen()
    tourSteps[0].run()
    setTourStep(0)
  }

  /** Bulunan yerden hedefe ışınlama senaryosu kur */
  const beamSite = (r: SiteResult) => {
    if (!siteQuery.target) return
    setSiteMode(false)
    setBeamMode(true)
    setBeamCfg((c) => ({ ...c, towerM: siteQuery.towerM, powerKW: Math.round(r.sourceKW) }))
    runScenario('moon', { name: '', note: '', tx: { lat: r.lat, lon: r.lon }, rx: siteQuery.target })
  }

  // Mars ışınlamasında yolun geçtiği 16 piksel/derece parçalarını yükle; gelince görüş hattı yeniden hesaplanır
  const [tileVer, setTileVer] = useState(0)
  const marsTx = beamPts.mars.tx
  const marsRx = beamPts.mars.rx
  useEffect(() => {
    if (!data || !beamMode || focus !== 'mars' || !marsTx || !marsRx) return
    let live = true
    ensureMarsTiles(data, marsTx, marsRx).then(
      (loaded) => live && loaded && setTileVer((v) => v + 1),
      (e) => console.warn('Mars ayrıntılı haritası yüklenemedi:', e),
    )
    return () => {
      live = false
    }
  }, [data, beamMode, focus, marsTx, marsRx])

  const towers = useMemo(() => (beamPts.moon.tx ? [beamPts.moon.tx, ...extraTowers] : extraTowers), [beamPts.moon.tx, extraTowers])
  const coverage = useMemo<RouteCoverage | null>(
    () =>
      focus === 'moon' && beamMode && data?.polarDem && route.length > 1 && towers.length
        ? routeCoverage(data, towers, route, beamCfg)
        : null,
    [focus, beamMode, data, route, towers, beamCfg],
  )
  /** Rota çizgisi: kapsanan parçalar yeşil, kapsanmayanlar kırmızı */
  const routePaths = useMemo(() => {
    if (!coverage) return route.length > 1 ? [{ pts: route, color: '#9aa6d6' }] : []
    const out: { pts: Pt[]; color: string }[] = []
    const s = coverage.samples
    for (let i = 1; i < s.length; i++) {
      const color = s[i].by >= 0 && s[i - 1].by >= 0 ? '#3ddc84' : '#ff5252'
      const last = out[out.length - 1]
      if (last && last.color === color) last.pts.push(s[i].p)
      else out.push({ pts: [s[i - 1].p, s[i].p], color })
    }
    return out
  }, [coverage, route])

  const beamClear = useMemo(() => {
    if (!focus || !data) return null
    const { tx, rx } = beamPts[focus]
    return tx && rx ? lineOfSight(data, focus, tx, rx, beamCfg).clear : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, data, beamPts, beamCfg, tileVer])

  const focusedBody = focus ? BODIES[focus] : null
  const pick = focus ? picks[focus] : null
  const panelOpen = compareOpen || (!!focus && (beamMode || siteMode || artemisMode || !!pick))

  // Telefonda yeni bir panel ya da nokta açılınca alt panel yarım konumda başlar
  const [sheet, setSheet] = useState<SheetStop>('half')
  const panelKey = `${focus}|${beamMode}|${siteMode}|${artemisMode}|${compareOpen}|${!!pick}`
  useEffect(() => setSheet('half'), [panelKey])

  return (
    <div className={`app${tourStep !== null ? ' touring' : ''}${panelOpen ? ' has-panel' : ''}`}>
      <Canvas camera={{ position: homeView().slice(0, 3) as [number, number, number], fov: 45, near: 0.0005, far: 500 }} gl={{ logarithmicDepthBuffer: true }} dpr={[1, 2]} onCreated={(s) => { if (import.meta.env.DEV) (window as unknown as { __r3f: unknown }).__r3f = s }}>
        <color attach="background" args={['#03040a']} />
        <ambientLight intensity={sunPoint ? 0.07 : 0.22} />
        <directionalLight position={[8, 3, 6]} intensity={sunPoint ? 0 : 3} />
        <Stars radius={120} depth={60} count={6000} factor={4} fade speed={0.5} />
        <Suspense fallback={null}>
          {(Object.keys(BODIES) as BodyId[]).map((id) => (
            <Planet
              key={id}
              body={BODIES[id]}
              focused={focus === id}
              anyFocused={focus !== null}
              pick={picks[id]}
              heat={focus === id && heat ? heat.texture : null}
              ice={focus === id ? iceTex : null}
              bump={bumps ? bumps[id] : null}
              targetRotY={focus === id ? rotTarget : null}
              onFocus={() => {
                setRotTarget(null)
                setFocus(id)
              }}
              onPick={(lat, lon) =>
                beamMode && routeEdit && id === 'moon'
                  ? setRoute((r) => [...r, { lat, lon }])
                  : siteMode
                  ? setSiteQuery((q) => ({ ...q, target: { lat, lon }, pole: lat < 0 ? 's' : 'n' }))
                  : beamMode
                    ? setBeamPoint(id, beamNext, { lat, lon })
                    : applyPick(id, { lat, lon })
              }
              beam={beamMode && focus === id ? { ...beamPts[id], clear: beamClear } : null}
              sun={focus === id ? sunPoint : null}
              paths={beamMode && id === 'moon' && focus === 'moon' ? routePaths : undefined}
              markers={
                beamMode && id === 'moon' && extraTowers.length
                  ? extraTowers.map((t) => ({ ...t, color: '#ff9f43' }))
                  : artemisMode && id === 'moon'
                  ? ARTEMIS_REGIONS.map((r) => ({ ...r.pt, color: ARTEMIS_COLOR }))
                  : artemisMode && id === 'mars'
                  ? MARS_SITES.map((s) => ({ ...s.pt, color: MARS_SITE_COLOR }))
                  : siteMode && id === 'moon'
                  ? [
                      ...siteResults.map((r, i) => ({ lat: r.lat, lon: r.lon, color: SITE_COLORS[i] })),
                      ...(siteQuery.target ? [{ ...siteQuery.target, color: '#00e5ff' }] : []),
                    ]
                  : undefined
              }
            />
          ))}
        </Suspense>
        <LabelTracker refs={{ moon: moonLabel, mars: marsLabel }} />
        <ViewShift stop={panelOpen ? sheet : null} />
        <CameraControls
          ref={controls}
          minDistance={focusedBody ? focusedBody.sceneRadius * 1.004 : 3}
          maxDistance={30}
          smoothTime={0.6}
        />
      </Canvas>

      <header className="topbar">
        <div className="brand">
          <svg className="logo" viewBox="0 0 40 40" aria-hidden="true">
            <circle cx="16" cy="22" r="12" fill="#c9ccd6" />
            <circle cx="12" cy="19" r="2.4" fill="#9a9eab" />
            <circle cx="19" cy="27" r="3.2" fill="#9a9eab" />
            <circle cx="31" cy="10" r="6" fill="#c1440e" />
            <path d="M2 34 L38 4" stroke="#ffcc4d" strokeWidth="1.2" strokeDasharray="2 2.5" opacity=".8" />
          </svg>
          <div>
            <div className="title">{tt('Ay & Mars Enerji Atlası', 'Moon & Mars Energy Atlas')}</div>
            <div className="subtitle">LRO · MOLA · DIVINER · SWIM</div>
          </div>
        </div>
        <button className="tour-btn" onClick={startTour} title={tt('Tanıtım turu', 'Guided tour')}>
          ❓ {tt('Tur', 'Tour')}
        </button>
        <button
          className="lang"
          title={tt('Switch to English', 'Türkçeye geç')}
          onClick={() => {
            const next = getLang() === 'tr' ? 'en' : 'tr'
            setLang(next)
            const q = new URLSearchParams(window.location.search)
            q.set('lang', next)
            window.location.search = q.toString().replace(/%2C/g, ',')
          }}
        >
          {getLang() === 'tr' ? 'EN' : 'TR'}
        </button>
        {focus && (
          <div className="toolbar">
            <button
              onClick={() => {
                setFocus(null)
                setShowHeat(false)
                setBeamMode(false)
                setSiteMode(false)
                setArtemisMode(false)
              }}
            >
              ← {tt('Tüm gezegenler', 'All bodies')}
            </button>
            <select
              value=""
              onChange={(e) => {
                const p = BODIES[focus].presets[+e.target.value]
                if (p) goToPreset(focus, p)
              }}
            >
              <option value="" disabled>{tt('Önemli bölgeler…', 'Key sites…')}</option>
              {BODIES[focus].presets.map((p, i) => (
                <option key={p.name} value={i}>{p.name}</option>
              ))}
            </select>
            <button className={showHeat ? 'active' : ''} disabled={!data} onClick={() => setShowHeat((v) => !v)}>
              {showHeat ? tt('Isı haritasını gizle', 'Hide heat map') : tt('Isı haritasını göster', 'Show heat map')}
            </button>
            <button
              className={showIce ? 'active' : ''}
              disabled={!iceAvailable}
              onClick={() => {
                if (!showIce && focus === 'moon' && !(pick && Math.abs(pick.lat) > 80)) flyTo('moon', -88, 0, 1.6)
                setShowIce((v) => !v)
              }}
              title={tt('Kürede su buzu haritasını göster', 'Show the water ice map on the globe')}
            >
              ❄ {showIce ? tt('Buzu gizle', 'Hide ice') : tt('Su buzu', 'Water ice')}
            </button>
            <button
              className={beamMode ? 'active beam' : 'beam'}
              disabled={!data}
              onClick={() => {
                setSiteMode(false)
                setArtemisMode(false)
                setBeamMode((v) => !v)
              }}
            >
              ⚡ {beamMode ? tt('Işınlamadan çık', 'Exit beaming') : tt('Enerji ışınlama', 'Power beaming')}
            </button>
            <button
              className={sunMode ? 'active sun' : 'sun'}
              onClick={() => {
                setSunMode((v) => !v)
                setPlaying(false)
              }}
              title={tt('Güneşin gerçek tarihteki konumunu göster', 'Show the Sun at a real date')}
            >
              ☀ {sunMode ? tt('Güneş zamanını kapat', 'Close sun time') : tt('Güneş zamanı', 'Sun time')}
            </button>
            <button className={compareOpen ? 'active' : ''} onClick={() => setCompareOpen((v) => !v)} title={tt('Eklenen yerleri yan yana karşılaştır', 'Compare saved sites side by side')}>
              ⚖ {tt('Karşılaştır', 'Compare')} ({compareRows.length})
            </button>
            <button onClick={copyLink} title={tt('Bu görünümün bağlantısını kopyala', 'Copy a link to this view')}>
              {copied ? tt('✓ Kopyalandı', '✓ Copied') : tt('🔗 Paylaş', '🔗 Share')}
            </button>
            {focus === 'moon' && (
              <button
                className={siteMode ? 'active site' : 'site'}
                disabled={!data?.polarDem}
                onClick={() => {
                  setBeamMode(false)
                  setArtemisMode(false)
                  if (!siteMode) flyTo('moon', siteQuery.pole === 's' ? -89.5 : 89.5, 0, 1.6)
                  setSiteMode((v) => !v)
                }}
              >
                🔍 {siteMode ? tt('Aramayı kapat', 'Close search') : tt('En iyi yeri bul', 'Find best site')}
              </button>
            )}
            {focus === 'moon' && (
              <button
                className={artemisMode ? 'active site' : 'site'}
                disabled={!data?.polarDem}
                onClick={() => {
                  setBeamMode(false)
                  setSiteMode(false)
                  if (!artemisMode) flyTo('moon', -87, 0, 1.6)
                  setArtemisMode((v) => !v)
                }}
              >
                🚀 {artemisMode ? tt('Artemis listesini kapat', 'Close Artemis list') : tt('Artemis III bölgeleri', 'Artemis III regions')}
              </button>
            )}
            {focus === 'mars' && (
              <button
                className={artemisMode ? 'active site' : 'site'}
                disabled={!data?.marsIce}
                onClick={() => {
                  setBeamMode(false)
                  setSiteMode(false)
                  if (!artemisMode) flyTo('mars', 35, 120, 3.4)
                  setArtemisMode((v) => !v)
                }}
              >
                🧑‍🚀 {artemisMode ? tt('İniş listesini kapat', 'Close landing list') : tt('İnsanlı iniş adayları', 'Human landing sites')}
              </button>
            )}
          </div>
        )}
      </header>

      {showHeat && heat && focus && (
        <div className="legend">
          <div className="legend-title">{tt('Ortalama güneş gücü', 'Mean solar power')} · {PANEL_LABELS[opts[focus].panel]}</div>
          <div
            className="legend-bar"
            style={{
              background: `linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1].map((t) => `rgb(${colorScale(t).join(',')})`).join(',')})`,
            }}
          />
          <div className="legend-scale">
            <span>0</span>
            <span>{Math.round(heat.max)} W/m²</span>
          </div>
          <div className="legend-note">
            {focus === 'mars'
              ? opts.mars.dust === 'sabit'
                ? tt('Enlem + MOLA rakımı (yüksek bölgelerde toz kolonu incelir).', 'Latitude + MOLA elevation (less dust overhead at high elevation).')
                : tt('Enlem + MOLA rakımı + enlem/mevsime göre toz iklimi.', 'Latitude + MOLA elevation + dust climate by latitude and season.')
              : tt("Enlem geometrisi; 85°'den sonraki kutup bölgeleri LRO ölçümüyle hesaplanıyor.", 'Latitude geometry; polar regions beyond 85° use LRO measurements.')}
          </div>
        </div>
      )}

      {showIce && iceTex && focus && (
        <div className={showHeat && heat ? 'legend second' : 'legend'}>
          <div className="legend-title">❄ {focus === 'moon' ? tt('Su buzunun kararlı olduğu derinlik', 'Depth at which water ice is stable') : tt('Buz tutarlılığı (NASA SWIM)', 'Ice consistency (NASA SWIM)')}</div>
          <div
            className="legend-bar"
            style={{
              background:
                focus === 'moon'
                  ? `linear-gradient(90deg, ${[0, 5, 20, 50, 100].map((cm) => `rgb(${iceColor(cm).join(',')})`).join(',')})`
                  : `linear-gradient(90deg, ${[-70, -35, 0, 35, 70].map((v) => `rgb(${swimColor(v).join(',')})`).join(',')})`,
            }}
          />
          <div className="legend-scale">
            {focus === 'moon' ? (
              <>
                <span>{tt('yüzeyde', 'surface')}</span>
                <span>~1 m</span>
              </>
            ) : (
              <>
                <span>−1 {tt('tutarsız', 'inconsistent')}</span>
                <span>+1 {tt('tutarlı', 'consistent')}</span>
              </>
            )}
          </div>
          {focus === 'mars' && (
            <div className="seg" style={{ marginTop: 6 }}>
              <button className={iceDepth === '0_1' ? 'on' : ''} onClick={() => setIceDepth('0_1')}>0–1 m</button>
              <button className={iceDepth === '1_5' ? 'on' : ''} onClick={() => setIceDepth('1_5')}>1–5 m</button>
            </div>
          )}
          <div className="legend-note">
            {focus === 'moon'
              ? tt('LRO Diviner (Paige vd. 2010); yalnızca kutup bölgeleri (80° üstü). Renksiz yerde buz kararlı değil.', 'LRO Diviner (Paige et al. 2010); polar regions only (above 80°). Uncoloured ground: ice not stable.')
              : tt('Morgan vd. 2021; 60° K – 60° G. Tutarlılık buz miktarı değildir.', 'Morgan et al. 2021; 60° N – 60° S. Consistency is not an ice amount.')}
          </div>
        </div>
      )}

      {(['moon', 'mars'] as BodyId[]).map((id) => (
        <div
          key={id}
          ref={id === 'moon' ? moonLabel : marsLabel}
          className="planet-label"
          style={{ display: focus ? 'none' : 'block' }}
        >
          <div className="planet-name">{BODIES[id].name}</div>
          <div className="planet-hint">{tt('incelemek için tıkla', 'click to explore')}</div>
        </div>
      ))}

      {!focus && <div className="hint">{tt('İncelemek istediğin gökcismine tıkla', 'Click a body to explore it')}</div>}
      <div className="credits">
        {dataError
          ? tt('NASA verisi bulunamadı: tahmini model kullanılıyor (npm run data)', 'NASA data not found: using the estimated model (npm run data)')
          : tt('Veri', 'Data') + ': NASA LRO LOLA/LROC · MGS MOLA · Viking MDIM2.1 (USGS)'}
      </div>
      {focus && beamMode && !sunPoint && (
        <div className="hint">
          {routeEdit && focus === 'moon'
            ? tt('Gezgin rotasına ara nokta eklemek için tıkla', 'Click to add a waypoint to the rover route')
            : beamNext === 'tx'
              ? tt('Verici kulesinin yerine tıkla', 'Click where the transmitter tower goes')
              : tt('Alıcının yerine tıkla', 'Click where the receiver goes')}{' '}
          ·{' '}
          {TOUCH ? tt('iki parmakla yüzeye kadar yakınlaşabilirsin', 'pinch to zoom down to the surface') : tt('tekerlekle yüzeye kadar yakınlaşabilirsin', 'scroll to zoom down to the surface')}
        </div>
      )}
      {focus && sunPoint && (
        <TimeBar
          body={focus}
          timeMs={timeMs}
          setTimeMs={setTimeMs}
          playing={playing}
          setPlaying={setPlaying}
          speedH={speedH}
          setSpeedH={setSpeedH}
          sun={sunPoint}
          pick={beamMode ? beamPts[focus].tx : siteMode ? null : pick}
        />
      )}
      {focus && siteMode && !sunPoint && <div className="hint">{tt('Hedefi değiştirmek için yüzeye ya da haritaya tıkla', 'Click the surface or the map to move the target')}</div>}
      {focus && !beamMode && !siteMode && !artemisMode && !pick && !sunPoint && <div className="hint">{TOUCH ? tt('Analiz için yüzeyde bir noktaya dokun · sürükleyerek döndür · iki parmakla yakınlaş', 'Tap a point on the surface to analyse it · drag to rotate · pinch to zoom') : tt('Analiz için yüzeyde bir noktaya tıkla · sürükleyerek döndür · tekerlekle yakınlaş', 'Click a point on the surface to analyse it · drag to rotate · scroll to zoom')}</div>}

      {focusedBody && focus && beamMode && !compareOpen && (
        <BeamPanel
          body={focusedBody}
          data={data}
          tx={beamPts[focus].tx}
          rx={beamPts[focus].rx}
          next={beamNext}
          setNext={setBeamNext}
          cfg={beamCfg}
          setCfg={setBeamCfg}
          tileVer={tileVer}
          route={route}
          setRoute={setRoute}
          extraTowers={extraTowers}
          setExtraTowers={setExtraTowers}
          routeEdit={routeEdit}
          setRouteEdit={setRouteEdit}
          coverage={coverage}
          routePaths={routePaths}
          onPick={(lat, lon) => setBeamPoint(focus, beamNext, { lat, lon })}
          onScenario={(sc) => runScenario(focus, sc)}
          onClose={() => setBeamMode(false)}
          sunTimeMs={sunMode ? timeMs : null}
          onJumpTime={jumpTime}
        />
      )}

      {focus === 'moon' && siteMode && data && !compareOpen && (
        <SitePanel
          data={data}
          query={siteQuery}
          setQuery={setSiteQuery}
          results={siteResults}
          setResults={setSiteResults}
          onShowSite={(r) => showSite(r, siteResults.indexOf(r) + 1)}
          onBeamSite={beamSite}
          onClose={() => setSiteMode(false)}
          costPerKg={costPerKg.moon}
        />
      )}

      {tourStep !== null && <Tour steps={tourSteps} index={tourStep} setIndex={setTourStep} />}
      {tourStep === null && tourOffer && <TourOffer onStart={startTour} onDismiss={markTourSeen} />}

      {focus && compareOpen && (
        <ComparePanel
          rows={compareRows}
          setRows={setCompareRows}
          onClose={() => setCompareOpen(false)}
          onGo={(r) => {
            setCompareOpen(false)
            setBeamMode(false)
            setSiteMode(false)
            setArtemisMode(false)
            setFocus(r.body)
            setPicks((s) => ({ ...s, [r.body]: { lat: r.lat, lon: r.lon, name: r.name } }))
            setOptsState((s) => ({ ...s, [r.body]: { ...s[r.body], panel: r.panel, heightM: r.heightM } }))
            setTimeout(() => flyTo(r.body, r.lat, r.lon, Math.abs(r.lat) > 80 ? 1.25 : 3), r.body === focus ? 0 : 900)
          }}
        />
      )}

      {focus === 'moon' && artemisMode && data?.polarDem && !compareOpen && (
        <ArtemisPanel data={data} onAnalyze={artemisAnalyze} onBeam={artemisBeam} onClose={() => setArtemisMode(false)} />
      )}

      {focus === 'mars' && artemisMode && data?.marsIce && !compareOpen && (
        <MarsSitesPanel data={data} onAnalyze={marsSiteAnalyze} onClose={() => setArtemisMode(false)} />
      )}

      {focusedBody && pick && focus && !beamMode && !siteMode && !compareOpen && !artemisMode && (
        <AnalysisPanel
          body={focusedBody}
          pick={pick}
          opts={opts[focus]}
          setOpts={(o) => setOpts(focus, o)}
          data={data}
          sunNow={sunPoint ? { sun: sunPoint, timeMs } : null}
          costPerKg={costPerKg[focus]}
          setCostPerKg={(v) => setCostPerKg((c) => ({ ...c, [focus]: v }))}
          onPick={(lat, lon) => applyPick(focus, { lat, lon })}
          onClose={() => setPicks((s) => ({ ...s, [focus]: null }))}
          onJumpTime={jumpTime}
          onCompare={addCompare}
          onOpenBeam={stationBeam}
        />
      )}
      {panelOpen && <SheetHandle stop={sheet} onStop={setSheet} />}
    </div>
  )
}
