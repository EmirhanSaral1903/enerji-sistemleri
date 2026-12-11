import { describe, expect, test } from 'vitest'
import { ensureMarsTiles, marsFineCovers, sampleElevation, sampleMarsFine, sampleTerrain } from '../src/data'
import { BEAM_SCENARIOS, DEFAULT_BEAM, lineOfSight } from '../src/beam'
import { diskTileFetcher, loadTestData } from './loadData'

describe('Mars 16 piksel/derece yükseklik', () => {
  test('parçalar yüklenmeden ayrıntılı örnekleme yok, yüklenince var', async () => {
    const d = loadTestData()
    const a = { lat: -4.5895, lon: 137.4417 }
    const b = { lat: -4.7, lon: 137.36 }
    d.marsTiles.clear()
    expect(sampleMarsFine(d, a.lat, a.lon)).toBeNull()
    expect(await ensureMarsTiles(d, a, b, diskTileFetcher)).toBe(true)
    expect(marsFineCovers(d, a, b)).toBe(true)
    expect(await ensureMarsTiles(d, a, b, diskTileFetcher)).toBe(false)
  })

  test('Curiosity iniş yeri ≈ −4501 m (ayrıntılı harita kaba haritadan yakın)', async () => {
    const d = loadTestData()
    const p = { lat: -4.5895, lon: 137.4417 }
    await ensureMarsTiles(d, p, p, diskTileFetcher)
    const fine = sampleTerrain(d, 'mars', p.lat, p.lon)
    const coarse = sampleElevation(d, 'mars', p.lat, p.lon)
    expect(Math.abs(fine - -4501)).toBeLessThan(150)
    expect(Math.abs(fine - -4501)).toBeLessThan(Math.abs(coarse - -4501) + 1)
  })

  test('Olympus Mons zirvesi (MOLA en yüksek nokta, 17,34° K 133,03° B) ≈ 21,2 km', async () => {
    const d = loadTestData()
    const p = { lat: 17.34375, lon: -133.03125 }
    await ensureMarsTiles(d, p, p, diskTileFetcher)
    expect(sampleMarsFine(d, p.lat, p.lon)!).toBeGreaterThan(21100)
    expect(sampleMarsFine(d, p.lat, p.lon)!).toBeLessThan(21300)
  })

  test('±180° boylamında parça sınırı doğru sarılır', async () => {
    const d = loadTestData()
    const a = { lat: 10, lon: 179.98 }
    const b = { lat: 10, lon: -179.98 }
    await ensureMarsTiles(d, a, b, diskTileFetcher)
    const va = sampleMarsFine(d, a.lat, a.lon)!
    const vb = sampleMarsFine(d, b.lat, b.lon)!
    expect(Math.abs(va - vb)).toBeLessThan(300)
  })

  test('Gale senaryosu ayrıntılı haritayla hesaplanır', async () => {
    const d = loadTestData()
    const sc = BEAM_SCENARIOS.mars[0]
    await ensureMarsTiles(d, sc.tx, sc.rx, diskTileFetcher)
    const los = lineOfSight(d, 'mars', sc.tx, sc.rx, DEFAULT_BEAM)
    expect(los.txElevM).toBeCloseTo(sampleMarsFine(d, sc.tx.lat, sc.tx.lon)!, 3)
  })
})
