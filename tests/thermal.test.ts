import { describe, expect, test } from 'vitest'
import { simulateMission, type MissionInput } from '../src/mission'
import { elemSize, packBin, unpackBin } from '../src/packbin'
import { DEFAULT_ISRU, waterEnergy } from '../src/isru'

const START = Date.parse('2026-12-11T00:00:00Z')
const base = (over: Partial<MissionInput>): MissionInput => ({
  body: 'moon',
  lat: 0,
  lon: 0,
  startMs: START,
  days: 60,
  panel: 'takip',
  efficiency: 0.3,
  thermalFactor: 1,
  loadKW: 10,
  panelAreaM2: 100,
  storageKWh: 5000,
  heaterW: 0,
  thermal: true,
  boxAreaM2: 10,
  ...over,
})

describe('saatlik yüzey sıcaklığı (regolit ısı iletimi)', () => {
  test('Ay ekvatoru Diviner ölçümlerine uyar: öğle ~390 K, gece sonu ~95 K', () => {
    const t = simulateMission(base({ lat: 0.67, lon: 23.47 })).thermal!
    expect(t.maxSurfK).toBeGreaterThan(370)
    expect(t.maxSurfK).toBeLessThan(400)
    expect(t.minSurfK).toBeGreaterThan(85)
    expect(t.minSurfK).toBeLessThan(110)
  })

  test('kalıcı gölge çok soğuk kalır, ısıtıcı sürekli çalışır', () => {
    const t = simulateMission(base({ lat: -89.5, horizonDeg: 20 })).thermal!
    expect(t.maxSurfK).toBeLessThan(60)
    expect(t.heaterKW.every((v) => v > 0)).toBe(true)
  })

  test('Ay ekvatorunda gündüz ısıtıcı kapanır, gece çalışır', () => {
    const r = simulateMission(base({ lat: 0.67, lon: 23.47 }))
    const t = r.thermal!
    let dayOn = 0
    let nightOn = 0
    let day = 0
    let night = 0
    for (let i = 0; i < r.genKW.length; i++) {
      if (r.genKW[i] > 1) {
        day++
        if (t.heaterKW[i] > 0) dayOn++
      } else {
        night++
        if (t.heaterKW[i] > 0) nightOn++
      }
    }
    expect(dayOn / day).toBeLessThan(0.5)
    expect(nightOn / night).toBeGreaterThan(0.9)
  })

  test('Mars, Jezero: Perseverance MEDA aralığında (~180–270 K)', () => {
    const t = simulateMission(base({ body: 'mars', lat: 18.44, lon: 77.45, elevationM: -2600, stepH: 0.5, days: 30 })).thermal!
    expect(t.minSurfK).toBeGreaterThan(165)
    expect(t.minSurfK).toBeLessThan(200)
    expect(t.maxSurfK).toBeGreaterThan(245)
    expect(t.maxSurfK).toBeLessThan(295)
  })

  test('Mars kutup kışında yüzey CO₂ donma noktasında tutulur', () => {
    const t = simulateMission(base({ body: 'mars', lat: 75, lon: 0, stepH: 0.5, days: 687 })).thermal!
    expect(t.minSurfK).toBeCloseTo(148, 0)
  })
})

describe('veri sıkıştırma ön işlemi', () => {
  test('Int16 ve bayt dizileri kayıpsız geri döner', () => {
    const a = new Int16Array(1000).map((_, i) => Math.round(3000 * Math.sin(i / 37)) - 1200)
    const raw = new Uint8Array(a.buffer)
    expect(new Int16Array(unpackBin(packBin(raw, 2), 2))).toEqual(a)
    const b = new Uint8Array(500).map((_, i) => (i * 7) % 251)
    expect(new Uint8Array(unpackBin(packBin(b, 1), 1))).toEqual(b)
    expect(elemSize('data/moon_illum_s.bin')).toBe(1)
    expect(elemSize('data/moon_ice_s.bin')).toBe(1)
    expect(elemSize('data/moon_dem_s.bin')).toBe(2)
  })
})

describe('su çıkarma enerjisi', () => {
  test('%5,6 su ile 1 kg su birkaç kWh; az su daha pahalı', () => {
    const e = waterEnergy(0, 60)
    expect(e.kWhPerKg).toBeGreaterThan(2)
    expect(e.kWhPerKg).toBeLessThan(6)
    expect(e.withElectrolysisKWh - e.kWhPerKg).toBeCloseTo(15.9e6 / 0.7 / 3.6e6, 1)
    expect(waterEnergy(0, 60, { ...DEFAULT_ISRU, waterWt: 0.02 }).kWhPerKg).toBeGreaterThan(e.kWhPerKg * 1.5)
    expect(waterEnergy(0.5, 60).overburdenKg).toBeGreaterThan(10)
  })
})
