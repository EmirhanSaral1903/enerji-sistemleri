import type { BodyId } from './bodies'

/*
 * Saatlik yüzey sıcaklığı: tek boyutlu regolit ısı iletimi.
 *
 * Yüzey, ısı sığası olmayan bir ışınım dengesiyle çözülür:
 *   (1 − A)·G + L_atm + k·(T₁ − T_s)/(dz/2) = ε·σ·T_s⁴
 * Altında ~1 m derinliğe kadar geometrik büyüyen katmanlar örtük (geri Euler) sonlu farklarla, saatlik adımlarla
 * ilerler; yüzey ışınımı Newton yinelemesiyle doğrusallaştırılır, alt sınırdan iç ısı akısı girer.
 *
 * Ay: Hayne vd. (2017, JGR Planets) Diviner modeli: yoğunluk 1100 → 1800 kg/m³ (H = 6 cm), iletkenlik
 *     0,74 → 3,4 mW/m·K, ışınımsal iletkenlik çarpanı χ = 2,7, sıcaklığa bağlı özgül ısı, iç ısı akısı 18 mW/m².
 *     Ekvatorda öğle ~390 K, gece sonu ~95 K; kalıcı gölgede ~25–40 K verir.
 * Mars: ısıl eylemsizlik 250 SI (tipik ova, Opportunity bölgesi ~200), albedo 0,25, atmosferden gelen kızılötesi
 *     öğle güneşinin %4'ü (KRC varsayılanı), yüzey CO₂ donma noktasının (~148 K) altına inemez.
 */

const SIGMA = 5.670e-8

export interface RegolithConfig {
  albedo: number
  eps: number
  /** Alt sınırdan gelen iç ısı akısı, W/m² */
  qGeo: number
  /** Yüzeyin inebileceği en düşük sıcaklık (Mars: CO₂ donması) */
  minK: number
  /** Derinliğe göre yoğunluk ve iletkenlik */
  rho: (z: number) => number
  kc: (z: number) => number
  /** Işınımsal iletkenlik çarpanı (Ay) */
  chi: number
  /** En üst katman kalınlığı (m): günlük ısı dalgasının derinliğinin ~1/8'i */
  dz0: number
  heatCap: (T: number) => number
}

const MOON_CFG: RegolithConfig = {
  albedo: 0.12,
  eps: 0.95,
  qGeo: 0.018,
  minK: 0,
  rho: (z) => 1800 - 700 * Math.exp(-z / 0.06),
  kc: (z) => {
    const rho = 1800 - 700 * Math.exp(-z / 0.06)
    return 3.4e-3 - (3.4e-3 - 7.4e-4) * ((1800 - rho) / 700)
  },
  chi: 2.7,
  dz0: 0.004,
  // Hayne vd. 2017, Ek A2 (Ledlow vd. ve Hemingway vd. ölçümlerine uyum)
  heatCap: (T) => Math.max(40, -3.6125 + T * (2.7431 + T * (2.3616e-3 + T * (-1.234e-5 + T * 8.9093e-9)))),
}

const MARS_TI = 250
const MARS_RHOC = 1.2e6
const MARS_CFG: RegolithConfig = {
  albedo: 0.25,
  eps: 0.95,
  qGeo: 0.02,
  minK: 148,
  rho: () => 1500,
  kc: () => (MARS_TI * MARS_TI) / MARS_RHOC,
  chi: 0,
  dz0: 0.008,
  heatCap: () => MARS_RHOC / 1500,
}

export class Regolith {
  readonly cfg: RegolithConfig
  /** Katman merkezlerinin sıcaklıkları (K) */
  T: Float64Array
  /** Yüzey sıcaklığı (K) */
  Ts: number
  private dz: Float64Array
  private z: Float64Array
  private rho: Float64Array
  private kc: Float64Array

  constructor(body: BodyId, initK: number) {
    this.cfg = body === 'moon' ? MOON_CFG : MARS_CFG
    const dz: number[] = []
    let d = this.cfg.dz0
    let depth = 0
    while (depth < 1) {
      dz.push(d)
      depth += d
      d *= 1.18
    }
    const n = dz.length
    this.dz = Float64Array.from(dz)
    this.z = new Float64Array(n)
    let acc = 0
    for (let i = 0; i < n; i++) {
      this.z[i] = acc + dz[i] / 2
      acc += dz[i]
    }
    this.rho = this.z.map((zz) => this.cfg.rho(zz))
    this.kc = this.z.map((zz) => this.cfg.kc(zz))
    this.T = new Float64Array(n).fill(initK)
    this.Ts = initK
  }

  private k(i: number, T: number): number {
    return this.kc[i] * (1 + this.cfg.chi * (T / 350) ** 3)
  }

  /** Yüzeyin altındaki ~5 cm'lik katmanın sıcaklığı (günlük ortalamaya yakın) */
  get shallowK(): number {
    let i = 0
    while (i < this.z.length - 1 && this.z[i] < 0.05) i++
    return this.T[i]
  }

  // Örtük çözüm için yeniden kullanılan diziler (her adımda bellek ayırmamak için)
  private wk = { a: new Float64Array(0), b: new Float64Array(0), c: new Float64Array(0), d: new Float64Array(0), cp: new Float64Array(0), dp: new Float64Array(0), k: new Float64Array(0), cap: new Float64Array(0), x: new Float64Array(0) }

  /**
   * dtS saniye ilerler: geri (örtük) Euler, yüzeydeki ışınım terimi her yinelemede yeniden doğrusallaştırılır.
   * Örtük şema her adım boyunda kararlıdır; doğruluk için en çok 1 saatlik alt adımlar kullanılır. Açık şemaya
   * (stepExplicit) göre 3–7 kat hızlıdır, sonuçlar ~1 K içinde aynıdır (tests/thermal.test.ts).
   * absorbedW: yüzeyin yuttuğu güneş (W/m², albedo dahil değil), irW: atmosferden gelen kızılötesi (W/m²).
   */
  step(incidentW: number, irW: number, dtS: number): number {
    const sub = Math.max(1, Math.ceil(dtS / 3600))
    for (let s = 0; s < sub; s++) this.implicitStep(incidentW, irW, dtS / sub)
    return this.Ts
  }

  private implicitStep(incidentW: number, irW: number, dt: number): void {
    const c = this.cfg
    const n = this.T.length
    const m = n + 1
    let w = this.wk
    if (w.a.length !== m) {
      const f = () => new Float64Array(m)
      w = this.wk = { a: f(), b: f(), c: f(), d: f(), cp: f(), dp: f(), k: new Float64Array(n), cap: new Float64Array(n), x: f() }
    }
    const q = incidentW * (1 - c.albedo) + irW
    const T = this.T
    // İletkenlik ve ısı sığası adım başındaki sıcaklıklarla (gecikmeli doğrusallaştırma)
    for (let i = 0; i < n; i++) {
      const t = T[i] / 350
      w.k[i] = this.kc[i] * (1 + c.chi * t * t * t)
      w.cap[i] = (this.rho[i] * c.heatCap(T[i]) * this.dz[i]) / dt
    }
    const g = w.k[0] / (this.dz[0] / 2)
    // Katmanlar arası iletkenlik (1/direnç)
    const cond = w.dp // geçici: cond[i] = i ile i+1 arası
    for (let i = 0; i < n - 1; i++) cond[i] = 1 / (this.dz[i] / 2 / w.k[i] + this.dz[i + 1] / 2 / w.k[i + 1])
    // Sabit kısım: x = [Ts, T0 … Tn-1]
    for (let i = 0; i < n; i++) {
      const left = i === 0 ? g : cond[i - 1]
      const right = i < n - 1 ? cond[i] : 0
      w.a[i + 1] = -left
      w.b[i + 1] = w.cap[i] + left + right
      w.c[i + 1] = i < n - 1 ? -right : 0
      w.d[i + 1] = w.cap[i] * T[i] + (i === n - 1 ? c.qGeo : 0)
    }
    const eps = c.eps * SIGMA
    // Newton başlangıcı çözümün üstünden seçilir: εσT⁴ dışbükey olduğu için yineleme tek yönlü yakınsar
    // (soğuk bir tahminden doğrusallaştırmak gün doğumunda aşırı büyük bir ilk adım verir)
    let Ts = Math.max(this.Ts, T[0], Math.pow(q / eps, 0.25))
    let clamp = false
    for (let it = 0; it < 30; it++) {
      // Yüzey: εσTs⁴ ≈ εσ(4Ts*³·Ts − 3Ts*⁴)
      if (clamp) {
        w.b[0] = 1
        w.c[0] = 0
        w.d[0] = c.minK
      } else {
        const t3 = Ts * Ts * Ts
        w.b[0] = 4 * eps * t3 + g
        w.c[0] = -g
        w.d[0] = q + 3 * eps * t3 * Ts
      }
      // Thomas algoritması
      const cp = w.cp
      const dp = w.x
      cp[0] = w.c[0] / w.b[0]
      dp[0] = w.d[0] / w.b[0]
      for (let i = 1; i < m; i++) {
        const den = w.b[i] - w.a[i] * cp[i - 1]
        cp[i] = w.c[i] / den
        dp[i] = (w.d[i] - w.a[i] * dp[i - 1]) / den
      }
      // Geri yerine koyma: sonuç dp'ye yazılır
      for (let i = m - 2; i >= 0; i--) dp[i] -= cp[i] * dp[i + 1]
      const prev = Ts
      Ts = Math.max(1, dp[0])
      if (!clamp && Ts < c.minK) {
        clamp = true
        Ts = c.minK
        continue
      }
      if (Math.abs(Ts - prev) < 0.01 && it > 0) break
    }
    for (let i = 0; i < n; i++) T[i] = w.x[i + 1]
    this.Ts = Ts
  }

  /**
   * Açık şema (eski çözüm, karşılaştırma için): dtS saniye ilerler. absorbedW: yüzeyin yuttuğu güneş (W/m², albedo dahil değil, yatay yüzeye gelen),
   * irW: atmosferden gelen kızılötesi (W/m²).
   */
  stepExplicit(incidentW: number, irW: number, dtS: number): number {
    const c = this.cfg
    const n = this.T.length
    const q = incidentW * (1 - c.albedo) + irW
    // Kararlılık için alt adım: en sığ katmanın difüzyon süresi
    const k0 = this.k(0, Math.max(this.T[0], this.Ts))
    const cp0 = c.heatCap(this.T[0])
    const dtMax = (0.4 * this.dz[0] * this.dz[0] * this.rho[0] * cp0) / k0
    const sub = Math.max(1, Math.ceil(dtS / dtMax))
    const dt = dtS / sub
    const flux = new Float64Array(n + 1)
    for (let s = 0; s < sub; s++) {
      // Yüzey dengesi (Newton)
      const g = this.k(0, this.T[0]) / (this.dz[0] / 2)
      let Ts = this.Ts
      for (let it = 0; it < 8; it++) {
        const f = c.eps * SIGMA * Ts ** 4 + g * (Ts - this.T[0]) - q
        const df = 4 * c.eps * SIGMA * Ts ** 3 + g
        Ts -= f / df
        if (Ts < 1) Ts = 1
      }
      if (Ts < c.minK) Ts = c.minK
      this.Ts = Ts
      // Katmanlar arası akılar (aşağı yönlü pozitif)
      flux[0] = g * (Ts - this.T[0])
      for (let i = 0; i < n - 1; i++) {
        const ka = this.k(i, this.T[i])
        const kb = this.k(i + 1, this.T[i + 1])
        const r = this.dz[i] / 2 / ka + this.dz[i + 1] / 2 / kb
        flux[i + 1] = (this.T[i] - this.T[i + 1]) / r
      }
      flux[n] = -c.qGeo
      for (let i = 0; i < n; i++) {
        const cap = this.rho[i] * c.heatCap(this.T[i]) * this.dz[i]
        this.T[i] += ((flux[i] - flux[i + 1]) * dt) / cap
      }
    }
    return this.Ts
  }
}

/** Başlangıç sıcaklığı tahmini: ortalama yutulan akının ışınım dengesi, biraz soğutulmuş (T⁴ ortalaması etkisi) */
export function initialTempK(body: BodyId, meanIncidentW: number, meanIrW = 0): number {
  const c = body === 'moon' ? MOON_CFG : MARS_CFG
  const geo = Math.pow(c.qGeo / (c.eps * SIGMA), 0.25)
  const eq = Math.pow((meanIncidentW * (1 - c.albedo) + meanIrW) / (c.eps * SIGMA), 0.25)
  return Math.max(geo, c.minK, 0.88 * eq)
}

/*
 * Depolama kutusu (batarya + elektronik) 0 °C'de tutulur. Kutu yarı gökyüzünü, yarı zemini görür.
 * Ay: çok katmanlı yalıtım, etkin ε ≈ 0,02, yalnızca ışınım. Mars: CO₂ gazı yüzünden ek iletim U ≈ 0,4 W/m²K,
 * hava sıcaklığı yüzey ile sığ zemin sıcaklığının ortalaması alınır. Gündüz sıcak zemin kutuyu ısıtırsa ısıtıcı kapanır.
 */
export function heaterWPerM2(body: BodyId, surfaceK: number, shallowK: number): number {
  const skyK = body === 'moon' ? 3 : 150
  const env4 = 0.5 * surfaceK ** 4 + 0.5 * skyK ** 4
  let w = 0.02 * SIGMA * (273 ** 4 - env4)
  if (body === 'mars') w += 0.4 * (273 - 0.5 * (surfaceK + shallowK))
  return Math.max(0, w)
}

/** Mars atmosferinden gelen kızılötesi: öğle güneşi akısının %4'ü */
export function marsAtmIR(topFluxW: number, latDeg: number, declRad: number): number {
  return 0.04 * topFluxW * Math.max(0.05, Math.cos(latDeg * (Math.PI / 180) - declRad))
}

/** Ay regolitinin özgül ısısı (J/kg·K), Hayne vd. 2017 */
export const moonRegolithHeatCap = (T: number) => MOON_CFG.heatCap(T)
