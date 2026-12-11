import type { BodyId } from './bodies'

/*
 * Gerçek tarihe göre güneşin tam tepede olduğu nokta (subsolar nokta), gezegen koordinatlarında.
 *
 * Ay:   Meeus'un Ay konumu ve optik librasyon formülleri (aşağıda). Hata ≈ 0,1°.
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

/*
 * Ay'ın konumu (Meeus, Astronomical Algorithms, 47. bölüm; ana terimler, doğruluk birkaç yay dakikası) ve
 * optik librasyon (53. bölüm). Buradan Ay yüzeyinde Dünya'nın ve Güneş'in tam tepede olduğu noktalar
 * (seçilenografik koordinatlar) bulunur. Fiziksel librasyon (≈0,04°) ve nütasyon ihmal edilir.
 */
export interface MoonGeometry {
  /** Güneş altı nokta (seçilenografik) */
  sun: SunPoint
  /** Dünya altı nokta: librasyon, enlem ±6,7°, boylam ±7,9° */
  earth: { lat: number; lon: number }
  /** Ay–Dünya uzaklığı (km) */
  earthDistKm: number
  /** Ay merkezinden bakınca Güneş diskinin görünen oranı (Ay tutulmasında < 1) */
  sunVisible: number
}

const I_MOON = 1.54242 * D2R

function selenographic(lambda: number, beta: number, omega: number, F: number): { lat: number; lon: number } {
  const W = lambda - omega
  const A = Math.atan2(Math.sin(W) * Math.cos(beta) * Math.cos(I_MOON) - Math.sin(beta) * Math.sin(I_MOON), Math.cos(W) * Math.cos(beta))
  const b = Math.asin(-Math.sin(W) * Math.cos(beta) * Math.sin(I_MOON) - Math.sin(beta) * Math.cos(I_MOON))
  return { lat: b / D2R, lon: wrap180((A - F) / D2R) }
}

export function moonGeometry(ms: number): MoonGeometry {
  const T = (julianDay(ms) + 69.184 / 86400 - 2451545.0) / 36525
  const Lp = 218.3164477 + 481267.88123421 * T
  const D = wrap360(297.8501921 + 445267.1114034 * T)
  const M = (357.5291092 + 35999.0502909 * T) * D2R
  const Mp = (134.9633964 + 477198.8675055 * T) * D2R
  const F = (93.272095 + 483202.0175233 * T) * D2R
  const Om = (125.0445479 - 1934.1362891 * T) * D2R
  const d = D * D2R
  const E = 1 - 0.002516 * T
  const sl =
    6.288774 * Math.sin(Mp) + 1.274027 * Math.sin(2 * d - Mp) + 0.658314 * Math.sin(2 * d) + 0.213618 * Math.sin(2 * Mp) -
    0.185116 * E * Math.sin(M) - 0.114332 * Math.sin(2 * F) + 0.058793 * Math.sin(2 * d - 2 * Mp) +
    0.057066 * E * Math.sin(2 * d - M - Mp) + 0.053322 * Math.sin(2 * d + Mp) + 0.045758 * E * Math.sin(2 * d - M) -
    0.040923 * E * Math.sin(M - Mp) - 0.03472 * Math.sin(d) - 0.030383 * E * Math.sin(M + Mp) + 0.015327 * Math.sin(2 * d - 2 * F) -
    0.012528 * Math.sin(Mp + 2 * F) + 0.01098 * Math.sin(Mp - 2 * F) + 0.010675 * Math.sin(4 * d - Mp) + 0.010034 * Math.sin(3 * Mp) +
    0.008548 * Math.sin(4 * d - 2 * Mp) - 0.007888 * E * Math.sin(2 * d + M - Mp) - 0.006766 * E * Math.sin(2 * d + M) -
    0.005163 * Math.sin(d - Mp) + 0.004987 * E * Math.sin(d + M) + 0.004036 * E * Math.sin(2 * d - M + Mp)
  const sb =
    5.128122 * Math.sin(F) + 0.280602 * Math.sin(Mp + F) + 0.277693 * Math.sin(Mp - F) + 0.173237 * Math.sin(2 * d - F) +
    0.055413 * Math.sin(2 * d - Mp + F) + 0.046271 * Math.sin(2 * d - Mp - F) + 0.032573 * Math.sin(2 * d + F) +
    0.017198 * Math.sin(2 * Mp + F) + 0.009266 * Math.sin(2 * d + Mp - F) + 0.008822 * Math.sin(2 * Mp - F) +
    0.008216 * E * Math.sin(2 * d - M - F) + 0.004324 * Math.sin(2 * d - 2 * Mp - F) + 0.0042 * Math.sin(2 * d + Mp + F)
  const distKm =
    385000.56 - 20905.355 * Math.cos(Mp) - 3699.111 * Math.cos(2 * d - Mp) - 2955.968 * Math.cos(2 * d) - 569.925 * Math.cos(2 * Mp) +
    48.888 * E * Math.cos(M) - 3.149 * Math.cos(2 * F) + 246.158 * Math.cos(2 * d - 2 * Mp) - 152.138 * E * Math.cos(2 * d - M - Mp) -
    170.733 * Math.cos(2 * d + Mp) - 204.586 * E * Math.cos(2 * d - M) - 129.62 * E * Math.cos(M - Mp) + 108.743 * Math.cos(d) +
    104.755 * E * Math.cos(M + Mp)
  const lambda = (Lp + sl) * D2R
  const beta = sb * D2R

  // Güneş: gerçek boylam ve uzaklık (AU)
  const C = (1.914602 - 0.004817 * T) * Math.sin(M) + 0.019993 * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M)
  const sunLon = (280.46646 + 36000.76983 * T + C) * D2R
  const ecc = 0.016708634
  const rAU = (1.000001018 * (1 - ecc * ecc)) / (1 + ecc * Math.cos(M + C * D2R))
  // Güneş'in Ay'dan görünen yönü (Meeus 53: heliosentrik düzeltme)
  const ratio = distKm / (rAU * 149597870.7)
  const lambdaH = sunLon + Math.PI + ratio * Math.cos(beta) * Math.sin(sunLon - lambda)
  const betaH = ratio * beta

  const earth = selenographic(lambda, beta, Om, F)
  const sunPt = selenographic(lambdaH, betaH, Om, F)

  // Ay tutulması: Dünya diski Güneş diskini örtüyor mu (Ay merkezinden)
  const v = (p: { lat: number; lon: number }) => {
    const la = p.lat * D2R
    const lo = p.lon * D2R
    return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]
  }
  const a = v(earth)
  const b = v(sunPt)
  const sep = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])))
  // Dünya atmosferi gölgeyi ~%2 büyütür (Danjon / Chauvenet düzeltmesi)
  const rE = Math.asin(6378.14 / distKm) * 1.02
  const rS = (0.26656 * D2R) / rAU
  const sunVisible = sep >= rE + rS ? 1 : sep <= rE - rS ? 0 : (sep - (rE - rS)) / (2 * rS)

  return { sun: { ...sunPt, phase: D / 360 }, earth, earthDistKm: distKm, sunVisible }
}

/** Ay'da güneş altı nokta (librasyon ve Güneş'in Ay'dan görünen yönü dahil) */
export function moonSubsolar(ms: number): SunPoint {
  return moonGeometry(ms).sun
}

/**
 * Ay yüzeyindeki bir noktadan Dünya'nın yüksekliği ve azimutu (derece). Dünya yakın olduğu için yüzeydeki gözlemci
 * onu merkezden ~0,26° daha alçakta görür (paralaks).
 */
export function earthAltAz(g: MoonGeometry, lat: number, lon: number): { el: number; az: number } {
  const r = sunAltAz({ lat: g.earth.lat, lon: g.earth.lon }, lat, lon)
  const par = Math.asin(1737.4 / g.earthDistKm) / D2R
  return { el: r.el - par * Math.cos(r.el * D2R), az: r.az }
}

/** Dünya diskinin açısal yarıçapı (derece) */
export function earthRadiusDeg(g: MoonGeometry): number {
  return Math.asin(6378.14 / g.earthDistKm) / D2R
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
