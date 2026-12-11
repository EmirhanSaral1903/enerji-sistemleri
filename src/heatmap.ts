import * as THREE from 'three'
import type { BodyId } from './bodies'
import { sampleElevation, sampleIllumination, type NasaData } from './data'
import { simulate, type SimOptions } from './solar'
import { colorScale } from './textures'

/*
 * İki boyutlu güneş potansiyeli haritası (W/m², panele düşen yıllık ortalama).
 *  Mars: enlem × MOLA rakımı. Rakım, toz kolonunu ve dolayısıyla güneşi değiştirir.
 *  Ay:   enlem geometrisi; kutuplarda (|enlem| ≥ 85°) LRO ölçümüyle ölçeklenir.
 */

const W = 1440
const H = 720
const LAT_ROWS = 60
const MARS_ELEVS = [-8500, -5000, -2000, 0, 3000, 6000, 10000, 15000, 21500]

const rowLat = (i: number) => -90 + (180 * (i + 0.5)) / LAT_ROWS

function interpRow(values: number[], lat: number): number {
  const f = Math.max(0, Math.min(LAT_ROWS - 1, (lat + 90) / (180 / LAT_ROWS) - 0.5))
  const i = Math.floor(f)
  const j = Math.min(LAT_ROWS - 1, i + 1)
  return values[i] + (values[j] - values[i]) * (f - i)
}

export interface HeatMap {
  texture: THREE.Texture
  max: number
}

export function buildHeatMap(body: BodyId, opts: SimOptions, data: NasaData): HeatMap {
  const grid = new Float32Array(W * H)
  let max = 0

  if (body === 'mars') {
    // Her rakım seviyesi için enlem profili
    const table = MARS_ELEVS.map((e) =>
      Array.from({ length: LAT_ROWS }, (_, i) => simulate('mars', rowLat(i), { ...opts, heightM: e, horizonDeg: null }, 3).meanIncident),
    )
    for (let r = 0; r < H; r++) {
      const lat = 90 - ((r + 0.5) * 180) / H
      const perElev = table.map((t) => interpRow(t, lat))
      for (let c = 0; c < W; c++) {
        const lon = ((c + 0.5) * 360) / W - 180
        const e = sampleElevation(data, 'mars', lat, lon)
        let k = 0
        while (k < MARS_ELEVS.length - 2 && e > MARS_ELEVS[k + 1]) k++
        const t = Math.max(0, Math.min(1, (e - MARS_ELEVS[k]) / (MARS_ELEVS[k + 1] - MARS_ELEVS[k])))
        const v = perElev[k] + (perElev[k + 1] - perElev[k]) * t
        grid[r * W + c] = v
        if (v > max) max = v
      }
    }
  } else {
    const rows = Array.from({ length: LAT_ROWS }, (_, i) =>
      simulate('moon', rowLat(i), { ...opts, heightM: 0, horizonDeg: null }, 3),
    )
    const power = rows.map((r) => r.meanIncident)
    const frac = rows.map((r) => r.sunFraction)
    for (let r = 0; r < H; r++) {
      const lat = 90 - ((r + 0.5) * 180) / H
      const base = interpRow(power, lat)
      const f = interpRow(frac, lat)
      for (let c = 0; c < W; c++) {
        let v = base
        if (Math.abs(lat) >= 85) {
          const lon = ((c + 0.5) * 360) / W - 180
          const vis = sampleIllumination(data, lat, lon)
          if (vis !== null && f > 0) v = base * (vis / f)
        }
        grid[r * W + c] = v
        if (v > max) max = v
      }
    }
  }

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(W, H)
  for (let i = 0; i < W * H; i++) {
    const [r, g, b] = colorScale(grid[i] / max)
    img.data[i * 4] = r
    img.data[i * 4 + 1] = g
    img.data[i * 4 + 2] = b
    img.data[i * 4 + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return { texture, max }
}
