import { tt } from './i18n'

/*
 * Tek sayfalık görev raporu: A4 dikey sayfa canvas'a çizilir (150 dpi, 1240 × 1754 piksel), PNG olarak ya da
 * sayfa görüntüsünü gömen küçük bir PDF olarak indirilir. Kağıt gibi açık zemin: yazdırmaya da uygun.
 */

export interface ReportRow {
  label: string
  value: string
  /** Değerin altında küçük açıklama */
  note?: string
  /** Değeri vurgula (iyi / kötü) */
  tone?: 'good' | 'bad'
}

export interface ReportSection {
  title: string
  rows: ReportRow[]
  note?: string
}

export interface Report {
  /** Üst satır: gökcismi ve rapor türü */
  kicker: string
  title: string
  /** Koordinat, rakım */
  subtitle: string
  /** Ayarlar ve tarih */
  meta: string
  sections: ReportSection[]
  /** 12 dilimlik mevsimsel güneş (W/m²) ve dilim etiketleri */
  seasonal: number[]
  seasonalLabels: string[]
  seasonalTitle: string
  map: HTMLCanvasElement | null
  mapCaption: string
  footnotes: string[]
}

export const PAGE_W = 1240
export const PAGE_H = 1754

const C = {
  paper: '#f6f4ef',
  ink: '#16181f',
  muted: '#646a78',
  faint: '#d9d5cb',
  rust: '#b4471c',
  blue: '#1f5f8b',
  good: '#1d7a4a',
  bad: '#b02a2a',
  card: '#ffffff',
}
const HEAD = "'Barlow Condensed', 'Arial Narrow', sans-serif"
const BODY = "'Segoe UI', system-ui, sans-serif"
const MONO = "'IBM Plex Mono', ui-monospace, Consolas, monospace"

/** Rapor yazı tiplerinin yüklendiğinden emin ol (canvas, yüklenmemiş yazı tipini sessizce değiştirir) */
export async function loadReportFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return
  await Promise.all([document.fonts.load(`600 40px ${HEAD}`), document.fonts.load(`400 16px ${MONO}`)]).catch(() => {})
}

function wrapLines(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = []
  let line = ''
  for (const w of text.split(' ')) {
    const t = line ? `${line} ${w}` : w
    if (g.measureText(t).width > maxW && line) {
      out.push(line)
      line = w
    } else line = t
  }
  if (line) out.push(line)
  return out
}

const ROW_H = 40
const NOTE_H = 17

function sectionHeight(g: CanvasRenderingContext2D, s: ReportSection, w: number): number {
  let h = 54
  for (const r of s.rows) h += ROW_H + (r.note ? NOTE_H : 0)
  if (s.note) {
    g.font = `400 13px ${BODY}`
    h += 8 + wrapLines(g, s.note, w - 36).length * 17
  }
  return h + 14
}

function drawSection(g: CanvasRenderingContext2D, s: ReportSection, x: number, y: number, w: number): number {
  const h = sectionHeight(g, s, w)
  g.fillStyle = C.card
  g.fillRect(x, y, w, h)
  g.fillStyle = C.rust
  g.fillRect(x, y, 4, h)
  g.fillStyle = C.ink
  g.font = `600 25px ${HEAD}`
  g.fillText(s.title.toLocaleUpperCase(document.documentElement.lang || 'tr'), x + 20, y + 36)
  let cy = y + 54
  for (const r of s.rows) {
    g.strokeStyle = C.faint
    g.lineWidth = 1
    g.beginPath()
    g.moveTo(x + 20, cy + 0.5)
    g.lineTo(x + w - 18, cy + 0.5)
    g.stroke()
    g.fillStyle = C.muted
    g.font = `400 15px ${BODY}`
    g.textAlign = 'left'
    g.fillText(r.label, x + 20, cy + 26)
    g.fillStyle = r.tone === 'good' ? C.good : r.tone === 'bad' ? C.bad : C.ink
    g.font = `500 17px ${MONO}`
    g.textAlign = 'right'
    g.fillText(r.value, x + w - 18, cy + 26)
    g.textAlign = 'left'
    cy += ROW_H
    if (r.note) {
      g.fillStyle = C.muted
      g.font = `400 12px ${BODY}`
      g.textAlign = 'right'
      g.fillText(r.note, x + w - 18, cy + 4)
      g.textAlign = 'left'
      cy += NOTE_H
    }
  }
  if (s.note) {
    g.fillStyle = C.muted
    g.font = `400 13px ${BODY}`
    cy += 8
    for (const l of wrapLines(g, s.note, w - 36)) {
      g.fillText(l, x + 20, cy + 12)
      cy += 17
    }
  }
  return h
}

export function drawReport(r: Report): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = PAGE_W
  c.height = PAGE_H
  const g = c.getContext('2d')!
  const M = 72
  g.fillStyle = C.paper
  g.fillRect(0, 0, PAGE_W, PAGE_H)

  // Başlık
  g.fillStyle = C.rust
  g.font = `400 14px ${MONO}`
  g.fillText(r.kicker, M, M + 6)
  g.fillStyle = C.ink
  g.font = `600 62px ${HEAD}`
  const titleLines = wrapLines(g, r.title.toLocaleUpperCase(document.documentElement.lang || 'tr'), PAGE_W - 2 * M).slice(0, 2)
  titleLines.forEach((l, i) => g.fillText(l, M, M + 70 + i * 60))
  let y = M + 70 + (titleLines.length - 1) * 60
  g.fillStyle = C.blue
  g.font = `500 19px ${MONO}`
  g.fillText(r.subtitle, M, y + 38)
  g.fillStyle = C.muted
  g.font = `400 15px ${BODY}`
  g.fillText(r.meta, M, y + 66)
  y += 92
  g.fillStyle = C.ink
  g.fillRect(M, y, PAGE_W - 2 * M, 2)
  y += 26

  // İki sütun: sağ sütun haritayla, sol sütun mevsim grafiğiyle başlar; bölümler kısa sütuna eklenir
  const gap = 28
  const colW = (PAGE_W - 2 * M - gap) / 2
  const colX = [M, M + colW + gap]
  const colY = [y, y]

  // Mevsimsel güneş grafiği
  {
    const x = colX[0]
    const h = 210
    g.fillStyle = C.card
    g.fillRect(x, colY[0], colW, h)
    g.fillStyle = C.blue
    g.fillRect(x, colY[0], 4, h)
    g.fillStyle = C.ink
    g.font = `600 25px ${HEAD}`
    g.fillText(r.seasonalTitle.toLocaleUpperCase(document.documentElement.lang || 'tr'), x + 20, colY[0] + 36)
    const max = Math.max(1, ...r.seasonal)
    const bw = (colW - 40) / r.seasonal.length
    const base = colY[0] + h - 34
    const top = colY[0] + 58
    r.seasonal.forEach((v, i) => {
      const bh = ((base - top) * v) / max
      g.fillStyle = '#e0a63a'
      g.fillRect(x + 20 + i * bw + 3, base - bh, bw - 6, bh)
      g.fillStyle = C.muted
      g.font = `400 11px ${MONO}`
      g.textAlign = 'center'
      g.fillText(r.seasonalLabels[i] ?? '', x + 20 + (i + 0.5) * bw, base + 18)
      g.textAlign = 'left'
    })
    g.fillStyle = C.muted
    g.font = `400 12px ${MONO}`
    g.textAlign = 'right'
    g.fillText(`${Math.round(max)} W/m²`, x + colW - 18, colY[0] + 36)
    g.textAlign = 'left'
    colY[0] += h + 20
  }

  // Harita
  if (r.map) {
    const x = colX[1]
    const inner = colW - 40
    const mh = Math.min(inner, Math.round((inner * r.map.height) / r.map.width))
    const h = mh + 74
    g.fillStyle = C.card
    g.fillRect(x, colY[1], colW, h)
    g.fillStyle = C.blue
    g.fillRect(x, colY[1], 4, h)
    g.imageSmoothingEnabled = false
    const mw = Math.round((mh * r.map.width) / r.map.height)
    g.drawImage(r.map, x + 20 + (inner - mw) / 2, colY[1] + 20, mw, mh)
    g.imageSmoothingEnabled = true
    g.fillStyle = C.muted
    g.font = `400 12px ${BODY}`
    wrapLines(g, r.mapCaption, inner)
      .slice(0, 2)
      .forEach((l, i) => g.fillText(l, x + 20, colY[1] + mh + 42 + i * 16))
    colY[1] += h + 20
  }

  for (const s of r.sections) {
    const k = colY[0] <= colY[1] ? 0 : 1
    colY[k] += drawSection(g, s, colX[k], colY[k], colW) + 20
  }

  // Dipnotlar: tam genişlikte sığmıyorsa kısa kalan sütunun altına akar
  g.font = `400 12px ${BODY}`
  const footLines = (w: number) => r.footnotes.map((f) => wrapLines(g, f, w))
  const footH = (ls: string[][]) => 28 + ls.reduce((h, l) => h + l.length * 16 + 4, 0)
  let fx = M
  let fw = PAGE_W - 2 * M
  let lines = footLines(fw)
  let fy = Math.max(colY[0], colY[1]) + 6
  if (fy + footH(lines) > PAGE_H - 50) {
    const k = colY[0] <= colY[1] ? 0 : 1
    fx = colX[k]
    fw = colW
    lines = footLines(fw)
    fy = colY[k] + 6
  }
  g.fillStyle = C.faint
  g.fillRect(fx, fy, fw, 1)
  fy += 22
  g.fillStyle = C.muted
  for (const ls of lines) {
    for (const l of ls) {
      if (fy > PAGE_H - 50) break
      g.fillText(l, fx, fy)
      fy += 16
    }
    fy += 4
  }
  g.fillStyle = C.ink
  g.font = `400 12px ${MONO}`
  g.fillText('emirhansaral1903.github.io/enerji-sistemleri', M, PAGE_H - 34)
  g.textAlign = 'right'
  g.fillText(tt('AY & MARS ENERJİ ATLASI', 'MOON & MARS ENERGY ATLAS'), PAGE_W - M, PAGE_H - 34)
  g.textAlign = 'left'
  return c
}

/**
 * Tek sayfalık PDF: sayfa görüntüsü (JPEG) A4 sayfaya gömülür. PDF 1.4, tek resim nesnesi (DCTDecode);
 * kütüphane gerektirmez.
 */
export function jpegToPdf(jpeg: Uint8Array, widthPx: number, heightPx: number, title = ''): Blob {
  const W = 595.28
  const H = 841.89
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const offsets: number[] = []
  let len = 0
  const push = (b: Uint8Array | string) => {
    const u = typeof b === 'string' ? enc.encode(b) : b
    parts.push(u)
    len += u.length
  }
  const obj = (n: number, body: string | (() => void)) => {
    offsets[n] = len
    push(`${n} 0 obj\n`)
    if (typeof body === 'string') push(body)
    else body()
    push('\nendobj\n')
  }
  // PDF metin dizesi: ASCII dışı karakterleri UTF-16BE ile yaz
  const pdfString = (s: string) => {
    let hex = 'FEFF'
    for (const ch of s) {
      const cp = ch.codePointAt(0)!
      if (cp > 0xffff) continue
      hex += cp.toString(16).padStart(4, '0').toUpperCase()
    }
    return `<${hex}>`
  }
  push('%PDF-1.4\n%âãÏÓ\n')
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`)
  obj(4, () => {
    push(`<< /Type /XObject /Subtype /Image /Width ${widthPx} /Height ${heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`)
    push(jpeg)
    push('\nendstream')
  })
  const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`
  obj(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
  obj(6, `<< /Title ${pdfString(title)} /Producer (Ay & Mars Enerji Atlasi) >>`)
  const xref = len
  let x = `xref\n0 7\n0000000000 65535 f \n`
  for (let i = 1; i <= 6; i++) x += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  push(x)
  push(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts as BlobPart[], { type: 'application/pdf' })
}
