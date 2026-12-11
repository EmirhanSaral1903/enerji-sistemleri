import { BODIES, type BodyId } from './bodies'
import { sampleTerrain, type NasaData } from './data'
import { fmt, tt } from './i18n'

/*
 * Kablosuz enerji ışınlama modeli
 *
 * Görüş hattı: verici kulesinin tepesinden alıcının tepesine düz bir ışın çizilir. Işın, iki nokta
 * arasındaki büyük çember boyunca NASA yükseklik verisiyle karşılaştırılır. Gezegen eğriliği
 * hesaba katılır.
 *
 * Lazer (1070 nm, fiber lazer):
 *   elektrik → lazer verimi · Gauss ışın genişlemesi + yönlendirme titreşimi ile yakalanan oran
 *   · Mars'ta toz sönümlemesi · lazere ayarlı PV verimi
 * Mikrodalga (5,8 GHz):
 *   DC → RF verimi · Goubau ilişkisiyle anten-anten aktarım oranı · rectenna verimi
 *   (toz 5,8 GHz'te pratikte saydamdır)
 */

export type BeamTech = 'lazer' | 'mikrodalga'

export interface BeamConfig {
  tech: BeamTech
  powerKW: number // vericiye giren elektrik gücü
  towerM: number // verici kule yüksekliği
  receiverM: number // alıcı direk yüksekliği
  txApertureM: number // lazer optiği ya da mikrodalga anten çapı
  rxSizeM: number // alıcı PV paneli ya da rectenna çapı
  jitterUrad: number // lazer yönlendirme titreşimi (mikroradyan)
  tau: number // Mars toz optik derinliği
}

export const TECH_DEFAULTS: Record<BeamTech, Pick<BeamConfig, 'txApertureM' | 'rxSizeM'>> = {
  lazer: { txApertureM: 0.3, rxSizeM: 1.5 },
  mikrodalga: { txApertureM: 20, rxSizeM: 30 },
}

export const DEFAULT_BEAM: BeamConfig = {
  tech: 'lazer',
  powerKW: 10,
  towerM: 50,
  receiverM: 3,
  ...TECH_DEFAULTS.lazer,
  jitterUrad: 2,
  tau: 0.5,
}

export interface Pt {
  lat: number
  lon: number
}

export interface ProfilePoint {
  distKm: number
  terrainM: number
  rayM: number
}

export interface LosResult {
  distanceKm: number
  profile: ProfilePoint[]
  clear: boolean
  minClearanceM: number
  blockedAtKm: number | null
  txElevM: number
  rxElevM: number
  /** Pürüzsüz küre üzerinde kule + alıcı yüksekliğiyle ulaşılabilecek en uzak mesafe */
  smoothHorizonKm: number
}

const D = Math.PI / 180

function toVec(p: Pt): [number, number, number] {
  const la = p.lat * D
  const lo = p.lon * D
  return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]
}

function toPt(v: [number, number, number]): Pt {
  return { lat: Math.asin(Math.max(-1, Math.min(1, v[2]))) / D, lon: Math.atan2(v[1], v[0]) / D }
}

/** Büyük çember üzerinde t ∈ [0,1] noktası */
export function slerp(a: Pt, b: Pt, t: number): Pt {
  const va = toVec(a)
  const vb = toVec(b)
  const dot = Math.max(-1, Math.min(1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]))
  const th = Math.acos(dot)
  if (th < 1e-12) return a
  const s = Math.sin(th)
  const k1 = Math.sin((1 - t) * th) / s
  const k2 = Math.sin(t * th) / s
  return toPt([va[0] * k1 + vb[0] * k2, va[1] * k1 + vb[1] * k2, va[2] * k1 + vb[2] * k2])
}

export function angularDistance(a: Pt, b: Pt): number {
  const va = toVec(a)
  const vb = toVec(b)
  return Math.acos(Math.max(-1, Math.min(1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2])))
}

export function lineOfSight(d: NasaData, body: BodyId, tx: Pt, rx: Pt, cfg: BeamConfig): LosResult {
  const R = BODIES[body].radiusKm * 1000
  const theta = angularDistance(tx, rx)
  const distM = R * theta
  const txElevM = sampleTerrain(d, body, tx.lat, tx.lon)
  const rxElevM = sampleTerrain(d, body, rx.lat, rx.lon)
  const smoothHorizonKm = (Math.sqrt(2 * R * cfg.towerM) + Math.sqrt(2 * R * cfg.receiverM)) / 1000

  const r1 = R + txElevM + cfg.towerM
  const r2 = R + rxElevM + cfg.receiverM
  const n = Math.max(20, Math.min(1000, Math.ceil(distM / 100)))
  const profile: ProfilePoint[] = []
  let minClearanceM = Infinity
  let blockedAtKm: number | null = null

  for (let i = 0; i <= n; i++) {
    const t = i / n
    const th = t * theta
    const p = slerp(tx, rx, t)
    const terrainM = i === 0 ? txElevM : i === n ? rxElevM : sampleTerrain(d, body, p.lat, p.lon)
    // Düz ışının kutupsal denklemi: iki uç noktadan geçen doğrunun th açısındaki yarıçapı
    const rayR = theta < 1e-12 ? r1 : (r1 * r2 * Math.sin(theta)) / (r1 * Math.sin(th) + r2 * Math.sin(theta - th))
    const rayM = rayR - R
    profile.push({ distKm: (R * th) / 1000, terrainM, rayM })
    if (i > 0 && i < n) {
      const c = rayM - terrainM
      // Uçlara 500 m'den yakın örnekler kule/direk dibini ölçer, raporlanan boşluğa katılmaz.
      // Bir yükseklik hücresinden (240 m) yakın engeller ise çözünürlük altıdır: kule hücre içinde
      // birkaç metre kaydırılarak aşılabilir, engel sayılmaz.
      const fromEnd = Math.min(R * th, R * (theta - th))
      if (fromEnd > 500 && c < minClearanceM) minClearanceM = c
      if (c < 0 && fromEnd > 250 && blockedAtKm === null) blockedAtKm = (R * th) / 1000
    }
  }

  return {
    distanceKm: distM / 1000,
    profile,
    clear: blockedAtKm === null,
    minClearanceM: Number.isFinite(minClearanceM) ? minClearanceM : cfg.towerM,
    blockedAtKm,
    txElevM,
    rxElevM,
    smoothHorizonKm,
  }
}

export interface BeamStage {
  name: string
  eff: number
  note?: string
}

export interface BeamBudget {
  stages: BeamStage[]
  total: number
  deliveredKW: number
  spotDiameterM: number
}

export function beamBudget(body: BodyId, distanceKm: number, cfg: BeamConfig): BeamBudget {
  const L = Math.max(1, distanceKm * 1000)
  const stages: BeamStage[] = []
  let spotDiameterM: number

  if (cfg.tech === 'lazer') {
    const lambda = 1.07e-6
    const M2 = 1.3
    const w0 = cfg.txApertureM / 2
    const zR = (Math.PI * w0 * w0) / (M2 * lambda)
    const w = w0 * Math.sqrt(1 + (L / zR) ** 2)
    const jitter = cfg.jitterUrad * 1e-6 * L
    const wEff = Math.sqrt(w * w + 4 * jitter * jitter)
    const a = cfg.rxSizeM / 2
    const capture = 1 - Math.exp((-2 * a * a) / (wEff * wEff))
    spotDiameterM = 2 * wEff
    stages.push({ name: tt('Elektrik → lazer', 'Electricity → laser'), eff: 0.4, note: tt('fiber lazer', 'fibre laser') })
    stages.push({ name: tt('Işının alıcıya düşen kısmı', 'Fraction of beam on receiver'), eff: capture, note: `${tt('ışın lekesi', 'spot')} ≈ ${fmt(spotDiameterM, 2)} m` })
    if (body === 'mars') {
      const atm = Math.exp((-cfg.tau * L) / 11000)
      stages.push({ name: tt('Toz sönümlemesi', 'Dust attenuation'), eff: atm, note: `τ = ${fmt(cfg.tau, 1)}, ${tt('yüzeye yakın yatay yol', 'horizontal path near the surface')}` })
    }
    stages.push({ name: tt('Lazer PV dönüşümü', 'Laser PV conversion'), eff: 0.5, note: tt('tek dalga boyuna ayarlı hücre', 'cell tuned to one wavelength') })
  } else {
    const lambda = 0.0517
    const goubau = (Math.PI / 4) * ((cfg.txApertureM * cfg.rxSizeM) / (lambda * L))
    const capture = 1 - Math.exp(-goubau * goubau)
    spotDiameterM = (2.44 * lambda * L) / cfg.txApertureM
    stages.push({ name: tt('DC → mikrodalga', 'DC → microwave'), eff: 0.8, note: tt('5,8 GHz', '5.8 GHz') })
    stages.push({ name: tt('Antenler arası aktarım', 'Antenna-to-antenna transfer'), eff: capture, note: `${tt('ana lob', 'main lobe')} ≈ ${fmt(spotDiameterM)} m` })
    if (body === 'mars') stages.push({ name: tt('Toz sönümlemesi', 'Dust attenuation'), eff: 1, note: tt('toz 5,8 GHz\'te saydam', 'dust is transparent at 5.8 GHz') })
    stages.push({ name: tt('Rectenna dönüşümü', 'Rectenna conversion'), eff: 0.8 })
  }

  const total = stages.reduce((p, s) => p * s.eff, 1)
  return { stages, total, deliveredKW: cfg.powerKW * total, spotDiameterM }
}

export interface BeamScenario {
  name: string
  note: string
  tx: Pt
  rx: Pt
  cfg?: Partial<BeamConfig>
}

export const BEAM_SCENARIOS: Record<BodyId, BeamScenario[]> = {
  moon: [
    {
      name: tt('Shackleton kenarı → krater tabanı', 'Shackleton rim → crater floor'),
      note: tt('Sürekli güneş alan kenardan, hiç güneş görmeyen ve su buzu barındıran krater tabanındaki bir gezgine.', 'From the almost always sunlit rim to a rover on the ice-bearing crater floor that never sees the Sun.'),
      tx: { lat: -89.79, lon: -156.6 },
      rx: { lat: -89.67, lon: 129.78 },
    },
    {
      name: tt('Connecting ridge → Shackleton tabanı (engelli)', 'Connecting ridge → Shackleton floor (blocked)'),
      note: tt('Sırt kraterin dışında kalıyor: kraterin kendi kenarı ışını keser, kule 300 m olsa bile. Verici bu yüzden kraterin kenarına kurulmalı.', 'The ridge lies outside the crater: the crater rim blocks the beam even with a 300 m tower. The transmitter must go on the rim.'),
      tx: { lat: -89.47, lon: -138.04 },
      rx: { lat: -89.67, lon: 129.78 },
    },
    {
      name: tt('Connecting ridge → de Gerlache kenarı', 'Connecting ridge → de Gerlache rim'),
      note: tt('İki aydınlık nokta arasında uzun menzilli aktarım. Ufuk ve arazi engelini gösterir.', 'Long-range transfer between two sunlit spots. Shows horizon and terrain blocking.'),
      tx: { lat: -89.47, lon: -138.04 },
      rx: { lat: -88.7, lon: -68.7 },
    },
  ],
  mars: [
    {
      name: tt('Gale tabanı: iniş alanı → Curiosity', 'Gale floor: landing site → Curiosity'),
      note: tt('Krater tabanında kısa menzil. Toz lazeri zayıflatır; mikrodalgayla karşılaştır.', 'Short range on the crater floor. Dust weakens the laser; compare with microwave.'),
      tx: { lat: -4.5895, lon: 137.4417 },
      rx: { lat: -4.7, lon: 137.36 },
    },
    {
      name: tt('Utopia Planitia: 30 km düz ova (ufuk sınırı)', 'Utopia Planitia: 30 km flat plain (horizon limit)'),
      note: tt('Düz ovada bile gezegenin eğriliği ışını keser. 50 m kule yetmez; kuleyi yükseltmeyi dene.', 'Even on a flat plain the curvature blocks the beam. A 50 m tower is not enough; try a taller one.'),
      tx: { lat: 46.7, lon: 117.5 },
      rx: { lat: 46.7, lon: 118.24 },
    },
  ],
}
