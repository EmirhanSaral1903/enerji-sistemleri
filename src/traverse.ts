import { angularDistance, beamBudget, type BeamConfig, type Pt } from './beam'
import { BODIES } from './bodies'
import type { NasaData } from './data'
import { moonGeometry, sunAltAz } from './ephemeris'
import { computeHorizon, horizonAt } from './horizon'
import { sampleRoute, visibleFrom } from './route'

/*
 * Zamanlı gezinti: rota boyunca ilerleyen gezginin enerji bütçesi.
 *
 * Kuleler güneşle çalışır; kule kendi ufkuna göre karanlıktaysa (ve deposu yoksa) ışın gönderemez. Gezgin
 * kalıcı gölgede olduğu için tek enerji kaynağı ışındır. Kural:
 *  - Sürüş: yük = sürüş gücü. Batarya yedek seviyesine inince ve ışın varsa durup şarj eder.
 *  - Şarj: dolana kadar bekler (bekleme gücü). Işın kesilirse bekler; batarya biterse "hayatta kalma" açığı yazılır.
 *  - Kör noktada batarya biterse gezgin mahsur kalır: ışın oraya hiç ulaşmaz.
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
  // Önündeki kör parçanın uzunluğu: gezgin kör parçaya girmeden önce yetecek kadar şarj eder
  const covered = samples.map((_, i) => rx.some((a) => a[i] > 0))
  const blindAheadKm = new Float32Array(samples.length)
  for (let i = samples.length - 2; i >= 0; i--) {
    if (covered[i + 1]) blindAheadKm[i] = 0
    else {
      // i+1'den başlayan kör koşunun sonu
      let j = i + 1
      while (j < samples.length && !covered[j]) j++
      blindAheadKm[i] = samples[Math.min(j, samples.length - 1)].distKm - samples[i].distKm
    }
  }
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
    if (mode === 'drive' && covered[si] && blindAheadKm[si] > 0) {
      const needKWh = ((blindAheadKm[si] / inp.speedKmh) * inp.driveW) / 1000
      if (e < Math.min(cap * FULL, needKWh * 1.15)) mode = 'charge'
    }
    if (mode === 'charge' && e >= cap * FULL) mode = 'drive'
    const loadW = mode === 'drive' ? inp.driveW : inp.idleW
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
      pos += inp.speedKmh * stepH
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
  }
}
