import { BODIES, type BodyId } from './bodies'
import { fmt, fmtHours, fmtLatLon, fmtMass, fmtMoney, pct, tt } from './i18n'
import { PANEL_LABELS, type PanelType } from './solar'

/** Karşılaştırma tablosundaki bir satır: analiz panelinden o anki ayarlarla alınan özet */
export interface CompareRow {
  id: string
  body: BodyId
  name: string
  lat: number
  lon: number
  panel: PanelType
  heightM: number
  loadKW: number
  sunFraction: number
  longestDarkH: number
  meanElectric: number
  dailyKWh: number
  panelAreaM2: number
  storageKWh: number
  solarMassKg: number
  fissionMassKg: number
  costPerKg: number
}

export interface Metric {
  label: string
  value: (r: CompareRow) => number
  format: (v: number) => string
  /** Hangi yön daha iyi; yoksa vurgulanmaz */
  better?: 'high' | 'low'
  /** CSV sütun adı (dil bağımsız) */
  csv: string
}

export const METRICS: Metric[] = [
  { csv: 'sun_fraction', label: tt('Güneş alan süre', 'Time in sunlight'), value: (r) => r.sunFraction, format: (v) => pct(v), better: 'high' },
  { csv: 'longest_dark_h', label: tt('En uzun karanlık', 'Longest darkness'), value: (r) => r.longestDarkH, format: fmtHours, better: 'low' },
  { csv: 'mean_electric_w_m2', label: tt('Ortalama elektrik (W/m²)', 'Mean electric (W/m²)'), value: (r) => r.meanElectric, format: (v) => fmt(v), better: 'high' },
  { csv: 'kwh_m2_day', label: tt('kWh/m²/gün (panele düşen)', 'kWh/m²/day (on panel)'), value: (r) => r.dailyKWh, format: (v) => fmt(v, 1), better: 'high' },
  { csv: 'load_kw', label: tt('Sürekli yük', 'Continuous load'), value: (r) => r.loadKW, format: (v) => `${fmt(v)} kW` },
  { csv: 'panel_area_m2', label: tt('Panel alanı', 'Panel area'), value: (r) => r.panelAreaM2, format: (v) => `${fmt(v)} m²`, better: 'low' },
  { csv: 'storage_kwh', label: tt('Gece depolaması', 'Night storage'), value: (r) => r.storageKWh, format: (v) => `${fmt(v)} kWh`, better: 'low' },
  { csv: 'solar_mass_kg', label: tt('Güneş sistemi kütlesi', 'Solar system mass'), value: (r) => r.solarMassKg, format: fmtMass, better: 'low' },
  { csv: 'fission_mass_kg', label: tt('Fisyon alternatifi', 'Fission alternative'), value: (r) => r.fissionMassKg, format: fmtMass },
  { csv: 'delivery_cost_usd', label: tt('Güneş sistemini taşıma', 'Delivering the solar system'), value: (r) => r.solarMassKg * r.costPerKg, format: fmtMoney, better: 'low' },
]

/** Her metrik için en iyi satırın sırası (yoksa -1) */
export function bestIndex(rows: CompareRow[], m: Metric): number {
  if (!m.better || rows.length < 2) return -1
  let best = -1
  let bv = 0
  rows.forEach((r, i) => {
    const v = m.value(r)
    if (!Number.isFinite(v)) return
    if (best < 0 || (m.better === 'high' ? v > bv : v < bv)) {
      best = i
      bv = v
    }
  })
  return best
}

export function rowTitle(r: CompareRow): string {
  return `${BODIES[r.body].name} · ${r.name || fmtLatLon(r.lat, r.lon)}`
}

export function rowSubtitle(r: CompareRow): string {
  const parts = [PANEL_LABELS[r.panel]]
  if (r.name) parts.unshift(fmtLatLon(r.lat, r.lon))
  if (r.body === 'moon' && r.heightM > 0) parts.push(`${fmt(r.heightM)} m`)
  return parts.join(' · ')
}

/** Dil bağımsız, makinece okunur CSV (nokta ondalık ayırıcı) */
export function toCsv(rows: CompareRow[]): string {
  const head = ['body', 'name', 'lat', 'lon', 'panel', 'height_m', ...METRICS.map((m) => m.csv), 'cost_per_kg_usd']
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  const num = (v: number) => (Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : '')
  const lines = rows.map((r) =>
    [r.body, esc(r.name), num(r.lat), num(r.lon), r.panel, num(r.heightM), ...METRICS.map((m) => num(m.value(r))), num(r.costPerKg)].join(','),
  )
  return [head.join(','), ...lines].join('\n') + '\n'
}

export function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Karşılaştırma tablosunu paylaşılabilir bir PNG olarak çizer */
export function drawCompareImage(rows: CompareRow[]): HTMLCanvasElement {
  const colW = 230
  const labelW = 250
  const rowH = 38
  const headH = 92
  const pad = 32
  const W = pad * 2 + labelW + colW * rows.length
  const H = pad * 2 + 60 + headH + rowH * METRICS.length + 40
  const scale = 2
  const c = document.createElement('canvas')
  c.width = W * scale
  c.height = H * scale
  const g = c.getContext('2d')!
  g.scale(scale, scale)
  g.fillStyle = '#0b0e1a'
  g.fillRect(0, 0, W, H)
  const font = (w: number, s: number) => `${w} ${s}px "Segoe UI", system-ui, sans-serif`
  g.fillStyle = '#ffd36b'
  g.font = font(700, 22)
  g.fillText(`☀ ${tt('Ay & Mars Enerji Atlası · Karşılaştırma', 'Moon & Mars Energy Atlas · Comparison')}`, pad, pad + 24)

  const top = pad + 60
  rows.forEach((r, i) => {
    const x = pad + labelW + i * colW
    g.fillStyle = '#151a2c'
    g.fillRect(x + 4, top, colW - 8, headH - 8)
    g.fillStyle = '#ffffff'
    g.font = font(700, 15)
    wrap(g, rowTitle(r), x + 14, top + 24, colW - 28, 18, 2)
    g.fillStyle = '#8c93a8'
    g.font = font(400, 11)
    wrap(g, rowSubtitle(r), x + 14, top + 62, colW - 28, 13, 2)
  })
  METRICS.forEach((m, k) => {
    const y = top + headH + k * rowH
    if (k % 2 === 0) {
      g.fillStyle = '#10142a'
      g.fillRect(pad, y, W - pad * 2, rowH)
    }
    g.fillStyle = '#c9cfe0'
    g.font = font(500, 14)
    g.fillText(m.label, pad + 10, y + 24)
    const b = bestIndex(rows, m)
    rows.forEach((r, i) => {
      const x = pad + labelW + i * colW
      g.fillStyle = i === b ? '#7ff0b0' : '#e6e9f2'
      g.font = font(i === b ? 700 : 400, 15)
      g.fillText(`${m.format(m.value(r))}${i === b ? ' ★' : ''}`, x + 14, y + 24)
    })
  })
  g.fillStyle = '#6f7d99'
  g.font = font(400, 12)
  g.fillText(tt('★ = en iyi değer · Veri: NASA LRO LOLA, MGS MOLA · emirhansaral1903.github.io/enerji-sistemleri', '★ = best value · Data: NASA LRO LOLA, MGS MOLA · emirhansaral1903.github.io/enerji-sistemleri'), pad, H - pad + 6)
  return c
}

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lineH: number, maxLines: number) {
  const words = text.split(' ')
  let line = ''
  let n = 0
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i]
    if (g.measureText(test).width > maxW && line) {
      if (n === maxLines - 1) {
        g.fillText(line + '…', x, y + n * lineH)
        return
      }
      g.fillText(line, x, y + n * lineH)
      n++
      line = words[i]
    } else line = test
  }
  g.fillText(line, x, y + n * lineH)
}
