// Ham NASA verisini uygulamanın kullandığı küçük ikili dosyalara çevirir.
// Kullanım: node scripts/prepare-data.mjs <ham-veri-klasörü> <çıktı-klasörü>
//
// Çıktılar (hepsi little-endian; satır 0 = 90°K, sütun 0 = -180° boylam, eşdikdörtgen):
//   moon_elev.bin  Int16 1440×720, metre (1737.4 km referans küresine göre)  ← LRO LOLA ldem_4.tif
//   mars_elev.bin  Int16 1440×720, metre (areoide göre)                      ← MGS MOLA MEGDR megt90n000cb.img
//   moon_illum_s.bin / moon_illum_n.bin
//                  Uint8 N×N, polar stereografik, 240 m hücre içindeki en yüksek değer, 0–250 = ortalama güneş görünürlüğü %0–100
//                  ← LRO LOLA AVGVISIB_85S/85N_060M_201608 (Mazarico vd. 2011)
//   moon_dem_s.bin / moon_dem_n.bin
//                  Int16 N×N, polar stereografik 240 m, metre (blok ortalaması)  ← LRO LOLA LDEM_85S/85N_40M
//   moon_demmax_s.bin / moon_demmax_n.bin
//                  aynı ızgara, hücredeki en yüksek 40 m piksel (gözlemci yüksekliği için)
//   meta.json      boyutlar ve projeksiyon parametreleri
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fromArrayBuffer } from 'geotiff'

const [rawDir, outDir] = process.argv.slice(2)
if (!rawDir || !outDir) {
  console.error('Kullanım: node scripts/prepare-data.mjs <ham-veri> <çıktı>')
  process.exit(1)
}
mkdirSync(outDir, { recursive: true })
const W = 1440
const H = 720

// --- Ay yüksekliği (float32 km) ---
{
  const buf = readFileSync(join(rawDir, 'ldem_4.tif'))
  const tiff = await fromArrayBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
  const img = await tiff.getImage()
  if (img.getWidth() !== W || img.getHeight() !== H) throw new Error(`ldem_4 boyutu beklenmedik: ${img.getWidth()}x${img.getHeight()}`)
  const [data] = await img.readRasters()
  const out = new Int16Array(W * H)
  let min = Infinity, max = -Infinity
  for (let i = 0; i < W * H; i++) {
    const m = Math.round(data[i] * 1000)
    out[i] = m
    if (m < min) min = m
    if (m > max) max = m
  }
  writeFileSync(join(outDir, 'moon_elev.bin'), Buffer.from(out.buffer))
  console.log(`Ay yüksekliği: ${min} … ${max} m`)
}

// --- Mars yüksekliği (MSB int16, boylam 0→360) ---
{
  const buf = readFileSync(join(rawDir, 'megt90n000cb.img'))
  if (buf.length !== W * H * 2) throw new Error('MOLA boyutu beklenmedik')
  const out = new Int16Array(W * H)
  let min = Infinity, max = -Infinity
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const srcCol = (c + W / 2) % W // -180'den başlat
      const v = buf.readInt16BE((r * W + srcCol) * 2)
      out[r * W + c] = v
      if (v < min) min = v
      if (v > max) max = v
    }
  }
  writeFileSync(join(outDir, 'mars_elev.bin'), Buffer.from(out.buffer))
  console.log(`Mars yüksekliği: ${min} … ${max} m`)
}

// --- Ay kutup aydınlanma haritaları ---
const SRC = 5058
const BLOCK = 4
const N = Math.floor(SRC / BLOCK) // 1264
for (const pole of ['s', 'n']) {
  const buf = readFileSync(join(rawDir, `avgvisib_85${pole}_060m_201608.img`))
  if (buf.length !== SRC * SRC * 2) throw new Error('AVGVISIB boyutu beklenmedik')
  const out = new Uint8Array(N * N)
  let maxV = 0
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      // Hücredeki en iyi 60 m piksel: panel/kule zaten en aydınlık noktaya kurulur
      let best = 0
      for (let dr = 0; dr < BLOCK; dr++)
        for (let dc = 0; dc < BLOCK; dc++) best = Math.max(best, buf.readInt16LE(((r * BLOCK + dr) * SRC + c * BLOCK + dc) * 2))
      const vis = best * 0.00004 // 0..1
      const q = Math.max(0, Math.min(250, Math.round(vis * 250)))
      out[r * N + c] = q
      if (q > maxV) maxV = q
    }
  }
  writeFileSync(join(outDir, `moon_illum_${pole}.bin`), Buffer.from(out.buffer))
  console.log(`Ay ${pole === 's' ? 'güney' : 'kuzey'} kutbu: en yüksek ortalama görünürlük %${((maxV / 250) * 100).toFixed(1)}`)
}

// --- Ay kutup yükseklik haritaları (LOLA LDEM_85x_40M, int16 × 0.5 m) → 240 m, blok ortalaması ---
const DSRC = 7584
const DBLOCK = 6
const DN = Math.floor(DSRC / DBLOCK) // 1264
for (const pole of ['s', 'n']) {
  const buf = readFileSync(join(rawDir, `ldem_85${pole}_40m.img`))
  if (buf.length !== DSRC * DSRC * 2) throw new Error('LDEM boyutu beklenmedik')
  const out = new Int16Array(DN * DN)
  // Hücredeki en yüksek 40 m piksel: gözlemci (panel/kule) hücrenin en iyi noktasına kurulur
  const outMax = new Int16Array(DN * DN)
  let min = Infinity, max = -Infinity
  for (let r = 0; r < DN; r++) {
    for (let c = 0; c < DN; c++) {
      let sum = 0
      let top = -Infinity
      for (let dr = 0; dr < DBLOCK; dr++)
        for (let dc = 0; dc < DBLOCK; dc++) {
          const v = buf.readInt16LE(((r * DBLOCK + dr) * DSRC + c * DBLOCK + dc) * 2)
          sum += v
          if (v > top) top = v
        }
      const m = Math.round((sum / (DBLOCK * DBLOCK)) * 0.5)
      out[r * DN + c] = m
      outMax[r * DN + c] = Math.round(top * 0.5)
      if (m < min) min = m
      if (m > max) max = m
    }
  }
  writeFileSync(join(outDir, `moon_dem_${pole}.bin`), Buffer.from(out.buffer))
  writeFileSync(join(outDir, `moon_demmax_${pole}.bin`), Buffer.from(outMax.buffer))
  console.log(`Ay ${pole === 's' ? 'güney' : 'kuzey'} kutbu yüksekliği (240 m): ${min} … ${max} m`)
}

writeFileSync(
  join(outDir, 'meta.json'),
  JSON.stringify(
    {
      elev: { width: W, height: H, unit: 'm' },
      moonIllum: {
        size: N,
        pixelM: 60 * BLOCK,
        // 0-tabanlı merkez: orijinalde 2527.5; k. blok orijinal 4k..4k+3 piksellerini kapsar
        centerPix: (2527.5 - (BLOCK - 1) / 2) / BLOCK,
        radiusKm: 1737.4,
        minAbsLat: 85,
        source: 'LRO LOLA AVGVISIB_85x_060M_201608 (Mazarico et al. 2011)',
      },
      moonPolarDem: {
        size: DN,
        pixelM: 40 * DBLOCK,
        centerPix: (3790.5 - (DBLOCK - 1) / 2) / DBLOCK,
        source: 'LRO LOLA LDEM_85x_40M',
      },
    },
    null,
    2,
  ),
)

// --- Dokular ---
const texDir = join(outDir, '..', 'textures')
mkdirSync(texDir, { recursive: true })
copyFileSync(join(rawDir, 'lroc_color_2k.jpg'), join(texDir, 'moon.jpg'))
copyFileSync(join(rawDir, 'mars_viking_3840.jpg'), join(texDir, 'mars.jpg'))
console.log('Tamam.')
