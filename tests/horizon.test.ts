import { describe, expect, test } from 'vitest'
import { sampleIllumination } from '../src/data'
import { computeHorizon, computeViewshed } from '../src/horizon'
import { simulate } from '../src/solar'
import { loadTestData } from './loadData'

const d = loadTestData()

/** 2 m yükseklikteki gözlemci için arazi ufkundan hesaplanan güneş görme oranı */
function modelVisibility(lat: number, lon: number): number | null {
  const h = computeHorizon(d, lat, lon, 2)
  if (!h) return null
  return simulate('moon', lat, { panel: 'dikey', heightM: 2, tau: 0, efficiency: 0.3, horizonProfile: h, years: 3 }).visibleFraction
}

/** Tekrarlanabilir sözde rastgele sayılar (mulberry32) */
function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('ufuk modeli LRO ölçümüne karşı', () => {
  test.each([
    ['Connecting ridge', -89.47, -138.04, 0.88],
    ['Shackleton kenarı', -89.79, -156.6, 0.8],
    ['Peary kenarı', 89.36, 127.94, 0.9],
  ])('%s', (_, lat, lon, lro) => {
    const v = modelVisibility(lat, lon)!
    expect(sampleIllumination(d, lat, lon)).toBeCloseTo(lro, 1)
    expect(Math.abs(v - lro)).toBeLessThan(0.07)
  })

  test('kalıcı gölgede (Shackleton tabanı) güneş görünmez', () => {
    expect(modelVisibility(-89.67, 129.78)).toBeLessThan(0.01)
  })

  test('100 rastgele kutup noktasında ortalama mutlak fark < 3,5 puan, sapma < 2 puan', () => {
    const rand = rng(42)
    let abs = 0
    let bias = 0
    let n = 0
    while (n < 100) {
      const south = rand() < 0.5
      const a = 85.5 + rand() * 4.3
      const lat = south ? -a : a
      const lon = rand() * 360 - 180
      const lro = sampleIllumination(d, lat, lon)
      const v = modelVisibility(lat, lon)
      if (lro === null || v === null) continue
      abs += Math.abs(v - lro)
      bias += v - lro
      n++
    }
    expect((abs / n) * 100).toBeLessThan(3.5)
    expect(Math.abs((bias / n) * 100)).toBeLessThan(2)
  }, 60000)

  test('kule yükseldikçe ufuk alçalır ve güneş daha uzun görünür', () => {
    const low = modelVisibility(-89.47, -138.04)!
    const h = computeHorizon(d, -89.47, -138.04, 30)!
    const high = simulate('moon', -89.47, { panel: 'dikey', heightM: 30, tau: 0, efficiency: 0.3, horizonProfile: h, years: 3 }).visibleFraction
    expect(high).toBeGreaterThan(low + 0.03)
  })
})

describe('kapsama haritası', () => {
  test('Shackleton kenarındaki 50 m kule krater tabanındaki kalıcı gölgenin bir kısmını görür', () => {
    const v = computeViewshed(d, -89.79, -156.6, 50, 3, 25)!
    expect(v.visibleKm2).toBeGreaterThan(10)
    expect(v.psrVisibleKm2).toBeGreaterThan(0)
    expect(v.psrVisibleKm2).toBeLessThanOrEqual(v.psrKm2)
  })
})
