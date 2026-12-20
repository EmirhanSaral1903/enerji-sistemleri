import type { BodyId } from './bodies'
import { BODIES } from './bodies'
import { horizonAt, type HorizonProfile } from './horizon'
import { tt } from './i18n'
import { heaterWPerM2, initialTempK, marsAtmIR, Regolith } from './thermal'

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
  yatay: tt('Sabit yatay panel', 'Fixed horizontal panel'),
  dikey: tt('Dikey, Güneş\'i yatayda takip eden', 'Vertical, tracking the Sun in azimuth'),
  takip: tt('İki eksenli takip sistemi', 'Two-axis tracker'),
}

export interface SimOptions {
  panel: PanelType
  heightM: number
  /** Mars için temel toz optik derinliği (açık hava ≈ 0.3–0.6, fırtınada 2–5); yalnızca dust = 'sabit' iken kullanılır */
  tau: number
  /** Mars toz modeli: 'iklim' = enlem ve mevsime göre değişen toz iklimi, 'sabit' = kullanıcının τ değeri */
  dust?: 'iklim' | 'sabit'
  efficiency: number
  /** Ölçülmüş veriden kalibre edilen eşdeğer ufuk açısı (derece). Verilirse zirve yüksekliği yerine kullanılır. */
  horizonDeg?: number | null
  /** Arazi verisinden hesaplanmış 360° ufuk profili (Ay kutupları). Verilirse diğer ufuk ayarlarının yerine geçer. */
  horizonProfile?: HorizonProfile | null
  /** Ay için simülasyon süresi (yıl). Uzun süre, güneş yönü ile mevsimin daha iyi karışmasını sağlar. */
  years?: number
  /**
   * Zemin sıcaklığını saatlik regolit ısı iletim modeliyle hesapla (görev takvimiyle aynı model). Kapalıyken
   * anlık ışınım dengesi kullanılır (ısı haritaları gibi hızlı taramalar için).
   */
  regolith?: boolean
  /**
   * Ay: zeminin eğimi ve baktığı yön (radyan; yön kuzeyden saat yönünde, yokuş aşağı). Verilirse regolit modeli
   * yatay yüzey yerine bu eğimli yüzeye düşen güneşle çalışır (Diviner karşılaştırması). Panel hesabını etkilemez.
   */
  slope?: { slopeRad: number; aspectRad: number } | null
  /**
   * Ay (ufuk profiliyle): çevredeki güneşli arazinin (krater duvarları) zemine yansıttığı ışık ve kızılötesi. Kalıcı
   * gölgedeki noktaları jeotermal tabana (~23 K) düşmekten kurtarır; Diviner ölçümleriyle karşılaştırıldı.
   */
  terrainIR?: boolean
  /**
   * Ay: zeminin kendi ufku (gözlemci zemin seviyesinde). horizonProfile panelin (direk tepesinin) ufkudur; zemin
   * sıcaklığı bununla hesaplanırsa direk yükseldikçe zemin de daha çok güneş görmüş olur. Verilmezse panelinki kullanılır.
   */
  groundHorizonProfile?: HorizonProfile | null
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
  /** Mars: gündüz ortalama, en düşük ve en yüksek yerel toz optik derinliği */
  tauMean: number
  tauMin: number
  tauMax: number
  /** Güneş altında panel sıcaklığı (K): ortalama ve en yüksek */
  panelTempMeanK: number
  panelTempMaxK: number
  /** Isınma yüzünden kaybedilen elektrik oranı (negatif = soğuk panel verim kazancı) */
  thermalLoss: number
  /** Karanlıkta zemin (ortam) sıcaklığı, K */
  nightTempK: number
  /** Yalıtılmış depolama kutusunun 0 °C'de tutulması için gece ısı kaybı, W/m² yüzey (karanlık saatlerin ortalaması) */
  heaterWPerM2: number
  /** Panel üretirken de zemin soğuksa ısıtıcı çalışır: aydınlık saatlerin ortalaması, W/m² */
  heaterLitWPerM2: number
  /** Regolit modeli açıksa yıl boyunca en düşük ve en yüksek yüzey sıcaklığı (K) */
  minSurfK?: number
  maxSurfK?: number
  /** Regolit modeli açıksa yıllık ortalama yüzey sıcaklığı (K) */
  meanSurfK?: number
}

const DEG = Math.PI / 180
const SOLAR_CONST = 1361
/**
 * Çevre arazi ışınımı. wallRad: güneşe dönük duvarların tipik eğimi (kutup kraterleri ~20–30°). scale: zeminin
 * yuttuğu oran (0,93) ile duvarların öz gölgelenmesinin (kutupta yalnızca üst kısımları aydınlanır) birleşik katsayısı;
 * 80 kutup noktasında Diviner ölçümüne uydurulup bağımsız 119 noktada sınandı (src/validation.ts).
 */
export const TERRAIN = { scale: 0.3, wallRad: 25 * DEG }
const DARK_THRESHOLD = 1 // W/m²'nin altı "karanlık" sayılır
const SUN_DIAM = 0.533 * DEG // Güneş diskinin açısal çapı (Ay'dan)

interface SunState {
  ls: number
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
    ls: 0,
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
    ls: Ls,
    decl: Math.asin(Math.sin(MARS.obliquity) * Math.sin(Ls)),
    hourAngle: 2 * Math.PI * (sols % 1),
    flux: SOLAR_CONST / (r * r),
    season: Math.min(11, Math.floor(Ls / (30 * DEG))),
    tauFactor: 1 + 0.6 * dust,
  }
}

/**
 * Mars toz iklimi: 0 m rakımda (MOLA referansı) görünür dalga boyunda kolon optik derinliği.
 *
 * Gerçek bir iklim veritabanı değil; Mars Climate Database / Montabone vd. (2015) toz senaryolarının genel
 * desenini izleyen, rover ölçümlerine uydurulmuş analitik bir yaklaşımdır:
 *  - Afel mevsimi (Ls 0–180) açık: τ ≈ 0,3
 *  - Perihel mevsimi (Ls 180–360) tozlu, güney yarıküre daha fazla; Ls ≈ 235 ve ≈ 320'de bölgesel fırtına dönemleri
 *  - Kutup bölgelerinde kış boyunca kutup başlığı kenarı fırtınaları ve bulut örtüsü
 * Yerel değer rakımla exp(−h / 11,1 km) ölçeklenir. Küresel toz fırtınası yılları (ör. MY25, MY28, MY34) dahil değildir.
 */
export function marsDustTau(latDeg: number, lsRad: number): number {
  const lsDeg = lsRad / DEG
  const s = Math.max(0, Math.sin(lsRad - Math.PI))
  const bump = (c: number, w: number) => {
    const d = ((((lsDeg - c) % 360) + 540) % 360) - 180
    return Math.exp(-0.5 * (d / w) ** 2)
  }
  const base = 0.28 + 0.4 * s + 0.15 * bump(235, 18) + 0.12 * bump(320, 15)
  const hemi = 1 + 0.2 * s * -Math.sin(latDeg * DEG)
  const polar = Math.max(0, (Math.abs(latDeg) - 55) / 35)
  const winter = Math.max(0, Math.cos(lsRad - (latDeg > 0 ? 270 : 90) * DEG))
  return base * hemi + 0.3 * polar * winter
}

/*
 * Sıcaklık modeli (tek düğümlü panel enerji dengesi, kararlı durum):
 *   α·G − P_el + ε·σ·(T_zemin⁴ + T_gök⁴) = 2·ε·σ·T⁴ + 2·h·(T − T_hava)
 * Panel iki yüzüyle toplamda bir zemin, bir gökyüzü görüş faktörü görür (yatay, dikey ve takipli panelde yaklaşık aynı).
 * Zemin gündüz anlık ışınım dengesinde, gece sabit bir taban sıcaklığında kabul edilir (ısıl atalet yok).
 * Verim sıcaklıkla −%0,25/K değişir (çok eklemli uzay hücreleri), 28 °C referans.
 */
const SIGMA = 5.670e-8
const THERMAL = {
  alpha: 0.9, // panel yutuculuğu
  eps: 0.85, // panel salıcılığı
  refK: 301,
  coeff: -0.0025,
  moon: { albedo: 0.12, groundEps: 0.95, nightK: 100, skyK: 3, h: 0, airK: 0 },
  mars: { albedo: 0.25, groundEps: 0.95, nightK: 175, skyK: 150, h: 1.5, airK: 225 },
}

function groundTemp(body: BodyId, horizFlux: number, latDeg: number): number {
  const c = THERMAL[body]
  // Mars kutup gecesinde CO₂ buzu ~150 K'de tutar
  const night = body === 'mars' ? c.nightK - 25 * Math.max(0, (Math.abs(latDeg) - 50) / 40) : c.nightK
  const extra = body === 'mars' ? 30 : 0 // Mars: atmosferden gelen kızılötesi
  const eq = Math.pow((horizFlux * (1 - c.albedo) + extra) / (c.groundEps * SIGMA), 0.25)
  return Math.max(night, Math.min(body === 'mars' ? 300 : 400, eq))
}

function panelTemp(body: BodyId, absorbedNet: number, groundK: number): number {
  const c = THERMAL[body]
  const inRad = absorbedNet + THERMAL.eps * SIGMA * (groundK ** 4 + c.skyK ** 4)
  let T = Math.pow(inRad / (2 * THERMAL.eps * SIGMA), 0.25)
  if (c.h > 0) {
    // Newton: f(T) = 2εσT⁴ + 2h(T − T_hava) − inRad
    for (let i = 0; i < 5; i++) {
      const f = 2 * THERMAL.eps * SIGMA * T ** 4 + 2 * c.h * (T - c.airK) - inRad
      const df = 8 * THERMAL.eps * SIGMA * T ** 3 + 2 * c.h
      T -= f / df
    }
  }
  return T
}

/** Anlık panel sıcaklığı (K) ve verim çarpanı; zemin sıcaklığı saatlik regolit modelinden gelebilir */
export function panelThermal(body: BodyId, incident: number, efficiency: number, groundK: number): { T: number; k: number } {
  const T = panelTemp(body, incident * (THERMAL.alpha - efficiency), groundK)
  return { T, k: Math.max(0.5, Math.min(1.15, 1 + THERMAL.coeff * (T - THERMAL.refK))) }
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
  const gProfile = body === 'moon' ? opts.groundHorizonProfile ?? profile : null
  const totalH = body === 'moon' ? MOON.totalH * (opts.years ?? 1) : MARS.yearSols * MARS.solH
  const altScale = Math.exp(-opts.heightM / MARS.scaleHeightM)
  const tauAlt = body === 'mars' ? opts.tau * altScale : 0
  const climate = body === 'mars' && opts.dust !== 'sabit'
  let elecSum = 0
  let tSum = 0
  let tN = 0
  let tMax = 0
  let nightTSum = 0
  let nightN = 0
  let tauSum = 0
  let tauN = 0
  let tauMin = Infinity
  let tauMax = 0

  let sum = 0
  let n = 0
  let lit = 0
  let visible = 0
  let dark = 0
  let longestDark = 0
  const seasonSum = new Array(12).fill(0)
  const seasonN = new Array(12).fill(0)

  // Saatlik regolit: dönem periyodik kabul edilip son ~2 lunasyon / 10 sol önceden koşturulur (ısınma)
  let reg: Regolith | null = null
  let heatDarkSum = 0
  let heatLitSum = 0
  let minSurfK = Infinity
  let maxSurfK = 0
  let surfSum = 0
  // Eğimli zemin (yalnızca Ay): güneşin yüzey normaliyle yaptığı açının kosinüsü
  const tilt = body === 'moon' && opts.slope ? opts.slope : null
  const cosTilt = tilt ? Math.cos(tilt.slopeRad) : 1
  const sinTilt = tilt ? Math.sin(tilt.slopeRad) : 0
  const groundCos = (sinE: number, elev: number, az: number) =>
    tilt ? Math.max(0, sinE * cosTilt + Math.cos(elev) * sinTilt * Math.cos(az - tilt.aspectRad)) : Math.max(0, sinE)
  const sunAz = (s: { decl: number; hourAngle: number }) =>
    Math.atan2(
      -Math.sin(s.hourAngle) * Math.cos(s.decl),
      Math.sin(s.decl) * cosLat - Math.cos(s.decl) * Math.cos(s.hourAngle) * sinLat,
    )
  // Çevredeki arazi: her azimut diliminin gökyüzünde kapladığı görüş faktörü (yatay yüzey için sin²h). Dilimdeki duvar
  // noktaya dönüktür ve TERRAIN.wallRad kadar eğimlidir; güneşe dönükse yuttuğunu hemen yeniden yayar (düşük ısıl
  // eylemsizlik), yani parlaklığı ≈ S·cos i. Böylece güneşin karşı tarafındaki duvarlar aydınlanır, arkasındakiler değil.
  const TB = 36
  const terrainW = new Float64Array(TB)
  let terrainOn = false
  if (body === 'moon' && gProfile && opts.terrainIR) {
    const per = gProfile.angles.length / TB
    for (let k = 0; k < gProfile.angles.length; k++) {
      terrainW[Math.floor(k / per)] += Math.sin(Math.max(0, gProfile.angles[k]) * DEG) ** 2 / gProfile.angles.length
    }
    terrainOn = terrainW.some((w) => w > 0)
  }
  const cosW = Math.cos(TERRAIN.wallRad)
  const sinW = Math.sin(TERRAIN.wallRad)
  const terrainFlux = (s: { flux: number }, elev: number, az: number) => {
    if (!terrainOn || elev < -TERRAIN.wallRad) return 0
    const a = Math.sin(elev) * cosW
    const b = Math.cos(elev) * sinW
    let q = 0
    for (let k = 0; k < TB; k++) {
      if (!terrainW[k]) continue
      // Dilimin ortası azimut A'da duvar, noktaya (A + π yönüne) bakar
      const A = ((k + 0.5) / TB) * 2 * Math.PI
      const c = a + b * Math.cos(az - A - Math.PI)
      if (c > 0) q += terrainW[k] * c
    }
    return TERRAIN.scale * s.flux * q
  }
  const horizOnly = (t: number): { h: number; ir: number } => {
    const s = sunFn(t)
    const sinE = sinLat * Math.sin(s.decl) + cosLat * Math.cos(s.decl) * Math.cos(s.hourAngle)
    const elev = Math.asin(Math.max(-1, Math.min(1, sinE)))
    const az = gProfile || tilt ? sunAz(s) : 0
    let visFrac: number
    if (gProfile) {
      visFrac = Math.max(0, Math.min(1, (elev - horizonAt(gProfile, az)) / SUN_DIAM + 0.5))
    } else visFrac = elev > horizon ? 1 : 0
    let h = 0
    if (visFrac > 0 && (elev > 0 || tilt)) {
      if (body === 'mars') {
        const tau = climate ? marsDustTau(latDeg, s.ls) * altScale : tauAlt * s.tauFactor
        const att = Math.exp(-tau * airmass(elev))
        h = s.flux * sinE * (att + (1 - att) * 0.6 * Math.exp(-0.25 * tau))
      } else h = s.flux * groundCos(sinE, elev, az)
      h *= visFrac
    }
    return { h, ir: body === 'mars' ? marsAtmIR(s.flux, latDeg, s.decl) : terrainFlux(s, elev, az) }
  }
  if (opts.regolith) {
    const spinH = body === 'moon' ? 59 * 24 : 10 * MARS.solH
    const regStep = Math.min(stepH, 2)
    let hs = 0
    let irs = 0
    let k = 0
    for (let t = totalH - spinH; t < totalH; t += 6) {
      const r = horizOnly(t)
      hs += r.h
      irs += r.ir
      k++
    }
    reg = new Regolith(body, initialTempK(body, hs / k, irs / k))
    for (let t = totalH - spinH; t < totalH; t += regStep) {
      const r = horizOnly(t)
      reg.step(r.h, r.ir, regStep * 3600)
    }
  }

  for (let t = 0; t < totalH; t += stepH) {
    const s = sunFn(t)
    const sinE = sinLat * Math.sin(s.decl) + cosLat * Math.cos(s.decl) * Math.cos(s.hourAngle)
    const elev = Math.asin(Math.max(-1, Math.min(1, sinE)))

    // Ufuk: ya arazi profili (güneşin yönüne göre) ya da her yönde aynı açı
    const az = profile || gProfile || tilt ? sunAz(s) : 0
    let visFrac: number
    if (profile) {
      visFrac = Math.max(0, Math.min(1, (elev - horizonAt(profile, az)) / SUN_DIAM + 0.5))
    } else {
      visFrac = elev > horizon ? 1 : 0
    }
    if (visFrac > 0) visible++

    let incident = 0
    let horizFlux = 0
    if (visFrac > 0) {
      let direct = s.flux
      let diffuseH = 0
      if (body === 'mars') {
        if (elev > 0) {
          const tau = climate ? marsDustTau(latDeg, s.ls) * altScale : tauAlt * s.tauFactor
          tauSum += tau
          tauN++
          if (tau < tauMin) tauMin = tau
          if (tau > tauMax) tauMax = tau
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
      horizFlux = (direct * groundCos(sinE, elev, az) + diffuseH) * visFrac
    }
    if (gProfile && gProfile !== profile) {
      // Zemin kendi ufkuyla (yalnızca Ay: dağınık ışık yok)
      const gVis = Math.max(0, Math.min(1, (elev - horizonAt(gProfile, az)) / SUN_DIAM + 0.5))
      horizFlux = gVis > 0 ? s.flux * groundCos(sinE, elev, az) * gVis : 0
    }
    let groundK: number
    let heat = 0
    if (reg) {
      // Uzun adımda (ısı haritası) alt adımlarla ilerle; akı adım boyunca sabit kabul edilir
      const ir = body === 'mars' ? marsAtmIR(s.flux, latDeg, s.decl) : terrainFlux(s, elev, az)
      const sub = Math.max(1, Math.round(stepH / 2))
      for (let j = 0; j < sub; j++) reg.step(horizFlux, ir, (stepH / sub) * 3600)
      groundK = reg.Ts
      if (groundK < minSurfK) minSurfK = groundK
      if (groundK > maxSurfK) maxSurfK = groundK
      surfSum += groundK
      heat = heaterWPerM2(body, groundK, reg.shallowK)
    } else groundK = groundTemp(body, horizFlux, latDeg)
    if (incident > DARK_THRESHOLD) {
      heatLitSum += heat
      const T = panelTemp(body, incident * (THERMAL.alpha - opts.efficiency), groundK)
      const k = Math.max(0.5, Math.min(1.15, 1 + THERMAL.coeff * (T - THERMAL.refK)))
      elecSum += incident * opts.efficiency * k
      tSum += T
      tN++
      if (T > tMax) tMax = T
    } else {
      nightTSum += groundK
      nightN++
      heatDarkSum += heat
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
  const meanElectric = elecSum / n
  const nightTempK = nightN ? nightTSum / nightN : THERMAL[body].nightK
  // Depolama kutusu 273 K'de: Ay'da çok katmanlı yalıtım (etkin ε ≈ 0,02) ışınımla, Mars'ta CO₂ gazı yalıtımı
  // bozduğu için iletimle (U ≈ 0,4 W/m²K) ısı kaybeder
  const heaterDark = reg
    ? nightN
      ? heatDarkSum / nightN
      : 0
    : body === 'moon'
      ? 0.02 * SIGMA * (273 ** 4 - nightTempK ** 4)
      : 0.4 * (273 - nightTempK) + 0.02 * SIGMA * (273 ** 4 - nightTempK ** 4)
  const litN = n - nightN
  return {
    meanIncident,
    meanElectric,
    dailyKWh: (meanIncident * 24) / 1000,
    sunFraction: lit / n,
    longestDarkH: longestDark,
    seasonal: seasonSum.map((v, i) => (seasonN[i] ? v / seasonN[i] : 0)),
    horizonDipDeg: profile ? 0 : -horizon / DEG,
    visibleFraction: visible / n,
    tauMean: tauN ? tauSum / tauN : 0,
    tauMin: tauN ? tauMin : 0,
    tauMax,
    panelTempMeanK: tN ? tSum / tN : 0,
    panelTempMaxK: tMax,
    thermalLoss: meanIncident > 0 ? 1 - meanElectric / (meanIncident * opts.efficiency) : 0,
    nightTempK,
    heaterWPerM2: heaterDark,
    heaterLitWPerM2: reg && litN ? heatLitSum / litN : 0,
    ...(reg ? { minSurfK, maxSurfK, meanSurfK: surfSum / n } : {}),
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
  /** Depolama kutusunu gece sıcak tutan ısıtıcı gücü (W) */
  heaterW: number
  /** Depolama kutusunun dış yüzey alanı (m²), saatlik ısıtıcı hesabı için */
  boxAreaM2: number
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
  // Gece ısıtması: depolama kutusu (Li-ion ≈ 250 Wh/L) küp kabul edilir; ısıtıcı da depodan beslenir
  const boxArea = (kwh: number) => 6 * Math.pow(Math.max(0.01, kwh / 250), 2 / 3)
  let storageKWh = (loadKW * r.longestDarkH) / dod
  const heaterW = r.longestDarkH > 0 ? boxArea(storageKWh) * r.heaterWPerM2 : 0
  storageKWh += ((heaterW / 1000) * r.longestDarkH) / dod
  const boxAreaM2 = boxArea(storageKWh)
  // Aydınlık saatlerdeki ısıtma panelden doğrudan, karanlıktakiler depodan (gidiş-dönüş kaybıyla) karşılanır
  const heaterLitW = boxAreaM2 * (r.heaterLitWPerM2 ?? 0)
  const needW =
    loadKW * 1000 * (r.sunFraction + nightFrac / roundTrip) + (heaterW * nightFrac) / roundTrip + heaterLitW * r.sunFraction
  const panelAreaM2 = r.meanElectric > 0.01 ? needW / r.meanElectric : Infinity
  const fissionUnits = Math.ceil(loadKW / 40)
  return {
    heaterW,
    boxAreaM2,
    panelAreaM2,
    panelMassKg: panelAreaM2 * 2.5,
    storageKWh,
    liionMassKg: (storageKWh * 1000) / 150,
    rfcMassKg: (storageKWh * 1000) / 600,
    fissionUnits,
    fissionMassKg: fissionUnits * 6000,
  }
}
