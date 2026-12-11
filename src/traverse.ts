import { angularDistance, beamBudget, type BeamConfig, type Pt } from './beam'
import { BODIES } from './bodies'
import type { NasaData } from './data'
import { moonGeometry, sunAltAz } from './ephemeris'
import { computeHorizon, horizonAt } from './horizon'
import { sampleRoute, visibleFrom } from './route'
import { routeProfile } from './pathfind'

/*
 * Zamanlı gezinti: rota boyunca ilerleyen gezginin enerji bütçesi.
 *
 * Kuleler güneşle çalışır; kule kendi ufkuna göre karanlıktaysa (ve deposu yoksa) ışın gönderemez. Gezgin
 * kalıcı gölgede olduğu için tek enerji kaynağı ışındır. Kural:
 *  - Sürüş: yük = sürüş gücü. Batarya yedek seviyesine inince ve ışın varsa durup şarj eder.
 *  - Şarj: dolana kadar bekler (bekleme gücü). Işın kesilirse bekler; batarya biterse "hayatta kalma" açığı yazılır.
 *  - Kör noktada batarya biterse gezgin mahsur kalır: ışın oraya hiç ulaşmaz.
 * Arazi (varsayılan açık): rota 240 m LOLA yüksekliğiyle örneklenir. Yokuşta tekerlek kayması hızı düşürür
 * (25° yokuşta %70, inişte %30 yavaşlama), tırmanış için m·g·v·sinθ / 0,5 ek güç çekilir (iniş geri kazanılmaz).
 */

export interface TraverseInput {
  data: NasaData
  towers: Pt[]
  route: Pt[]
  cfg: BeamConfig
  startMs: number
  speedKmh: number
  driveW: number
  idleW: number
  batteryKWh: number
  /** Kulenin geceyi geçirecek deposu var mı (varsa kule hep yayın yapar) */
  towerStorage: boolean
  maxRangeKm?: number
  maxDays?: number
  stepH?: number
  /** Eğimin hız ve güce etkisi (varsayılan açık) */
  terrain?: boolean
  /** Gezgin kütlesi, kg (VIPER ≈ 430 kg) */
  roverMassKg?: number
}

export type TraverseOutcome = 'arrived' | 'stranded' | 'timeout'

export interface TraverseResult {
  startMs: number
  stepH: number
  soc: Float32Array
  rxKW: Float32Array
  distKm: Float32Array
  short: Uint8Array
  outcome: TraverseOutcome
  /** Varış ya da bitiş anına kadar geçen süre (saat) */
  hours: number
  driveH: number
  chargeH: number
  /** Işın yokken beklenen süre (kule karanlıkta) */
  waitDarkH: number
  unmetH: number
  minSoc: number
  receivedKWh: number
  lengthKm: number
  /** Mahsur kalınan yer */
  strandedAt: Pt | null
  /** Kulelerin görev boyunca güneş alma oranı */
  towerSun: number[]
  /** Eğim yüzünden sürüş süresinin düz zemine göre katı */
  slowFactor: number
  maxSlopeDeg: number
  climbM: number
  /** Tırmanışa harcanan enerji, kWh */
  climbKWh: number
}

const DEG = Math.PI / 180
const R_KM = BODIES.moon.radiusKm
const RESERVE = 0.15
const FULL = 0.95

export function simulateTraverse(inp: TraverseInput): TraverseResult {
  const stepH = inp.stepH ?? 0.05
  const maxRangeKm = inp.maxRangeKm ?? 40
  const maxSteps = Math.round(((inp.maxDays ?? 30) * 24) / stepH)
  const samples = sampleRoute(inp.route)
  const lengthKm = samples.length ? samples[samples.length - 1].distKm : 0

  // Her kule ve rota örneği için alıcıya ulaşan güç (kW), görünmüyorsa 0
  const rx: Float32Array[] = inp.towers.map((t) => {
    const a = new Float32Array(samples.length)
    samples.forEach((s, i) => {
      if (visibleFrom(inp.data, t, s.p, inp.cfg, maxRangeKm)) a[i] = beamBudget('moon', angularDistance(t, s.p) * R_KM, inp.cfg).deliveredKW
    })
    return a
  })
  // Eğim: örnek başına hız çarpanı ve tırmanış gücü
  const ns = samples.length
  const speedF = new Float32Array(ns).fill(1)
  const climbW = new Float32Array(ns)
  let maxSlopeDeg = 0
  let climbM = 0
  if (inp.terrain !== false && ns > 1) {
    const prof = routeProfile(inp.data, inp.route, 0.1)
    const m = inp.roverMassKg ?? 500
    const gMoon = 1.62
    for (let i = 0; i < ns && i < prof.slopes.length; i++) {
      const th = prof.slopes[i]
      const r = Math.min(1, Math.abs(th) / 25)
      speedF[i] = Math.max(0.25, 1 - (th > 0 ? 0.7 : 0.3) * r * r)
      if (th > 0) climbW[i] = (m * gMoon * ((inp.speedKmh * speedF[i]) / 3.6) * Math.sin(th * DEG)) / 0.5
    }
    maxSlopeDeg = prof.maxSlopeDeg
    climbM = prof.climbM
  }
  // Önündeki kör parçayı geçmek için gereken enerji: gezgin kör parçaya girmeden önce yetecek kadar şarj eder
  const covered = samples.map((_, i) => rx.some((a) => a[i] > 0))
  const segKWh = (i: number) =>
    i + 1 < ns ? (((samples[i + 1].distKm - samples[i].distKm) / (inp.speedKmh * speedF[i])) * (inp.driveW + climbW[i])) / 1000 : 0
  const blindAheadKWh = new Float32Array(ns)
  for (let i = ns - 2; i >= 0; i--) blindAheadKWh[i] = covered[i + 1] ? 0 : segKWh(i) + blindAheadKWh[i + 1]
  const horizons = inp.towers.map((t) => computeHorizon(inp.data, t.lat, t.lon, inp.cfg.towerM))
  const towerLitCount = new Array(inp.towers.length).fill(0)

  const soc: number[] = []
  const rxKW: number[] = []
  const dist: number[] = []
  const short: number[] = []
  const cap = inp.batteryKWh
  let e = cap
  let pos = 0
  let si = 0
  let mode: 'drive' | 'charge' = 'drive'
  let driveH = 0
  let chargeH = 0
  let waitDarkH = 0
  let unmetH = 0
  let minSoc = 1
  let received = 0
  let outcome: TraverseOutcome = 'timeout'
  let strandedAt: Pt | null = null
  let steps = 0
  let climbKWh = 0

  for (; steps < maxSteps; steps++) {
    const t = inp.startMs + steps * stepH * 3600e3
    // Kuleler bu an güneş görüyor mu
    const g = moonGeometry(t)
    const sun = g.sun
    const lit = inp.towers.map((tw, k) => {
      const { el, az } = sunAltAz(sun, tw.lat, tw.lon)
      const h = horizons[k]
      const ok = g.sunVisible > 0.5 && (h ? el > horizonAt(h, az * DEG) / DEG : el > 0)
      if (ok) towerLitCount[k]++
      return ok || inp.towerStorage
    })
    while (si < samples.length - 1 && samples[si + 1].distKm <= pos) si++
    let p = 0
    for (let k = 0; k < rx.length; k++) if (lit[k] && rx[k][si] > p) p = rx[k][si]

    // Işının ulaştığı yerde (kule o an karanlık olsa bile) yedek seviyesinde durup şarjı bekler
    if (mode === 'drive' && e <= cap * RESERVE && covered[si] && p * 1000 < inp.driveW) mode = 'charge'
    if (mode === 'drive' && covered[si] && blindAheadKWh[si] > 0) {
      if (e < Math.min(cap * FULL, blindAheadKWh[si] * 1.15)) mode = 'charge'
    }
    if (mode === 'charge' && e >= cap * FULL) mode = 'drive'
    const loadW = mode === 'drive' ? inp.driveW + climbW[si] : inp.idleW
    if (mode === 'drive') climbKWh += (climbW[si] * stepH) / 1000
    let flag = 0
    e += ((p * 1000 - loadW) * stepH) / 1000
    if (e > cap) e = cap
    if (e <= 0) {
      e = 0
      flag = 1
      unmetH += stepH
      if (mode === 'drive' && p === 0 && rx.every((a) => a[si] === 0)) {
        // Kör noktada enerji bitti: hiçbir kulenin ışını buraya ulaşmaz
        outcome = 'stranded'
        strandedAt = samples[si]?.p ?? null
      }
      mode = 'charge'
    }
    if (mode === 'drive') {
      pos += inp.speedKmh * speedF[si] * stepH
      driveH += stepH
    } else if (p > 0) chargeH += stepH
    else waitDarkH += stepH
    received += p * stepH
    soc.push(e / cap)
    rxKW.push(p)
    dist.push(Math.min(pos, lengthKm))
    short.push(flag)
    if (e / cap < minSoc) minSoc = e / cap
    if (outcome === 'stranded') {
      steps++
      break
    }
    if (pos >= lengthKm) {
      outcome = 'arrived'
      steps++
      break
    }
  }

  return {
    startMs: inp.startMs,
    stepH,
    soc: Float32Array.from(soc),
    rxKW: Float32Array.from(rxKW),
    distKm: Float32Array.from(dist),
    short: Uint8Array.from(short),
    outcome,
    hours: steps * stepH,
    driveH,
    chargeH,
    waitDarkH,
    unmetH,
    minSoc,
    receivedKWh: received,
    lengthKm,
    strandedAt,
    towerSun: towerLitCount.map((c) => c / Math.max(1, steps)),
    slowFactor: driveH > 0 && outcome === 'arrived' ? (driveH * inp.speedKmh) / lengthKm : 1,
    maxSlopeDeg,
    climbM,
    climbKWh,
  }
}
