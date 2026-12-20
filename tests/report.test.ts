import { describe, it, expect } from 'vitest'
import { jpegToPdf } from '../src/report'

// Sahte bir JPEG gövdesi: PDF yazıcısı baytları olduğu gibi gömer, çözmez.
const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9])

describe('jpegToPdf', () => {
  it('geçerli başlık, xref ve sonlandırıcı üretir', async () => {
    const blob = jpegToPdf(fakeJpeg, 1240, 1754, 'Görev raporu')
    expect(blob.type).toBe('application/pdf')
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const text = new TextDecoder('latin1').decode(bytes)
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true)

    // startxref gerçekten "xref" satırını göstermeli
    const startxref = Number(text.match(/startxref\n(\d+)/)![1])
    expect(text.slice(startxref, startxref + 4)).toBe('xref')

    // xref tablosundaki her ofset "N 0 obj" ile başlamalı
    const rows = text.slice(startxref).split('\n').slice(3, 9)
    rows.forEach((row, i) => {
      const off = Number(row.slice(0, 10))
      expect(text.slice(off, off + 7)).toBe(`${i + 1} 0 obj`)
    })

    // JPEG baytları olduğu gibi gömülmüş olmalı
    expect(text).toContain('/DCTDecode')
    expect(text).toContain(`/Length ${fakeJpeg.length}`)
  })
})
