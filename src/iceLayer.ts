import * as THREE from 'three'
import type { BodyId } from './bodies'
import { divinerCell, type NasaData } from './data'
import { swimColor } from './MarsIceMap'
import { iceColor } from './PolarMap'

/*
 * Kürenin üstüne serilen su buzu katmanı (eşdikdörtgen doku, saydam arka plan).
 *  Ay:   LRO Diviner buz derinliği; yalnızca kutup haritalarının kapsadığı bölgeler (|enlem| ≳ 80°).
 *        Kutup yakınında ayrıntı kaybolmasın diye 4096 × 2048 (~2,7 km satır), buz olmayan yer saydam.
 *  Mars: NASA SWIM buz tutarlılığı (60° K – 60° G); tutarlı yerler belirgin, tutarsızlar soluk.
 */

export function buildIceLayer(body: BodyId, data: NasaData, depth: '0_1' | '1_5' = '1_5'): THREE.Texture | null {
  let W: number
  let H: number
  let img: ImageData
  const canvas = document.createElement('canvas')
  if (body === 'moon') {
    if (!data.diviner) return null
    W = 4096
    H = 2048
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')!
    img = ctx.createImageData(W, H)
    for (let r = 0; r < H; r++) {
      const lat = 90 - ((r + 0.5) * 180) / H
      if (Math.abs(lat) < 79) continue
      for (let c = 0; c < W; c++) {
        const lon = ((c + 0.5) * 360) / W - 180
        const cell = divinerCell(data, lat, lon)
        if (!cell) continue
        const v = data.diviner.ice[cell.pole][cell.i]
        if (v > 250) continue
        const [R, G, B] = iceColor(v)
        const o = (r * W + c) * 4
        img.data[o] = R
        img.data[o + 1] = G
        img.data[o + 2] = B
        img.data[o + 3] = 235
      }
    }
    ctx.putImageData(img, 0, 0)
  } else {
    const m = data.meta.marsIce
    if (!m || !data.marsIce) return null
    const grid = depth === '0_1' ? data.marsIce.c01 : data.marsIce.c15
    W = m.width
    H = Math.round(180 / m.degPerPx)
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')!
    img = ctx.createImageData(W, H)
    const top = Math.round((90 - m.latTop) / m.degPerPx)
    for (let r = 0; r < m.height; r++)
      for (let c = 0; c < W; c++) {
        const v = grid[r * W + c]
        if (v === -128) continue
        const [R, G, B] = swimColor(v)
        const o = ((r + top) * W + c) * 4
        img.data[o] = R
        img.data[o + 1] = G
        img.data[o + 2] = B
        // Buzla tutarlı yerler belirgin, belirsiz ve tutarsız yerler soluk
        img.data[o + 3] = v > 0 ? 150 + Math.min(100, v * 1.5) : 70
      }
    ctx.putImageData(img, 0, 0)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}
