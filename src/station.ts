import { angularDistance, beamBudget, type BeamConfig, type Pt } from './beam'
import { BODIES } from './bodies'
import type { NasaData } from './data'
import { moonGeometry, sunAltAz } from './ephemeris'
import { computeHorizon, horizonAt } from './horizon'
import { waterEnergy, type IsruParams } from './isru'
import { planRoute, type PlannedRoute } from './pathfind'

/*
 * Su üretim istasyonu: bu projedeki parçaları tek görevde birleştirir.
 *
 *  - Güneşli kenardaki kule (seçilen nokta) lazerle buzlu hücredeki fabrikayı besler. Kule kendi arazi ufkuna göre
 *    karanlıktaysa ışın kesilir (kulede gece deposu yoksa).
 *  - Fabrika gelen enerjiyle regoliti kazıp ısıtır ve suyu ayırır (isru.ts).
 *  - Gezgin suyu A* ile planlanan, eğime uygun ve ışının ulaştığı rotadan üsse (kule yanına) taşır. Gidiş-dönüş
 *    enerjisi (sürüş + tırmanış) fabrikanın enerjisinden düşülür; tek gezginin yetişemediği durumda kaç gezgin
 *    gerektiği hesaplanır.
 */

export interface RoverParams {
  payloadKg: number
  speedKmh: number
  driveW: number
  massKg: number
}

export const DEFAULT_ROVER: RoverParams = { payloadKg: 100, speedKmh: 0.3, driveW: 450, massKg: 500 }

export interface StationInput {
  tower: Pt
  ice: Pt
  iceDepthM: number
  iceTavgK: number
  cfg: BeamConfig
  towerStorage: boolean
  startMs: number
  days: number
  isru: IsruParams
  rover?: RoverParams
  maxSlopeDeg?: number
  stepH?: number
}

export interface StationResult {
  startMs: number
  stepH: number
  /** Her adımda fabrikaya ulaşan güç (kW) ve birikmiş su (kg) */
  beamKW: Float32Array
  waterKg: Float32Array
  totalWaterKg: number
  /** Elektrolizle yakıta çevrilirse (aynı enerjiyle) */
  propellantKg: number
  /** Işının açık olduğu zaman oranı */
  uptime: number
  deliveredKW: number
  distanceKm: number
  kWhPerKg: number
  route: PlannedRoute | null
  haul: {
    kmOneWay: number
    hoursPerTrip: number
    kWhPerTrip: number
    trips: number
    /** Tek gezginin zamanının ne kadarı yolda geçer; 1'den büyükse birden çok gezgin gerekir */
    roverLoad: number
    roversNeeded: number
  }
}

const DEG = Math.PI / 180
const R_KM = BODIES.moon.radiusKm

export function simulateStation(d: NasaData, s: StationInput): StationResult {
  const stepH = s.stepH ?? 1
  const n = Math.max(1, Math.round((s.days * 24) / stepH))
  const rover = s.rover ?? DEFAULT_ROVER
  const distanceKm = angularDistance(s.tower, s.ice) * R_KM
  const deliveredKW = beamBudget('moon', distanceKm, s.cfg).deliveredKW
  const water = waterEnergy(s.iceDepthM, s.iceTavgK, s.isru)

  // Taşıma rotası: üsten buza, kulenin ışınının ulaştığı yerlerden
  const route = planRoute(d, [s.tower, s.ice], { maxSlopeDeg: s.maxSlopeDeg ?? 15, towers: [s.tower], cfg: s.cfg })
  const kmOneWay = route?.profile.lengthKm ?? distanceKm
  const climbM = (route?.profile.climbM ?? 0) + (route?.profile.descentM ?? 0) // gidiş + dönüş toplam tırmanış
  const hoursPerTrip = (2 * kmOneWay) / rover.speedKmh
  const kWhPerTrip = (hoursPerTrip * rover.driveW) / 1000 + (rover.massKg * 1.62 * climbM) / 0.5 / 3.6e6
  const haulPerKg = kWhPerTrip / rover.payloadKg
  const perKg = water.kWhPerKg + haulPerKg

  const horizon = computeHorizon(d, s.tower.lat, s.tower.lon, s.cfg.towerM)
  const beamKW = new Float32Array(n)
  const waterKg = new Float32Array(n)
  let total = 0
  let on = 0
  let energy = 0
  for (let i = 0; i < n; i++) {
    const t = s.startMs + i * stepH * 3600e3
    let lit = s.towerStorage
    if (!lit) {
      const g = moonGeometry(t)
      const { el, az } = sunAltAz(g.sun, s.tower.lat, s.tower.lon)
      lit = g.sunVisible > 0.5 && (horizon ? el > horizonAt(horizon, az * DEG) / DEG : el > 0)
    }
    const p = lit ? deliveredKW : 0
    if (lit) on++
    beamKW[i] = p
    energy += p * stepH
    total += (p * stepH) / perKg
    waterKg[i] = total
  }
  const trips = total / rover.payloadKg
  const roverLoad = (trips * hoursPerTrip) / (s.days * 24)
  return {
    startMs: s.startMs,
    stepH,
    beamKW,
    waterKg,
    totalWaterKg: total,
    propellantKg: energy / (water.withElectrolysisKWh + haulPerKg),
    uptime: on / n,
    deliveredKW,
    distanceKm,
    kWhPerKg: perKg,
    route,
    haul: { kmOneWay, hoursPerTrip, kWhPerTrip, trips, roverLoad, roversNeeded: Math.max(1, Math.ceil(roverLoad)) },
  }
}
