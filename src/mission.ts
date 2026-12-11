import type { BodyId } from './bodies'
import { marsSubsolar, moonGeometry, sunAltAz } from './ephemeris'
import { horizonAt, type HorizonProfile } from './horizon'
import { marsDustTau, type PanelType } from './solar'
import { storm2018Tau } from './dust2018'

/*
 * Gerçek takvimle görev simülasyonu.
 *
 * Yıllık simülasyon (solar.ts) zamandan bağımsız istatistik verir: ortalama güç, en uzun karanlık. Burada ise
 * seçilen başlangıç tarihinden itibaren güneşin gerçek konumu (ephemeris.ts) adım adım izlenir; panel üretimi,
 * sabit yük ve gece ısıtıcısıyla batarya doluluğu hesaplanır. "Görevi şu tarihte başlatırsam ilk karanlık ne
 * zaman, batarya yetiyor mu?" sorusunu cevaplar.
 */

export interface MissionInput {
  body: BodyId
  lat: number
  lon: number
  startMs: number
  days: number
  panel: PanelType
  efficiency: number
  /** Sıcaklık yüzünden verim çarpanı (yıllık simülasyondan, 1 − thermalLoss) */
  thermalFactor: number
  /** Ay kutupları: arazi ufku profili */
  horizon?: HorizonProfile | null
  /** Profil yoksa her yönde aynı ufuk açısı (derece, LRO'ya kalibre ya da zirve etkisi) */
  horizonDeg?: number
  /** Mars: rakım (m) ve toz modeli */
  elevationM?: number
  dust?: 'iklim' | 'sabit'
  tau?: number
  /** 2018 küresel toz fırtınasını (MY34) iklimin üstüne ekle */
  storm2018?: boolean
  loadKW: number
  panelAreaM2: number
  /** Nominal depolama (kWh), bunun dod kadarı kullanılabilir */
  storageKWh: number
  heaterW: number
  stepH?: number
}

export interface MissionResult {
  stepH: number
  startMs: number
  /** Her adımda panelin ürettiği güç (kW) */
  genKW: Float32Array
  /** Her adımda batarya doluluğu (0..1, kullanılabilir kapasiteye göre) */
  soc: Float32Array
  /** Her adımda yük karşılanamadı mı */
  short: Uint8Array
  unmetH: number
  unmetKWh: number
  minSoc: number
  minSocAtMs: number
  /** İlk karanlık dönemin başlangıcı ve süresi (saat), görev boyunca hiç yoksa null */
  firstDark: { atMs: number; hours: number } | null
  longestDark: { atMs: number; hours: number } | null
  darkSpells: number
  sunFraction: number
  meanGenKW: number
  /** Ay tutulması yüzünden karanlıkta geçen saat */
  eclipseH: number
  /** Mars: o noktadaki en yüksek toz optik derinliği */
  tauMax: number
}

const DEG = Math.PI / 180
const SOLAR_CONST = 1361
const SUN_DIAM = 0.533
const DOD = 0.8
const ROUND_TRIP = 0.85

function airmass(elevDeg: number): number {
  return 1 / (Math.sin(elevDeg * DEG) + 0.50572 * Math.pow(elevDeg + 6.07995, -1.6364))
}

export function simulateMission(m: MissionInput): MissionResult {
  const stepH = m.stepH ?? 1
  const n = Math.max(1, Math.round((m.days * 24) / stepH))
  const genKW = new Float32Array(n)
  const soc = new Float32Array(n)
  const short = new Uint8Array(n)
  const usableKWh = m.storageKWh * DOD
  let e = usableKWh
  let unmetH = 0
  let unmetKWh = 0
  let minSoc = 1
  let minSocAtMs = m.startMs
  let lit = 0
  let genSum = 0
  let dark = 0
  let darkStart = 0
  let darkSpells = 0
  let eclipseH = 0
  let tauMax = 0
  let firstDark: MissionResult['firstDark'] = null
  let longestDark: MissionResult['longestDark'] = null
  const altScale = Math.exp(-(m.elevationM ?? 0) / 11100)

  const closeDark = () => {
    if (dark <= 0) return
    darkSpells++
    const spell = { atMs: darkStart, hours: dark }
    if (!firstDark) firstDark = spell
    if (!longestDark || dark > longestDark.hours) longestDark = spell
    dark = 0
  }

  for (let i = 0; i < n; i++) {
    const t = m.startMs + i * stepH * 3600e3
    let sun
    let eclipse = 1
    if (m.body === 'moon') {
      const g = moonGeometry(t)
      sun = g.sun
      eclipse = g.sunVisible
    } else sun = marsSubsolar(t)
    const { el, az } = sunAltAz(sun, m.lat, m.lon)
    let vis: number
    if (m.horizon) vis = Math.max(0, Math.min(1, (el - horizonAt(m.horizon, az * DEG) / DEG) / SUN_DIAM + 0.5))
    else vis = Math.max(0, Math.min(1, (el - (m.horizonDeg ?? 0)) / SUN_DIAM + 0.5))

    let incident = 0
    if (vis > 0) {
      let flux = SOLAR_CONST
      let direct = flux
      let diffuseH = 0
      const sinE = Math.sin(el * DEG)
      if (m.body === 'mars') {
        const ls = (sun.ls ?? 0) * DEG
        const r = (1.5237 * (1 - 0.0934 ** 2)) / (1 + 0.0934 * Math.cos(ls - 251 * DEG))
        flux = SOLAR_CONST / (r * r)
        if (el > 0) {
          let tau =
            m.dust === 'sabit'
              ? (m.tau ?? 0.5) * altScale * (1 + 0.6 * Math.max(0, Math.sin(ls - Math.PI)))
              : marsDustTau(m.lat, ls) * altScale
          if (m.storm2018) {
            const st = storm2018Tau(t)
            if (st !== null) tau = Math.max(tau, st * altScale)
          }
          if (tau > tauMax) tauMax = tau
          const att = Math.exp(-tau * airmass(el))
          direct = flux * att
          diffuseH = flux * sinE * (1 - att) * 0.6 * Math.exp(-0.25 * tau)
        } else direct = 0
      }
      if (m.panel === 'yatay') incident = direct * Math.max(0, sinE) + diffuseH
      else if (m.panel === 'dikey') incident = direct * Math.cos(el * DEG) + diffuseH * 0.5
      else incident = direct + diffuseH * 0.8
      incident *= vis
      if (eclipse < 1) {
        if (incident > 1) eclipseH += stepH * (1 - eclipse)
        incident *= eclipse
      }
    }

    const gen = (incident * m.efficiency * m.thermalFactor * m.panelAreaM2) / 1000
    genKW[i] = gen
    genSum += gen
    const isDark = incident <= 1
    if (isDark) {
      if (dark === 0) darkStart = t
      dark += stepH
    } else {
      lit++
      closeDark()
    }

    // Enerji dengesi: fazla üretim bataryaya (gidiş-dönüş kaybıyla), eksik bataryadan
    const need = m.loadKW + (isDark ? m.heaterW / 1000 : 0)
    const net = gen - need
    if (net >= 0) e = Math.min(usableKWh, e + net * stepH * ROUND_TRIP)
    else {
      const draw = -net * stepH
      if (draw > e) {
        unmetKWh += draw - e
        unmetH += stepH * Math.min(1, (draw - e) / draw)
        short[i] = 1
        e = 0
      } else e -= draw
    }
    const s = usableKWh > 0 ? e / usableKWh : 0
    soc[i] = s
    if (s < minSoc) {
      minSoc = s
      minSocAtMs = t
    }
  }
  // Görev sonunda süren karanlık da sayılır
  closeDark()

  return {
    stepH,
    startMs: m.startMs,
    genKW,
    soc,
    short,
    unmetH,
    unmetKWh,
    minSoc,
    minSocAtMs,
    firstDark,
    longestDark,
    darkSpells,
    sunFraction: lit / n,
    meanGenKW: genSum / n,
    eclipseH,
    tauMax,
  }
}

/** Kesintisiz çalışan en hafif panel + batarya bileşimi (panel 2,5 kg/m², yakıt hücresi 600 Wh/kg) */
export function findLightestSystem(
  base: MissionInput,
  panelScales: number[],
  storageScales: number[],
): { p: number; b: number; massKg: number } | null {
  let best: { p: number; b: number; massKg: number } | null = null
  for (const ps of panelScales)
    for (const bs of storageScales) {
      const mass = base.panelAreaM2 * ps * 2.5 + (base.storageKWh * bs * 1000) / 600
      if (best && mass >= best.massKg) continue
      const r = simulateMission({ ...base, panelAreaM2: base.panelAreaM2 * ps, storageKWh: base.storageKWh * bs })
      if (r.unmetH === 0) best = { p: ps, b: bs, massKg: mass }
    }
  return best
}
