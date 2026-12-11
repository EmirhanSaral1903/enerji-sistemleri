import { describe, expect, test } from 'vitest'
import { BEAM_SCENARIOS, DEFAULT_BEAM } from '../src/beam'
import { computeHorizon } from '../src/horizon'
import { simulateMission, type MissionInput } from '../src/mission'
import { SAMPLE_ROUTES } from '../src/route'
import { simulate, sizeSystem } from '../src/solar'
import { simulateTraverse } from '../src/traverse'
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
})

describe('zamanlı gezinti', () => {
  const route = SAMPLE_ROUTES[0].pts
  const rim = BEAM_SCENARIOS.moon[0].tx
  const common = { data: d, towers: [rim], route, cfg: { ...DEFAULT_BEAM, towerM: 50 }, speedKmh: 0.3, driveW: 450, idleW: 150, batteryKWh: 5, towerStorage: false }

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
