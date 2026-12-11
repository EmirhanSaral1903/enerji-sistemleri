import { describe, expect, test } from 'vitest'
import { angularDistance, DEFAULT_BEAM, BEAM_SCENARIOS } from '../src/beam'
import { sampleIllumination } from '../src/data'
import { routeCoverage, sampleRoute, SAMPLE_ROUTES, suggestTower } from '../src/route'
import { loadTestData } from './loadData'

const d = loadTestData()
const route = SAMPLE_ROUTES[0].pts
const rim = BEAM_SCENARIOS.moon[0].tx

describe('gezgin rotası', () => {
  test('örnek rota kalıcı gölgede ve ~100 m aralıkla örneklenir', () => {
    for (const p of route) expect(sampleIllumination(d, p.lat, p.lon)).toBe(0)
    const s = sampleRoute(route)
    const len = s[s.length - 1].distKm
    expect(len).toBeGreaterThan(3)
    expect(len).toBeLessThan(12)
    expect(s.length).toBeGreaterThan(len * 9)
  })

  test('kule eklemek kapsamayı azaltmaz, öneri kapsamayı artırır', () => {
    const cfg = { ...DEFAULT_BEAM, towerM: 50 }
    const one = routeCoverage(d, [rim], route, cfg)
    console.log('tek kule', one.coveredFrac, one.lengthKm, one.longestGapKm)
    expect(one.coveredFrac).toBeGreaterThanOrEqual(0)
    expect(one.coveredFrac).toBeLessThanOrEqual(1)
    const t0 = performance.now()
    const sug = suggestTower(d, [rim], route, cfg)
    console.log('öneri ms', performance.now() - t0, sug && [sug.pt, sug.sunFraction, sug.coverage.coveredFrac])
    if (one.coveredFrac < 1) {
      expect(sug).not.toBeNull()
      expect(sug!.coverage.coveredFrac).toBeGreaterThan(one.coveredFrac)
      expect(sug!.sunFraction).toBeGreaterThanOrEqual(0.5)
      expect(angularDistance(sug!.pt, rim) * 1737.4).toBeGreaterThan(2)
    }
  }, 60000)
})
