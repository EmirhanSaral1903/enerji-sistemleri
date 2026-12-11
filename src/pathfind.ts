import type { BeamConfig, Pt } from './beam'
import { sampleTerrain, type NasaData } from './data'
import { sampleRoute, visibleFrom } from './route'

/*
 * Eğime duyarlı gezgin rotası (A*).
 *
 * Ay kutuplarındaki 240 m LOLA yükseklik ızgarasında 8 komşulu A* araması yapılır. Bir adımın maliyeti
 *   mesafe · (1 + 2·(eğim / en büyük eğim)²) · (ışın yoksa 1 + kör ceza)
 * Eğimi sınırı aşan adımlar geçilmez. Kuleler verildiğinde her hücre için kapsama hesabındaki görüş hattı testi
 * yapılır (gerektikçe, bir kez); kör hücreler pahalı olduğu için yol, ışının ulaştığı yerlerden geçmeyi tercih eder. Kullanıcının ara noktaları
 * korunur, aradaki her bacak ayrı aranır. 240 m hücre, bundan küçük kaya ve krater kenarlarını yumuşatır.
 */

export interface RouteProfile {
  lengthKm: number
  maxSlopeDeg: number
  meanSlopeDeg: number
  climbM: number
  descentM: number
  /** Örnek başına eğim (derece, gidiş yönünde işaretli: + yokuş yukarı) */
  slopes: Float32Array
  elev: Float32Array
}

export interface PlanOptions {
  maxSlopeDeg?: number
  towers?: Pt[]
  cfg?: BeamConfig
  /** Kör (ışın almayan) hücrelerin ek maliyeti; 0 = yalnız eğim */
  blindPenalty?: number
  maxRangeKm?: number
}

export interface PlannedRoute {
  pts: Pt[]
  profile: RouteProfile
  /** Arama başarısız olan bacak varsa sırası */
  failedLeg: number | null
}

const DEG = Math.PI / 180

/**
 * Rota boyunca ~120 m aralıkla yükseklik ve eğim. Eğim, verinin çözünürlüğüyle (240 m) tutarlı olsun diye iki komşu
 * örnek arasındaki (~240 m) farkla hesaplanır.
 */
export function routeProfile(d: NasaData, route: Pt[], stepKm = 0.12): RouteProfile {
  const s = sampleRoute(route, stepKm)
  const n = s.length
  const elev = new Float32Array(n)
  const slopes = new Float32Array(n)
  for (let i = 0; i < n; i++) elev[i] = sampleTerrain(d, 'moon', s[i].p.lat, s[i].p.lon)
  let maxS = 0
  let sumS = 0
  let climb = 0
  let descent = 0
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1)
    const b = Math.min(n - 1, i + 1)
    const dx = (s[b].distKm - s[a].distKm) * 1000
    const sl = dx > 1 ? Math.atan((elev[b] - elev[a]) / dx) / DEG : 0
    slopes[i] = sl
    if (Math.abs(sl) > maxS) maxS = Math.abs(sl)
    sumS += Math.abs(sl)
    if (i > 0) {
      const dz = elev[i] - elev[i - 1]
      if (dz > 0) climb += dz
      else descent -= dz
    }
  }
  return {
    lengthKm: n ? s[n - 1].distKm : 0,
    maxSlopeDeg: maxS,
    meanSlopeDeg: n ? sumS / n : 0,
    climbM: climb,
    descentM: descent,
    slopes,
    elev,
  }
}

interface Grid {
  dem: Int16Array
  N: number
  c: number
  px: number
  pole: 's' | 'n'
  R: number
}

function grid(d: NasaData, pole: 's' | 'n'): Grid | null {
  const m = d.meta.moonPolarDem
  if (!m || !d.polarDem) return null
  return { dem: d.polarDem[pole], N: m.size, c: m.centerPix, px: m.pixelM, pole, R: d.meta.moonIllum.radiusKm * 1000 }
}

function toPix(g: Grid, p: Pt): { l: number; s: number } {
  const south = g.pole === 's'
  const rho = (2 * g.R * Math.tan(Math.PI / 4 + ((south ? p.lat : -p.lat) * DEG) / 2)) / g.px
  const line = south ? g.c - rho * Math.cos(p.lon * DEG) : g.c + rho * Math.cos(p.lon * DEG)
  return { l: line, s: g.c + rho * Math.sin(p.lon * DEG) }
}

function toPt(g: Grid, l: number, s: number): Pt {
  const x = (s - g.c) * g.px
  const y = (g.pole === 's' ? g.c - l : l - g.c) * g.px
  const colat = (2 * Math.atan(Math.hypot(x, y) / (2 * g.R))) / DEG
  return { lat: g.pole === 's' ? -(90 - colat) : 90 - colat, lon: Math.atan2(x, y) / DEG }
}

/** İkili yığın (min-heap) */
class Heap {
  private k: number[] = []
  private v: number[] = []
  get size() {
    return this.k.length
  }
  push(key: number, val: number) {
    const k = this.k
    const v = this.v
    let i = k.length
    k.push(key)
    v.push(val)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (k[p] <= key) break
      k[i] = k[p]
      v[i] = v[p]
      i = p
    }
    k[i] = key
    v[i] = val
  }
  pop(): number {
    const k = this.k
    const v = this.v
    const top = v[0]
    const lk = k.pop()!
    const lv = v.pop()!
    const n = k.length
    if (n > 0) {
      let i = 0
      for (;;) {
        let c = 2 * i + 1
        if (c >= n) break
        if (c + 1 < n && k[c + 1] < k[c]) c++
        if (k[c] >= lk) break
        k[i] = k[c]
        v[i] = v[c]
        i = c
      }
      k[i] = lk
      v[i] = lv
    }
    return top
  }
}

const NB = [
  [-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1],
]

/** Bir bacak: iki nokta arasında A*; dönen yol hücre dizisidir (pencere koordinatı değil, küresel l,s) */
function searchLeg(
  g: Grid,
  a: { l: number; s: number },
  b: { l: number; s: number },
  tanMax: number,
  blind: ((l: number, s: number) => boolean) | null,
  penalty: number,
): [number, number][] | null {
  const dist = Math.hypot(a.l - b.l, a.s - b.s)
  const margin = Math.max(25, Math.ceil(dist * 0.6))
  const l0 = Math.max(1, Math.floor(Math.min(a.l, b.l) - margin))
  const s0 = Math.max(1, Math.floor(Math.min(a.s, b.s) - margin))
  const l1 = Math.min(g.N - 2, Math.ceil(Math.max(a.l, b.l) + margin))
  const s1 = Math.min(g.N - 2, Math.ceil(Math.max(a.s, b.s) + margin))
  const W = s1 - s0 + 1
  const H = l1 - l0 + 1
  if (W <= 0 || H <= 0) return null
  const idx = (l: number, s: number) => (l - l0) * W + (s - s0)
  const start = { l: Math.round(a.l), s: Math.round(a.s) }
  const goal = { l: Math.round(b.l), s: Math.round(b.s) }
  if (start.l < l0 || start.l > l1 || goal.l < l0 || goal.l > l1 || start.s < s0 || start.s > s1 || goal.s < s0 || goal.s > s1) return null
  const gScore = new Float64Array(W * H).fill(Infinity)
  const came = new Int32Array(W * H).fill(-1)
  const closed = new Uint8Array(W * H)
  const heap = new Heap()
  const si = idx(start.l, start.s)
  const gi = idx(goal.l, goal.s)
  gScore[si] = 0
  heap.push(Math.hypot(start.l - goal.l, start.s - goal.s) * g.px, si)
  const blindMul = (l: number, s: number) => (blind && blind(l, s) ? 1 + penalty : 1)

  while (heap.size) {
    const cur = heap.pop()
    if (closed[cur]) continue
    closed[cur] = 1
    if (cur === gi) break
    const cl = Math.floor(cur / W) + l0
    const cs = (cur % W) + s0
    const hz = g.dem[cl * g.N + cs]
    for (const [dl, ds] of NB) {
      const nl = cl + dl
      const ns = cs + ds
      if (nl < l0 || nl > l1 || ns < s0 || ns > s1) continue
      const ni = idx(nl, ns)
      if (closed[ni]) continue
      const run = (dl && ds ? Math.SQRT2 : 1) * g.px
      const tan = Math.abs(g.dem[nl * g.N + ns] - hz) / run
      if (tan > tanMax) continue
      const r = tan / tanMax
      const cost = run * (1 + 2 * r * r) * blindMul(nl, ns)
      const ng = gScore[cur] + cost
      if (ng < gScore[ni]) {
        gScore[ni] = ng
        came[ni] = cur
        heap.push(ng + Math.hypot(nl - goal.l, ns - goal.s) * g.px, ni)
      }
    }
  }
  if (!closed[gi]) return null
  const path: [number, number][] = []
  for (let c = gi; c !== -1; c = came[c]) path.push([Math.floor(c / W) + l0, (c % W) + s0])
  return path.reverse()
}

/** Doğru parçasına uzaklıkla sadeleştirme (Douglas–Peucker), piksel cinsinden tolerans */
function simplify(p: [number, number][], tol: number): [number, number][] {
  if (p.length < 3) return p
  const keep = new Uint8Array(p.length)
  keep[0] = keep[p.length - 1] = 1
  const stack: [number, number][] = [[0, p.length - 1]]
  while (stack.length) {
    const [i, j] = stack.pop()!
    const [al, as] = p[i]
    const [bl, bs] = p[j]
    const len = Math.hypot(bl - al, bs - as) || 1
    let best = -1
    let bi = -1
    for (let k = i + 1; k < j; k++) {
      const dd = Math.abs((bl - al) * (as - p[k][1]) - (al - p[k][0]) * (bs - as)) / len
      if (dd > best) {
        best = dd
        bi = k
      }
    }
    if (best > tol) {
      keep[bi] = 1
      stack.push([i, bi], [bi, j])
    }
  }
  return p.filter((_, k) => keep[k])
}

export function planRoute(d: NasaData, waypoints: Pt[], opts: PlanOptions = {}): PlannedRoute | null {
  if (waypoints.length < 2) return null
  const pole = waypoints[0].lat < 0 ? 's' : 'n'
  const g = grid(d, pole)
  if (!g) return null
  const tanMax = Math.tan((opts.maxSlopeDeg ?? 20) * DEG)
  const penalty = opts.blindPenalty ?? 1.5

  // Işın kapsaması: kapsama hesabıyla (route.ts) aynı görüş hattı testi, hücre başına bir kez hesaplanıp saklanır
  let blind: ((l: number, s: number) => boolean) | null = null
  if (opts.towers?.length && opts.cfg && penalty > 0) {
    const towers = opts.towers
    const cfg = opts.cfg
    const range = opts.maxRangeKm ?? 40
    const cache = new Int8Array(g.N * g.N)
    blind = (l, s) => {
      const i = l * g.N + s
      if (cache[i] === 0) {
        const p = toPt(g, l, s)
        cache[i] = towers.some((t) => visibleFrom(d, t, p, cfg, range)) ? 1 : 2
      }
      return cache[i] === 2
    }
  }

  const pts: Pt[] = [waypoints[0]]
  let failedLeg: number | null = null
  for (let k = 1; k < waypoints.length; k++) {
    const a = toPix(g, waypoints[k - 1])
    const b = toPix(g, waypoints[k])
    const path = searchLeg(g, a, b, tanMax, blind, penalty)
    if (!path) {
      if (failedLeg === null) failedLeg = k - 1
      pts.push(waypoints[k])
      continue
    }
    const simp = simplify(path, 0.4)
    // Uç hücreler yerine kullanıcının tam noktaları
    for (let i = 1; i < simp.length - 1; i++) pts.push(toPt(g, simp[i][0], simp[i][1]))
    pts.push(waypoints[k])
  }
  return { pts, profile: routeProfile(d, pts), failedLeg }
}
