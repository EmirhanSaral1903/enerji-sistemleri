import { describe, expect, test } from 'vitest'
import { lineOfSight, DEFAULT_BEAM } from '../src/beam'
import { evaluateSite, findCandidates, rankSites, SITE_TARGETS, slopeAt, type SiteQuery } from '../src/siteFinder'
import { loadTestData } from './loadData'

const d = loadTestData()
const run = (q: SiteQuery) => rankSites(findCandidates(d, q).map((p) => evaluateSite(d, q, p)!).filter(Boolean), q)

describe('en iyi yeri bul', () => {
  test('yerel yük: en iyi adaylar çok aydınlık ve kütleye göre sıralı', () => {
    const q: SiteQuery = { pole: 's', loadKW: 10, towerM: 20, target: null, radiusKm: 30, requireLos: false, maxSlopeDeg: 15 }
    const r = run(q)
    expect(r.length).toBeGreaterThanOrEqual(5)
    expect(r[0].visibleFraction).toBeGreaterThan(0.85)
    for (let i = 1; i < r.length; i++) expect(r[i].totalMassKg).toBeGreaterThanOrEqual(r[i - 1].totalMassKg)
  }, 60000)

  test('Shackleton tabanı hedefi: tüm sonuçlar görüş hattı açık, eğim ve mesafe sınırında', () => {
    const q: SiteQuery = { pole: 's', loadKW: 10, towerM: 20, target: SITE_TARGETS.s[0].pt, radiusKm: 30, requireLos: true, maxSlopeDeg: 15 }
    const r = run(q)
    expect(r.length).toBeGreaterThan(0)
    for (const s of r) {
      expect(s.losClear).toBe(true)
      expect(lineOfSight(d, 'moon', s, q.target!, { ...DEFAULT_BEAM, towerM: 20 }).clear).toBe(true)
      expect(s.distanceKm!).toBeLessThanOrEqual(30.5)
      expect(slopeAt(d, s.lat, s.lon)).toBeLessThanOrEqual(15)
      // Işınlama kaybı santralin gücünü büyütür
      expect(s.sourceKW).toBeGreaterThan(q.loadKW * 4)
    }
  }, 60000)
})
