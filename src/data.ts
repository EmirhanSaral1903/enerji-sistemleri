import { elemSize, unpackBin } from './packbin'
import type { BodyId } from './bodies'

/*
 * Gerçek NASA verisi (scripts/prepare-data.mjs ile hazırlanır):
 *  - Yükseklik: LRO LOLA (Ay) ve MGS MOLA (Mars), 4 piksel/derece eşdikdörtgen
 *  - Ay kutupları: LRO LOLA ortalama güneş görünürlüğü (Mazarico vd. 2011), |enlem| ≥ 85°
 */

export interface Meta {
  elev: { width: number; height: number }
  moonIllum: { size: number; pixelM: number; centerPix: number; radiusKm: number; minAbsLat: number }
  moonPolarDem?: { size: number; pixelM: number; centerPix: number }
  /** LRO Diviner kutup kaynak ürünü, moonIllum ızgarasının 2×2 blokları (480 m) */
  moonDiviner?: { size: number; pixelM: number }
  /** Mars 16 piksel/derece yükseklik, 15° parçalar halinde (isteğe bağlı) */
  mars16?: { ppd: number; tileDeg: number; width: number; height: number; tile: number; rows: number; cols: number }
  /** NASA SWIM 2.0 buz tutarlılığı, 60° K – 60° G eşdikdörtgen (scripts/prepare-swim.mjs) */
  marsIce?: { width: number; height: number; latTop: number; degPerPx: number }
}

export interface NasaData {
  meta: Meta
  elev: Record<BodyId, Int16Array>
  illum: { s: Uint8Array; n: Uint8Array }
  /** Ay kutupları için 240 m yükseklik haritası (LOLA LDEM_85x_40M), yoksa null */
  polarDem: { s: Int16Array; n: Int16Array } | null
  /** Aynı ızgarada hücre içindeki en yüksek nokta (gözlemci yüksekliği için) */
  polarDemMax: { s: Int16Array; n: Int16Array } | null
  /** Yüklenmiş Mars 16 piksel/derece parçaları ("satır_sütun" → yükseklik) */
  marsTiles: Map<string, Int16Array>
  /**
   * LRO Diviner (Paige vd. 2010): buzun kararlı olduğu derinlik (0–250 cm, 254 = kalıcı buz yok, 255 = veri yok),
   * yıllık en yüksek ve ortalama yüzey sıcaklığı (K). Yoksa null.
   */
  diviner?: DivinerData | null
  /**
   * NASA SWIM 2.0 (Morgan vd. 2021): Mars'ta 0–1 m ve 1–5 m derinlik için buz tutarlılığı × 100
   * (−100 buzla tutarsız … +100 tam tutarlı, −128 veri yok). Yoksa null.
   */
  marsIce?: { c01: Int8Array; c15: Int8Array } | null
}

export interface DivinerData {
  ice: { s: Uint8Array; n: Uint8Array }
  tmax: { s: Uint8Array; n: Uint8Array }
  tavg: { s: Uint8Array; n: Uint8Array }
}

const DEG = Math.PI / 180
/** Vite taban yolu: geliştirmede '/', GitHub Pages'te '/enerji-sistemleri/' */
const BASE = import.meta.env?.BASE_URL ?? '/'

async function rawBin(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url)
  const type = r.headers.get('content-type') ?? ''
  if (!r.ok || type.includes('text/html')) throw new Error(`${url} bulunamadı`)
  return r.arrayBuffer()
}

/** Yayında önce sıkıştırılmış .dz sürümü denenir (packbin.ts), olmazsa ham dosya */
async function bin(url: string): Promise<ArrayBuffer> {
  if (import.meta.env?.PROD && typeof DecompressionStream !== 'undefined') {
    try {
      const r = await fetch(url + '.dz')
      const type = r.headers.get('content-type') ?? ''
      if (r.ok && r.body && !type.includes('text/html')) {
        const packed = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
        return unpackBin(packed, elemSize(url))
      }
    } catch {
      // ham dosyaya dön
    }
  }
  return rawBin(url)
}

let cache: Promise<NasaData> | null = null
/**
 * Açılış için gereken temel veri: küresel yükseklik haritaları ve kutup aydınlanması (~7 MB ham).
 * Kutup yükseklik haritaları ve Diviner buz haritası (loadPolarData) ilk ekrandan sonra yüklenir.
 */
export function loadNasaData(): Promise<NasaData> {
  cache ??= (async () => {
    const metaRes = await fetch(`${BASE}data/meta.json`)
    if (!metaRes.ok) throw new Error('meta.json bulunamadı')
    const meta = (await metaRes.json()) as Meta
    const [moon, mars, s, n] = await Promise.all([
      bin(`${BASE}data/moon_elev.bin`),
      bin(`${BASE}data/mars_elev.bin`),
      bin(`${BASE}data/moon_illum_s.bin`),
      bin(`${BASE}data/moon_illum_n.bin`),
    ])
    return nasaDataFromBuffers(meta, { moon, mars, s, n }, null, null)
  })()
  return cache
}

let polarCache: Promise<NasaData> | null = null
/** Temel verinin üstüne kutup yükseklik haritalarını (~13 MB ham) ve Diviner buz haritasını ekler (yeni nesne döner) */
export function loadPolarData(base: NasaData): Promise<NasaData> {
  polarCache ??= (async () => {
    const meta = base.meta
    let polarDem: NasaData['polarDem'] = null
    let polarDemMax: NasaData['polarDemMax'] = null
    if (meta.moonPolarDem) {
      try {
        const [ds, dn, ms, mn] = await Promise.all([
          bin(`${BASE}data/moon_dem_s.bin`),
          bin(`${BASE}data/moon_dem_n.bin`),
          bin(`${BASE}data/moon_demmax_s.bin`),
          bin(`${BASE}data/moon_demmax_n.bin`),
        ])
        polarDem = { s: new Int16Array(ds), n: new Int16Array(dn) }
        polarDemMax = { s: new Int16Array(ms), n: new Int16Array(mn) }
      } catch (e) {
        console.warn('Kutup yükseklik haritası yüklenemedi:', e)
      }
    }
    const out: NasaData = { ...base, polarDem, polarDemMax }
    if (meta.moonDiviner) {
      try {
        const names = ['ice_s', 'ice_n', 'tmax_s', 'tmax_n', 'tavg_s', 'tavg_n']
        const b = await Promise.all(names.map((k) => bin(`${BASE}data/moon_${k}.bin`)))
        out.diviner = divinerFromBuffers(b)
      } catch (e) {
        console.warn('Diviner buz haritası yüklenemedi:', e)
      }
    }
    if (meta.marsIce) {
      try {
        const [a, b] = await Promise.all(['0_1', '1_5'].map((k) => bin(`${BASE}data/mars_ice_${k}.bin`)))
        out.marsIce = { c01: new Int8Array(a), c15: new Int8Array(b) }
      } catch (e) {
        console.warn('SWIM Mars buz haritası yüklenemedi:', e)
      }
    }
    return out
  })()
  return polarCache
}

/** Ham ikili dosyalardan NasaData kurar (testler dosyaları diskten okuyup bunu kullanır) */
export function nasaDataFromBuffers(
  meta: Meta,
  b: { moon: ArrayBuffer; mars: ArrayBuffer; s: ArrayBuffer; n: ArrayBuffer },
  polarDem: NasaData['polarDem'],
  polarDemMax: NasaData['polarDemMax'],
): NasaData {
  return {
    meta,
    elev: { moon: new Int16Array(b.moon), mars: new Int16Array(b.mars) },
    illum: { s: new Uint8Array(b.s), n: new Uint8Array(b.n) },
    polarDem,
    polarDemMax,
    marsTiles: new Map(),
  }
}

/** Sırasıyla ice_s, ice_n, tmax_s, tmax_n, tavg_s, tavg_n */
export function divinerFromBuffers(b: ArrayBuffer[]): DivinerData {
  const u = (i: number) => new Uint8Array(b[i])
  return { ice: { s: u(0), n: u(1) }, tmax: { s: u(2), n: u(3) }, tavg: { s: u(4), n: u(5) } }
}

export interface IceSample {
  /** Buzun kararlı olduğu derinlik (m), kalıcı buz yoksa null */
  iceDepthM: number | null
  tmaxK: number
  tavgK: number
}

/** Diviner hücresi (480 m) indeksleri; kapsama dışında null */
export function divinerCell(d: NasaData, lat: number, lon: number): { pole: 's' | 'n'; l: number; s: number; i: number } | null {
  const m = d.meta.moonDiviner
  if (!m || !d.diviner) return null
  const im = d.meta.moonIllum
  if (Math.abs(lat) < 80) return null
  const south = lat < 0
  const R = im.radiusKm * 1000
  const rho = (2 * R * Math.tan(Math.PI / 4 + ((south ? lat : -lat) * DEG) / 2)) / im.pixelM
  const line = south ? im.centerPix - rho * Math.cos(lon * DEG) : im.centerPix + rho * Math.cos(lon * DEG)
  const samp = im.centerPix + rho * Math.sin(lon * DEG)
  const l = Math.round(line) >> 1
  const s = Math.round(samp) >> 1
  if (l < 0 || s < 0 || l >= m.size || s >= m.size || line < -0.5 || samp < -0.5) return null
  return { pole: south ? 's' : 'n', l, s, i: l * m.size + s }
}

/** LRO Diviner: o noktadaki buz derinliği ve yüzey sıcaklıkları */
export function sampleIce(d: NasaData, lat: number, lon: number): IceSample | null {
  const c = divinerCell(d, lat, lon)
  if (!c) return null
  const dv = d.diviner!
  const tmax = dv.tmax[c.pole][c.i]
  if (!tmax) return null
  const v = dv.ice[c.pole][c.i]
  return { iceDepthM: v <= 250 ? v / 100 : null, tmaxK: tmax, tavgK: dv.tavg[c.pole][c.i] }
}

/* --- Mars 16 piksel/derece parçaları --- */

export type TileFetcher = (key: string) => Promise<ArrayBuffer>
const defaultTileFetcher: TileFetcher = (key) => bin(`${BASE}data/mars16/${key}.bin`)
const pendingTiles = new Map<string, Promise<void>>()

/** Mars ayrıntılı haritasında enlem/boylamın kesirli piksel konumu (sütun 0 = -180°) */
function mars16Pos(m: NonNullable<Meta['mars16']>, lat: number, lon: number) {
  const fy = Math.max(0, Math.min(m.height - 1, (90 - lat) * m.ppd - 0.5))
  let fx = (lon + 180) * m.ppd - 0.5
  fx = ((fx % m.width) + m.width) % m.width
  return { fy, fx }
}

/** Noktanın çift doğrusal örneklemesi için gereken parça anahtarları */
function tileKeysAt(m: NonNullable<Meta['mars16']>, lat: number, lon: number): string[] {
  const { fy, fx } = mars16Pos(m, lat, lon)
  const keys = new Set<string>()
  for (const r of [Math.floor(fy), Math.min(m.height - 1, Math.floor(fy) + 1)])
    for (const c of [Math.floor(fx), (Math.floor(fx) + 1) % m.width]) keys.add(`${Math.floor(r / m.tile)}_${Math.floor(c / m.tile)}`)
  return [...keys]
}

/**
 * İki nokta arasındaki büyük çember yolunun geçtiği Mars parçalarını yükler.
 * Yeni parça yüklendiyse true döner (görüş hattı yeniden hesaplanmalı).
 */
export async function ensureMarsTiles(
  d: NasaData,
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
  fetcher: TileFetcher = defaultTileFetcher,
): Promise<boolean> {
  const m = d.meta.mars16
  if (!m) return false
  const va = toVec(a)
  const vb = toVec(b)
  const ang = Math.acos(Math.max(-1, Math.min(1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2])))
  const n = Math.max(2, Math.ceil(ang / DEG / 0.05))
  const keys = new Set<string>()
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const k1 = ang < 1e-12 ? 1 - t : Math.sin((1 - t) * ang) / Math.sin(ang)
    const k2 = ang < 1e-12 ? t : Math.sin(t * ang) / Math.sin(ang)
    const v = [va[0] * k1 + vb[0] * k2, va[1] * k1 + vb[1] * k2, va[2] * k1 + vb[2] * k2]
    const lat = Math.asin(Math.max(-1, Math.min(1, v[2]))) / DEG
    const lon = Math.atan2(v[1], v[0]) / DEG
    for (const k of tileKeysAt(m, lat, lon)) keys.add(k)
  }
  const missing = [...keys].filter((k) => !d.marsTiles.has(k))
  if (missing.length === 0) return false
  // Çok uzun yollar (yüzlerce parça) için ayrıntılı harita yüklenmez; küresel harita yeterli
  if (missing.length > 40) return false
  await Promise.all(
    missing.map((k) => {
      let p = pendingTiles.get(k)
      if (!p) {
        p = fetcher(k).then((buf) => {
          d.marsTiles.set(k, new Int16Array(buf))
        })
        const done = () => pendingTiles.delete(k)
        p.then(done, done)
        pendingTiles.set(k, p)
      }
      return p
    }),
  )
  return true
}

function toVec(p: { lat: number; lon: number }): [number, number, number] {
  const la = p.lat * DEG
  const lo = p.lon * DEG
  return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]
}

/** Mars ayrıntılı (16 piksel/derece) yükseklik; gereken parça yüklenmemişse null */
export function sampleMarsFine(d: NasaData, lat: number, lon: number): number | null {
  const m = d.meta.mars16
  if (!m) return null
  const { fy, fx } = mars16Pos(m, lat, lon)
  const y0 = Math.floor(fy), y1 = Math.min(m.height - 1, y0 + 1), ty = fy - y0
  const x0 = Math.floor(fx), x1 = (x0 + 1) % m.width, tx = fx - x0
  const v = (r: number, c: number) => {
    const t = d.marsTiles.get(`${Math.floor(r / m.tile)}_${Math.floor(c / m.tile)}`)
    return t ? t[(r % m.tile) * m.tile + (c % m.tile)] : null
  }
  const a = v(y0, x0), b = v(y0, x1), c = v(y1, x0), e = v(y1, x1)
  if (a === null || b === null || c === null || e === null) return null
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + e * tx) * ty
}

/** İki nokta arasındaki yol için Mars ayrıntılı haritası yüklü mü */
export function marsFineCovers(d: NasaData, a: { lat: number; lon: number }, b: { lat: number; lon: number }): boolean {
  return sampleMarsFine(d, a.lat, a.lon) !== null && sampleMarsFine(d, b.lat, b.lon) !== null
}

/** Çift doğrusal (bilinear) yükseklik örneklemesi, metre */
export function sampleElevation(d: NasaData, body: BodyId, lat: number, lon: number): number {
  const { width: W, height: H } = d.meta.elev
  const grid = d.elev[body]
  const fy = Math.max(0, Math.min(H - 1, (90 - lat) * (H / 180) - 0.5))
  let fx = (lon + 180) * (W / 360) - 0.5
  fx = ((fx % W) + W) % W
  const y0 = Math.floor(fy), y1 = Math.min(H - 1, y0 + 1), ty = fy - y0
  const x0 = Math.floor(fx), x1 = (x0 + 1) % W, tx = fx - x0
  const v = (y: number, x: number) => grid[y * W + x]
  return (v(y0, x0) * (1 - tx) + v(y0, x1) * tx) * (1 - ty) + (v(y1, x0) * (1 - tx) + v(y1, x1) * tx) * ty
}

/** Enlem/boylamı kutup haritasındaki piksele çevirir (LOLA polar stereografik) */
export function polarPixel(d: NasaData, lat: number, lon: number): { pole: 's' | 'n'; line: number; samp: number } | null {
  const m = d.meta.moonIllum
  if (Math.abs(lat) < m.minAbsLat) return null
  const south = lat < 0
  const R = m.radiusKm * 1000
  const rho = (2 * R * Math.tan(Math.PI / 4 + (south ? lat : -lat) * DEG / 2)) / m.pixelM
  const line = south ? m.centerPix - rho * Math.cos(lon * DEG) : m.centerPix + rho * Math.cos(lon * DEG)
  const samp = m.centerPix + rho * Math.sin(lon * DEG)
  return { pole: south ? 's' : 'n', line, samp }
}

/** Kutup piksellerini enlem/boylama geri çevirir */
export function polarToLatLon(d: NasaData, pole: 's' | 'n', line: number, samp: number): { lat: number; lon: number } {
  const m = d.meta.moonIllum
  const R = m.radiusKm * 1000
  const x = (samp - m.centerPix) * m.pixelM
  const y = (pole === 's' ? m.centerPix - line : line - m.centerPix) * m.pixelM
  const rho = Math.hypot(x, y)
  const colat = 2 * Math.atan(rho / (2 * R)) / DEG
  return { lat: pole === 's' ? -(90 - colat) : 90 - colat, lon: Math.atan2(x, y) / DEG }
}

/** LRO ölçümü: ortalama güneş görünürlüğü 0..1, kutup bölgesi dışında null */
export function sampleIllumination(d: NasaData, lat: number, lon: number): number | null {
  const p = polarPixel(d, lat, lon)
  if (!p) return null
  const N = d.meta.moonIllum.size
  const l = Math.round(p.line), s = Math.round(p.samp)
  if (l < 0 || s < 0 || l >= N || s >= N) return null
  return d.illum[p.pole][l * N + s] / 250
}

/** Ay kutup yükseklik haritasından çift doğrusal örnekleme (metre), kapsama dışında null */
export function samplePolarElevation(d: NasaData, lat: number, lon: number): number | null {
  const m = d.meta.moonPolarDem
  if (!m || !d.polarDem || Math.abs(lat) < d.meta.moonIllum.minAbsLat) return null
  const south = lat < 0
  const R = d.meta.moonIllum.radiusKm * 1000
  const rho = (2 * R * Math.tan(Math.PI / 4 + ((south ? lat : -lat) * DEG) / 2)) / m.pixelM
  const line = south ? m.centerPix - rho * Math.cos(lon * DEG) : m.centerPix + rho * Math.cos(lon * DEG)
  const samp = m.centerPix + rho * Math.sin(lon * DEG)
  const N = m.size
  if (line < 0 || samp < 0 || line > N - 1 || samp > N - 1) return null
  const grid = d.polarDem[south ? 's' : 'n']
  const l0 = Math.floor(line), s0 = Math.floor(samp)
  const l1 = Math.min(N - 1, l0 + 1), s1 = Math.min(N - 1, s0 + 1)
  const tl = line - l0, ts = samp - s0
  const v = (l: number, s: number) => grid[l * N + s]
  return (v(l0, s0) * (1 - ts) + v(l0, s1) * ts) * (1 - tl) + (v(l1, s0) * (1 - ts) + v(l1, s1) * ts) * tl
}

/** En iyi mevcut yükseklik: Ay kutuplarında 240 m harita, Mars'ta yüklüyse 16 piksel/derece, diğer yerlerde küresel 4 piksel/derece */
export function sampleTerrain(d: NasaData, body: BodyId, lat: number, lon: number): number {
  if (body === 'moon') {
    const p = samplePolarElevation(d, lat, lon)
    if (p !== null) return p
  } else {
    const f = sampleMarsFine(d, lat, lon)
    if (f !== null) return f
  }
  return sampleElevation(d, body, lat, lon)
}
