import type { BodyId } from './bodies'
import { BODIES } from './bodies'
import { horizonAt, type HorizonProfile } from './horizon'

/**
 * Basitleştirilmiş güneş enerjisi modeli.
 *
 * Ay:   atmosfer yok, Güneş sabiti 1361 W/m², eksen eğikliği 1.54°, sinodik gün 29.53 Dünya günü.
 *       Ufkun ne kadar aşağıda olduğu (zirve etkisi) yükseklikten geometrik olarak hesaplanır.
 * Mars: eliptik yörünge (e = 0.0934), eksen eğikliği 25.19°, sol = 24.66 saat.
 *       Atmosferdeki toz optik derinlik τ ile modellenir, τ rakımla ve toz mevsimiyle değişir.
 *
 * Ay kutuplarında (|enlem| ≥ 85°) LRO LOLA'nın ölçtüğü ortalama güneş görünürlüğü kullanılır:
 * model, aynı görünürlüğü veren "eşdeğer ufuk açısına" kalibre edilir (bkz. calibrateHorizon).
 * Mars'ta rakım MOLA'dan okunur ve toz kolonunu ölçekler.
 */

export type PanelType = 'yatay' | 'dikey' | 'takip'

export const PANEL_LABELS: Record<PanelType, string> = {
  yatay: 'Sabit yatay panel',
  dikey: 'Dikey, Güneş\'i yatayda takip eden',
  takip: 'İki eksenli takip sistemi',
}

export interface SimOptions {
  panel: PanelType
  heightM: number
  /** Mars için temel toz optik derinliği (açık hava ≈ 0.3–0.6, fırtınada 2–5) */
  tau: number
  efficiency: number
  /** Ölçülmüş veriden kalibre edilen eşdeğer ufuk açısı (derece). Verilirse zirve yüksekliği yerine kullanılır. */
  horizonDeg?: number | null
  /** Arazi verisinden hesaplanmış 360° ufuk profili (Ay kutupları). Verilirse diğer ufuk ayarlarının yerine geçer. */
  horizonProfile?: HorizonProfile | null
  /** Ay için simülasyon süresi (yıl). Uzun süre, güneş yönü ile mevsimin daha iyi karışmasını sağlar. */
  years?: number
}

export interface SimResult {
  meanIncident: number // W/m², panele düşen ortalama
  meanElectric: number // W/m², elektrik
  dailyKWh: number // kWh/m²/Dünya günü (panele düşen)
  sunFraction: number // 0..1, panelin üretim yaptığı zaman oranı
  longestDarkH: number // saat
  seasonal: number[] // 12 dilim, ortalama W/m²
  horizonDipDeg: number
  /** Güneş diskinin herhangi bir kısmının göründüğü zaman oranı (LRO tanımıyla aynı) */
  visibleFraction: number
}

const DEG = Math.PI / 180
const SOLAR_CONST = 1361
const DARK_THRESHOLD = 1 // W/m²'nin altı "karanlık" sayılır
const SUN_DIAM = 0.533 * DEG // Güneş diskinin açısal çapı (Ay'dan)

interface SunState {
  decl: number
  hourAngle: number
  flux: number
  season: number
  tauFactor: number
}

const MOON = {
  synodicDays: 29.530589,
  draconicYearDays: 346.62,
  obliquity: 1.543 * DEG,
  totalH: 365.25 * 24,
}

const MARS = {
  solH: 24.6597,
  yearSols: 668.6,
  ecc: 0.0934,
  a: 1.5237,
  obliquity: 25.19 * DEG,
  lsPerihelion: 251 * DEG,
  scaleHeightM: 11100,
}

function moonSun(tH: number): SunState {
  const days = tH / 24
  const yearFrac = (days / 365.25) % 1
  return {
    decl: MOON.obliquity * Math.sin((2 * Math.PI * days) / MOON.draconicYearDays),
    hourAngle: (2 * Math.PI * days) / MOON.synodicDays,
    flux: SOLAR_CONST,
    season: Math.min(11, Math.floor(yearFrac * 12)),
    tauFactor: 1,
  }
}

function marsSun(tH: number): SunState {
  const sols = tH / MARS.solH
  const M = ((2 * Math.PI * sols) / MARS.yearSols) % (2 * Math.PI)
  let E = M
  for (let i = 0; i < 6; i++) E = E - (E - MARS.ecc * Math.sin(E) - M) / (1 - MARS.ecc * Math.cos(E))
  const nu = 2 * Math.atan(Math.sqrt((1 + MARS.ecc) / (1 - MARS.ecc)) * Math.tan(E / 2))
  let Ls = (nu + MARS.lsPerihelion) % (2 * Math.PI)
  if (Ls < 0) Ls += 2 * Math.PI
  const r = MARS.a * (1 - MARS.ecc * Math.cos(E))
  // Toz mevsimi: Ls 180–360 arası (güney yazı) τ artar
  const dust = Math.max(0, Math.sin(Ls - Math.PI))
  return {
    decl: Math.asin(Math.sin(MARS.obliquity) * Math.sin(Ls)),
    hourAngle: 2 * Math.PI * (sols % 1),
    flux: SOLAR_CONST / (r * r),
    season: Math.min(11, Math.floor(Ls / (30 * DEG))),
    tauFactor: 1 + 0.6 * dust,
  }
}

export function horizonDip(body: BodyId, heightM: number): number {
  if (body !== 'moon' || heightM <= 0) return 0
  const R = BODIES.moon.radiusKm * 1000
  return Math.acos(R / (R + heightM))
}

/** Kasten–Young hava kütlesi yaklaşımı */
function airmass(elev: number): number {
  const eDeg = elev / DEG
  return 1 / (Math.sin(elev) + 0.50572 * Math.pow(eDeg + 6.07995, -1.6364))
}

export function simulate(body: BodyId, latDeg: number, opts: SimOptions, stepH = 1): SimResult {
  const lat = latDeg * DEG
  const sinLat = Math.sin(lat)
  const cosLat = Math.cos(lat)
  const dip = horizonDip(body, opts.heightM)
  const horizon = opts.horizonDeg != null ? opts.horizonDeg * DEG : -dip
  const sunFn = body === 'moon' ? moonSun : marsSun
  const profile = body === 'moon' ? opts.horizonProfile ?? null : null
  const totalH = body === 'moon' ? MOON.totalH * (opts.years ?? 1) : MARS.yearSols * MARS.solH
  const tauAlt = body === 'mars' ? opts.tau * Math.exp(-opts.heightM / MARS.scaleHeightM) : 0

  let sum = 0
  let n = 0
  let lit = 0
  let visible = 0
  let dark = 0
  let longestDark = 0
  const seasonSum = new Array(12).fill(0)
  const seasonN = new Array(12).fill(0)

  for (let t = 0; t < totalH; t += stepH) {
    const s = sunFn(t)
    const sinE = sinLat * Math.sin(s.decl) + cosLat * Math.cos(s.decl) * Math.cos(s.hourAngle)
    const elev = Math.asin(Math.max(-1, Math.min(1, sinE)))

    // Ufuk: ya arazi profili (güneşin yönüne göre) ya da her yönde aynı açı
    let visFrac: number
    if (profile) {
      const az = Math.atan2(
        -Math.sin(s.hourAngle) * Math.cos(s.decl),
        Math.sin(s.decl) * cosLat - Math.cos(s.decl) * Math.cos(s.hourAngle) * sinLat,
      )
      visFrac = Math.max(0, Math.min(1, (elev - horizonAt(profile, az)) / SUN_DIAM + 0.5))
    } else {
      visFrac = elev > horizon ? 1 : 0
    }
    if (visFrac > 0) visible++

    let incident = 0
    if (visFrac > 0) {
      let direct = s.flux
      let diffuseH = 0
      if (body === 'mars') {
        if (elev > 0) {
          const tau = tauAlt * s.tauFactor
          const att = Math.exp(-tau * airmass(elev))
          direct = s.flux * att
          diffuseH = s.flux * sinE * (1 - att) * 0.6 * Math.exp(-0.25 * tau)
        } else {
          direct = 0
        }
      }
      if (opts.panel === 'yatay') incident = direct * Math.max(0, sinE) + diffuseH
      else if (opts.panel === 'dikey') incident = direct * Math.cos(elev) + diffuseH * 0.5
      else incident = direct + diffuseH * 0.8
      incident *= visFrac
    }

    sum += incident
    n++
    seasonSum[s.season] += incident
    seasonN[s.season]++
    if (incident > DARK_THRESHOLD) {
      lit++
      dark = 0
    } else {
      dark += stepH
      if (dark > longestDark) longestDark = dark
    }
  }

  const meanIncident = sum / n
  return {
    meanIncident,
    meanElectric: meanIncident * opts.efficiency,
    dailyKWh: (meanIncident * 24) / 1000,
    sunFraction: lit / n,
    longestDarkH: longestDark,
    seasonal: seasonSum.map((v, i) => (seasonN[i] ? v / seasonN[i] : 0)),
    horizonDipDeg: profile ? 0 : -horizon / DEG,
    visibleFraction: visible / n,
  }
}

/**
 * Ay'da, ölçülen ortalama güneş görünürlüğünü (0..1) veren eşdeğer ufuk açısını bulur.
 * Gerçek ufuk yöne göre değişir; bu yaklaşım yıllık enerji ve gece süresi için makul bir özet verir.
 */
export function calibrateHorizon(latDeg: number, visibility: number): number {
  if (visibility <= 0.002) return 45 // kalıcı gölge
  let lo = -6
  let hi = 8
  const base: SimOptions = { panel: 'takip', heightM: 0, tau: 0, efficiency: 1 }
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2
    const f = simulate('moon', latDeg, { ...base, horizonDeg: mid }, 2).sunFraction
    if (f > visibility) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** Ufuk grafiği için güneşin gökyüzündeki izi: (azimut°, yükseklik°) noktaları */
export function moonSunTrack(latDeg: number, points = 1500): { az: number; el: number }[] {
  const lat = latDeg * DEG
  const out: { az: number; el: number }[] = []
  const totalH = MOON.totalH * 3
  for (let i = 0; i < points; i++) {
    const s = moonSun((i / points) * totalH + 7.3)
    const sinE = Math.sin(lat) * Math.sin(s.decl) + Math.cos(lat) * Math.cos(s.decl) * Math.cos(s.hourAngle)
    const el = Math.asin(sinE) / DEG
    let az = Math.atan2(
      -Math.sin(s.hourAngle) * Math.cos(s.decl),
      Math.sin(s.decl) * Math.cos(lat) - Math.cos(s.decl) * Math.cos(s.hourAngle) * Math.sin(lat),
    ) / DEG
    if (az < 0) az += 360
    out.push({ az, el })
  }
  return out
}

export const EARTH_ISTANBUL_KWH = 4.1 // kWh/m²/gün, yatay yüzey (yaklaşık)

export interface Sizing {
  panelAreaM2: number
  panelMassKg: number
  storageKWh: number
  liionMassKg: number
  rfcMassKg: number
  fissionUnits: number
  fissionMassKg: number
}

/** Sabit bir yükü (kW) 7/24 beslemek için kaba bir boyutlandırma */
export function sizeSystem(loadKW: number, r: SimResult): Sizing {
  const roundTrip = 0.85
  const dod = 0.8
  const nightFrac = 1 - r.sunFraction
  const needW = loadKW * 1000 * (r.sunFraction + nightFrac / roundTrip)
  const panelAreaM2 = r.meanElectric > 0.01 ? needW / r.meanElectric : Infinity
  const storageKWh = (loadKW * r.longestDarkH) / dod
  const fissionUnits = Math.ceil(loadKW / 40)
  return {
    panelAreaM2,
    panelMassKg: panelAreaM2 * 2.5,
    storageKWh,
    liionMassKg: (storageKWh * 1000) / 150,
    rfcMassKg: (storageKWh * 1000) / 600,
    fissionUnits,
    fissionMassKg: fissionUnits * 6000,
  }
}
