import { describe, expect, test } from 'vitest'
import { BEAM_SCENARIOS, DEFAULT_BEAM } from '../src/beam'
import { computeHorizon } from '../src/horizon'
import { simulateMission, type MissionInput } from '../src/mission'
import { routeCoverage, SAMPLE_ROUTES } from '../src/route'
import { planRoute, routeProfile } from '../src/pathfind'
import { simulate, sizeSystem } from '../src/solar'
import { simulateTraverse } from '../src/traverse'
import { earthVisibility } from '../src/earth'
import { surfaceSlope } from '../src/horizon'
import { loadTestData } from './loadData'

const d = loadTestData()
const START = Date.parse('2026-12-11T00:00:00Z')

const base = (over: Partial<MissionInput>): MissionInput => ({
  body: 'moon',
  lat: 0,
  lon: 0,
  startMs: START,
  days: 365,
  panel: 'takip',
  efficiency: 0.3,
  thermalFactor: 1,
  loadKW: 10,
  panelAreaM2: 100,
  storageKWh: 5000,
  heaterW: 0,
  ...over,
})

describe('görev takvimi', () => {
  test('Ay ekvatoru: her sinodik ayda ~14,8 günlük bir gece', () => {
    const r = simulateMission(base({ lat: 0.67, lon: 23.47 }))
    expect(r.longestDark!.hours / 24).toBeGreaterThan(14.2)
    expect(r.longestDark!.hours / 24).toBeLessThan(15.3)
    expect(r.darkSpells).toBeGreaterThanOrEqual(12)
    expect(r.darkSpells).toBeLessThanOrEqual(13)
    expect(r.sunFraction).toBeGreaterThan(0.48)
    expect(r.sunFraction).toBeLessThan(0.52)
    for (const v of r.soc) expect(v >= 0 && v <= 1).toBe(true)
  })

  test('Mars, Jezero: her sol bir gece, gece ~12 saat', () => {
    const r = simulateMission(base({ body: 'mars', lat: 18.44, lon: 77.45, days: 30, elevationM: -2600, panel: 'yatay', stepH: 0.5 }))
    const sols = (30 * 24) / 24.6597
    expect(Math.abs(r.darkSpells - sols)).toBeLessThanOrEqual(1.5)
    expect(r.longestDark!.hours).toBeGreaterThan(10)
    expect(r.longestDark!.hours).toBeLessThan(15)
  })

  test('connecting ridge: yıllık ortalamayla boyutlanan sistem kesinti yaşar, büyütülen yaşamaz', () => {
    const lat = -89.47
    const lon = -138.04
    const horizon = computeHorizon(d, lat, lon, 10)!
    const res = simulate('moon', lat, { panel: 'dikey', heightM: 10, tau: 0, efficiency: 0.3, horizonProfile: horizon, years: 3 })
    const size = sizeSystem(10, res)
    const m = base({ lat, lon, panel: 'dikey', thermalFactor: 1 - res.thermalLoss, horizon, panelAreaM2: size.panelAreaM2, storageKWh: size.storageKWh, heaterW: size.heaterW })
    const sized = simulateMission(m)
    // Gerçek takvimde güneş oranı yıllık simülasyona yakın
    expect(Math.abs(sized.sunFraction - res.sunFraction)).toBeLessThan(0.05)
    expect(sized.firstDark).not.toBeNull()
    const big = simulateMission({ ...m, panelAreaM2: size.panelAreaM2 * 2, storageKWh: size.storageKWh * 1.5 })
    expect(big.unmetH).toBe(0)
    expect(big.minSoc).toBeGreaterThan(0)
  }, 30000)

  test('eğimli zemin ve arazi ışınımıyla yıllık analiz ve görev takvimi aynı zemin sıcaklığını verir', () => {
    const lat = -89.47
    const lon = -138.04
    const horizon = computeHorizon(d, lat, lon, 10)!
    const groundHorizon = computeHorizon(d, lat, lon, 0, true)!
    const slope = surfaceSlope(d, lat, lon)
    const res = simulate('moon', lat, { panel: 'dikey', heightM: 10, tau: 0, efficiency: 0.3, horizonProfile: horizon, groundHorizonProfile: groundHorizon, years: 3, regolith: true, slope, terrainIR: true })
    const mean = (over: Partial<MissionInput>) => {
      const k = simulateMission(base({ lat, lon, panel: 'dikey', horizon, thermal: true, boxAreaM2: 10, ...over })).thermal!.surfK
      return k.reduce((a, b) => a + b, 0) / k.length
    }
    const sloped = mean({ groundHorizon, slope })
    expect(Math.abs(sloped - res.meanSurfK!)).toBeLessThan(8)
    // Yatay zemin varsayımı bu sırtı belirgin biçimde soğuk gösterir
    expect(sloped - mean({})).toBeGreaterThan(8)
  }, 30000)

  test('yıllık boyutlandırma ile görev takvimi aynı regolit modelini kullanır: ısıtıcı enerjisi uyuşur', () => {
    const lat = -89.47
    const lon = -138.04
    const horizon = computeHorizon(d, lat, lon, 10)!
    const res = simulate('moon', lat, { panel: 'dikey', heightM: 10, tau: 0, efficiency: 0.3, horizonProfile: horizon, years: 3, regolith: true })
    expect(res.minSurfK!).toBeLessThan(res.nightTempK)
    expect(res.maxSurfK!).toBeGreaterThan(150)
    const size = sizeSystem(10, res)
    const annualKWh = ((size.heaterW * (1 - res.sunFraction) + size.boxAreaM2 * res.heaterLitWPerM2 * res.sunFraction) * 8766) / 1000
    const m = simulateMission(
      base({ lat, lon, panel: 'dikey', horizon, panelAreaM2: size.panelAreaM2, storageKWh: size.storageKWh, heaterW: size.heaterW, thermal: true, boxAreaM2: size.boxAreaM2 }),
    )
    const ratio = annualKWh / m.thermal!.heaterKWh
    expect(ratio).toBeGreaterThan(0.75)
    expect(ratio).toBeLessThan(1.33)
  }, 30000)

  test('Mars, Jezero: yıllık modelin gece sıcaklığı saatlik modelle uyumlu', () => {
    const res = simulate('mars', 18.44, { panel: 'yatay', heightM: -2600, tau: 0.5, efficiency: 0.3, regolith: true })
    expect(res.minSurfK!).toBeGreaterThan(160)
    expect(res.minSurfK!).toBeLessThan(200)
    expect(res.maxSurfK!).toBeGreaterThan(245)
    expect(res.maxSurfK!).toBeLessThan(300)
    expect(res.heaterWPerM2).toBeGreaterThan(res.heaterLitWPerM2)
  })
})

describe('zamanlı gezinti', () => {
  const route = SAMPLE_ROUTES[0].pts
  const rim = BEAM_SCENARIOS.moon[0].tx
  const common = { data: d, towers: [rim], route, cfg: { ...DEFAULT_BEAM, towerM: 50 }, speedKmh: 0.3, driveW: 450, idleW: 150, batteryKWh: 5, towerStorage: false, terrain: false }

  test('kule güneşteyken gezgin rotayı tamamlar', () => {
    const r = simulateTraverse({ ...common, startMs: Date.parse('2026-12-11T12:00:00Z') })
    expect(r.outcome).toBe('arrived')
    expect(r.hours).toBeGreaterThan(r.lengthKm / 0.3 - 0.2)
    expect(r.receivedKWh).toBeGreaterThan(0)
    expect(r.towerSun[0]).toBeGreaterThan(0.9)
  })

  test('kule karanlıkken gezgin bekler; gece deposu beklemeyi kaldırır', () => {
    const start = Date.parse('2027-04-29T00:00:00Z')
    const dark = simulateTraverse({ ...common, startMs: start, batteryKWh: 10, speedKmh: 0.1 })
    expect(dark.towerSun[0]).toBeLessThan(0.6)
    expect(dark.waitDarkH).toBeGreaterThan(0)
    const stored = simulateTraverse({ ...common, startMs: start, batteryKWh: 10, speedKmh: 0.1, towerStorage: true })
    expect(stored.outcome).toBe('arrived')
    expect(stored.waitDarkH).toBe(0)
    expect(stored.hours).toBeLessThan(dark.hours)
  }, 30000)

  test('kör parçaya yetmeyen batarya gezgini mahsur bırakır', () => {
    const r = simulateTraverse({ ...common, startMs: Date.parse('2026-12-11T12:00:00Z'), batteryKWh: 2, speedKmh: 0.1 })
    expect(r.outcome).toBe('stranded')
    expect(r.strandedAt).not.toBeNull()
  })
})

describe('eğime duyarlı rota', () => {
  const route = SAMPLE_ROUTES[0].pts
  const rim = BEAM_SCENARIOS.moon[0].tx
  const cfg = { ...DEFAULT_BEAM, towerM: 50 }
  const common = { data: d, towers: [rim], cfg, speedKmh: 0.3, driveW: 450, idleW: 150, batteryKWh: 5, towerStorage: false, startMs: Date.parse('2026-12-11T12:00:00Z') }

  test('A* rotası eğim sınırına uyar ve kör parçalardan kaçınır', () => {
    const straight = routeProfile(d, route)
    expect(straight.maxSlopeDeg).toBeGreaterThan(20)
    const plan = planRoute(d, route, { maxSlopeDeg: 15, towers: [rim], cfg })!
    expect(plan.failedLeg).toBeNull()
    expect(plan.profile.maxSlopeDeg).toBeLessThan(15 * 1.15)
    expect(plan.pts[0]).toEqual(route[0])
    expect(plan.pts[plan.pts.length - 1]).toEqual(route[route.length - 1])
    expect(routeCoverage(d, [rim], plan.pts, cfg).coveredFrac).toBeGreaterThan(routeCoverage(d, [rim], route, cfg).coveredFrac + 0.15)
  })

  test('dik düz rotada gezgin mahsur kalır, planlanan rotada varır', () => {
    const straight = simulateTraverse({ ...common, route })
    expect(straight.maxSlopeDeg).toBeGreaterThan(20)
    expect(straight.climbKWh).toBeGreaterThan(0)
    expect(straight.outcome).toBe('stranded')
    const plan = planRoute(d, route, { maxSlopeDeg: 15, towers: [rim], cfg })!
    const r = simulateTraverse({ ...common, route: plan.pts })
    expect(r.outcome).toBe('arrived')
    expect(r.slowFactor).toBeGreaterThan(1)
  })

  test('geçilemeyen eğim sınırında bacak başarısız olur', () => {
    const plan = planRoute(d, route, { maxSlopeDeg: 3 })!
    expect(plan.failedLeg).not.toBeNull()
  })
})

describe('Dünya görünürlüğü', () => {
  test('yakın yüzün ortasında Dünya hep görünür, arka yüzde hiç görünmez', () => {
    expect(earthVisibility(0, 0, null, START, 60).fraction).toBe(1)
    expect(earthVisibility(0, 180, null, START, 60).fraction).toBe(0)
  })
  test('güney kutbu: Dünya ufkun etrafında gidip gelir; Shackleton kenarında kesinti olur', () => {
    const p = BEAM_SCENARIOS.moon[0].tx
    const h = computeHorizon(d, p.lat, p.lon, 10)
    const r = earthVisibility(p.lat, p.lon, h, START, 365)
    expect(r.fraction).toBeGreaterThan(0.2)
    expect(r.fraction).toBeLessThan(1)
    expect(r.outages).toBeGreaterThan(5)
    // Librasyonun yükseklik salınımı ±7° civarı
    const els = r.track.map((t) => t.el)
    expect(Math.max(...els) - Math.min(...els)).toBeGreaterThan(9)
  })
})

describe('2018 toz fırtınası', () => {
  test("Opportunity'nin yerinde doruk günü üretim fırtına öncesinin %2–10'u (gerçekte 22/645 ≈ %3,4)", () => {
    const m = base({ body: 'mars', lat: -2.28, lon: -5.47, elevationM: -1400, panel: 'yatay', startMs: Date.parse('2018-05-01T00:00:00Z'), days: 180, stepH: 0.5, storm2018: true, loadKW: 0, panelAreaM2: 1 })
    const r = simulateMission(m)
    const mean = (fromIso: string, days: number) => {
      const i0 = (Date.parse(fromIso) - m.startMs) / 1800e3
      let s = 0
      for (let i = i0; i < i0 + days * 48; i++) s += r.genKW[i]
      return s / (days * 48)
    }
    const ratio = mean('2018-06-09T00:00:00Z', 3) / mean('2018-05-08T00:00:00Z', 15)
    expect(r.tauMax).toBeGreaterThan(9)
    expect(ratio).toBeGreaterThan(0.02)
    expect(ratio).toBeLessThan(0.1)
    const calm = simulateMission({ ...m, storm2018: false })
    expect(calm.tauMax).toBeLessThan(2)
  })
})
