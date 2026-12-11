import { useEffect, useRef } from 'react'
import type { NasaData } from './data'
import { tt } from './i18n'
import type { MapMarker } from './PolarMap'

interface Props {
  data: NasaData
  /** Pencere sınırları (derece); verilmezse center çevresinde spanDeg genişlikte */
  bounds?: { lat0: number; lat1: number; lon0: number; lon1: number }
  center?: { lat: number; lon: number }
  spanDeg?: number
  layer: '0_1' | '1_5'
  markers: MapMarker[]
  line?: { a: { lat: number; lon: number }; b: { lat: number; lon: number }; color: string } | null
  onPick?: (lat: number, lon: number) => void
  caption?: string
  width?: number
}

/**
 * SWIM buz tutarlılığı rengi: mavi tonlar buzla tutarlı (+1'e doğru parlak camgöbeği), kahve-kırmızı tutarsız,
 * gri belirsiz, siyah veri yok.
 */
export function swimColor(v: number): [number, number, number] {
  if (v === -128) return [8, 10, 16]
  const c = v / 100
  if (c >= 0) {
    const t = Math.min(1, c / 0.7)
    return [Math.round(70 - 20 * t), Math.round(78 + 150 * t), Math.round(92 + 163 * t)]
  }
  const t = Math.min(1, -c / 0.7)
  return [Math.round(70 + 120 * t), Math.round(78 - 10 * t), Math.round(92 - 50 * t)]
}

/** Mars SWIM buz haritasından eşdikdörtgen kesit; tıklayınca enlem/boylam verir */
export function MarsIceMap({ data, bounds, center, spanDeg = 16, layer, markers, line, onPick, caption, width = 300 }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const m = data.meta.marsIce!
  const b =
    bounds ??
    (() => {
      const c = center!
      const halfLat = spanDeg / 2
      const lat0 = Math.max(-m.latTop, Math.min(m.latTop - spanDeg, c.lat - halfLat))
      const halfLon = halfLat / Math.max(0.3, Math.cos(c.lat * (Math.PI / 180)))
      return { lat0, lat1: lat0 + spanDeg, lon0: c.lon - halfLon, lon1: c.lon + halfLon }
    })()
  const aspect = (b.lat1 - b.lat0) / (b.lon1 - b.lon0) / (bounds ? 1 : Math.max(0.3, Math.cos(((b.lat0 + b.lat1) / 2) * (Math.PI / 180))))
  const W = width
  const H = Math.max(60, Math.round(W * aspect))

  useEffect(() => {
    const cv = ref.current
    if (!cv || !data.marsIce) return
    const ctx = cv.getContext('2d')!
    const img = ctx.createImageData(W, H)
    const grid = layer === '0_1' ? data.marsIce.c01 : data.marsIce.c15
    for (let y = 0; y < H; y++) {
      const lat = b.lat1 - ((y + 0.5) / H) * (b.lat1 - b.lat0)
      const r = Math.floor((m.latTop - lat) / m.degPerPx)
      for (let x = 0; x < W; x++) {
        const lon = b.lon0 + ((x + 0.5) / W) * (b.lon1 - b.lon0)
        let c = Math.floor((lon + 180) / m.degPerPx) % m.width
        if (c < 0) c += m.width
        const v = r >= 0 && r < m.height ? grid[r * m.width + c] : -128
        const [R, G, B] = swimColor(v)
        const o = (y * W + x) * 4
        img.data[o] = R
        img.data[o + 1] = G
        img.data[o + 2] = B
        img.data[o + 3] = 255
      }
    }
    ctx.putImageData(img, 0, 0)
    const toXY = (p: { lat: number; lon: number }) => {
      let lon = p.lon
      while (lon < b.lon0 - 180) lon += 360
      while (lon > b.lon1 + 180) lon -= 360
      return [((lon - b.lon0) / (b.lon1 - b.lon0)) * W, ((b.lat1 - p.lat) / (b.lat1 - b.lat0)) * H]
    }
    if (line) {
      const [x0, y0] = toXY(line.a)
      const [x1, y1] = toXY(line.b)
      ctx.strokeStyle = line.color
      ctx.lineWidth = 2
      ctx.setLineDash([4, 3])
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      ctx.lineTo(x1, y1)
      ctx.stroke()
      ctx.setLineDash([])
    }
    ctx.font = 'bold 11px system-ui, sans-serif'
    for (const mk of markers) {
      const [x, y] = toXY(mk)
      ctx.fillStyle = mk.color
      ctx.strokeStyle = '#000'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(x, y, mk.label ? 7 : 5, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      if (mk.label) {
        ctx.fillStyle = '#000'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(mk.label, x, y + 0.5)
      }
    }
  }, [data, b.lat0, b.lat1, b.lon0, b.lon1, W, H, layer, markers, line, m])

  const km = ((b.lat1 - b.lat0) * Math.PI * 3389.5) / 180
  return (
    <div className="polar-map">
      <canvas
        ref={ref}
        width={W}
        height={H}
        style={onPick ? undefined : { cursor: 'default' }}
        onClick={(e) => {
          if (!onPick) return
          const rect = e.currentTarget.getBoundingClientRect()
          const lon = b.lon0 + ((e.clientX - rect.left) / rect.width) * (b.lon1 - b.lon0)
          const lat = b.lat1 - ((e.clientY - rect.top) / rect.height) * (b.lat1 - b.lat0)
          onPick(lat, ((((lon + 180) % 360) + 360) % 360) - 180)
        }}
      />
      <div className="cap">
        {!bounds && `${tt('yaklaşık', 'about')} ${Math.round(km)} km ${tt('yükseklik', 'tall')} · `}
        {layer === '0_1' ? tt('0–1 m derinlik', '0–1 m depth') : tt('1–5 m derinlik', '1–5 m depth')} ·{' '}
        {tt('Camgöbeği = buzla tutarlı, gri = belirsiz, kahve = buzla tutarsız · NASA SWIM 2.0', 'cyan = consistent with ice, grey = uncertain, brown = inconsistent · NASA SWIM 2.0')}
        {caption ? ` · ${caption}` : ''}
      </div>
    </div>
  )
}
