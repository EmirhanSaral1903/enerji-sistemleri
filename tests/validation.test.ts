import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadTestData } from './loadData'
import { checkTemperature, errorStats, samplePoints, VARIANTS, type TempCheck } from '../src/validation'

// Kalibrasyon (arazi ışınımı katsayısı) seed 7 ile seçilen 80 noktada yapıldı; burada bağımsız seed 12345 kullanılır.
const HOLDOUT_SEED = 12345

function run(count: number): TempCheck[] {
  const d = loadTestData()
  const rows: TempCheck[] = []
  for (const p of samplePoints(count, HOLDOUT_SEED)) {
    const c = checkTemperature(d, p.lat, p.lon)
    if (c) rows.push(c)
  }
  return rows
}

const stats = (rows: TempCheck[]) =>
  Object.fromEntries(
    VARIANTS.map((v) => [
      v,
      {
        max: errorStats(rows.map((r) => r.model[v].maxK), rows.map((r) => r.measMaxK)),
        avg: errorStats(rows.map((r) => r.model[v].avgK), rows.map((r) => r.measAvgK)),
      },
    ]),
  ) as Record<(typeof VARIANTS)[number], { max: ReturnType<typeof errorStats>; avg: ReturnType<typeof errorStats> }>

describe('Diviner ile sıcaklık doğrulaması', () => {
  it('eğim ve arazi ışınımı, bağımsız noktalarda yatay modelden daha az hata verir', () => {
    const rows = run(30)
    expect(rows.length).toBeGreaterThan(25)
    const s = stats(rows)
    expect(s.egimArazi.max.mae).toBeLessThan(s.yatay.max.mae)
    expect(s.egimArazi.avg.mae).toBeLessThan(s.yatay.avg.mae)
    // Kabaca: ortalama sıcaklıkta tipik fark 30 K'in altında
    expect(s.egimArazi.avg.mae).toBeLessThan(30)
  }, 120_000)

  // Uygulamadaki doğrulama grafiği için: WRITE_VALIDATION=1 npx vitest run tests/validation.test.ts
  it.runIf(process.env.WRITE_VALIDATION === '1')('public/data/validation.json yazılır', () => {
    const rows = run(120)
    const r1 = (x: number) => Math.round(x * 10) / 10
    const out = {
      source: 'LRO Diviner Polar Resource Product (Paige et al. 2010)',
      seed: HOLDOUT_SEED,
      n: rows.length,
      stats: Object.fromEntries(
        Object.entries(stats(rows)).map(([k, v]) => [
          k,
          {
            max: { bias: r1(v.max.bias), mae: r1(v.max.mae), rmse: r1(v.max.rmse) },
            avg: { bias: r1(v.avg.bias), mae: r1(v.avg.mae), rmse: r1(v.avg.rmse) },
          },
        ]),
      ),
      // [enlem, boylam, ölçülen en yüksek, ölçülen ortalama, yatay en yüksek, yatay ortalama, yeni en yüksek, yeni ortalama]
      points: rows.map((r) => [
        Math.round(r.lat * 100) / 100,
        Math.round(r.lon * 100) / 100,
        r.measMaxK,
        r.measAvgK,
        Math.round(r.model.yatay.maxK),
        Math.round(r.model.yatay.avgK),
        Math.round(r.model.egimArazi.maxK),
        Math.round(r.model.egimArazi.avgK),
      ]),
    }
    writeFileSync(join(__dirname, '..', 'public', 'data', 'validation.json'), JSON.stringify(out))
    console.log(JSON.stringify(out.stats))
  }, 600_000)
})
