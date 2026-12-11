import { useMemo, useState } from 'react'
import { fmt, getLang } from './i18n'

/*
 * Zaman serisi grafiği: üstte 0..1 aralığında bir çizgi (batarya doluluğu), altta bir alan (güç). Uzun seriler
 * piksel sütunlarına indirgenir (çizgi için sütunun en küçüğü, alan için ortalaması). Fareyle üzerine gelince o anın
 * değerleri yazılır; tıklanınca o zaman bildirilir (ör. güneş zamanına atlamak için).
 */

export interface TimeChartProps {
  startMs: number
  stepH: number
  /** Çizgi serisi: varsayılan 0..1 (yüzde); lineRange verilirse o aralıkta gerçek değerler */
  line: Float32Array
  lineRange?: [number, number]
  /** Çizgi değerini yazıya çevirir (eksen ve hover) */
  lineFmt?: (v: number) => string
  /** Uzun serilerde sütunun en küçük–en büyük aralığını bant olarak çiz */
  lineBand?: boolean
  lineColor?: string
  lineLabel: string
  /** Alan serisi ve ölçeği */
  area: Float32Array
  areaColor?: string
  areaLabel: string
  areaUnit: string
  /** Alan için yatay referans çizgisi (ör. yük) */
  areaRef?: number
  /** Kırmızıyla işaretlenecek adımlar (ör. yük karşılanamadı) */
  flags?: Uint8Array
  flagLabel?: string
  onPickTime?: (ms: number) => void
  /** Hover satırına eklenecek ek bilgi */
  extra?: (i: number) => string
}

const W = 340
const H = 170
const PAD = { l: 30, r: 6, t: 8, b: 20 }
const SPLIT = 0.55 // üst bölümün yüksekliği

export function TimeChart(p: TimeChartProps) {
  const [hover, setHover] = useState<number | null>(null)
  const n = p.line.length
  const cols = W - PAD.l - PAD.r
  const topH = (H - PAD.t - PAD.b) * SPLIT
  const botTop = PAD.t + topH + 8
  const botH = H - PAD.b - botTop

  const geo = useMemo(() => {
    let aMax = p.areaRef ?? 0
    for (let i = 0; i < n; i++) if (p.area[i] > aMax) aMax = p.area[i]
    aMax = aMax > 0 ? aMax * 1.08 : 1
    const [l0, l1] = p.lineRange ?? [0, 1]
    const ly = (v: number) => PAD.t + (1 - (v - l0) / (l1 - l0)) * topH
    let linePath = ''
    let bandTop = ''
    let bandBot: string[] = []
    let areaPath = `M${PAD.l},${botTop + botH}`
    const flagRects: { x: number; w: number }[] = []
    for (let c = 0; c < cols; c++) {
      const i0 = Math.floor((c / cols) * n)
      const i1 = Math.max(i0 + 1, Math.floor(((c + 1) / cols) * n))
      let lo = Infinity
      let hi = -Infinity
      let sum = 0
      let flag = false
      for (let i = i0; i < i1 && i < n; i++) {
        if (p.line[i] < lo) lo = p.line[i]
        if (p.line[i] > hi) hi = p.line[i]
        sum += p.area[i]
        if (p.flags?.[i]) flag = true
      }
      const x = PAD.l + c + 0.5
      const y = ly(lo)
      linePath += `${c ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`
      if (p.lineBand) {
        bandTop += `${c ? 'L' : 'M'}${x.toFixed(1)},${ly(hi).toFixed(1)}`
        bandBot.push(`L${x.toFixed(1)},${y.toFixed(1)}`)
      }
      areaPath += ` L${x.toFixed(1)},${(botTop + botH - (sum / (i1 - i0) / aMax) * botH).toFixed(1)}`
      if (flag) {
        const last = flagRects[flagRects.length - 1]
        if (last && last.x + last.w >= x - 1) last.w = x + 0.5 - last.x
        else flagRects.push({ x: x - 0.5, w: 1 })
      }
    }
    areaPath += ` L${PAD.l + cols},${botTop + botH} Z`
    const bandPath = p.lineBand ? bandTop + bandBot.reverse().join('') + 'Z' : ''
    bandBot = []
    return { aMax, linePath, areaPath, flagRects, bandPath, ly }
  }, [p.line, p.area, p.flags, p.areaRef, p.lineRange, p.lineBand, n, cols, topH, botTop, botH])
  const lineFmt = p.lineFmt ?? ((v: number) => `${fmt(v * 100)}%`)
  const [l0, l1] = p.lineRange ?? [0, 1]

  const totalH = n * p.stepH
  const days = totalH / 24
  const tickEvery = days <= 10 ? 1 : days <= 40 ? 7 : days <= 120 ? 30 : days <= 400 ? 60 : 180
  const ticks: number[] = []
  for (let d = tickEvery; d < days * 0.95; d += tickEvery) ticks.push(d)
  const dateFmt = new Intl.DateTimeFormat(getLang() === 'en' ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })
  const idx = (clientX: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect()
    const x = ((clientX - r.left) / r.width) * W
    const f = (x - PAD.l) / cols
    return f < 0 || f > 1 ? null : Math.min(n - 1, Math.floor(f * n))
  }
  const hx = hover !== null ? PAD.l + ((hover + 0.5) / n) * cols : 0

  return (
    <div className="timechart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        className="profile"
        onMouseMove={(e) => setHover(idx(e.clientX, e.currentTarget))}
        onMouseLeave={() => setHover(null)}
        onClick={(e) => {
          const i = idx(e.clientX, e.currentTarget)
          if (i !== null) p.onPickTime?.(p.startMs + i * p.stepH * 3600e3)
        }}
        style={{ cursor: p.onPickTime ? 'pointer' : undefined }}
      >
        {geo.flagRects.map((r, k) => (
          <rect key={k} x={r.x} y={PAD.t} width={r.w} height={H - PAD.t - PAD.b} fill="#ff5252" opacity={0.22} />
        ))}
        {[0, 0.5, 1].map((f) => {
          const v = l0 + f * (l1 - l0)
          return (
            <g key={f}>
              <line x1={PAD.l} x2={W - PAD.r} y1={geo.ly(v)} y2={geo.ly(v)} stroke="#1d2238" />
              <text x={PAD.l - 4} y={geo.ly(v) + 3} fontSize="9" textAnchor="end" fill="#6d7490">{lineFmt(v)}</text>
            </g>
          )
        })}
        {geo.bandPath && <path d={geo.bandPath} fill={p.lineColor ?? '#3ddc84'} fillOpacity={0.25} stroke="none" />}
        <path d={geo.linePath} fill="none" stroke={p.lineColor ?? '#3ddc84'} strokeWidth={1.6} />
        <path d={geo.areaPath} fill={p.areaColor ?? '#ffcc4d'} fillOpacity={0.55} stroke="none" />
        <text x={PAD.l - 4} y={botTop + 8} fontSize="9" textAnchor="end" fill="#6d7490">{fmt(geo.aMax, geo.aMax < 10 ? 1 : 0)}</text>
        {p.areaRef !== undefined && p.areaRef > 0 && (
          <line
            x1={PAD.l}
            x2={W - PAD.r}
            y1={botTop + botH - (p.areaRef / geo.aMax) * botH}
            y2={botTop + botH - (p.areaRef / geo.aMax) * botH}
            stroke="#ff9f43"
            strokeDasharray="3 3"
          />
        )}
        {ticks.map((d) => {
          const x = PAD.l + (d / days) * cols
          return (
            <g key={d}>
              <line x1={x} x2={x} y1={H - PAD.b} y2={H - PAD.b + 3} stroke="#6d7490" />
              <text x={x} y={H - 6} fontSize="9" textAnchor="middle" fill="#6d7490">{fmt(d)}</text>
            </g>
          )
        })}
        <text x={W - PAD.r} y={H - 6} fontSize="9" textAnchor="end" fill="#6d7490">{days >= 2 ? (getLang() === 'en' ? 'd' : 'g') : 'h'}</text>
        {hover !== null && <line x1={hx} x2={hx} y1={PAD.t} y2={H - PAD.b} stroke="#fff3b0" strokeWidth={1} opacity={0.8} />}
      </svg>
      <div className="tc-legend">
        {hover !== null ? (
          <>
            <b>{dateFmt.format(new Date(p.startMs + hover * p.stepH * 3600e3))} UTC</b> · {p.lineLabel} {lineFmt(p.line[hover])} · {p.areaLabel}{' '}
            {fmt(p.area[hover], p.area[hover] < 10 ? 2 : 0)} {p.areaUnit}
            {p.flags?.[hover] ? ` · ${p.flagLabel ?? ''}` : ''}
            {p.extra ? ` · ${p.extra(hover)}` : ''}
          </>
        ) : (
          <>
            <span style={{ color: p.lineColor ?? '#3ddc84' }}>━</span> {p.lineLabel} · <span style={{ color: p.areaColor ?? '#ffcc4d' }}>■</span> {p.areaLabel} ({p.areaUnit})
            {p.areaRef !== undefined && <> · <span style={{ color: '#ff9f43' }}>┅</span> {p.areaUnit === 'kW' || p.areaUnit === 'W' ? (getLang() === 'en' ? 'load' : 'yük') : ''}</>}
            {p.flags && p.flagLabel && <> · <span style={{ color: '#ff5252' }}>■</span> {p.flagLabel}</>}
          </>
        )}
      </div>
    </div>
  )
}
