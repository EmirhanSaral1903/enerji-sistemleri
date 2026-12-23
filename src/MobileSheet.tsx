import { useEffect, useRef } from 'react'
import { tt } from './i18n'

/** Telefonda alt panelin üç durağı: yalnızca başlık, yarım, tam */
export type SheetStop = 'peek' | 'half' | 'full'
const STOPS: SheetStop[] = ['peek', 'half', 'full']

const stopPx = (s: SheetStop) => {
  const h = window.innerHeight
  return s === 'peek' ? 112 : s === 'half' ? Math.round(h * 0.52) : h - 104
}

/**
 * Panelin üst kenarındaki tutamaç: sürüklenince --sheet-h değişir, bırakılınca en yakın durağa oturur.
 * Dokunma panel büyütür / küçültür. Yalnızca dar ekranda görünür (index.css).
 */
export function SheetHandle({ stop, onStop }: { stop: SheetStop; onStop: (s: SheetStop) => void }) {
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null)
  const suppressClick = useRef(false)
  const root = document.documentElement
  const apply = (px: number) => root.style.setProperty('--sheet-h', `${px}px`)

  useEffect(() => {
    const fit = () => apply(stopPx(stop))
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stop])

  const current = () => parseFloat(root.style.getPropertyValue('--sheet-h')) || stopPx(stop)
  const end = () => {
    const d = drag.current
    drag.current = null
    root.classList.remove('sheet-drag')
    if (!d?.moved) return
    suppressClick.current = true
    setTimeout(() => (suppressClick.current = false), 50)
    const h = current()
    const next = STOPS.reduce((a, b) => (Math.abs(stopPx(b) - h) < Math.abs(stopPx(a) - h) ? b : a))
    apply(stopPx(next))
    onStop(next)
  }
  const step = (n: number) => onStop(STOPS[Math.max(0, Math.min(2, STOPS.indexOf(stop) + n))])

  return (
    <button
      type="button"
      className="sheet-handle"
      aria-label={stop === 'peek' ? tt('Paneli aç', 'Expand panel') : tt('Paneli küçült', 'Collapse panel')}
      aria-expanded={stop !== 'peek'}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { y: e.clientY, h: current(), moved: false }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        const dy = d.y - e.clientY
        if (!d.moved && Math.abs(dy) < 6) return
        d.moved = true
        root.classList.add('sheet-drag')
        apply(Math.max(stopPx('peek'), Math.min(stopPx('full'), d.h + dy)))
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onClick={() => {
        if (!suppressClick.current) onStop(stop === 'peek' ? 'half' : 'peek')
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp') step(1)
        else if (e.key === 'ArrowDown') step(-1)
        else return
        e.preventDefault()
      }}
    />
  )
}
