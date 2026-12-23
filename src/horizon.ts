import type { NasaData } from './data'

/*
 * Ay kutuplarında gerçek ufuk profili.
 *
 * LRO LOLA kutup yükseklik haritasında (240 m, polar stereografik) gözlem noktasından 720 yöne
 * ışın gönderilir. Her yönde, gezegen eğriliği düşüldükten sonra arazinin oluşturduğu en büyük
 * yükseklik açısı o yönün ufkudur. Polar stereografik projeksiyon kutup çevresinde neredeyse
 * uzunluk koruyan (ölçek ≈ 1.000–1.002) bir düzlem olduğu için yürüyüş doğrudan piksel uzayında yapılır.
 */

export const AZ_STEPS = 720 // 0,5° çözünürlük
/** Çevre arazi ışınımının toplandığı azimut dilimi sayısı (10°) */
export const TERRAIN_BINS = 36

export interface HorizonProfile {
  /** Azimut 0..360 (kuzeyden saat yönünde, doğu = 90°), derece cinsinden ufuk açısı */
  angles: Float32Array
  /** Yön başına haritanın kenarına ulaşıldı mı (ufuk eksik hesaplanmış olabilir) */
  truncatedFraction: number
  observerElevM: number
  /**
   * Yalnızca zemin profili (ground): azimut dilimi başına, zeminden görünen arazinin görüş faktörü × o arazinin
   * LRO ile ölçülmüş güneş görme oranı. Karanlık duvarlar ısıtmaz, güneşli duvarlar ısıtır.
   */
  litView?: Float32Array
}

const DEG = Math.PI / 180

interface Grid {
  grid: Int16Array
  N: number
  c: number
  px: number
  pole: 's' | 'n'
}

function demGrid(d: NasaData, lat: number): Grid | null {
  const m = d.meta.moonPolarDem
  if (!m || !d.polarDem || Math.abs(lat) < d.meta.moonIllum.minAbsLat) return null
  const pole = lat < 0 ? 's' : 'n'
  return { grid: d.polarDem[pole], N: m.size, c: m.centerPix, px: m.pixelM, pole }
}

function bilinear(g: Grid, line: number, samp: number): number {
  const l0 = Math.floor(line)
  const s0 = Math.floor(samp)
  const tl = line - l0
  const ts = samp - s0
  const N = g.N
  const a = g.grid[l0 * N + s0]
  const b = g.grid[l0 * N + s0 + 1]
  const c = g.grid[(l0 + 1) * N + s0]
  const e = g.grid[(l0 + 1) * N + s0 + 1]
  return (a * (1 - ts) + b * ts) * (1 - tl) + (c * (1 - ts) + e * ts) * tl
}

/**
 * Gözlemcinin (panel/kule tabanı) arazi yüksekliği: bulunduğu 240 m hücrenin ortalaması ile hücredeki en yüksek
 * 40 m pikselin ortası. Enterpolasyon yapılmaz: sivri zirvelerde komşu hücreler değeri birkaç metre aşağı çeker ve
 * kutupta birkaç metre bile güneş görme oranını 10 puandan fazla değiştirebilir.
 */
function observerElevation(d: NasaData, g: Grid, line: number, samp: number): number {
  const i = Math.round(line) * g.N + Math.round(samp)
  const mean = g.grid[i]
  const max = d.polarDemMax?.[g.pole][i]
  return max === undefined ? mean : (mean + max) / 2
}

/** Enlem/boylam → kutup yükseklik haritası pikseli ve o noktadaki yerel kuzey/doğu birim vektörleri */
export function polarFrame(d: NasaData, lat: number, lon: number) {
  const g = demGrid(d, lat)
  if (!g) return null
  const R = d.meta.moonIllum.radiusKm * 1000
  const south = g.pole === 's'
  const rho = (2 * R * Math.tan(Math.PI / 4 + ((south ? lat : -lat) * DEG) / 2)) / g.px
  const sl = Math.sin(lon * DEG)
  const cl = Math.cos(lon * DEG)
  const line = south ? g.c - rho * cl : g.c + rho * cl
  const samp = g.c + rho * sl
  // (samp, line) eksenlerinde birim vektörler
  const north = south ? { s: sl, l: -cl } : { s: -sl, l: -cl }
  const east = south ? { s: cl, l: sl } : { s: cl, l: -sl }
  return { g, line, samp, north, east, R }
}

/**
 * Zeminin eğimi ve baktığı yön (radyan; yön kuzeyden saat yönünde, yokuş aşağı). Yükseklik haritasında ±1 piksel
 * (240 m DEM'de 480 m taban) merkezi farkla hesaplanır; bu, Diviner sıcaklık hücresiyle (≈480 m) aynı ölçektir.
 */
export function surfaceSlope(d: NasaData, lat: number, lon: number): { slopeRad: number; aspectRad: number } | null {
  const f = polarFrame(d, lat, lon)
  if (!f) return null
  const { g, north, east } = f
  if (f.line < 2 || f.samp < 2 || f.line > g.N - 3 || f.samp > g.N - 3) return null
  const at = (dN: number, dE: number) =>
    bilinear(g, f.line + dN * north.l + dE * east.l, f.samp + dN * north.s + dE * east.s)
  const dzdN = (at(1, 0) - at(-1, 0)) / (2 * g.px)
  const dzdE = (at(0, 1) - at(0, -1)) / (2 * g.px)
  return { slopeRad: Math.atan(Math.hypot(dzdN, dzdE)), aspectRad: Math.atan2(-dzdE, -dzdN) }
}

export function computeHorizon(d: NasaData, lat: number, lon: number, mastM: number, ground = false): HorizonProfile | null {
  const f = polarFrame(d, lat, lon)
  if (!f) return null
  const { g, north, east, R } = f
  if (f.line < 1 || f.samp < 1 || f.line > g.N - 2 || f.samp > g.N - 2) return null
  // Gözlemci yüksekliği: hücre ortalaması ile hücredeki en yüksek 40 m pikselin ortası.
  // 60 rastgele kutup noktasında LRO ölçümüyle karşılaştırıldığında en dengeli sonucu bu verdi
  // (ortalama fark ≈ 2,4 puan; zirvelerde ortalama tek başına %20–40 düşük, maksimum ise hafif iyimser kalıyor).
  // ground: zeminin kendisi (sıcaklık karşılaştırması) için hücredeki enterpole yükseklik
  const observerElevM = ground ? bilinear(g, f.line, f.samp) : observerElevation(d, g, f.line, f.samp)
  const hObs = observerElevM + mastM
  const angles = new Float32Array(AZ_STEPS)
  const maxSteps = 700 // ~168 km
  let truncated = 0
  const litView = ground ? new Float32Array(TERRAIN_BINS) : undefined
  const im = d.meta.moonIllum
  const illumAt = (line: number, samp: number) => {
    const l = Math.round(im.centerPix + ((line - g.c) * g.px) / im.pixelM)
    const s = Math.round(im.centerPix + ((samp - g.c) * g.px) / im.pixelM)
    return l < 0 || s < 0 || l >= im.size || s >= im.size ? 0 : d.illum[g.pole][l * im.size + s] / 250
  }

  for (let k = 0; k < AZ_STEPS; k++) {
    const A = (k / AZ_STEPS) * 2 * Math.PI
    const ds = Math.cos(A) * north.s + Math.sin(A) * east.s
    const dl = Math.cos(A) * north.l + Math.sin(A) * east.l
    let best = -Infinity
    let hitEdge = true
    for (let i = 1; i <= maxSteps; i++) {
      // Yakında 0,5 piksel adım, uzakta adım büyür (uzak arazi açısal olarak daha az değişir)
      const step = i <= 40 ? i * 0.5 : 20 + (i - 40) * 1
      const line = f.line + dl * step
      const samp = f.samp + ds * step
      if (line < 0 || samp < 0 || line > g.N - 2 || samp > g.N - 2) break
      const dist = step * g.px
      const h = bilinear(g, line, samp) - (dist * dist) / (2 * R)
      const t = (h - hObs) / dist
      if (t > best) {
        // Bu adımda görünen arazi şeridinin görüş faktörü: sin²h farkı (tan h = t)
        if (litView && t > 0) {
          const lo = Math.max(0, best)
          litView[Math.floor((k * TERRAIN_BINS) / AZ_STEPS)] +=
            (((t * t) / (1 + t * t) - (lo * lo) / (1 + lo * lo)) * illumAt(line, samp)) / AZ_STEPS
        }
        best = t
      }
      if (i === maxSteps) hitEdge = false
    }
    if (hitEdge) truncated++
    angles[k] = best === -Infinity ? 0 : Math.atan(best) / DEG
  }

  return { angles, truncatedFraction: truncated / AZ_STEPS, observerElevM, ...(litView ? { litView } : {}) }
}

/** Azimuttaki (radyan, kuzeyden saat yönünde) ufuk açısı, radyan; doğrusal enterpolasyon */
export function horizonAt(p: HorizonProfile, azRad: number): number {
  let x = (azRad / (2 * Math.PI)) * AZ_STEPS
  x = ((x % AZ_STEPS) + AZ_STEPS) % AZ_STEPS
  const i = Math.floor(x)
  const j = (i + 1) % AZ_STEPS
  const t = x - i
  return (p.angles[i] * (1 - t) + p.angles[j] * t) * DEG
}

export interface Viewshed {
  /** Kutup aydınlanma ızgarasında (illum) pencere: [l0, s0] köşesi ve boyutu */
  l0: number
  s0: number
  size: number
  /** 1 = vericiden görünür (alıcı direği yüksekliğinde), pencere içi satır düzeni */
  mask: Uint8Array
  visibleKm2: number
  psrKm2: number
  psrVisibleKm2: number
  rangeKm: number
}

/**
 * Vericiden görünür alan (radyal tarama). Her ışın boyunca o ana kadarki en büyük arazi açısı tutulur;
 * bir hücre, alıcı direğinin tepesi bu açının üstündeyse görünürdür. Gezegen eğriliği dahildir.
 */
export function computeViewshed(
  d: NasaData,
  lat: number,
  lon: number,
  towerM: number,
  receiverM: number,
  rangeKm: number,
): Viewshed | null {
  const f = polarFrame(d, lat, lon)
  if (!f) return null
  const { g, R } = f
  if (f.line < 1 || f.samp < 1 || f.line > g.N - 2 || f.samp > g.N - 2) return null
  const hObs = observerElevation(d, g, f.line, f.samp) + towerM

  // Aydınlanma ızgarası ile yükseklik ızgarasının merkez farkı (≈0,17 piksel)
  const im = d.meta.moonIllum
  const off = im.centerPix - g.c
  const rangePx = (rangeKm * 1000) / g.px
  const size = Math.min(im.size, Math.ceil(rangePx * 2) + 4)
  const l0 = Math.max(0, Math.min(im.size - size, Math.round(f.line + off - size / 2)))
  const s0 = Math.max(0, Math.min(im.size - size, Math.round(f.samp + off - size / 2)))
  const mask = new Uint8Array(size * size)

  const rays = Math.max(720, Math.ceil(2 * Math.PI * rangePx * 1.5))
  for (let k = 0; k < rays; k++) {
    const A = (k / rays) * 2 * Math.PI
    const dl = Math.sin(A)
    const ds = Math.cos(A)
    let maxTan = -Infinity
    for (let step = 0.5; step <= rangePx; step += 0.5) {
      const line = f.line + dl * step
      const samp = f.samp + ds * step
      if (line < 0 || samp < 0 || line > g.N - 2 || samp > g.N - 2) break
      const dist = step * g.px
      const h = bilinear(g, line, samp) - (dist * dist) / (2 * R)
      const tanTarget = (h + receiverM - hObs) / dist
      if (tanTarget >= maxTan) {
        const ml = Math.round(line + off) - l0
        const ms = Math.round(samp + off) - s0
        if (ml >= 0 && ms >= 0 && ml < size && ms < size) mask[ml * size + ms] = 1
      }
      const tanTerrain = (h - hObs) / dist
      if (tanTerrain > maxTan) maxTan = tanTerrain
    }
  }

  // İstatistik: menzil içindeki görünür alan ve kalıcı gölge (LRO görünürlüğü 0)
  const cellKm2 = (im.pixelM / 1000) ** 2
  const cl = f.line + off - l0
  const cs = f.samp + off - s0
  let visibleKm2 = 0
  let psrKm2 = 0
  let psrVisibleKm2 = 0
  const illum = d.illum[g.pole]
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if ((r - cl) ** 2 + (c - cs) ** 2 > rangePx * rangePx) continue
      const vis = mask[r * size + c] === 1
      const psr = illum[(r + l0) * im.size + (c + s0)] === 0
      if (vis) visibleKm2 += cellKm2
      if (psr) {
        psrKm2 += cellKm2
        if (vis) psrVisibleKm2 += cellKm2
      }
    }
  }
  return { l0, s0, size, mask, visibleKm2, psrKm2, psrVisibleKm2, rangeKm }
}
