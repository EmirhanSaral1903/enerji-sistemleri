import { angularDistance, lineOfSight, slerp, type BeamConfig, type Pt } from './beam'
import { BODIES } from './bodies'
import { polarPixel, polarToLatLon, sampleIllumination, type NasaData } from './data'

/*
 * Gezgin rotası ve çoklu kule.
 *
 * Gerçek bir görevde alıcı sabit durmaz: kalıcı gölgedeki buzu arayan bir gezgin krater tabanında dolaşır.
 * Rota ~100 m aralıkla örneklenir; her örnek için kulelerden en az birinin görüş hattı açık mı diye bakılır
 * (alıcı gezginin direğinin tepesi). Kapsanmayan parçalar için LRO aydınlanma haritasındaki aydınlık
 * hücreler arasından kapsamayı en çok artıran ek kule yeri önerilir.
 */

export interface RouteSample {
  p: Pt
  distKm: number
  /** Işını gören ilk kulenin sırası, yoksa -1 */
  by: number
}

export interface RouteCoverage {
  samples: RouteSample[]
  lengthKm: number
  coveredFrac: number
  longestGapKm: number
}

const R_KM = BODIES.moon.radiusKm

/** Rotayı yaklaşık stepKm aralıkla örnekler */
export function sampleRoute(route: Pt[], stepKm = 0.1): { p: Pt; distKm: number }[] {
  if (route.length === 0) return []
  const out: { p: Pt; distKm: number }[] = [{ p: route[0], distKm: 0 }]
  let dist = 0
  for (let i = 1; i < route.length; i++) {
    const segKm = angularDistance(route[i - 1], route[i]) * R_KM
    const n = Math.max(1, Math.ceil(segKm / stepKm))
    for (let k = 1; k <= n; k++) {
      out.push({ p: slerp(route[i - 1], route[i], k / n), distKm: dist + (segKm * k) / n })
    }
    dist += segKm
  }
  return out
}

export function visibleFrom(d: NasaData, tower: Pt, p: Pt, cfg: BeamConfig, maxRangeKm: number): boolean {
  if (angularDistance(tower, p) * R_KM > maxRangeKm) return false
  return lineOfSight(d, 'moon', tower, p, cfg).clear
}

export function routeCoverage(d: NasaData, towers: Pt[], route: Pt[], cfg: BeamConfig, maxRangeKm = 40): RouteCoverage {
  const pts = sampleRoute(route)
  const samples = pts.map(({ p, distKm }) => ({ p, distKm, by: towers.findIndex((t) => visibleFrom(d, t, p, cfg, maxRangeKm)) }))
  return summarize(samples)
}

function summarize(samples: RouteSample[]): RouteCoverage {
  const lengthKm = samples.length ? samples[samples.length - 1].distKm : 0
  let covered = 0
  let gap = 0
  let longestGapKm = 0
  for (let i = 1; i < samples.length; i++) {
    const seg = samples[i].distKm - samples[i - 1].distKm
    // Bir parça, iki ucu da kapsanıyorsa kapsanmış sayılır
    if (samples[i].by >= 0 && samples[i - 1].by >= 0) {
      covered += seg
      gap = 0
    } else {
      gap += seg
      longestGapKm = Math.max(longestGapKm, gap)
    }
  }
  return { samples, lengthKm, coveredFrac: lengthKm > 0 ? covered / lengthKm : samples[0]?.by >= 0 ? 1 : 0, longestGapKm }
}

export interface TowerSuggestion {
  pt: Pt
  sunFraction: number
  coverage: RouteCoverage
}

/**
 * Kapsanmayan rota örneklerini en çok kapsayan ek kule yerini önerir. Adaylar: rotaya maxRangeKm içindeki,
 * LRO'ya göre zamanın en az %minSun'ında güneş alan ve birbirinden ~1 km ayrık hücreler.
 */
export function suggestTower(
  d: NasaData,
  towers: Pt[],
  route: Pt[],
  cfg: BeamConfig,
  opts: { maxRangeKm?: number; minSun?: number; candidates?: number; minSepKm?: number } = {},
): TowerSuggestion | null {
  const maxRangeKm = opts.maxRangeKm ?? 40
  const minSun = opts.minSun ?? 0.5
  const minSepKm = opts.minSepKm ?? 2
  const current = routeCoverage(d, towers, route, cfg, maxRangeKm)
  const open = current.samples.filter((s) => s.by < 0)
  if (open.length === 0 || route.length === 0) return null

  const p0 = polarPixel(d, route[0].lat, route[0].lon)
  if (!p0) return null
  const im = d.meta.moonIllum
  const N = im.size
  const grid = d.illum[p0.pole]
  const reachPx = (maxRangeKm * 1000) / im.pixelM
  // Rotanın kapladığı kutuyu menzil kadar genişlet
  let lMin = Infinity, lMax = -Infinity, sMin = Infinity, sMax = -Infinity
  for (const s of current.samples) {
    const q = polarPixel(d, s.p.lat, s.p.lon)
    if (!q) continue
    lMin = Math.min(lMin, q.line); lMax = Math.max(lMax, q.line)
    sMin = Math.min(sMin, q.samp); sMax = Math.max(sMax, q.samp)
  }
  const cells: number[] = []
  const thr = minSun * 250
  for (let l = Math.max(0, Math.floor(lMin - reachPx)); l <= Math.min(N - 1, Math.ceil(lMax + reachPx)); l++)
    for (let s = Math.max(0, Math.floor(sMin - reachPx)); s <= Math.min(N - 1, Math.ceil(sMax + reachPx)); s++)
      if (grid[l * N + s] >= thr) cells.push(l * N + s)
  cells.sort((a, b) => grid[b] - grid[a])

  // Seyrek örneklenmiş açık noktalar üzerinden hızlı puanlama
  const probe = open.filter((_, i) => i % Math.max(1, Math.floor(open.length / 60)) === 0)
  const want = opts.candidates ?? 150
  const chosen: { l: number; s: number }[] = []
  let best: { pt: Pt; score: number; sun: number } | null = null
  for (const i of cells) {
    if (chosen.length >= want) break
    const l = Math.floor(i / N)
    const s = i % N
    if (chosen.some((c) => (c.l - l) ** 2 + (c.s - s) ** 2 < 16)) continue
    chosen.push({ l, s })
    const pt = polarToLatLon(d, p0.pole, l, s)
    // Mevcut kulelere çok yakın yer, yeni bir bakış açısı sağlamaz (240 m'lik harita hassasiyetinin içinde kalır)
    if (towers.some((t) => angularDistance(t, pt) * R_KM < minSepKm)) continue
    let score = 0
    for (const o of probe) if (visibleFrom(d, pt, o.p, cfg, maxRangeKm)) score++
    const sun = grid[i] / 250
    if (score > 0 && (!best || score > best.score || (score === best.score && sun > best.sun))) best = { pt, score, sun }
  }
  if (!best) return null
  return {
    pt: best.pt,
    sunFraction: sampleIllumination(d, best.pt.lat, best.pt.lon) ?? best.sun,
    coverage: routeCoverage(d, [...towers, best.pt], route, cfg, maxRangeKm),
  }
}

/** Örnek rota: Shackleton krateri tabanında, kalıcı gölgede ~5 km'lik bir gezinti */
export const SAMPLE_ROUTES: { name: [string, string]; pts: Pt[] }[] = [
  {
    name: ['Shackleton tabanında gezinti', 'Traverse on the Shackleton floor'],
    pts: [
      { lat: -89.62, lon: 118 },
      { lat: -89.67, lon: 129.78 },
      { lat: -89.72, lon: 141 },
      { lat: -89.7, lon: 155 },
    ],
  },
]
