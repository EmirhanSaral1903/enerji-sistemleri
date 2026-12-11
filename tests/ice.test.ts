import { describe, expect, test } from 'vitest'
import { sampleIce } from '../src/data'
import { surveyIce } from '../src/isru'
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
