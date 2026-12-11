import type { BodyId } from './bodies'

/*
 * Gerçek NASA verisi (scripts/prepare-data.mjs ile hazırlanır):
 *  - Yükseklik: LRO LOLA (Ay) ve MGS MOLA (Mars), 4 piksel/derece eşdikdörtgen
 *  - Ay kutupları: LRO LOLA ortalama güneş görünürlüğü (Mazarico vd. 2011), |enlem| ≥ 85°
 */

interface Meta {
  elev: { width: number; height: number }
  moonIllum: { size: number; pixelM: number; centerPix: number; radiusKm: number; minAbsLat: number }
}

export interface NasaData {
  meta: Meta
  elev: Record<BodyId, Int16Array>
  illum: { s: Uint8Array; n: Uint8Array }
}

const DEG = Math.PI / 180

async function bin(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url)
  const type = r.headers.get('content-type') ?? ''
  if (!r.ok || type.includes('text/html')) throw new Error(`${url} bulunamadı`)
  return r.arrayBuffer()
}

let cache: Promise<NasaData> | null = null
export function loadNasaData(): Promise<NasaData> {
  cache ??= (async () => {
    const metaRes = await fetch('/data/meta.json')
    if (!metaRes.ok) throw new Error('meta.json bulunamadı')
    const meta = (await metaRes.json()) as Meta
    const [moon, mars, s, n] = await Promise.all([
      bin('/data/moon_elev.bin'),
      bin('/data/mars_elev.bin'),
      bin('/data/moon_illum_s.bin'),
      bin('/data/moon_illum_n.bin'),
    ])
    return {
      meta,
      elev: { moon: new Int16Array(moon), mars: new Int16Array(mars) },
      illum: { s: new Uint8Array(s), n: new Uint8Array(n) },
    }
  })()
  return cache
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
