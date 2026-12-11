import { angularDistance, DEFAULT_BEAM, lineOfSight, type Pt } from './beam'
import { BODIES } from './bodies'
import type { NasaData } from './data'
import { earthVisibility } from './earth'
import { computeHorizon } from './horizon'
import { tt } from './i18n'
import { DEFAULT_ISRU, surveyIce } from './isru'
import { simulateStation } from './station'
import { stationMass, sunOnlyPanelKg } from './economics'

/*
 * Artemis III aday iniş bölgeleri (NASA, 28 Ekim 2024). NASA bölgeleri yalnızca harita üzerinde sınır olarak
 * yayımladı; resmi koordinat listesi yok. Buradaki noktalar, açık kaynaklı bir sayısallaştırmadan (Team AFUQ,
 * "Lunar-Landing-Site-Navigator", MIT) türetilen ve manitkalr1/lunar-lookout projesinde her bölge merkezinin
 * 4 km yakınındaki en aydınlık düz nokta olarak verilen temsilî noktalardır. Bölgeler ~15 km genişliktedir.
 */

export interface ArtemisRegion {
  id: string
  name: string
  pt: Pt
}

export const ARTEMIS_REGIONS: ArtemisRegion[] = [
  { id: 'cabeus-b', name: tt('Cabeus B yakınındaki zirve', 'Peak near Cabeus B'), pt: { lat: -83.592, lon: -68.46 } },
  { id: 'haworth', name: 'Haworth', pt: { lat: -86.769, lon: -20.588 } },
  { id: 'malapert', name: tt('Malapert Masifi', 'Malapert Massif'), pt: { lat: -85.992, lon: 0.254 } },
  { id: 'mouton-plateau', name: tt('Mons Mouton Platosu', 'Mons Mouton Plateau'), pt: { lat: -84.279, lon: 29.918 } },
  { id: 'mouton', name: 'Mons Mouton', pt: { lat: -85.481, lon: 31.399 } },
  { id: 'nobile-1', name: tt('Nobile Kenarı 1', 'Nobile Rim 1'), pt: { lat: -85.543, lon: 37.586 } },
  { id: 'nobile-2', name: tt('Nobile Kenarı 2', 'Nobile Rim 2'), pt: { lat: -84.043, lon: 59.286 } },
  { id: 'de-gerlache-2', name: tt('de Gerlache Kenarı 2', 'de Gerlache Rim 2'), pt: { lat: -88.31, lon: -62.095 } },
  { id: 'slater', name: tt('Slater Ovası', 'Slater Plain'), pt: { lat: -87.223, lon: 127.309 } },
]

export interface RegionAnalysis {
  region: ArtemisRegion
  /** LRO kutup haritası bu bölgeyi kapsıyor mu */
  covered: boolean
  /** Arama yarıçapındaki en aydınlık, eğimi uygun nokta */
  best: Pt | null
  bestSun: number
  bestSlopeDeg: number
  /** Bölge çevresindeki (searchKm) kalıcı gölge alanı, km² */
  psrKm2: number
  /** En yakın kalıcı gölge hücresi ve verici kulesinden görülebilen en yakın kalıcı gölge */
  nearestPsr: Pt | null
  nearestPsrKm: number
  reachablePsr: Pt | null
  reachablePsrKm: number
  /** 2027–2028 boyunca Dünya'nın (10 m direkten) görünme oranı ve en uzun iletişim kesintisi */
  earthFraction: number
  earthOutageH: number
  /** LRO Diviner: 15 km içinde buzun 1 m'den sığda kararlı olduğu alan ve 50 m kuleden ışınla ulaşılan en yakın buz */
  iceKm2: number
  reachableIce: Pt | null
  reachableIceKm: number
  reachableIceDepthM: number
  /**
   * En aydınlık noktaya 50 m kule + 10 kW lazer, ışınla ulaşılan buzda fabrika (gece deposu yok, 2027 yılı):
   * yıllık su (kg), istasyonun taşıma kütlesi ve başa baş süresi (yıl). Buz yoksa null.
   */
  station: { waterKgYr: number; massKg: number; paybackYears: number } | null
  /** 0..1 bileşik puan: güneş %40, Dünya görünürlüğü %30, ışınla ulaşılan suya yakınlık %30 */
  score: number
}

/** Bileşik puan ağırlıkları; su ölçütü Diviner buz haritası varsa buza, yoksa kalıcı gölgeye uzaklıktır */
export const SCORE_WEIGHTS = { sun: 0.4, earth: 0.3, water: 0.3 }
const EARTH_START = Date.UTC(2027, 0, 1)

function scoreOf(a: RegionAnalysis): number {
  const km = a.iceKm2 > 0 || Number.isFinite(a.reachableIceKm) ? a.reachableIceKm : a.reachablePsrKm
  const water = Number.isFinite(km) ? Math.max(0, 1 - km / 15) : 0
  return SCORE_WEIGHTS.sun * a.bestSun + SCORE_WEIGHTS.earth * a.earthFraction + SCORE_WEIGHTS.water * water
}

const DEG = Math.PI / 180
const R_KM = BODIES.moon.radiusKm

/** Kutup haritası pikseli; 85°'den düşük enlemlerde de harita köşesi içindeyse döner */
function pixel(d: NasaData, p: Pt): { l: number; s: number } | null {
  const m = d.meta.moonIllum
  if (p.lat > -80) return null
  const R = m.radiusKm * 1000
  const rho = (2 * R * Math.tan(Math.PI / 4 + (p.lat * DEG) / 2)) / m.pixelM
  const l = m.centerPix - rho * Math.cos(p.lon * DEG)
  const s = m.centerPix + rho * Math.sin(p.lon * DEG)
  if (l < 1 || s < 1 || l > m.size - 2 || s > m.size - 2) return null
  return { l, s }
}

function toPt(d: NasaData, l: number, s: number): Pt {
  const m = d.meta.moonIllum
  const R = m.radiusKm * 1000
  const x = (s - m.centerPix) * m.pixelM
  const y = (m.centerPix - l) * m.pixelM
  const colat = (2 * Math.atan(Math.hypot(x, y) / (2 * R))) / DEG
  return { lat: -(90 - colat), lon: Math.atan2(x, y) / DEG }
}

export function analyzeRegion(d: NasaData, region: ArtemisRegion, opts: { searchKm?: number; psrKm?: number; towerM?: number; maxSlopeDeg?: number; station?: boolean } = {}): RegionAnalysis {
  const out: RegionAnalysis = {
    region,
    covered: false,
    best: null,
    bestSun: 0,
    bestSlopeDeg: 0,
    psrKm2: 0,
    nearestPsr: null,
    nearestPsrKm: Infinity,
    reachablePsr: null,
    reachablePsrKm: Infinity,
    earthFraction: 0,
    earthOutageH: 0,
    iceKm2: 0,
    reachableIce: null,
    reachableIceKm: Infinity,
    reachableIceDepthM: 0,
    station: null,
    score: 0,
  }
  const c = pixel(d, region.pt)
  if (!c || !d.polarDem) return out
  out.covered = true
  const m = d.meta.moonIllum
  const N = m.size
  const illum = d.illum.s
  const dem = d.polarDem.s
  const pxKm = m.pixelM / 1000
  const searchPx = (opts.searchKm ?? 8) / pxKm
  const psrPx = (opts.psrKm ?? 15) / pxKm
  const maxSlope = Math.tan((opts.maxSlopeDeg ?? 10) * DEG)

  // En aydınlık ve eğimi uygun hücre (eşitlikte merkeze yakın olan)
  let bestI = -1
  let bestScore = -Infinity
  const cl = Math.round(c.l)
  const cs = Math.round(c.s)
  const R1 = Math.ceil(searchPx)
  for (let dl = -R1; dl <= R1; dl++)
    for (let ds = -R1; ds <= R1; ds++) {
      const r2 = dl * dl + ds * ds
      if (r2 > searchPx * searchPx) continue
      const l = cl + dl
      const s = cs + ds
      if (l < 1 || s < 1 || l >= N - 1 || s >= N - 1) continue
      const i = l * N + s
      const gx = (dem[i + 1] - dem[i - 1]) / (2 * m.pixelM)
      const gy = (dem[i + N] - dem[i - N]) / (2 * m.pixelM)
      if (Math.hypot(gx, gy) > maxSlope) continue
      const score = illum[i] - r2 * 1e-4
      if (score > bestScore) {
        bestScore = score
        bestI = i
      }
    }
  if (bestI >= 0) {
    const l = Math.floor(bestI / N)
    const s = bestI % N
    out.best = toPt(d, l, s)
    out.bestSun = illum[bestI] / 250
    const gx = (dem[bestI + 1] - dem[bestI - 1]) / (2 * m.pixelM)
    const gy = (dem[bestI + N] - dem[bestI - N]) / (2 * m.pixelM)
    out.bestSlopeDeg = Math.atan(Math.hypot(gx, gy)) / DEG
    const h = computeHorizon(d, out.best.lat, out.best.lon, 10)
    const ev = earthVisibility(out.best.lat, out.best.lon, h, EARTH_START, 730, 3)
    out.earthFraction = ev.fraction
    out.earthOutageH = ev.longestOutage?.hours ?? 0
    const ice = d.diviner ? surveyIce(d, out.best, { radiusKm: opts.psrKm ?? 15, cfg: { ...DEFAULT_BEAM, towerM: opts.towerM ?? 50 } }) : null
    if (ice) {
      out.iceKm2 = ice.iceKm2
      if (ice.nearestReachable) {
        out.reachableIce = ice.nearestReachable.pt
        out.reachableIceKm = ice.nearestReachable.km
        out.reachableIceDepthM = ice.nearestReachable.depthM
        if (opts.station !== false) {
          const laserKW = 10
          const st = simulateStation(d, {
            tower: out.best,
            ice: ice.nearestReachable.pt,
            iceDepthM: ice.nearestReachable.depthM,
            iceTavgK: ice.nearestReachable.tavgK,
            cfg: { ...DEFAULT_BEAM, towerM: 50, powerKW: laserKW },
            towerStorage: false,
            startMs: EARTH_START,
            days: 365,
            isru: DEFAULT_ISRU,
            stepH: 2,
          })
          const m = stationMass({ towerM: 50, laserKW, plantKW: st.deliveredKW, powerSystemKg: sunOnlyPanelKg(laserKW), rovers: st.haul.roversNeeded })
          out.station = { waterKgYr: st.totalWaterKg, massKg: m.totalKg, paybackYears: st.totalWaterKg > 0 ? m.totalKg / st.totalWaterKg : Infinity }
        }
      }
    }
  }

  // Kalıcı gölge (LRO görünürlüğü 0) hücreleri
  const psr: { l: number; s: number; d2: number }[] = []
  const R2 = Math.ceil(psrPx)
  const ol = out.best ? Math.floor(bestI / N) : cl
  const os = out.best ? bestI % N : cs
  for (let dl = -R2; dl <= R2; dl++)
    for (let ds = -R2; ds <= R2; ds++) {
      const l = cl + dl
      const s = cs + ds
      if (l < 0 || s < 0 || l >= N || s >= N) continue
      if (dl * dl + ds * ds > psrPx * psrPx) continue
      if (illum[l * N + s] === 0) psr.push({ l, s, d2: (l - ol) ** 2 + (s - os) ** 2 })
    }
  out.psrKm2 = psr.length * pxKm * pxKm
  if (!psr.length || !out.best) {
    out.score = scoreOf(out)
    return out
  }
  psr.sort((a, b) => a.d2 - b.d2)
  out.nearestPsr = toPt(d, psr[0].l, psr[0].s)
  out.nearestPsrKm = angularDistance(out.best, out.nearestPsr) * R_KM
  // Kuleden görülebilen en yakın kalıcı gölge (uzaklık sırasıyla en fazla ~800 aday)
  const cfg = { ...DEFAULT_BEAM, towerM: opts.towerM ?? 50 }
  const step = Math.max(1, Math.floor(psr.length / 800))
  for (let k = 0; k < psr.length; k += k < 60 ? 1 : step) {
    const p = toPt(d, psr[k].l, psr[k].s)
    if (lineOfSight(d, 'moon', out.best, p, cfg).clear) {
      out.reachablePsr = p
      out.reachablePsrKm = angularDistance(out.best, p) * R_KM
      break
    }
  }
  out.score = scoreOf(out)
  return out
}
