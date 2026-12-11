/*
 * İkili veri sıkıştırma ön işlemi: yükseklik ve aydınlanma haritaları komşu değerlerle güçlü ilişkilidir.
 * Ardışık farkı (delta) alıp 16 bitlik değerlerin düşük ve yüksek baytlarını ayrı bloklara koymak gzip'in
 * oranını belirgin artırır (kutup yükseklik haritası 3,2 MB → ~1,5 MB). Derlemede her .bin için .bin.dz
 * (bu dönüşüm + gzip) üretilir; tarayıcı DecompressionStream ile açar, olmazsa ham .bin'e döner.
 */

/** Dosya adına göre eleman boyutu: aydınlanma ve Diviner baytlık, diğerleri Int16 */
export function elemSize(name: string): 1 | 2 {
  return /illum|_ice_|tmax|tavg/.test(name) ? 1 : 2
}

export function packBin(raw: Uint8Array, size: 1 | 2): Uint8Array {
  if (size === 1) {
    const out = new Uint8Array(raw.length)
    let prev = 0
    for (let i = 0; i < raw.length; i++) {
      out[i] = (raw[i] - prev) & 255
      prev = raw[i]
    }
    return out
  }
  const n = raw.length >> 1
  const out = new Uint8Array(n * 2)
  let prev = 0
  for (let i = 0; i < n; i++) {
    const v = raw[2 * i] | (raw[2 * i + 1] << 8)
    const d = (v - prev) & 0xffff
    out[i] = d & 255
    out[n + i] = d >> 8
    prev = v
  }
  return out
}

export function unpackBin(packed: Uint8Array, size: 1 | 2): ArrayBuffer {
  if (size === 1) {
    const out = new Uint8Array(packed.length)
    let prev = 0
    for (let i = 0; i < packed.length; i++) {
      prev = (prev + packed[i]) & 255
      out[i] = prev
    }
    return out.buffer
  }
  const n = packed.length >> 1
  const out = new Uint8Array(n * 2)
  let prev = 0
  for (let i = 0; i < n; i++) {
    prev = (prev + (packed[i] | (packed[n + i] << 8))) & 0xffff
    out[2 * i] = prev & 255
    out[2 * i + 1] = prev >> 8
  }
  return out.buffer
}
