import { describe, expect, test } from 'vitest'
import { angularDistance, BEAM_SCENARIOS, beamBudget, DEFAULT_BEAM, lineOfSight, slerp } from '../src/beam'
import { loadTestData } from './loadData'

describe('küresel geometri', () => {
  test('slerp ±180° boylamını doğru geçer', () => {
    const m = slerp({ lat: 0, lon: 170 }, { lat: 0, lon: -170 }, 0.5)
    expect(Math.abs(m.lon)).toBeCloseTo(180, 6)
    expect(m.lat).toBeCloseTo(0, 6)
  })
  test('çeyrek çember 90°', () => {
    expect(angularDistance({ lat: 0, lon: 0 }, { lat: 90, lon: 0 })).toBeCloseTo(Math.PI / 2, 9)
  })
})

describe('verim zinciri', () => {
  test('kısa menzilde lazer zinciri ≈ %20 (0,4 × 1 × 0,5)', () => {
    const b = beamBudget('moon', 5, DEFAULT_BEAM)
    expect(b.total).toBeCloseTo(0.2, 2)
    expect(b.deliveredKW).toBeCloseTo(2, 1)
  })
  test('uzak mesafede ışın genişler ve yakalanan oran düşer', () => {
    const near = beamBudget('moon', 10, DEFAULT_BEAM)
    const far = beamBudget('moon', 300, DEFAULT_BEAM)
    expect(far.spotDiameterM).toBeGreaterThan(near.spotDiameterM * 5)
    expect(far.total).toBeLessThan(near.total)
  })
  test('Mars tozu lazeri zayıflatır, mikrodalgayı zayıflatmaz', () => {
    const laser = beamBudget('mars', 10, { ...DEFAULT_BEAM, tau: 1 })
    const dust = laser.stages.find((s) => s.eff < 1 && s.eff > 0.3 && s.name.includes('oz'))
    expect(dust?.eff).toBeCloseTo(Math.exp(-10000 / 11000), 3)
    const mw = beamBudget('mars', 10, { ...DEFAULT_BEAM, tech: 'mikrodalga', txApertureM: 20, rxSizeM: 30 })
    expect(mw.stages.some((s) => s.eff === 1)).toBe(true)
  })
})

describe('görüş hattı (NASA verisiyle)', () => {
  const d = loadTestData()
  const [rimToFloor, ridgeToFloor] = BEAM_SCENARIOS.moon
  test('Shackleton kenarından krater tabanına ışın açık', () => {
    expect(lineOfSight(d, 'moon', rimToFloor.tx, rimToFloor.rx, DEFAULT_BEAM).clear).toBe(true)
  })
  test('connecting ridge kraterin dışında: kenar ışını keser (300 m kulede bile)', () => {
    expect(lineOfSight(d, 'moon', ridgeToFloor.tx, ridgeToFloor.rx, { ...DEFAULT_BEAM, towerM: 300 }).clear).toBe(false)
  })
  test('düz küre ufku: 30 km Utopia senaryosu 50 m kulede kapalı, 300 m kulede açık', () => {
    const sc = BEAM_SCENARIOS.mars[1]
    const low = lineOfSight(d, 'mars', sc.tx, sc.rx, DEFAULT_BEAM)
    expect(low.smoothHorizonKm).toBeLessThan(low.distanceKm)
    const high = lineOfSight(d, 'mars', sc.tx, sc.rx, { ...DEFAULT_BEAM, towerM: 300, receiverM: 30 })
    expect(high.smoothHorizonKm).toBeGreaterThan(high.distanceKm)
  })
})
