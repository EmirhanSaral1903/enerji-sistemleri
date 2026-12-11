import { describe, expect, test } from 'vitest'
import { payback, stationMass, sunOnlyPanelKg } from '../src/economics'
import { analyzeRegion, ARTEMIS_REGIONS } from '../src/artemis'
import { analyzeMarsSite, MARS_SITES } from '../src/marsIce'
import { loadTestData } from './loadData'

const d = loadTestData()

describe('ISRU başa baş', () => {
  test('başa baş süresi taşıma fiyatından bağımsızdır, ömür boyu birim maliyet fiyatla orantılıdır', () => {
    const a = payback(3000, 1500, 1.2e6)
    const b = payback(3000, 1500, 50e3)
    expect(a.years).toBe(2)
    expect(b.years).toBe(2)
    expect(a.localPerKg / b.localPerKg).toBeCloseTo(24, 5)
    expect(a.advantage).toBe(5)
    expect(payback(3000, 0, 1e6).years).toBe(Infinity)
  })

  test('istasyon kütlesi bileşenlerin toplamıdır, yakıt modu elektroliz ekler', () => {
    const base = { towerM: 50, laserKW: 10, plantKW: 2, powerSystemKg: sunOnlyPanelKg(10), rovers: 1 }
    const w = stationMass(base)
    const p = stationMass({ ...base, propellant: true })
    expect(w.totalKg).toBeCloseTo(w.items.reduce((s, i) => s + i.kg, 0))
    expect(p.totalKg).toBeGreaterThan(w.totalKg)
    // 10 kW'lık güneş paneli ~2,5 kg/m² ile ~60–80 kg
    expect(sunOnlyPanelKg(10)).toBeGreaterThan(50)
    expect(sunOnlyPanelKg(10)).toBeLessThan(90)
  })

  test.skipIf(!d.diviner)('Artemis: ışınla buza ulaşılan bölgelerde istasyon birkaç yılda kendini çıkarır', () => {
    const r = analyzeRegion(d, ARTEMIS_REGIONS.find((x) => x.id === 'mouton')!)
    expect(r.station).not.toBeNull()
    expect(r.station!.waterKgYr).toBeGreaterThan(1000)
    expect(r.station!.paybackYears).toBeGreaterThan(0.2)
    expect(r.station!.paybackYears).toBeLessThan(10)
  }, 30000)

  test.skipIf(!d.marsIce)('Mars: buz ovasında fabrika var, Jezero’da buz olmadığı için yok', () => {
    const a = analyzeMarsSite(d, MARS_SITES.find((s) => s.id === 'arcadia')!)
    const j = analyzeMarsSite(d, MARS_SITES.find((s) => s.id === 'jezero')!)
    expect(a.station!.paybackYears).toBeLessThan(5)
    expect(j.station).toBeNull()
  })
})
