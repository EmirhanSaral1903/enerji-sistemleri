import { describe, expect, test } from 'vitest'
import { marsLocalMeanTime, marsLocalSolarTime, marsSubsolar, moonSubsolar, sunAltAz } from '../src/ephemeris'

const at = (iso: string) => Date.parse(iso)
const lonDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)

describe('Mars (Mars24)', () => {
  // İniş anları araçtaki olay zamanıdır (sinyal Dünya'ya 11–14 dk sonra ulaştı)
  test('Curiosity inişi (2012-08-06 05:03:57 UTC): Ls ≈ 150,7°, Gale\'de ~15:00 LMST', () => {
    const ms = at('2012-08-06T05:03:57Z')
    expect(marsSubsolar(ms).ls!).toBeCloseTo(150.7, 0)
    const t = marsLocalMeanTime(ms, 137.44)
    expect(t).toBeGreaterThan(14.5)
    expect(t).toBeLessThan(15.3)
  })
  test('Perseverance inişi (2021-02-18 20:43:49 UTC): Ls ≈ 5,5°, Jezero\'da ~15:53 LMST', () => {
    const ms = at('2021-02-18T20:43:49Z')
    expect(Math.abs(marsSubsolar(ms).ls! - 5.4)).toBeLessThan(0.5)
    const t = marsLocalMeanTime(ms, 77.45)
    expect(t).toBeGreaterThan(15.6)
    expect(t).toBeLessThan(16.2)
  })
  test('gerçek ve ortalama güneş saati farkı (denklem zamanı) 1 saatten az', () => {
    const ms = at('2026-06-01T00:00:00Z')
    const d = marsLocalSolarTime(marsSubsolar(ms), 0) - marsLocalMeanTime(ms, 0)
    expect(Math.abs(((d + 36) % 24) - 12)).toBeLessThan(1)
  })
  test('subsolar enlem eksen eğikliğiyle sınırlı (±25,2°)', () => {
    for (let d = 0; d < 700; d += 25) expect(Math.abs(marsSubsolar(at('2030-01-01T00:00:00Z') + d * 86400000).lat)).toBeLessThan(25.5)
  })
})

describe('Ay', () => {
  test('dolunayda (2024-04-23 23:49 UTC) güneş yakın yüzün ortasında', () => {
    const s = moonSubsolar(at('2024-04-23T23:49:00Z'))
    expect(s.phase!).toBeCloseTo(0.5, 1)
    expect(lonDiff(s.lon, 0)).toBeLessThan(10)
  })
  test('tam güneş tutulmasında (2024-04-08 18:21 UTC) yeni ay: güneş arka yüzde, Ay ekvatoruna yakın', () => {
    const s = moonSubsolar(at('2024-04-08T18:21:00Z'))
    expect(lonDiff(s.lon, 180)).toBeLessThan(10)
    expect(Math.abs(s.lat)).toBeLessThan(0.4)
  })
  test('güneş Ay\'da ~29,5 günde bir tur atar ve batıya ilerler', () => {
    const t0 = at('2026-01-01T00:00:00Z')
    const a = moonSubsolar(t0).lon
    const b = moonSubsolar(t0 + 86400000).lon
    expect(lonDiff(a, b)).toBeCloseTo(360 / 29.53, 0)
    expect(((b - a + 540) % 360) - 180).toBeLessThan(0)
  })
})

describe('yükseklik/azimut', () => {
  test('subsolar noktada güneş tepede; 90° uzakta ufukta', () => {
    const s = { lat: 0, lon: 20 }
    expect(sunAltAz(s, 0, 20).el).toBeCloseTo(90, 5)
    expect(Math.abs(sunAltAz(s, 0, 110).el)).toBeLessThan(1e-6)
  })
  test('öğleden önce güneş doğuda (azimut 0–180)', () => {
    const s = { lat: 0, lon: 0 }
    const { az } = sunAltAz(s, 0, -30) // güneş bu noktanın doğusunda
    expect(az).toBeGreaterThan(45)
    expect(az).toBeLessThan(135)
  })
})
