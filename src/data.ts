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
}

export interface NasaData {
  meta: Meta
  elev: Record<BodyId, Int16Array>
  illum: { s: Uint8Array; n: Uint8Array }
  /** Ay kutupları için 240 m yükseklik haritası (LOLA LDEM_85x_40M), yoksa null */
  polarDem: { s: Int16Array; n: Int16Array } | null
  /** Aynı ızgarada hücre içindeki en yüksek nokta (gözlemci yüksekliği için) */
  polarDemMax: { s: Int16Array; n: Int16Array } | null
}

const DEG = Math.PI / 180
/** Vite taban yolu: geliştirmede '/', GitHub Pages'te '/enerji-sistemleri/' */
const BASE = import.meta.env?.BASE_URL ?? '/'

async function bin(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url)
  const type = r.headers.get('content-type') ?? ''
  if (!r.ok || type.includes('text/html')) throw new Error(`${url} bulunamadı`)
  return r.arrayBuffer()
}

let cache: Promise<NasaData> | null = null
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
    return nasaDataFromBuffers(meta, { moon, mars, s, n }, polarDem, polarDemMax)
  })()
  return cache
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
  }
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

/** En iyi mevcut yükseklik: Ay kutuplarında 240 m harita, diğer yerlerde küresel 4 piksel/derece */
export function sampleTerrain(d: NasaData, body: BodyId, lat: number, lon: number): number {
  if (body === 'moon') {
    const p = samplePolarElevation(d, lat, lon)
    if (p !== null) return p
  }
  return sampleElevation(d, body, lat, lon)
}
