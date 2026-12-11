import type { BodyId } from './bodies'

/*
 * Gerçek tarihe göre güneşin tam tepede olduğu nokta (subsolar nokta), gezegen koordinatlarında.
 *
 * Ay:   Meeus'un ortalama elemanları. Ay'ın bir yüzü hep Dünya'ya döndüğü için subsolar boylam yaklaşık
 *       180° − D'dir (D: Ay–Güneş ortalama uzanımı; yeni ayda 180°, dolunayda 0°). Subsolar enlem, Ay
 *       ekvatorunun ekliptiğe 1,543° eğik olmasından gelir: β ≈ 1,543° · sin(L☉ − Ω).
 *       Librasyon ve kısa dönemli düzeltmeler ihmal edilir (hata ≈ birkaç derece boylam, ≈ 0,1° enlem).
 * Mars: Allison & McEwen (2000) "Mars24" algoritması: Ls, denklem zamanı ve Mars ortalama güneş zamanından
 *       subsolar boylam ve enlem (hata ≈ 0,1°).
 */

export interface SunPoint {
  /** Subsolar enlem ve doğu boylamı (derece) */
  lat: number
  lon: number
  /** Mars için güneş boylamı Ls (derece, 0 = kuzey ilkbaharı) */
  ls?: number
  /** Ay için evre: 0 = yeni ay, 0,5 = dolunay */
  phase?: number
}

const D2R = Math.PI / 180
const wrap180 = (x: number) => ((((x + 180) % 360) + 360) % 360) - 180
const wrap360 = (x: number) => ((x % 360) + 360) % 360

/** Unix zamanından (ms) Jülyen günü (UTC) */
export function julianDay(ms: number): number {
  return ms / 86400000 + 2440587.5
}

export function moonSubsolar(ms: number): SunPoint {
  const T = (julianDay(ms) - 2451545.0) / 36525
  const D = wrap360(297.8501921 + 445267.1114034 * T) // Ay–Güneş uzanımı
  const Ls = 280.46646 + 36000.76983 * T // Güneşin ortalama boylamı
  const omega = 125.0445479 - 1934.1362891 * T // Ay yörüngesinin çıkış düğümü
  return {
    lat: 1.543 * Math.sin((Ls - omega) * D2R),
    lon: wrap180(180 - D),
    phase: D / 360,
  }
}

export function marsSubsolar(ms: number): SunPoint {
  const jdTT = julianDay(ms) + 69.184 / 86400
  const dt = jdTT - 2451545.0
  const M = (19.3871 + 0.52402073 * dt) * D2R
  const alphaFMS = 270.3871 + 0.524038496 * dt
  const nuMinusM =
    (10.691 + 3.0e-7 * dt) * Math.sin(M) +
    0.623 * Math.sin(2 * M) +
    0.05 * Math.sin(3 * M) +
    0.005 * Math.sin(4 * M) +
    0.0005 * Math.sin(5 * M)
  const ls = wrap360(alphaFMS + nuMinusM)
  const lsR = ls * D2R
  const eot = 2.861 * Math.sin(2 * lsR) - 0.071 * Math.sin(4 * lsR) + 0.002 * Math.sin(6 * lsR) - nuMinusM
  const mst = (((24 * ((jdTT - 2451549.5) / 1.0274912517 + 44796.0 - 0.0009626)) % 24) + 24) % 24
  const westLon = mst * 15 + eot + 180
  const lat = Math.asin(0.42565 * Math.sin(lsR)) / D2R + 0.25 * Math.sin(lsR)
  return { lat, lon: wrap180(-westLon), ls }
}

export function subsolarPoint(body: BodyId, ms: number): SunPoint {
  return body === 'moon' ? moonSubsolar(ms) : marsSubsolar(ms)
}

/** Bir noktadan güneşin yüksekliği ve azimutu (derece; azimut kuzeyden saat yönünde) */
export function sunAltAz(sun: SunPoint, lat: number, lon: number): { el: number; az: number } {
  const phi = lat * D2R
  const dec = sun.lat * D2R
  const H = (lon - sun.lon) * D2R
  const sinE = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)
  const el = Math.asin(Math.max(-1, Math.min(1, sinE))) / D2R
  const az = wrap360(Math.atan2(-Math.sin(H) * Math.cos(dec), Math.sin(dec) * Math.cos(phi) - Math.cos(dec) * Math.cos(H) * Math.sin(phi)) / D2R)
  return { el, az }
}

/** Mars yerel ortalama güneş saati (LMST, 0–24) */
export function marsLocalMeanTime(ms: number, lon: number): number {
  const jdTT = julianDay(ms) + 69.184 / 86400
  const mst = (24 * ((jdTT - 2451549.5) / 1.0274912517 + 44796.0 - 0.0009626)) % 24
  return (((mst + lon / 15) % 24) + 24) % 24
}

/** Mars yerel gerçek güneş saati (LTST, 0–24): güneşin gerçek konumuna göre */
export function marsLocalSolarTime(sun: SunPoint, lon: number): number {
  return (((lon - sun.lon) / 15 + 12) % 24 + 24) % 24
}
