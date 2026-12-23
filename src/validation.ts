// Sıcaklık modelinin LRO Diviner ölçümleriyle karşılaştırılması (Ay kutupları).
// Diviner Kutup Kaynak Ürünü (Paige vd. 2010) her ~480 m hücre için yıllık en yüksek ve ortalama yüzey sıcaklığını
// verir. Model aynı noktada LOLA arazisinden hesaplanan ufuk profili ve (isteğe bağlı) zemin eğimiyle bir yıl saat saat
// çalıştırılır; fark, modelin ne kadar güvenilir olduğunu gösterir.
import { sampleIce, sampleIllumination, type NasaData } from './data'
import { computeHorizon, surfaceSlope } from './horizon'
import { simulate } from './solar'

/** Diviner kutup ürününde yıllık en yüksek sıcaklık 255 K'de kırpılı saklanır; model de aynı kırpılır */
export const DIVINER_TMAX_CAP = 255

export type ModelVariant = 'yatay' | 'egim' | 'egimArazi'
export const VARIANTS: ModelVariant[] = ['yatay', 'egim', 'egimArazi']

export interface TempCheck {
  lat: number
  lon: number
  slopeDeg: number
  /** Diviner ölçümü (K): yıllık en yüksek (255'te kırpılı) ve ortalama */
  measMaxK: number
  measAvgK: number
  /** Model: yatay zemin / eğimli zemin / eğim + çevre araziden gelen ışınım */
  model: Record<ModelVariant, { maxK: number; avgK: number }>
}

/** Bir noktada modeli Diviner ölçümüyle karşılaştırır; veri yoksa null */
export function checkTemperature(d: NasaData, lat: number, lon: number, years = 2): TempCheck | null {
  const meas = sampleIce(d, lat, lon)
  if (!meas || !meas.tavgK) return null
  const horizon = computeHorizon(d, lat, lon, 0, true)
  const slope = surfaceSlope(d, lat, lon)
  if (!horizon || !slope) return null
  const base = {
    panel: 'yatay' as const,
    heightM: 0,
    tau: 0,
    efficiency: 0.3,
    horizonDeg: null,
    horizonProfile: horizon,
    years,
    regolith: true,
  }
  const run = (o: object) => {
    const r = simulate('moon', lat, { ...base, ...o }, 2)
    return { maxK: Math.min(DIVINER_TMAX_CAP, r.maxSurfK!), avgK: r.meanSurfK! }
  }
  return {
    lat,
    lon,
    slopeDeg: (slope.slopeRad * 180) / Math.PI,
    measMaxK: meas.tmaxK,
    measAvgK: meas.tavgK,
    model: {
      yatay: run({}),
      egim: run({ slope }),
      egimArazi: run({ slope, terrainIR: true }),
    },
  }
}

export interface ErrorStats {
  n: number
  /** Ortalama fark (model − ölçüm), K */
  bias: number
  /** Ortalama mutlak fark, K */
  mae: number
  /** Karekök ortalama kare fark, K */
  rmse: number
}

export function errorStats(model: number[], meas: number[]): ErrorStats {
  const n = model.length
  let b = 0
  let a = 0
  let q = 0
  for (let i = 0; i < n; i++) {
    const e = model[i] - meas[i]
    b += e
    a += Math.abs(e)
    q += e * e
  }
  return { n, bias: n ? b / n : 0, mae: n ? a / n : 0, rmse: n ? Math.sqrt(q / n) : 0 }
}

/** Tekrarlanabilir örnek noktalar: iki kutupta 85°–89,7° arası, alana göre eşit dağılımlı */
export function samplePoints(count: number, seed = 7): { lat: number; lon: number }[] {
  let x = seed >>> 0
  const rnd = () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0
    return x / 2 ** 32
  }
  const out: { lat: number; lon: number }[] = []
  for (let i = 0; i < count; i++) {
    // Kutba uzaklık (derece) alana göre eşit: r = sqrt(u) ölçeklenir
    const r = 0.3 + Math.sqrt(rnd()) * 4.7
    const lon = rnd() * 360 - 180
    out.push({ lat: i % 2 ? 90 - r : -90 + r, lon })
  }
  return out
}

/** LRO'ya göre güneşi hiç görmeyen (kalıcı gölge) rastgele noktalar; seçim Diviner'a bakmadan yapılır */
export function sampleShadowPoints(d: NasaData, count: number, seed: number): { lat: number; lon: number }[] {
  return samplePoints(count * 50, seed)
    .filter((p) => sampleIllumination(d, p.lat, p.lon) === 0)
    .slice(0, count)
}
