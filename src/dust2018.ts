/*
 * 2018 küresel toz fırtınası (Mars yılı 34, "Opportunity'yi susturan fırtına").
 *
 * Opportunity'nin bulunduğu Perseverance Vadisi (Meridiani, ~−1,4 km) üzerindeki optik derinliğin yaklaşık seyri:
 *  - 30 Mayıs 2018: MRO fırtınayı fark eder (τ ≈ 1)
 *  - 10 Haziran 2018: τ ≈ 10,8, Opportunity'nin son iletişimi (sol 5111)
 *  - Temmuz sonu: fırtına sönmeye başlar (JPL, 26 Temmuz)
 *  - 11 Eylül 2018 civarı: τ 1,5'in altına iner, 45 günlük dinleme başlar
 * Ara değerler doğrusal enterpolasyondur. Fırtına küresel olduğu için aynı seyir tüm gezegene uygulanır ve rakımla
 * exp(−h / 11,1 km) ölçeklenir; gerçekte bölgeden bölgeye fark vardı (Curiosity, Gale'de τ ≈ 8,5 ölçtü).
 */

const OPP_ELEV_M = -1400

const POINTS: [string, number][] = [
  ['2018-05-28', 0.9],
  ['2018-06-02', 2.5],
  ['2018-06-06', 5.5],
  ['2018-06-10', 10.8],
  ['2018-06-20', 9.5],
  ['2018-07-05', 7],
  ['2018-07-26', 4.5],
  ['2018-08-15', 3],
  ['2018-08-30', 2],
  ['2018-09-11', 1.5],
  ['2018-10-10', 0.9],
]

const T = POINTS.map(([d, tau]) => [Date.parse(d + 'T00:00:00Z'), tau / Math.exp(-OPP_ELEV_M / 11100)] as const)

export const STORM_2018 = {
  startMs: T[0][0],
  endMs: T[T.length - 1][0],
  peakMs: Date.parse('2018-06-10T00:00:00Z'),
  /** Görev takvimi için önerilen başlangıç */
  replayStartMs: Date.parse('2018-05-01T00:00:00Z'),
  replayDays: 180,
}

/** 0 m rakımdaki (MOLA referansı) fırtına optik derinliği; fırtına dışında null */
export function storm2018Tau(ms: number): number | null {
  if (ms < T[0][0] || ms > T[T.length - 1][0]) return null
  for (let i = 1; i < T.length; i++) {
    if (ms <= T[i][0]) {
      const f = (ms - T[i - 1][0]) / (T[i][0] - T[i - 1][0])
      return T[i - 1][1] + (T[i][1] - T[i - 1][1]) * f
    }
  }
  return null
}
