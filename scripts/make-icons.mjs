// public/icon.svg ile aynı basit şekillerden PWA için PNG simgeleri üretir (bağımlılıksız, 4×4 örnekleme).
// Kullanım: node scripts/make-icons.mjs
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
// 512 birimlik tuval üzerinde şekiller (icon.svg ile aynı sırada)
const shapes = [
  { t: 'rrect', r: 96, c: hex('#05060b'), a: 1 },
  { t: 'circle', x: 256, y: 256, r: 150, c: hex('#ffcc4d'), a: 0.18 },
  { t: 'circle', x: 232, y: 276, r: 118, c: hex('#c9ccd6'), a: 1 },
  { t: 'circle', x: 190, y: 240, r: 22, c: hex('#a7abb8'), a: 1 },
  { t: 'circle', x: 262, y: 318, r: 30, c: hex('#a7abb8'), a: 1 },
  { t: 'circle', x: 276, y: 226, r: 14, c: hex('#a7abb8'), a: 1 },
  { t: 'circle', x: 352, y: 150, r: 56, c: hex('#c1440e'), a: 1 },
  { t: 'circle', x: 338, y: 138, r: 12, c: hex('#8f3009'), a: 1 },
  { t: 'seg', x1: 120, y1: 120, x2: 180, y2: 170, w: 5, c: hex('#ffcc4d'), a: 1 },
  { t: 'circle', x: 108, y: 108, r: 26, c: hex('#ffcc4d'), a: 1 },
]
function inside(s, x, y) {
  if (s.t === 'circle') return (x - s.x) ** 2 + (y - s.y) ** 2 <= s.r * s.r
  if (s.t === 'rrect') {
    const r = s.r
    const cx = Math.min(Math.max(x, r), 512 - r)
    const cy = Math.min(Math.max(y, r), 512 - r)
    return x >= 0 && y >= 0 && x <= 512 && y <= 512 && (x - cx) ** 2 + (y - cy) ** 2 <= r * r
  }
  const dx = s.x2 - s.x1
  const dy = s.y2 - s.y1
  const t = Math.max(0, Math.min(1, ((x - s.x1) * dx + (y - s.y1) * dy) / (dx * dx + dy * dy)))
  return (x - s.x1 - t * dx) ** 2 + (y - s.y1 - t * dy) ** 2 <= s.w * s.w
}
function render(n) {
  const px = Buffer.alloc(n * (n * 4 + 1))
  const ss = 4
  for (let y = 0; y < n; y++) {
    px[y * (n * 4 + 1)] = 0
    for (let x = 0; x < n; x++) {
      let R = 0, G = 0, B = 0, A = 0
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) {
          const X = ((x + (sx + 0.5) / ss) / n) * 512
          const Y = ((y + (sy + 0.5) / ss) / n) * 512
          let r = 0, g = 0, b = 0, a = 0
          for (const s of shapes) {
            if (!inside(s, X, Y)) continue
            const k = s.a
            r = r * (1 - k) + s.c[0] * k
            g = g * (1 - k) + s.c[1] * k
            b = b * (1 - k) + s.c[2] * k
            a = a * (1 - k) + k
          }
          R += r; G += g; B += b; A += a
        }
      const q = ss * ss
      const o = y * (n * 4 + 1) + 1 + x * 4
      const al = A / q
      px[o] = al ? Math.round(R / q / al) : 0
      px[o + 1] = al ? Math.round(G / q / al) : 0
      px[o + 2] = al ? Math.round(B / q / al) : 0
      px[o + 3] = Math.round(al * 255)
    }
  }
  return png(n, px)
}
const CRC = new Int32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})
const crc = (b) => {
  let c = -1
  for (const v of b) c = CRC[(c ^ v) & 255] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const c = Buffer.alloc(4)
  c.writeUInt32BE(crc(td))
  return Buffer.concat([len, td, c])
}
function png(n, raw) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(n, 0)
  ihdr.writeUInt32BE(n, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}
for (const n of [192, 512]) writeFileSync(`public/icon-${n}.png`, render(n))
console.log('simgeler yazıldı')
