import * as THREE from 'three'
import type { BodyId } from './bodies'

/*
 * Prosedürel gezegen dokuları. public/textures/moon.jpg veya mars.jpg varsa
 * (NASA'nın eşdikdörtgen / equirectangular haritaları) otomatik olarak onlar kullanılır.
 */

function hash(x: number, y: number, z: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + z * 1274126177 + seed * 1442695041) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967295
}

const smooth = (t: number) => t * t * (3 - 2 * t)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function vnoise(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
  const xf = smooth(x - xi), yf = smooth(y - yi), zf = smooth(z - zi)
  const c = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz, seed)
  return lerp(
    lerp(lerp(c(0, 0, 0), c(1, 0, 0), xf), lerp(c(0, 1, 0), c(1, 1, 0), xf), yf),
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), xf), lerp(c(0, 1, 1), c(1, 1, 1), xf), yf),
    zf,
  )
}

function fbm(x: number, y: number, z: number, seed: number, oct = 5): number {
  let a = 0.5, f = 1, s = 0, norm = 0
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(x * f, y * f, z * f, seed + i)
    norm += a
    a *= 0.5
    f *= 2.03
  }
  return s / norm
}

const W = 1024
const H = 512

function makeCanvas(fill: (data: Uint8ClampedArray) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(W, H)
  fill(img.data)
  ctx.putImageData(img, 0, 0)
  return canvas
}

function dirOf(row: number, col: number): [number, number, number, number] {
  const lat = (Math.PI / 2) - ((row + 0.5) / H) * Math.PI
  const lon = ((col + 0.5) / W) * 2 * Math.PI - Math.PI
  return [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon), lat]
}

function moonCanvas(): HTMLCanvasElement {
  return makeCanvas((d) => {
    const gray = new Float32Array(W * H)
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        const [x, y, z] = dirOf(r, c)
        const base = 0.5 + 0.3 * (fbm(x * 5, y * 5, z * 5, 11) - 0.5) * 2
        const maria = smoothstep(0.52, 0.6, fbm(x * 1.6, y * 1.6, z * 1.6, 77, 4))
        gray[r * W + c] = base * (1 - 0.38 * maria)
      }
    }
    // Kraterler
    let seed = 1234
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let k = 0; k < 220; k++) {
      const u = rnd() * 2 - 1
      const th = rnd() * 2 * Math.PI
      const cx = Math.sqrt(1 - u * u) * Math.cos(th), cy = u, cz = Math.sqrt(1 - u * u) * Math.sin(th)
      const rad = 0.006 + Math.pow(rnd(), 3) * 0.07
      const clat = Math.asin(cy)
      const r0 = Math.max(0, Math.floor(((Math.PI / 2 - clat - rad * 1.3) / Math.PI) * H))
      const r1 = Math.min(H - 1, Math.ceil(((Math.PI / 2 - clat + rad * 1.3) / Math.PI) * H))
      for (let r = r0; r <= r1; r++) {
        for (let c = 0; c < W; c++) {
          const [x, y, z] = dirOf(r, c)
          const dot = x * cx + y * cy + z * cz
          if (dot < Math.cos(rad * 1.3)) continue
          const t = Math.acos(Math.min(1, dot)) / rad
          const i = r * W + c
          if (t < 0.85) gray[i] *= 0.82 + 0.1 * t
          else if (t < 1.15) gray[i] *= 1.18
        }
      }
    }
    for (let i = 0; i < W * H; i++) {
      const v = Math.max(0, Math.min(255, gray[i] * 255))
      d[i * 4] = v
      d[i * 4 + 1] = v
      d[i * 4 + 2] = v * 0.97
      d[i * 4 + 3] = 255
    }
  })
}

function marsCanvas(): HTMLCanvasElement {
  return makeCanvas((d) => {
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        const [x, y, z, lat] = dirOf(r, c)
        const n = fbm(x * 4, y * 4, z * 4, 5)
        const dark = smoothstep(0.5, 0.64, fbm(x * 1.7, y * 1.7, z * 1.7, 42, 4))
        const light = 0.75 + 0.5 * n
        let R = lerp(0.78, 0.42, dark) * light
        let G = lerp(0.42, 0.26, dark) * light
        let B = lerp(0.24, 0.18, dark) * light
        const capEdge = (lat > 0 ? 78 : 81) + 6 * (fbm(x * 6, y * 6, z * 6, 9, 3) - 0.5)
        const cap = smoothstep(capEdge, capEdge + 2.5, Math.abs(lat) * (180 / Math.PI))
        R = lerp(R, 0.95, cap)
        G = lerp(G, 0.94, cap)
        B = lerp(B, 0.92, cap)
        const i = (r * W + c) * 4
        d[i] = Math.min(255, R * 255)
        d[i + 1] = Math.min(255, G * 255)
        d[i + 2] = Math.min(255, B * 255)
        d[i + 3] = 255
      }
    }
  })
}

export function loadPlanetTexture(body: BodyId, onReady: (t: THREE.Texture) => void): void {
  const useProcedural = () => {
    const tex = new THREE.CanvasTexture(body === 'moon' ? moonCanvas() : marsCanvas())
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 8
    onReady(tex)
  }
  new THREE.TextureLoader().load(
    `${import.meta.env.BASE_URL}textures/${body}.jpg`,
    (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 8
      onReady(tex)
    },
    undefined,
    useProcedural,
  )
}

/** Plasma benzeri renk skalası, 0..1 */
const STOPS: [number, number, number][] = [
  [13, 8, 135],
  [126, 3, 168],
  [204, 71, 120],
  [248, 149, 64],
  [240, 249, 33],
]
export function colorScale(t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t)) * (STOPS.length - 1)
  const i = Math.min(STOPS.length - 2, Math.floor(x))
  const f = x - i
  return [0, 1, 2].map((k) => Math.round(lerp(STOPS[i][k], STOPS[i + 1][k], f))) as [number, number, number]
}

/** Yükseklik verisinden kabartma (bump) dokusu */
export function elevationTexture(grid: Int16Array, w: number, h: number): THREE.Texture {
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] < min) min = grid[i]
    if (grid[i] > max) max = grid[i]
  }
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(w, h)
  for (let i = 0; i < grid.length; i++) {
    const v = Math.round(((grid[i] - min) / (max - min)) * 255)
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v
    img.data[i * 4 + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.NoColorSpace
  return tex
}
