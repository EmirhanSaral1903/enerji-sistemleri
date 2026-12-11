import { describe, expect, test } from 'vitest'
import { analyzeMarsSite, ICE_STRONG, MARS_SITES, sampleMarsIce, surveyMarsIce } from '../src/marsIce'
import { loadTestData } from './loadData'

const d = loadTestData()

describe.skipIf(!d.marsIce)('Mars su buzu (SWIM 2.0)', () => {
  test('Arcadia ovası sığ buzla tutarlı, Gale ve Hellas tabanı değil', () => {
    expect(sampleMarsIce(d, 45, -150)!.c01!).toBeGreaterThan(ICE_STRONG)
    expect(sampleMarsIce(d, 18.44, 77.45)!.c01!).toBeLessThan(0)
    expect(sampleMarsIce(d, 70, 0)).toBeNull()
  })

  test('Arcadia çevresinde geniş güçlü buz alanı, Jezero çevresinde yok', () => {
    const a = surveyMarsIce(d, { lat: 40, lon: -164 })!
    expect(a.strongKm2).toBeGreaterThan(300)
    expect(a.nearest!.km).toBeLessThan(30)
    const j = surveyMarsIce(d, { lat: 18.44, lon: 77.45 })!
    expect(j.strongKm2).toBe(0)
  })

  test('iniş adayları: buz ovaları rover bölgelerinden yüksek puan alır', () => {
    const rows = MARS_SITES.map((s) => analyzeMarsSite(d, s))
    const by = (id: string) => rows.find((r) => r.site.id === id)!
    expect(by('arcadia').score).toBeGreaterThan(by('jezero').score)
    expect(by('arcadia').score).toBeGreaterThan(by('gale').score)
    // Ekvatorda güneş daha bol
    expect(by('gale').meanW).toBeGreaterThan(by('arcadia').meanW)
    // Sığ buzu olan yerde su enerjisi, yalnızca derin buzu olan yerden düşük
    expect(by('arcadia').waterKWhPerKg!).toBeLessThanOrEqual(by('phlegra').waterKWhPerKg!)
    expect(by('jezero').waterKWhPerKg).toBeNull()
    for (const r of rows) {
      expect(r.score).toBeGreaterThanOrEqual(0)
      expect(r.score).toBeLessThanOrEqual(1)
    }
  })
})
