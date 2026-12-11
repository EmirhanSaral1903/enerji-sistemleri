import type { Pt } from './beam'
import { BODIES } from './bodies'
import { sampleElevation, type NasaData } from './data'
import { tt } from './i18n'
import { DEFAULT_ISRU, waterEnergy, type IsruParams, type WaterEnergy } from './isru'
import { simulate, sizeSystem } from './solar'
import { stationMass } from './economics'

/*
 * Mars su buzu: NASA SWIM 2.0 (Subsurface Water Ice Mapping, Morgan vd. 2021, Nature Astronomy 5, 230).
 * Nötron (MONS), ısıl (TES/MCS), jeomorfoloji (CTX/HiRISE) ve radar (SHARAD) verilerinden her hücre için
 * "buz tutarlılığı" hesaplanır: +1 tüm veriler buzla tutarlı, 0 belirsiz, −1 tüm veriler buzla tutarsız.
 * 0–1 m katmanı kazıyla ulaşılabilecek buzu, 1–5 m katmanı sondajla ulaşılabilecek buzu anlatır.
 * Tutarlılık bir olasılık ya da miktar değildir; buzun nerede ARANMASI gerektiğini gösterir.
 */

const DEG = Math.PI / 180
const R_KM = BODIES.mars.radiusKm
/** Bu eşiğin üstündeki hücre "buzla güçlü tutarlı" sayılır (Arcadia ovası ≈ 0,5) */
export const ICE_STRONG = 0.3

export interface MarsIceSample {
  /** −1..+1, veri yoksa null */
  c01: number | null
  c15: number | null
}

function cell(d: NasaData, lat: number, lon: number): number | null {
  const m = d.meta.marsIce
  if (!m || !d.marsIce) return null
  const r = Math.floor((m.latTop - lat) / m.degPerPx)
  if (r < 0 || r >= m.height) return null
  let c = Math.floor((lon + 180) / m.degPerPx) % m.width
  if (c < 0) c += m.width
  return r * m.width + c
}

const val = (v: number) => (v === -128 ? null : v / 100)

/** SWIM buz tutarlılığı (60° K – 60° G dışında ya da veri yoksa null) */
export function sampleMarsIce(d: NasaData, lat: number, lon: number): MarsIceSample | null {
  const i = cell(d, lat, lon)
  if (i === null) return null
  return { c01: val(d.marsIce!.c01[i]), c15: val(d.marsIce!.c15[i]) }
}

export interface MarsIceSpot {
  pt: Pt
  km: number
  c01: number
  c15: number
}

export interface MarsIceSurvey {
  radiusKm: number
  /** Yarıçap içinde 0–1 m katmanı buzla güçlü tutarlı (≥ ICE_STRONG) alan, km² */
  strongKm2: number
  /** Yarıçap içinde buzla tutarlı (> 0) alan oranı */
  positiveFraction: number
  /** En yakın güçlü tutarlı hücre (0–1 m), yoksa 1–5 m'de güçlü tutarlı en yakın hücre */
  nearest: MarsIceSpot | null
  nearestDeep: MarsIceSpot | null
  /** Yarıçap içindeki en yüksek 0–1 m tutarlılığı ve yeri */
  best: MarsIceSpot | null
}

function distKm(a: Pt, b: Pt): number {
  const s =
    Math.sin(((b.lat - a.lat) * DEG) / 2) ** 2 +
    Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(((b.lon - a.lon) * DEG) / 2) ** 2
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(s)))
}

/** Bir noktanın çevresindeki SWIM buzunu tarar */
export function surveyMarsIce(d: NasaData, at: Pt, radiusKm = 100): MarsIceSurvey | null {
  const m = d.meta.marsIce
  if (!m || !d.marsIce || Math.abs(at.lat) > m.latTop + 1) return null
  const { c01, c15 } = d.marsIce
  const dLat = radiusKm / (R_KM * DEG)
  const cellKm = m.degPerPx * DEG * R_KM
  let strongKm2 = 0
  let pos = 0
  let all = 0
  let nearest: MarsIceSpot | null = null
  let nearestDeep: MarsIceSpot | null = null
  let best: MarsIceSpot | null = null
  // Noktanın kendi hücresi uzaklık 0 sayılır (hücre merkezi ~15 km'lik hücrede birkaç km ötede olabilir)
  const home = cell(d, at.lat, at.lon)
  const r0 = Math.max(0, Math.floor((m.latTop - at.lat - dLat) / m.degPerPx))
  const r1 = Math.min(m.height - 1, Math.floor((m.latTop - at.lat + dLat) / m.degPerPx))
  for (let r = r0; r <= r1; r++) {
    const lat = m.latTop - (r + 0.5) * m.degPerPx
    const cosLat = Math.max(0.05, Math.cos(lat * DEG))
    const dLon = Math.min(180, dLat / cosLat)
    const cA = Math.floor((at.lon - dLon + 180) / m.degPerPx)
    const cB = Math.floor((at.lon + dLon + 180) / m.degPerPx)
    for (let cc = cA; cc <= cB; cc++) {
      const c = ((cc % m.width) + m.width) % m.width
      const i = r * m.width + c
      const a = c01[i]
      if (a === -128) continue
      const pt = { lat, lon: -180 + (c + 0.5) * m.degPerPx }
      const km = i === home ? 0 : distKm(at, pt)
      if (km > radiusKm) continue
      all++
      const area = cellKm * cellKm * cosLat
      const v01 = a / 100
      const v15 = c15[i] === -128 ? -1 : c15[i] / 100
      if (v01 > 0) pos++
      const spot = { pt, km, c01: v01, c15: v15 }
      if (v01 >= ICE_STRONG) {
        strongKm2 += area
        if (!nearest || km < nearest.km) nearest = spot
      }
      if (v15 >= ICE_STRONG && (!nearestDeep || km < nearestDeep.km)) nearestDeep = spot
      if (!best || v01 > best.c01) best = spot
    }
  }
  if (!all) return null
  return { radiusKm, strongKm2, positiveFraction: pos / all, nearest, nearestDeep, best }
}

/*
 * Mars'ta buz çıkarma enerjisi. SWIM'in işaret ettiği orta enlem buzu çoğunlukla "fazla buz"dur (toprak
 * gözeneklerinden fazla, HiRISE'ın yamaçlarda gördüğü neredeyse saf katmanlar, Dundas vd. 2018). Varsayılan
 * ağırlıkça %50 su; yüzey ortalama sıcaklığı yaklaşık 200 K. Ay modeliyle aynı fırın hesabı kullanılır.
 */
export const MARS_ISRU: IsruParams = { ...DEFAULT_ISRU, waterWt: 0.5 }
export const MARS_GROUND_K = 200

/** Buzun derinliği: 0–1 m güçlü tutarlıysa ~0,3 m örtü, yalnızca 1–5 m ise ~1,5 m örtü */
export function marsWaterEnergy(spot: MarsIceSpot, p: IsruParams = MARS_ISRU): WaterEnergy {
  const depth = spot.c01 >= ICE_STRONG ? 0.3 : 1.5
  return waterEnergy(depth, MARS_GROUND_K, p)
}

/*
 * İnsanlı Mars iniş bölgesi adayları. NASA'nın 2015 "İlk İnsanlı İniş Bölgeleri" çalıştayında önerilen
 * keşif bölgelerinden (Exploration Zones) ve SWIM'in öne çıkardığı orta enlem buz ovalarından seçilmiş
 * temsilî noktalar; resmi iniş noktası değildir. Karşılaştırma için Jezero ve Gale (gezgin bölgeleri) eklenmiştir.
 */
export interface MarsSite {
  id: string
  name: string
  pt: Pt
  note: string
}

export const MARS_SITES: MarsSite[] = [
  { id: 'arcadia', name: tt('Arcadia Ovası', 'Arcadia Planitia'), pt: { lat: 40.0, lon: -164.0 }, note: tt('geniş, düz buz ovası; SWIM’in en güçlü sığ buz bölgelerinden', 'wide, flat ice plain; among SWIM’s strongest shallow-ice regions') },
  { id: 'erebus', name: tt('Erebus Dağları', 'Erebus Montes'), pt: { lat: 38.5, lon: -171.0 }, note: tt('Arcadia’nın batısı, buzul kalıntıları', 'west of Arcadia, glacial remnants') },
  { id: 'phlegra', name: tt('Phlegra Dağları', 'Phlegra Montes'), pt: { lat: 40.0, lon: 163.5 }, note: tt('radarla görülen gömülü buzullar', 'buried glaciers seen by radar') },
  { id: 'deuteronilus', name: tt('Deuteronilus Mensae', 'Deuteronilus Mensae'), pt: { lat: 44.0, lon: 22.0 }, note: tt('buzul ağları ve moloz önlükleri', 'glacier networks and debris aprons') },
  { id: 'protonilus', name: tt('Protonilus Mensae', 'Protonilus Mensae'), pt: { lat: 43.5, lon: 49.0 }, note: tt('moloz önlükleri, 2015 çalıştay adayı', 'debris aprons, 2015 workshop candidate') },
  { id: 'utopia', name: tt('Utopia Ovası (Zhurong)', 'Utopia Planitia (Zhurong)'), pt: { lat: 25.1, lon: 109.9 }, note: tt('Çin’in Zhurong gezgininin bölgesi', 'landing area of China’s Zhurong rover') },
  { id: 'hellas', name: tt('Hellas kuzeydoğu kenarı', 'NE Hellas rim'), pt: { lat: -38.5, lon: 104.0 }, note: tt('güney yarıkürede lob şeklinde moloz önlükleri', 'lobate debris aprons in the southern hemisphere') },
  { id: 'jezero', name: tt('Jezero krateri', 'Jezero crater'), pt: { lat: 18.44, lon: 77.45 }, note: tt('Perseverance bölgesi (karşılaştırma)', 'Perseverance site (for comparison)') },
  { id: 'gale', name: tt('Gale krateri', 'Gale crater'), pt: { lat: -4.59, lon: 137.44 }, note: tt('Curiosity bölgesi (karşılaştırma)', 'Curiosity site (for comparison)') },
]

/** Bileşik puan ağırlıkları: buz %45, güneş %35, toz (düşük optik derinlik) %20 */
export const MARS_SCORE_WEIGHTS = { ice: 0.45, sun: 0.35, dust: 0.2 }
/** İniş için üst rakım sınırı (atmosferde yavaşlamaya yetecek hava): ~+2 km MOLA */
export const MARS_EDL_MAX_M = 2000

export interface MarsSiteAnalysis {
  site: MarsSite
  elevationM: number
  /** Yatay panele yıllık ortalama güneş (W/m², toz iklimiyle) ve gündüz ortalama optik derinlik */
  meanW: number
  tauMean: number
  tauMax: number
  longestDarkH: number
  survey: MarsIceSurvey | null
  here: MarsIceSample | null
  /** 100 kW sürekli yük için panel alanı (m²) ve 1 kg su enerjisi (kWh) */
  panelM2For100kW: number
  waterKWhPerKg: number | null
  /**
   * Buzun üstüne kurulan, güneş paneli ve yakıt hücresiyle 7/24 beslenen 10 kW'lık su fabrikası: yıllık su, taşıma
   * kütlesi ve başa baş süresi. Buz 3 km'den uzaksa taşıma için bir gezgin eklenir. Buz yoksa null.
   */
  station: { waterKgYr: number; massKg: number; paybackYears: number } | null
  score: number
  parts: { ice: number; sun: number; dust: number }
}

/**
 * 0..1 buz puanı: en yakın güçlü tutarlı hücreye uzaklık (50 km'de sıfır) ve tutarlılığın gücü. Kazıyla
 * ulaşılan 0–1 m buzu tam, sondaj gerektiren 1–5 m buzu %75 ağırlıkla sayılır; ikisinden iyisi alınır.
 */
function iceScore(s: MarsIceSurvey | null): number {
  if (!s) return 0
  const clamp = (v: number) => Math.max(0, Math.min(1, v))
  const shallow = 0.5 * (s.nearest ? clamp(1 - s.nearest.km / 50) : 0) + 0.5 * (s.best ? clamp(s.best.c01 / 0.6) : 0)
  const deep = s.nearestDeep ? 0.75 * (0.5 * clamp(1 - s.nearestDeep.km / 50) + 0.5 * clamp(s.nearestDeep.c15 / 0.6)) : 0
  return Math.max(shallow, deep)
}

export function analyzeMarsSite(d: NasaData, site: MarsSite): MarsSiteAnalysis {
  const elevationM = sampleElevation(d, 'mars', site.pt.lat, site.pt.lon)
  const r = simulate('mars', site.pt.lat, { panel: 'yatay', heightM: Math.round(elevationM), tau: 0.5, dust: 'iklim', efficiency: 0.3 }, 2)
  const survey = surveyMarsIce(d, site.pt, 100)
  const here = sampleMarsIce(d, site.pt.lat, site.pt.lon)
  const target = survey?.nearest ?? survey?.nearestDeep ?? null
  const parts = {
    ice: iceScore(survey),
    sun: Math.max(0, Math.min(1, r.meanIncident / 130)),
    dust: Math.max(0, Math.min(1, 1 - (r.tauMean - 0.3) / 0.9)),
  }
  const w = MARS_SCORE_WEIGHTS
  let station: MarsSiteAnalysis['station'] = null
  if (target) {
    const plantKW = 10
    const size = sizeSystem(plantKW, r)
    const m = stationMass({ towerM: 0, laserKW: 0, plantKW, powerSystemKg: size.panelMassKg + size.rfcMassKg, rovers: target.km > 3 ? 1 : 0 })
    const waterKgYr = (plantKW * 8766) / marsWaterEnergy(target).kWhPerKg
    station = { waterKgYr, massKg: m.totalKg, paybackYears: m.totalKg / waterKgYr }
  }
  return {
    site,
    elevationM,
    meanW: r.meanIncident,
    tauMean: r.tauMean,
    tauMax: r.tauMax,
    longestDarkH: r.longestDarkH,
    survey,
    here,
    panelM2For100kW: r.meanElectric > 0 ? (100e3 * (r.sunFraction + (1 - r.sunFraction) / 0.85)) / r.meanElectric : Infinity,
    waterKWhPerKg: target ? marsWaterEnergy(target).kWhPerKg : null,
    station,
    score: w.ice * parts.ice + w.sun * parts.sun + w.dust * parts.dust,
    parts,
  }
}
