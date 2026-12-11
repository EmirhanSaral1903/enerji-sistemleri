import { angularDistance, lineOfSight, type BeamConfig, type Pt } from './beam'
import { BODIES } from './bodies'
import { divinerCell, type NasaData } from './data'
import { computeViewshed } from './horizon'
import { moonRegolithHeatCap } from './thermal'

/*
 * Su buzu ve yerinde kaynak kullanımı (ISRU).
 *
 * Buz haritası: LRO Diviner Kutup Kaynak Ürünü (Paige vd. 2010). Her 480 m hücre için suyun milyarlarca yıl
 * kararlı kalabileceği en sığ derinlik; 0 = yüzeyde kararlı (yıllık en yüksek sıcaklık < ~110 K).
 * Diviner yalnızca sıcaklığa göre buzun KALABİLECEĞİ yeri söyler; gerçekten ne kadar buz olduğunu bilmez.
 * Miktar için LCROSS'un Cabeus'ta ölçtüğü %5,6 ± 2,9 ağırlıkça su varsayılan alınır.
 *
 * Su çıkarma enerjisi (fırında ısıtma, 1 kg su için):
 *   regolit = 1/w kg (w: ağırlıkça su oranı); ısıtma = regolit · ∫c(T)dT (T_ort → 373 K);
 *   süblimleşme 2,83 MJ/kg; fırın verimi %50; kazı 2 kJ/kg (buzlu katman + üstündeki kuru örtü).
 * Elektrolizle yakıta (O₂ + H₂) çevirme: 15,9 MJ/kg (yüksek ısıl değer), %70 verim.
 */

export interface IsruParams {
  /** Ağırlıkça su oranı (0..1) */
  waterWt: number
  /** Kazılan buzlu katman kalınlığı (m) */
  layerM: number
  ovenEff: number
  targetK: number
}

export const DEFAULT_ISRU: IsruParams = { waterWt: 0.056, layerM: 0.5, ovenEff: 0.5, targetK: 373 }

export interface WaterEnergy {
  kWhPerKg: number
  heatKWh: number
  sublimationKWh: number
  excavationKWh: number
  regolithKg: number
  overburdenKg: number
  /** Elektrolizle yakıta çevirme dahil */
  withElectrolysisKWh: number
}

const L_SUB = 2.83e6
const EXCAVATION = 2e3
const ELECTROLYSIS = 15.9e6 / 0.7

export function waterEnergy(iceDepthM: number, tavgK: number, p: IsruParams = DEFAULT_ISRU): WaterEnergy {
  const regolithKg = 1 / p.waterWt
  // ∫c(T)dT, 5 K adımla
  let q = 0
  for (let T = Math.max(20, tavgK); T < p.targetK; T += 5) q += moonRegolithHeatCap(Math.min(p.targetK, T + 2.5)) * Math.min(5, p.targetK - T)
  const heatJ = regolithKg * q
  const overburdenKg = iceDepthM / (p.layerM * p.waterWt)
  const ovenJ = (heatJ + L_SUB) / p.ovenEff
  const excJ = (regolithKg + overburdenKg) * EXCAVATION
  const kWh = (ovenJ + excJ) / 3.6e6
  return {
    kWhPerKg: kWh,
    heatKWh: heatJ / p.ovenEff / 3.6e6,
    sublimationKWh: L_SUB / p.ovenEff / 3.6e6,
    excavationKWh: excJ / 3.6e6,
    regolithKg,
    overburdenKg,
    withElectrolysisKWh: kWh + ELECTROLYSIS / 3.6e6,
  }
}

export interface IceSpot {
  pt: Pt
  km: number
  depthM: number
  tmaxK: number
  tavgK: number
}

export interface IceSurvey {
  radiusKm: number
  /** Yarıçap içinde buzun kararlı olduğu alan (derinlik ≤ maxDepthM) ve yüzeyde kararlı olan kısmı, km² */
  iceKm2: number
  surfaceIceKm2: number
  /** Noktadaki kuleden (görüş alanı) ışınla ulaşılabilen buzlu alan, km² */
  reachableIceKm2: number
  nearest: IceSpot | null
  nearestSurface: IceSpot | null
  /** Kuleden görüş hattı açık olan en yakın buzlu hücre */
  nearestReachable: IceSpot | null
}

const R_KM = BODIES.moon.radiusKm
const DEG = Math.PI / 180

function cellPt(d: NasaData, pole: 's' | 'n', l: number, s: number): Pt {
  // Diviner hücresi = aydınlanma ızgarasının 2×2 bloğu; merkezi (2l + 0,5, 2s + 0,5)
  const im = d.meta.moonIllum
  const R = im.radiusKm * 1000
  const x = (2 * s + 0.5 - im.centerPix) * im.pixelM
  const y = (pole === 's' ? im.centerPix - (2 * l + 0.5) : 2 * l + 0.5 - im.centerPix) * im.pixelM
  const colat = (2 * Math.atan(Math.hypot(x, y) / (2 * R))) / DEG
  return { lat: pole === 's' ? -(90 - colat) : 90 - colat, lon: Math.atan2(x, y) / DEG }
}

/**
 * Noktanın çevresinde (radiusKm) buz araması. Alan istatistiği buzun maxDepthM'den (1 m) sığda kararlı olduğu
 * hücreleri sayar; "en yakın" hedefler kolay kazılan ilk targetDepthM'de (10 cm) kararlı buzdur. Diviner, ılık
 * yüzeylerin altında da birkaç on cm derinde kararlılık verir; orada gerçekten buz olması daha az olasıdır.
 */
export function surveyIce(
  d: NasaData,
  at: Pt,
  opts: { radiusKm?: number; maxDepthM?: number; targetDepthM?: number; cfg?: BeamConfig } = {},
): IceSurvey | null {
  const c = divinerCell(d, at.lat, at.lon)
  const m = d.meta.moonDiviner
  if (!c || !m || !d.diviner) return null
  const radiusKm = opts.radiusKm ?? 15
  const maxDepth = Math.round((opts.maxDepthM ?? 1) * 100)
  const target = Math.round((opts.targetDepthM ?? 0.1) * 100)
  const ice = d.diviner.ice[c.pole]
  const tmax = d.diviner.tmax[c.pole]
  const tavg = d.diviner.tavg[c.pole]
  const N = m.size
  const pxKm = m.pixelM / 1000
  const rPx = radiusKm / pxKm
  const R = Math.ceil(rPx)
  const cellKm2 = pxKm * pxKm
  const shed = opts.cfg ? computeViewshed(d, at.lat, at.lon, opts.cfg.towerM, opts.cfg.receiverM, radiusKm) : null
  const seen = (l: number, s: number) => {
    if (!shed) return false
    // Diviner hücresinin 2×2 aydınlanma pikselinden biri görünürse
    for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
      const r = 2 * l + a - shed.l0
      const q = 2 * s + b - shed.s0
      if (r >= 0 && q >= 0 && r < shed.size && q < shed.size && shed.mask[r * shed.size + q]) return true
    }
    return false
  }
  const out: IceSurvey = { radiusKm, iceKm2: 0, surfaceIceKm2: 0, reachableIceKm2: 0, nearest: null, nearestSurface: null, nearestReachable: null }
  const cand: { l: number; s: number; d2: number }[] = []
  for (let dl = -R; dl <= R; dl++)
    for (let ds = -R; ds <= R; ds++) {
      const d2 = dl * dl + ds * ds
      if (d2 > rPx * rPx) continue
      const l = c.l + dl
      const s = c.s + ds
      if (l < 0 || s < 0 || l >= N || s >= N) continue
      const v = ice[l * N + s]
      if (v > maxDepth) continue
      out.iceKm2 += cellKm2
      if (v === 0) out.surfaceIceKm2 += cellKm2
      if (seen(l, s)) out.reachableIceKm2 += cellKm2
      if (v <= target) cand.push({ l, s, d2 })
    }
  cand.sort((a, b) => a.d2 - b.d2)
  const spot = (k: { l: number; s: number }): IceSpot => {
    const pt = cellPt(d, c.pole, k.l, k.s)
    const i = k.l * N + k.s
    return { pt, km: angularDistance(at, pt) * R_KM, depthM: ice[i] / 100, tmaxK: tmax[i], tavgK: tavg[i] }
  }
  if (cand.length) out.nearest = spot(cand[0])
  const surf = cand.find((k) => ice[k.l * N + k.s] === 0)
  if (surf) out.nearestSurface = spot(surf)
  if (opts.cfg) {
    // Görüş hattı açık en yakın buzlu hücre: önce görüş alanında görünenler, gerçek görüş hattı testiyle doğrulanır
    let tries = 0
    for (const k of cand) {
      if (shed && !seen(k.l, k.s)) continue
      if (++tries > 200) break
      const p = cellPt(d, c.pole, k.l, k.s)
      if (lineOfSight(d, 'moon', at, p, opts.cfg).clear) {
        out.nearestReachable = spot(k)
        break
      }
    }
  }
  return out
}
