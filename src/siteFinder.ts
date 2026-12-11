import { polarToLatLon, type NasaData } from './data'
import { computeHorizon, polarFrame } from './horizon'
import { simulate, sizeSystem } from './solar'
import { angularDistance, beamBudget, DEFAULT_BEAM, lineOfSight, type BeamConfig, type Pt } from './beam'
import { BODIES } from './bodies'

/*
 * "En iyi yeri bul": Ay kutuplarında kullanıcının ihtiyacına göre santral yeri arar.
 *
 * 1. Aday havuzu: arama bölgesindeki LRO aydınlanma haritası hücreleri, ölçülen güneş oranına göre sıralanır.
 *    Görüş hattı şartsa hedefi göremeyen hücreler bu aşamada elenir.
 *    Birbirine çok yakın adaylar elenir (en az ~1,5 km aralık), eğimi fazla olanlar atlanır.
 * 2. Her aday için tam değerlendirme: kule yüksekliğinde 720 yönlü ufuk profili, 3 yıllık güneş simülasyonu
 *    (dikey takipli panel), panel + rejeneratif yakıt hücresi kütlesi.
 * 3. Hedef verildiyse (örneğin krater tabanındaki buz), yük orada: hedefe görüş hattı ve lazer verim zinciri
 *    hesaplanır, santralin üretmesi gereken güç verime bölünerek büyür. Sıralama toplam kütleye göredir.
 */

export interface SiteQuery {
  pole: 's' | 'n'
  loadKW: number
  towerM: number
  /** Gücün kullanılacağı yer; yoksa yük santralin kendisindedir */
  target: Pt | null
  /** Arama yarıçapı: hedef varsa hedeften, yoksa kutuptan (km) */
  radiusKm: number
  requireLos: boolean
  maxSlopeDeg: number
  /** Değerlendirilecek aday sayısı */
  candidates?: number
}

export interface SiteResult {
  lat: number
  lon: number
  lroVisibility: number
  slopeDeg: number
  elevM: number
  visibleFraction: number
  sunFraction: number
  longestDarkH: number
  distanceKm: number | null
  losClear: boolean | null
  beamEff: number | null
  /** Santralin üretmesi gereken sürekli güç (ışınlama kaybı dahil) */
  sourceKW: number
  panelAreaM2: number
  panelMassKg: number
  storageMassKg: number
  totalMassKg: number
}

export interface SearchProgress {
  done: number
  total: number
  results: SiteResult[]
  finished: boolean
}

const DEG = Math.PI / 180

/** Yükseklik haritasında ±1 hücrelik merkezî farkla eğim (derece) */
export function slopeAt(d: NasaData, lat: number, lon: number): number {
  const f = polarFrame(d, lat, lon)
  if (!f) return 0
  const { g } = f
  const l = Math.round(f.line)
  const s = Math.round(f.samp)
  if (l < 1 || s < 1 || l > g.N - 2 || s > g.N - 2) return 0
  const z = (ll: number, ss: number) => g.grid[ll * g.N + ss]
  const dzx = (z(l, s + 1) - z(l, s - 1)) / (2 * g.px)
  const dzy = (z(l + 1, s) - z(l - 1, s)) / (2 * g.px)
  return Math.atan(Math.hypot(dzx, dzy)) / DEG
}

/** Arama bölgesinde aydınlanmaya göre sıralanmış, birbirinden ayrık aday noktalar (adım adım üretilir) */
export function* candidateStream(d: NasaData, q: SiteQuery, beamCfg: BeamConfig = DEFAULT_BEAM): Generator<Pt | null, void> {
  const im = d.meta.moonIllum
  const N = im.size
  const grid = d.illum[q.pole]
  const R = im.radiusKm
  const center: Pt = q.target ?? { lat: q.pole === 's' ? -90 : 90, lon: 0 }
  const want = q.candidates ?? 30
  const losCfg = { ...beamCfg, towerM: q.towerM }

  const cells: number[] = []
  for (let i = 0; i < N * N; i++) if (grid[i] > 25) cells.push(i)
  cells.sort((a, b) => grid[b] - grid[a])

  const minSepPx = 6 // ≈ 1,4 km
  const chosen: { l: number; s: number; p: Pt }[] = []
  for (const i of cells) {
    if (chosen.length >= want) break
    const l = Math.floor(i / N)
    const s = i % N
    yield null // arayana süre kontrolü için fırsat ver
    if (chosen.some((c) => (c.l - l) ** 2 + (c.s - s) ** 2 < minSepPx * minSepPx)) continue
    const p = polarToLatLon(d, q.pole, l, s)
    if (Math.abs(p.lat) < im.minAbsLat + 0.3) continue // ufuk hesabı için harita kenarından uzak dur
    if (angularDistance(center, p) * R > q.radiusKm) continue
    if (slopeAt(d, p.lat, p.lon) > q.maxSlopeDeg) continue
    // Görüş hattı ucuz bir kontrol: ağır ufuk hesabından önce elenir
    if (q.target && q.requireLos && !lineOfSight(d, 'moon', p, q.target, losCfg).clear) continue
    chosen.push({ l, s, p })
    yield p
  }
}

export function findCandidates(d: NasaData, q: SiteQuery, beamCfg: BeamConfig = DEFAULT_BEAM): Pt[] {
  const out: Pt[] = []
  for (const p of candidateStream(d, q, beamCfg)) if (p) out.push(p)
  return out
}

export function evaluateSite(d: NasaData, q: SiteQuery, p: Pt, beamCfg: BeamConfig = DEFAULT_BEAM): SiteResult | null {
  const profile = computeHorizon(d, p.lat, p.lon, Math.max(2, q.towerM))
  if (!profile) return null
  const sim = simulate('moon', p.lat, { panel: 'dikey', heightM: q.towerM, tau: 0, efficiency: 0.3, horizonProfile: profile, years: 3 })

  let distanceKm: number | null = null
  let losClear: boolean | null = null
  let beamEff: number | null = null
  let sourceKW = q.loadKW
  if (q.target) {
    const cfg = { ...beamCfg, towerM: q.towerM }
    const los = lineOfSight(d, 'moon', p, q.target, cfg)
    distanceKm = los.distanceKm
    losClear = los.clear
    beamEff = beamBudget('moon', los.distanceKm, cfg).total
    sourceKW = q.loadKW / Math.max(1e-6, beamEff)
  }
  const sz = sizeSystem(sourceKW, sim)
  const lroIdx = d.illum[q.pole]
  const im = d.meta.moonIllum
  const f = polarFrame(d, p.lat, p.lon)
  const off = im.centerPix - (f?.g.c ?? im.centerPix)
  const li = f ? Math.round(f.line + off) * im.size + Math.round(f.samp + off) : 0
  return {
    lat: p.lat,
    lon: p.lon,
    lroVisibility: lroIdx[li] / 250,
    slopeDeg: slopeAt(d, p.lat, p.lon),
    elevM: profile.observerElevM,
    visibleFraction: sim.visibleFraction,
    sunFraction: sim.sunFraction,
    longestDarkH: sim.longestDarkH,
    distanceKm,
    losClear,
    beamEff,
    sourceKW,
    panelAreaM2: sz.panelAreaM2,
    panelMassKg: sz.panelMassKg,
    storageMassKg: sz.rfcMassKg,
    totalMassKg: sz.panelMassKg + sz.rfcMassKg,
  }
}

/** Uygun sonuçları toplam kütleye göre sıralar */
export function rankSites(results: SiteResult[], q: SiteQuery): SiteResult[] {
  return results
    .filter((r) => Number.isFinite(r.totalMassKg) && (!q.requireLos || r.losClear !== false))
    .sort((a, b) => a.totalMassKg - b.totalMassKg)
}

/**
 * Aramayı arayüzü dondurmadan parça parça yürütür. Dönen fonksiyon aramayı iptal eder.
 */
export function runSiteSearch(
  d: NasaData,
  q: SiteQuery,
  onProgress: (p: SearchProgress) => void,
  beamCfg: BeamConfig = DEFAULT_BEAM,
): () => void {
  let cancelled = false
  const want = q.candidates ?? 30
  const stream = candidateStream(d, q, beamCfg)
  const results: SiteResult[] = []
  let done = 0
  let finished = false
  const tick = () => {
    if (cancelled) return
    const t0 = performance.now()
    while (!finished && performance.now() - t0 < 40) {
      const n = stream.next()
      if (n.done) {
        finished = true
        break
      }
      if (!n.value) continue
      const r = evaluateSite(d, q, n.value, beamCfg)
      if (r) results.push(r)
      done++
    }
    if (done >= want) finished = true
    onProgress({ done, total: finished ? done : want, results: rankSites(results, q), finished })
    if (!finished) setTimeout(tick, 0)
  }
  onProgress({ done: 0, total: want, results: [], finished: false })
  setTimeout(tick, 0)
  return () => {
    cancelled = true
  }
}

export const SITE_TARGETS: Record<'s' | 'n', { name: string; pt: Pt }[]> = {
  s: [
    { name: 'Shackleton krateri tabanı (buz)', pt: { lat: -89.67, lon: 129.78 } },
    { name: 'de Gerlache krateri tabanı', pt: { lat: -88.5, lon: -87.1 } },
    { name: 'Faustini krateri tabanı', pt: { lat: -87.3, lon: 77.0 } },
    { name: 'Haworth krateri tabanı', pt: { lat: -87.45, lon: -5.0 } },
  ],
  n: [{ name: 'Whipple krateri tabanı', pt: { lat: 89.1, lon: 120.0 } }],
}

export const MOON_R_KM = BODIES.moon.radiusKm
