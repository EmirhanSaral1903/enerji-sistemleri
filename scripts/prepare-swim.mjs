/**
 * NASA SWIM 2.0 (Mars Subsurface Water Ice Mapping, Morgan vd. 2021) buz tutarlılığı haritalarını
 * uygulamanın 0,25°/piksel Mars ızgarasına indirger.
 *
 * Girdi: swim.psi.edu/SWIM2Products.php'den indirilen GeoTIFF'ler (SWIM2_c0_1.tif, SWIM2_c1_5.tif):
 * 7200 × 2400 float32, 128 × 128 karolu, sıkıştırmasız, eşit dikdörtgen, 60° K – 60° G, 180° B – 180° D,
 * değer −1 (buzla tutarsız) … +1 (buzla tam tutarlı), veri yok = −100.
 *
 * Çıktı: mars_ice_0_1.bin ve mars_ice_1_5.bin, 1440 × 480 Int8 (tutarlılık × 100, veri yok = −128),
 * satır 0 = 60° K kuzey kenarı, sütun 0 = 180° B. meta.json'a marsIce eklenir.
 *
 * Kullanım: node scripts/prepare-swim.mjs <SWIM2_c0_1.tif> <SWIM2_c1_5.tif> public/data
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [tif01, tif15, outDir] = process.argv.slice(2)
if (!tif01 || !tif15 || !outDir) {
  console.error('kullanım: node scripts/prepare-swim.mjs <SWIM2_c0_1.tif> <SWIM2_c1_5.tif> <çıktı klasörü>')
  process.exit(1)
}

function readTiff(path) {
  const b = readFileSync(path)
  if (b.toString('ascii', 0, 2) !== 'II' || b.readUInt16LE(2) !== 42) throw new Error(`${path}: küçük-endian klasik TIFF değil`)
  const ifd = b.readUInt32LE(4)
  const n = b.readUInt16LE(ifd)
  const tags = new Map()
  const size = { 1: 1, 2: 1, 3: 2, 4: 4, 12: 8 }
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12
    const tag = b.readUInt16LE(e)
    const type = b.readUInt16LE(e + 2)
    const cnt = b.readUInt32LE(e + 4)
    const off = size[type] * cnt <= 4 ? e + 8 : b.readUInt32LE(e + 8)
    const v = []
    for (let k = 0; k < cnt && type !== 2; k++) {
      if (type === 3) v.push(b.readUInt16LE(off + 2 * k))
      else if (type === 4) v.push(b.readUInt32LE(off + 4 * k))
      else if (type === 12) v.push(b.readDoubleLE(off + 8 * k))
    }
    tags.set(tag, type === 2 ? b.toString('ascii', off, off + cnt - 1) : v)
  }
  const W = tags.get(256)[0]
  const H = tags.get(257)[0]
  if (tags.get(258)[0] !== 32 || tags.get(339)[0] !== 3) throw new Error('float32 bekleniyordu')
  if (tags.get(259)[0] !== 1) throw new Error('sıkıştırmasız bekleniyordu')
  const tw = tags.get(322)[0]
  const th = tags.get(323)[0]
  const offs = tags.get(324)
  const across = Math.ceil(W / tw)
  const nodata = Number(tags.get(42113) ?? -100)
  const [sx, sy] = tags.get(33550)
  const [, , , x0, y0] = tags.get(33922)
  const data = new Float32Array(W * H)
  for (let t = 0; t < offs.length; t++) {
    const ty = Math.floor(t / across)
    const tx = t % across
    for (let r = 0; r < th; r++) {
      const y = ty * th + r
      if (y >= H) break
      for (let c = 0; c < tw; c++) {
        const x = tx * tw + c
        if (x >= W) break
        data[y * W + x] = b.readFloatLE(offs[t] + 4 * (r * tw + c))
      }
    }
  }
  return { W, H, data, nodata, sx, sy, x0, y0 }
}

const R = 3396190
const OUT_W = 1440
const OUT_H = 480
function reduce(path) {
  const t = readTiff(path)
  const degPerPx = (t.sx / R) * (180 / Math.PI)
  const lon0 = (t.x0 / R) * (180 / Math.PI)
  const lat0 = (t.y0 / R) * (180 / Math.PI)
  if (Math.abs(lon0 + 180) > 0.1 || Math.abs(lat0 - 60) > 0.1) throw new Error(`beklenmeyen köşe ${lon0}, ${lat0}`)
  const k = Math.round(0.25 / degPerPx)
  if (t.W !== OUT_W * k || t.H !== OUT_H * k) throw new Error(`beklenmeyen boyut ${t.W}×${t.H}, k=${k}`)
  const out = new Int8Array(OUT_W * OUT_H)
  let valid = 0
  let pos = 0
  for (let r = 0; r < OUT_H; r++)
    for (let c = 0; c < OUT_W; c++) {
      let s = 0
      let m = 0
      for (let i = 0; i < k; i++)
        for (let j = 0; j < k; j++) {
          const v = t.data[(r * k + i) * t.W + c * k + j]
          if (v > t.nodata + 1 && v >= -1.001 && v <= 1.001) {
            s += v
            m++
          }
        }
      // Hücrenin en az yarısı ölçülmüşse ortalama, yoksa veri yok
      if (m * 2 >= k * k) {
        const v = Math.round((s / m) * 100)
        out[r * OUT_W + c] = Math.max(-100, Math.min(100, v))
        valid++
        if (v > 0) pos++
      } else out[r * OUT_W + c] = -128
    }
  console.log(`${path}: ${t.W}×${t.H} → ${OUT_W}×${OUT_H}; geçerli ${valid}, buzla tutarlı (>0) ${pos}`)
  return out
}

writeFileSync(join(outDir, 'mars_ice_0_1.bin'), reduce(tif01))
writeFileSync(join(outDir, 'mars_ice_1_5.bin'), reduce(tif15))
const metaPath = join(outDir, 'meta.json')
const meta = JSON.parse(readFileSync(metaPath, 'utf8'))
meta.marsIce = {
  width: OUT_W,
  height: OUT_H,
  latTop: 60,
  degPerPx: 0.25,
  layers: ['0_1', '1_5'],
  source: 'NASA SWIM 2.0 ice consistency, Morgan et al. 2021 (swim.psi.edu)',
}
writeFileSync(metaPath, JSON.stringify(meta, null, 2))
