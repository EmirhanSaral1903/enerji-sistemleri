import { describe, expect, test } from 'vitest'
import { analyzeRegion, ARTEMIS_REGIONS } from '../src/artemis'
import { loadTestData } from './loadData'

const d = loadTestData()

describe('Artemis III bölgeleri', () => {
  test('kutup haritası içindeki bölgelerde aydınlık nokta ve kalıcı gölge bulunur', () => {
    const all = ARTEMIS_REGIONS.map((r) => analyzeRegion(d, r))
    const covered = all.filter((a) => a.covered)
    expect(covered.length).toBeGreaterThanOrEqual(7)
    for (const a of covered) {
      expect(a.best).not.toBeNull()
      expect(a.bestSun).toBeGreaterThan(0.3)
      expect(a.bestSlopeDeg).toBeLessThanOrEqual(10.5)
    }
    // Cabeus B ve Nobile Rim 2 kutup haritasının dışında
    expect(all.find((a) => a.region.id === 'cabeus-b')!.covered).toBe(false)
    expect(all.find((a) => a.region.id === 'nobile-2')!.covered).toBe(false)
    // Slater Ovası çevresinde geniş kalıcı gölge ve 50 m kuleyle ulaşılabilen bir gölge var
    const slater = all.find((a) => a.region.id === 'slater')!
    expect(slater.psrKm2).toBeGreaterThan(20)
    expect(slater.reachablePsrKm).toBeLessThan(15)
    // Malapert Masifi Dünya'ya bakan bir zirve: Dünya hiç kaybolmaz
    expect(all.find((a) => a.region.id === 'malapert')!.earthFraction).toBeGreaterThan(0.98)
    for (const a of covered) expect(a.score).toBeGreaterThan(0)
  }, 60000)
})
