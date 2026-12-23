// README görselleri: yayın derlemesini gerçek tarayıcıda açıp ekran görüntüleri ve kısa bir tanıtım GIF'i üretir.
// Kullanım: npm run build && node scripts/capture-demo.mjs
// Çıktı: docs/img/*.png ve docs/demo.gif (İngilizce arayüz)
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import gifenc from 'gifenc'
import { PNG } from 'pngjs'

const { GIFEncoder, quantize, applyPalette } = gifenc
const PORT = 4181
const BASE = `http://localhost:${PORT}/enerji-sistemleri/`
const OUT = join(process.cwd(), 'docs')
mkdirSync(join(OUT, 'img'), { recursive: true })

const server = spawn(`npx vite preview --port ${PORT} --strictPort`, { shell: true, stdio: 'ignore' })
// Windows'ta kabuğu öldürmek vite'ı durdurmaz; süreç ağacını kapat. Betik hata verirse de sunucu açık kalmaz.
let stopped = false
function stopServer() {
  if (stopped) return
  stopped = true
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'])
  else server.kill()
}
process.on('exit', stopServer)
for (let i = 0; i < 60; i++) {
  try {
    if ((await fetch(BASE)).ok) break
  } catch {}
  await new Promise((r) => setTimeout(r, 500))
}

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1200, height: 760 }, locale: 'en-US' })
// Tanıtım turu önerisini kapat
await page.addInitScript(() => localStorage.setItem('tourSeen', '1'))
const T = 120_000
const frames = []

async function open(q) {
  await page.goto(BASE + q)
  await page.locator('canvas').first().waitFor({ timeout: T })
  const no = page.getByRole('button', { name: /No thanks/ })
  if (await no.isVisible().catch(() => false)) await no.click()
}
async function idle() {
  await page.waitForFunction(() => !document.documentElement.dataset.busy, null, { timeout: T })
  await page.waitForTimeout(1500) // sahnenin oturması
}
/** Kamerayı biraz uzaklaştır (yakın kamerada yüzey dokusu bulanık kalıyor) */
async function zoomOut(ticks = 2) {
  await page.mouse.move(380, 420)
  for (let i = 0; i < ticks; i++) {
    await page.mouse.wheel(0, 250)
    await page.waitForTimeout(150)
  }
  await page.waitForTimeout(1500)
}
async function panelTo(heading, extra = 0) {
  const h = page.locator('aside.panel h3', { hasText: heading }).first()
  await h.evaluate((el, dy) => {
    const panel = el.closest('aside')
    panel.scrollTop += el.getBoundingClientRect().top - panel.getBoundingClientRect().top - 12 + dy
  }, extra)
  await page.waitForTimeout(500)
}
async function shot(name, hold = 2200) {
  const buf = await page.screenshot()
  writeFileSync(join(OUT, 'img', `${name}.png`), buf)
  frames.push({ buf, hold })
  console.log('✓', name)
}

await open('?lang=en')
await page.waitForTimeout(2500)
await shot('01-planets', 1800)

await open('?lang=en&b=moon&p=-89.47,-138.04&h=10&panel=dikey')
await page.getByRole('heading', { name: /Water production station/ }).waitFor({ timeout: T })
await idle()
await zoomOut()
await panelTo(/Polar illumination map/)
await shot('02-site-analysis')

await page.locator('.valid > .link').click()
await page.locator('.valid-here').first().waitFor({ timeout: T })
await page.locator('.valid').scrollIntoViewIfNeeded()
await page.waitForTimeout(500)
await shot('03-validation', 2800)

await page.getByRole('button', { name: /Mission report/ }).click()
await page.locator('.report-page img').waitFor({ timeout: T })
await page.waitForTimeout(800)
await shot('04-mission-report', 2800)

await open('?lang=en&b=moon&mode=beam&tx=-89.4700,-138.0400&rx=-89.5276,-148.7070&tech=lazer&tower=50')
await page.locator('aside.panel .los.ok').first().waitFor({ timeout: T })
await idle()
await zoomOut()
await panelTo(/Coverage map/, 150)
await shot('05-power-beaming')

await open('?lang=en&b=mars&mode=landing')
await page.getByRole('heading', { name: /human landing/i }).waitFor({ timeout: T })
await page.locator('.toolbar button', { hasText: '❄' }).click()
await idle()
await shot('06-mars-landing-ice', 2800)

await browser.close()
stopServer()

// GIF: genişliği 800 piksele indir, her kare kendi 256 renklik paletiyle
const W = 800
const enc = GIFEncoder()
for (const f of frames) {
  const png = PNG.sync.read(f.buf)
  const H = Math.round((png.height * W) / png.width)
  const rgba = new Uint8Array(W * H * 4)
  const sx = png.width / W
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      // 1,5×1,5 kutu ortalaması (basit küçültme)
      let r = 0, g = 0, b = 0, n = 0
      for (let dy = 0; dy < 2; dy++)
        for (let dx = 0; dx < 2; dx++) {
          const px = Math.min(png.width - 1, Math.floor(x * sx + dx * sx * 0.5))
          const py = Math.min(png.height - 1, Math.floor(y * sx + dy * sx * 0.5))
          const i = (py * png.width + px) * 4
          r += png.data[i]; g += png.data[i + 1]; b += png.data[i + 2]; n++
        }
      const o = (y * W + x) * 4
      rgba[o] = r / n; rgba[o + 1] = g / n; rgba[o + 2] = b / n; rgba[o + 3] = 255
    }
  const palette = quantize(rgba, 256)
  enc.writeFrame(applyPalette(rgba, palette), W, H, { palette, delay: f.hold })
}
enc.finish()
writeFileSync(join(OUT, 'demo.gif'), enc.bytes())
console.log('✓ demo.gif', (enc.bytes().length / 1e6).toFixed(1), 'MB')
process.exit(0)
