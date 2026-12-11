import { describe, expect, test } from 'vitest'
import { sampleIce } from '../src/data'
import { surveyIce, DEFAULT_ISRU } from '../src/isru'
import { simulateStation } from '../src/station'
import { analyzeRegion, ARTEMIS_REGIONS } from '../src/artemis'
import { BEAM_SCENARIOS, DEFAULT_BEAM } from '../src/beam'
import { loadTestData } from './loadData'

const d = loadTestData()

describe.skipIf(!d.diviner)('LRO Diviner su buzu', () => {
  test('Shackleton tabanı soğuk tuzaktır, kenar sırtı değildir', () => {
    const floor = sampleIce(d, -89.67, 129.78)!
    expect(floor.tmaxK).toBeLessThan(110)
    expect(floor.iceDepthM).not.toBeNull()
    const ridge = sampleIce(d, BEAM_SCENARIOS.moon[0].tx.lat, BEAM_SCENARIOS.moon[0].tx.lon)!
    expect(ridge.tmaxK).toBeGreaterThan(150)
  })

  test('kenar kulesinden Shackleton buzuna ışın ulaşır', () => {
    const tx = BEAM_SCENARIOS.moon[0].tx
    const s = surveyIce(d, tx, { cfg: { ...DEFAULT_BEAM, towerM: 50 } })!
    expect(s.iceKm2).toBeGreaterThan(5)
    expect(s.surfaceIceKm2).toBeGreaterThan(0)
    expect(s.nearestReachable).not.toBeNull()
    expect(s.nearestReachable!.km).toBeLessThan(15)
  })

  test('Artemis: Haworth çevresinde buz var ve ışınla ulaşılıyor', () => {
    const r = analyzeRegion(d, ARTEMIS_REGIONS.find((x) => x.id === 'haworth')!)
    expect(r.iceKm2).toBeGreaterThan(1)
    expect(Number.isFinite(r.reachableIceKm)).toBe(true)
  }, 30000)
})

describe.skipIf(!d.diviner)('su üretim istasyonu', () => {
  const tower = BEAM_SCENARIOS.moon[0].tx
  const base = (powerKW: number, towerStorage: boolean) => {
    const cfg = { ...DEFAULT_BEAM, towerM: 50, powerKW }
    const s = surveyIce(d, tower, { cfg })!
    const ice = s.nearestReachable!
    return simulateStation(d, {
      tower, ice: ice.pt, iceDepthM: ice.depthM, iceTavgK: ice.tavgK,
      cfg, towerStorage, startMs: Date.UTC(2027, 0, 1), days: 365, isru: DEFAULT_ISRU,
    })
  }
  test('kenar kulesi yılda tonlarca su üretir, depolama artırır, güç rover sayısını büyütür', () => {
    const a = base(10, false)
    const b = base(10, true)
    const c = base(100, true)
    expect(a.totalWaterKg).toBeGreaterThan(1000)
    expect(a.route!.pts.length).toBeGreaterThan(1)
    expect(b.totalWaterKg).toBeGreaterThanOrEqual(a.totalWaterKg)
    expect(c.totalWaterKg).toBeGreaterThan(b.totalWaterKg * 5)
    expect(c.haul.roversNeeded).toBeGreaterThanOrEqual(a.haul.roversNeeded)
  })
})
