// LRO Diviner Kutup Kaynak Ürünü'nü (Paige vd. 2010, LRO-L-DLRE-5-PRP-V2.0) uygulamanın kutup ızgarasına işler.
// Kullanım: node scripts/prepare-diviner.mjs <s|n> <çıktı-klasörü> [yerel .tab dosyası]
// Dosya verilmezse PDS'den akış halinde okunur (her kutup ~605 MB); ham dosya diske yazılmaz.
//
// Girdi: her satır bir üçgen (Kaguya yükseklik modeli, kutuptan 80°'ye kadar, ~0,5 km):
//   tri_clon, tri_clat (üçgen merkezi), temp_avg, temp_max (K),
//   ice_depth (m; -1 = buz yüzeyde kararlı (soğuk tuzak), -999 = kalıcı buz yok)
// Çıktı (meta.json'daki moonIllum ızgarasının 2×2 blokları, 480 m, N = 632):
//   moon_ice_<p>.bin   Uint8 N×N: 0–250 = buzun kararlı olduğu derinlik (cm), 254 = kalıcı buz yok, 255 = veri yok
//   moon_tmax_<p>.bin  Uint8 N×N: yıllık en yüksek yüzey sıcaklığı (K, 255'te kırpılır), 0 = veri yok
//   moon_tavg_<p>.bin  Uint8 N×N: yıllık ortalama yüzey sıcaklığı (K), 0 = veri yok
import { createReadStream, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'

const [pole, outDir, file] = process.argv.slice(2)
if (pole !== 's' && pole !== 'n') {
  console.error('Kullanım: node scripts/prepare-diviner.mjs <s|n> <çıktı> [dosya.tab]')
  process.exit(1)
}
const meta = JSON.parse(readFileSync(join(outDir, 'meta.json'), 'utf8'))
const im = meta.moonIllum
const N = im.size / 2
const DEG = Math.PI / 180
const R = im.radiusKm * 1000
const south = pole === 's'

const count = new Uint16Array(N * N)
const iceN = new Uint16Array(N * N)
const depthSum = new Float32Array(N * N)
const tmaxSum = new Float32Array(N * N)
const tavgSum = new Float32Array(N * N)

function cell(lat, lon) {
  // Kare ızgaranın köşeleri 85°'nin biraz altına iner (≈84,2°); onlar da alınır
  if ((south && lat > -80) || (!south && lat < 80)) return -1
  const rho = (2 * R * Math.tan(Math.PI / 4 + ((south ? lat : -lat) * DEG) / 2)) / im.pixelM
  const line = south ? im.centerPix - rho * Math.cos(lon * DEG) : im.centerPix + rho * Math.cos(lon * DEG)
  const samp = im.centerPix + rho * Math.sin(lon * DEG)
  const l = Math.round(line) >> 1
  const s = Math.round(samp) >> 1
  if (l < 0 || s < 0 || l >= N || s >= N) return -1
  return l * N + s
}

const url = `https://pds-geosciences.wustl.edu/lro/urn-nasa-pds-lro_diviner_derived1/data_derived_prp/dlre_prp_${south ? 'south' : 'north'}.tab`
let stream
if (file) stream = createReadStream(file)
else {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  stream = Readable.fromWeb(r.body)
}

let rest = ''
let rows = 0
let used = 0
let bytes = 0
let lastLog = Date.now()
const dec = new TextDecoder()
for await (const chunk of stream) {
  bytes += chunk.length
  const text = rest + dec.decode(chunk, { stream: true })
  const lines = text.split('\n')
  rest = lines.pop()
  for (const ln of lines) {
    const f = ln.split(',')
    if (f.length < 15) continue
    const lon = parseFloat(f[9])
    const lat = parseFloat(f[10])
    if (!Number.isFinite(lat)) continue // başlık satırı
    rows++
    const i = cell(lat, lon)
    if (i < 0) continue
    used++
    count[i]++
    tavgSum[i] += parseFloat(f[12])
    tmaxSum[i] += parseFloat(f[13])
    const d = parseFloat(f[14])
    if (d > -900) {
      iceN[i]++
      depthSum[i] += Math.max(0, d)
    }
  }
  if (Date.now() - lastLog > 5000) {
    lastLog = Date.now()
    console.log(`${(bytes / 1e6).toFixed(0)} MB, ${rows} satır, ${used} kullanıldı`)
  }
}

const ice = new Uint8Array(N * N).fill(255)
const tmax = new Uint8Array(N * N)
const tavg = new Uint8Array(N * N)
for (let i = 0; i < N * N; i++) {
  if (!count[i]) continue
  tmax[i] = Math.max(1, Math.min(255, Math.round(tmaxSum[i] / count[i])))
  tavg[i] = Math.max(1, Math.min(255, Math.round(tavgSum[i] / count[i])))
  // Üçgenlerin yarısından fazlasında kalıcı buz varsa hücre buzlu sayılır; derinlik onların ortalaması
  ice[i] = iceN[i] * 2 > count[i] ? Math.min(250, Math.round((depthSum[i] / iceN[i]) * 100)) : 254
}
// Boş hücreleri komşularla doldur (üçgen merkezleri ızgaraya tam oturmaz)
for (let pass = 0; pass < 2; pass++)
  for (let l = 1; l < N - 1; l++)
    for (let s = 1; s < N - 1; s++) {
      const i = l * N + s
      if (tmax[i]) continue
      for (const j of [i - 1, i + 1, i - N, i + N]) {
        if (tmax[j]) {
          tmax[i] = tmax[j]
          tavg[i] = tavg[j]
          ice[i] = ice[j]
          break
        }
      }
    }
writeFileSync(join(outDir, `moon_ice_${pole}.bin`), ice)
writeFileSync(join(outDir, `moon_tmax_${pole}.bin`), tmax)
writeFileSync(join(outDir, `moon_tavg_${pole}.bin`), tavg)
let iceCells = 0
let surf = 0
for (let i = 0; i < N * N; i++) {
  if (ice[i] <= 250) iceCells++
  if (ice[i] === 0) surf++
}
// Kuzey ve güney paralel işlenebilsin diye meta.json'u yalnızca güney yazar
if (south) meta.moonDiviner = {
  size: N,
  pixelM: im.pixelM * 2,
  source: 'LRO Diviner Polar Resource Product LRO-L-DLRE-5-PRP-V2.0 (Paige et al. 2010)',
}
if (south) writeFileSync(join(outDir, 'meta.json'), JSON.stringify(meta, null, 2))
console.log(`bitti: ${rows} satır, ${used} kullanıldı; buzlu hücre ${iceCells} (yüzeyde ${surf}), alan ${((iceCells * (im.pixelM * 2) ** 2) / 1e6).toFixed(0)} km²`)
