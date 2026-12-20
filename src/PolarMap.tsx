import { useEffect, useRef } from 'react'
import { polarPixel, polarToLatLon, type NasaData } from './data'
import { colorScale } from './textures'
import type { Viewshed } from './horizon'
import { tt } from './i18n'

export interface MapMarker {
  lat: number
  lon: number
  color: string
  label?: string
}

interface Props {
  data: NasaData
  center: { lat: number; lon: number }
  markers: MapMarker[]
  line?: { a: { lat: number; lon: number }; b: { lat: number; lon: number }; color: string } | null
  /** Pencere boyutu, 240 m'lik kaynak piksel olarak */
  winPx?: number
  onPick: (lat: number, lon: number) => void
  caption?: string
  /** Vericiden görünür alan katmanı (yeşil) */
  overlay?: Viewshed | null
  /** Çoklu çizgiler (ör. gezgin rotası: kapsanan parçalar yeşil, kapsanmayanlar kırmızı) */
  paths?: { pts: { lat: number; lon: number }[]; color: string; width?: number; dash?: boolean }[]
  /** Arka plan: LRO aydınlanma ya da Diviner su buzu derinliği */
  layer?: 'illum' | 'ice'
}

/** Buz derinliği rengi: yüzeyde kararlı (soğuk tuzak) parlak camgöbeği, derinde kararlı olanlar derinleştikçe koyu mavi */
export function iceColor(cm: number): [number, number, number] {
  if (cm === 0) return [150, 245, 255]
  const t = Math.min(1, Math.sqrt(cm / 100))
  return [Math.round(70 - 50 * t), Math.round(130 - 95 * t), Math.round(225 - 105 * t)]
}

const SIZE = 300

/** LRO kutup aydınlanma haritasından kesit. Tıklayınca o noktanın enlem/boylamını verir. */
export function PolarMap({ data, center, markers, line, winPx = 500, onPick, caption, overlay, paths, layer = 'illum' }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const N = data.meta.moonIllum.size
  const WIN = Math.max(60, Math.min(N, Math.round(winPx)))
  const p = polarPixel(data, center.lat, center.lon)
  const l0 = p ? Math.max(0, Math.min(N - WIN, Math.round(p.line - WIN / 2))) : 0
  const s0 = p ? Math.max(0, Math.min(N - WIN, Math.round(p.samp - WIN / 2))) : 0

  const toCanvas = (lat: number, lon: number) => {
    const q = polarPixel(data, lat, lon)
    if (!q || !p || q.pole !== p.pole) return null
    return { x: ((q.samp - s0) / WIN) * SIZE, y: ((q.line - l0) / WIN) * SIZE }
  }

  const ice = layer === 'ice' && data.diviner && p ? data.diviner.ice[p.pole] : null
  const iceN = data.meta.moonDiviner?.size ?? 0
  const key = JSON.stringify([layer, center, markers, line, WIN, overlay ? [overlay.l0, overlay.s0, overlay.size, overlay.visibleKm2] : null, paths])
  useEffect(() => {
    const c = ref.current
    if (!c || !p) return
    const ctx = c.getContext('2d')!
    const img = ctx.createImageData(SIZE, SIZE)
    const grid = data.illum[p.pole]
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const l = l0 + Math.floor((y / SIZE) * WIN)
        const s = s0 + Math.floor((x / SIZE) * WIN)
        const v = grid[l * N + s] / 250
        let [r, g, b] = v === 0 ? [8, 10, 30] : colorScale(v)
        if (ice) {
          // Buz katmanı: aydınlanma gri tonda soluk, buzun kararlı olduğu hücreler maviyle
          const iv = ice[(l >> 1) * iceN + (s >> 1)]
          if (iv <= 250) [r, g, b] = iceColor(iv)
          else {
            const gray = 25 + v * 70
            ;[r, g, b] = [gray, gray * 0.95, gray * 0.85]
          }
        }
        if (overlay) {
          const ol = l - overlay.l0
          const os = s - overlay.s0
          if (ol >= 0 && os >= 0 && ol < overlay.size && os < overlay.size && overlay.mask[ol * overlay.size + os]) {
            r = Math.round(r * 0.35 + 61 * 0.65)
            g = Math.round(g * 0.35 + 220 * 0.65)
            b = Math.round(b * 0.35 + 132 * 0.65)
          }
        }
        const i = (y * SIZE + x) * 4
        img.data[i] = r
        img.data[i + 1] = g
        img.data[i + 2] = b
        img.data[i + 3] = 255
      }
    }
    ctx.putImageData(img, 0, 0)

    if (overlay) {
      const c = toCanvas(center.lat, center.lon)
      if (c) {
        const rPx = ((overlay.rangeKm * 1000) / data.meta.moonIllum.pixelM / WIN) * SIZE
        ctx.strokeStyle = '#3ddc84'
        ctx.setLineDash([5, 4])
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.arc(c.x, c.y, rPx, 0, Math.PI * 2)
        ctx.stroke()
        ctx.setLineDash([])
      }
    }
    if (line) {
      const a = toCanvas(line.a.lat, line.a.lon)
      const b = toCanvas(line.b.lat, line.b.lon)
      if (a && b) {
        ctx.strokeStyle = line.color
        ctx.lineWidth = 3
        ctx.setLineDash([])
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()
      }
    }
    for (const path of paths ?? []) {
      ctx.strokeStyle = path.color
      ctx.lineWidth = path.width ?? 3
      ctx.setLineDash(path.dash ? [4, 3] : [])
      ctx.beginPath()
      let started = false
      for (const p of path.pts) {
        const q = toCanvas(p.lat, p.lon)
        if (!q) continue
        if (started) ctx.lineTo(q.x, q.y)
        else ctx.moveTo(q.x, q.y)
        started = true
      }
      ctx.stroke()
      ctx.setLineDash([])
    }
    // Etiketler çakışmasın: sağ üst, sağ alt, sol üst, sol alt sırayla denenir
    const placed: { x: number; y: number; w: number; h: number }[] = []
    for (const m of markers) {
      const q = toCanvas(m.lat, m.lon)
      if (!q) continue
      ctx.strokeStyle = m.color
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(q.x, q.y, 7, 0, Math.PI * 2)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        ctx.moveTo(q.x + dx * 9, q.y + dy * 9)
        ctx.lineTo(q.x + dx * 14, q.y + dy * 14)
      }
      ctx.stroke()
      if (m.label) {
        ctx.font = 'bold 12px system-ui, sans-serif'
        const w = ctx.measureText(m.label).width
        const spots = [
          [q.x + 10, q.y - 10],
          [q.x + 10, q.y + 22],
          [q.x - 10 - w, q.y - 10],
          [q.x - 10 - w, q.y + 22],
        ]
        const hit = (x: number, y: number) => placed.some((r) => x < r.x + r.w && x + w > r.x && y - 12 < r.y && y > r.y - r.h)
        const [lx, ly] = spots.find(([x, y]) => !hit(x, y)) ?? spots[0]
        placed.push({ x: lx, y: ly, w, h: 12 })
        ctx.fillStyle = '#000a'
        ctx.fillText(m.label, lx + 1, ly + 1)
        ctx.fillStyle = m.color
        ctx.fillText(m.label, lx, ly)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, key, l0, s0])

  if (!p) return null
  const km = (WIN * data.meta.moonIllum.pixelM) / 1000
  return (
    <div className="polar-map">
      <canvas
        ref={ref}
        width={SIZE}
        height={SIZE}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          const x = ((e.clientX - rect.left) / rect.width) * WIN + s0
          const y = ((e.clientY - rect.top) / rect.height) * WIN + l0
          const ll = polarToLatLon(data, p.pole, y, x)
          onPick(ll.lat, ll.lon)
        }}
      />
      <div className="cap">
        {p.pole === 's' ? tt('Güney kutbu', 'South pole') : tt('Kuzey kutbu', 'North pole')}, {tt('yaklaşık', 'about')} {Math.round(km)} × {Math.round(km)} km ·{' '}
        {ice
          ? tt('Camgöbeği = buz yüzeyde kararlı (soğuk tuzak), mavi = toprağın altında kararlı (koyu = ~1 m derinde), gri = buz yok · LRO Diviner', 'cyan = ice stable at the surface (cold trap), blue = stable below ground (dark = ~1 m deep), grey = no ice · LRO Diviner')
          : tt('Sarı = sürekli güneş, lacivert = kalıcı gölge', 'yellow = constant sun, navy = permanent shadow')}
        {caption ? ` · ${caption}` : ''}
      </div>
    </div>
  )
}
