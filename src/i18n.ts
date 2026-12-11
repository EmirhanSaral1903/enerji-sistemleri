/*
 * Basit iki dilli metin desteği. Metinler kullanıldıkları yerde yazılır: tt('Türkçe', 'English').
 * Dil değişince App arayüzü yeniden kurar (panellere key={lang}), böylece tt() çağıran saf fonksiyonlar da
 * (senaryo adları, verim zinciri basamakları) yeni dilde üretilir.
 */

export type Lang = 'tr' | 'en'

function initialLang(): Lang {
  if (typeof window === 'undefined') return 'tr'
  const q = new URLSearchParams(window.location.search).get('lang')
  if (q === 'en' || q === 'tr') return q
  try {
    const s = window.localStorage.getItem('lang')
    if (s === 'en' || s === 'tr') return s
  } catch {
    /* depolama kapalı olabilir */
  }
  return navigator.language?.toLowerCase().startsWith('tr') ? 'tr' : 'en'
}

let current: Lang = initialLang()
if (typeof document !== 'undefined') {
  document.documentElement.lang = current
  document.title = current === 'en' ? 'Moon & Mars Energy Atlas' : 'Ay & Mars Enerji Atlası'
}

export function getLang(): Lang {
  return current
}

export function setLang(l: Lang) {
  current = l
  try {
    window.localStorage.setItem('lang', l)
  } catch {
    /* yok say */
  }
  if (typeof document !== 'undefined') document.documentElement.lang = l
}

/** Geçerli dildeki metni döndürür */
export function tt(tr: string, en: string): string {
  return current === 'en' ? en : tr
}

/** Sayı biçimlendirme (ondalık ayırıcı dile göre) */
export function fmt(v: number, d = 0): string {
  return Number.isFinite(v)
    ? v.toLocaleString(current === 'en' ? 'en-US' : 'tr-TR', { maximumFractionDigits: d, minimumFractionDigits: d })
    : '∞'
}

/** Enlem/boylam: 89,47° G, 138,04° B  ·  89.47° S, 138.04° W */
export function fmtLatLon(lat: number, lon: number, d = 2): string {
  const ns = lat >= 0 ? tt('K', 'N') : tt('G', 'S')
  const ew = lon >= 0 ? tt('D', 'E') : tt('B', 'W')
  return `${fmt(Math.abs(lat), d)}° ${ns}, ${fmt(Math.abs(lon), d)}° ${ew}`
}

/** Saat cinsinden süreyi okunur hale getirir */
export function fmtHours(h: number): string {
  if (h < 48) return `${fmt(h, 0)} ${tt('saat', 'h')}`
  return `${fmt(h / 24, 1)} ${tt('gün', 'days')}`
}

/** Kütle: kg ya da ton */
export function fmtMass(kg: number): string {
  if (!Number.isFinite(kg)) return '∞'
  return kg >= 1000 ? `${fmt(kg / 1000, 1)} t` : `${fmt(kg, 0)} kg`
}

/** Yüzde: Türkçede %12, İngilizcede 12% */
export function pct(frac: number, d = 0): string {
  const v = fmt(frac * 100, d)
  return current === 'en' ? `${v}%` : `%${v}`
}

/** Para: 1,2 milyar $ · $1.2 B */
export function fmtMoney(usd: number): string {
  if (!Number.isFinite(usd)) return '∞'
  const en = current === 'en'
  if (usd >= 1e9) return en ? `$${fmt(usd / 1e9, 2)} B` : `${fmt(usd / 1e9, 2)} milyar $`
  if (usd >= 1e6) {
    const d = usd >= 1e8 ? 0 : 1
    return en ? `$${fmt(usd / 1e6, d)} M` : `${fmt(usd / 1e6, d)} milyon $`
  }
  return en ? `$${fmt(usd / 1e3, 0)} k` : `${fmt(usd / 1e3, 0)} bin $`
}
