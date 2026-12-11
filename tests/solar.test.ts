import { describe, expect, test } from 'vitest'
import { marsDustTau, simulate, sizeSystem, type SimOptions } from '../src/solar'

const D = Math.PI / 180
const moon = (o: Partial<SimOptions> = {}): SimOptions => ({ panel: 'yatay', heightM: 0, tau: 0, efficiency: 0.3, ...o })
const mars = (o: Partial<SimOptions> = {}): SimOptions => ({ panel: 'yatay', heightM: 0, tau: 0.5, efficiency: 0.3, ...o })

describe('Ay güneş modeli', () => {
  test('ekvatorda güneş zamanın yarısında görünür, gece ~14,8 gün sürer', () => {
    const r = simulate('moon', 0.67, moon())
    expect(r.visibleFraction).toBeCloseTo(0.5, 1)
    expect(r.longestDarkH / 24).toBeGreaterThan(14.3)
    expect(r.longestDarkH / 24).toBeLessThan(15.3)
  })

  test('ekvatorda yatay panele düşen ortalama ≈ S/π', () => {
    const r = simulate('moon', 0, moon())
    expect(r.meanIncident).toBeGreaterThan(1361 / Math.PI - 15)
    expect(r.meanIncident).toBeLessThan(1361 / Math.PI + 15)
  })

  test('iki eksenli takip yatay panelden fazla üretir', () => {
    const a = simulate('moon', 30, moon())
    const b = simulate('moon', 30, moon({ panel: 'takip' }))
    expect(b.meanIncident).toBeGreaterThan(a.meanIncident * 1.4)
  })
})

describe('Mars güneş modeli', () => {
  test('Olympus Mons zirvesi (21 km) Jezero tabanından fazla güneş alır', () => {
    const top = simulate('mars', 18.65, mars({ heightM: 21000 }))
    const low = simulate('mars', 18.44, mars({ heightM: -2600 }))
    expect(top.dailyKWh).toBeGreaterThan(low.dailyKWh * 1.15)
    expect(top.dailyKWh).toBeGreaterThan(3.6)
    expect(top.dailyKWh).toBeLessThan(4.2)
  })

  test('sabit τ modunda τ arttıkça üretim düşer', () => {
    const clear = simulate('mars', 0, mars({ dust: 'sabit', tau: 0.3 }))
    const storm = simulate('mars', 0, mars({ dust: 'sabit', tau: 4 }))
    expect(storm.meanIncident).toBeLessThan(clear.meanIncident * 0.6)
  })

  // Rover ölçümlerinin tipik aralıkları (fırtınasız yıllar): afel ≈ 0,3–0,5; perihel ≈ 0,7–1,2
  const sites: [string, number, number][] = [
    ['Spirit', -14.57, -1900],
    ['Opportunity', -1.95, -1400],
    ['Curiosity', -4.59, -4500],
    ['Pathfinder', 19.1, -3700],
  ]
  test.each(sites)('toz iklimi %s ölçümleriyle uyumlu', (_, lat, h) => {
    const k = Math.exp(-h / 11100)
    const aphelion = marsDustTau(lat, 90 * D) * k
    const perihelion = marsDustTau(lat, 250 * D) * k
    expect(aphelion).toBeGreaterThan(0.25)
    expect(aphelion).toBeLessThan(0.55)
    expect(perihelion).toBeGreaterThan(0.7)
    expect(perihelion).toBeLessThan(1.3)
  })
})

describe('Sıcaklık modeli', () => {
  test('Ay ekvatorunda yatay panel öğlen ~100 °C, ısınma kaybı %5–20', () => {
    const r = simulate('moon', 0, moon())
    expect(r.panelTempMaxK - 273).toBeGreaterThan(80)
    expect(r.panelTempMaxK - 273).toBeLessThan(120)
    expect(r.thermalLoss).toBeGreaterThan(0.05)
    expect(r.thermalLoss).toBeLessThan(0.2)
  })

  test('Mars panelleri soğuk kalır, verim kazanır', () => {
    const r = simulate('mars', 18.44, mars({ heightM: -2600 }))
    expect(r.panelTempMaxK).toBeLessThan(290)
    expect(r.thermalLoss).toBeLessThan(0)
  })

  test('Mars gece ısıtması Ay\'dakinden fazladır (gaz iletimi)', () => {
    const m = simulate('moon', 0, moon())
    const r = simulate('mars', 0, mars())
    expect(r.heaterWPerM2).toBeGreaterThan(m.heaterWPerM2 * 3)
  })
})

describe('Görev boyutlandırma', () => {
  test('depolama en uzun geceyi karşılar, ısıtıcı dahil', () => {
    const r = simulate('moon', 0.67, moon())
    const s = sizeSystem(10, r)
    expect(s.storageKWh).toBeGreaterThan((10 * r.longestDarkH) / 0.8)
    expect(s.heaterW).toBeGreaterThan(0)
    expect(s.rfcMassKg).toBeCloseTo(s.liionMassKg / 4, 5)
    expect(s.fissionUnits).toBe(1)
  })
})
