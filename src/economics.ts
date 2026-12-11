import { fmt, tt } from './i18n'

/*
 * Yerinde su üretiminin (ISRU) taşıma ekonomisi. Uygulamanın geri kalanı gibi yalnızca Dünya'dan yüzeye taşıma
 * maliyetini hesaba katar (donanım üretimi ve operasyon dahil değil). Bu durumda başa baş süresi taşıma fiyatından
 * bağımsızdır: istasyonun kütlesi kaç yılda, aynı kütlede su (ya da yakıt) Dünya'dan getirmemeye denk gelir?
 *
 * Kütle varsayımları (kaba, yayımlanmış kavram çalışmalarının mertebesinde):
 *  - 50 m kule yapısı: ~30 kg/m (kafes direk; NASA VSAT kavramlarında 10–20 m direkler birkaç yüz kg)
 *  - Lazer verici, ışın yönlendirme ve soğutma: ~8 kg/kW elektrik
 *  - Alıcı (lazere ayarlı fotovoltaik) ve güç dönüşümü: ~4 kg/kW ulaşan güç
 *  - Buz fabrikası (kazıcı, fırın, su arıtma): sabit ~300 kg + ~40 kg/kW
 *  - Elektroliz ve sıvılaştırma (yakıt üretilecekse): ~15 kg/kW
 *  - Gezgin: 500 kg (VIPER ~430 kg)
 * Kuledeki güneş paneli ve depo, uygulamanın görev boyutlandırmasından gelir.
 */
export const ECON = {
  towerKgPerM: 30,
  laserKgPerKW: 8,
  receiverKgPerKW: 4,
  plantFixedKg: 300,
  plantKgPerKW: 40,
  electrolyzerKgPerKW: 15,
  roverKg: 500,
  /** Ömür boyu birim maliyet için varsayılan işletme süresi (yıl) */
  lifeYears: 10,
}

export interface MassItem {
  key: string
  label: string
  kg: number
}

export interface StationMassInput {
  towerM: number
  laserKW: number
  /** Fabrikaya ulaşan güç (kW) */
  plantKW: number
  /** Kuledeki ya da fabrikadaki güneş paneli + depo kütlesi */
  powerSystemKg: number
  rovers: number
  /** Yakıt (O₂ + H₂) üretilecekse elektroliz donanımı eklenir */
  propellant?: boolean
}

export function stationMass(s: StationMassInput): { items: MassItem[]; totalKg: number } {
  const items: MassItem[] = []
  if (s.towerM > 0) items.push({ key: 'tower', label: tt(`${s.towerM} m kule`, `${s.towerM} m tower`), kg: s.towerM * ECON.towerKgPerM })
  items.push({ key: 'power', label: tt('Güneş paneli ve depo', 'Solar panels and storage'), kg: s.powerSystemKg })
  if (s.laserKW > 0) {
    items.push({ key: 'laser', label: tt('Lazer verici', 'Laser transmitter'), kg: s.laserKW * ECON.laserKgPerKW })
    items.push({ key: 'receiver', label: tt('Lazer alıcısı', 'Laser receiver'), kg: s.plantKW * ECON.receiverKgPerKW })
  }
  items.push({ key: 'plant', label: tt('Buz fabrikası', 'Ice plant'), kg: ECON.plantFixedKg + s.plantKW * ECON.plantKgPerKW })
  if (s.propellant) items.push({ key: 'electrolysis', label: tt('Elektroliz ve sıvılaştırma', 'Electrolysis and liquefaction'), kg: s.plantKW * ECON.electrolyzerKgPerKW })
  if (s.rovers > 0) items.push({ key: 'rovers', label: tt(`${s.rovers} gezgin`, `${s.rovers} rover${s.rovers > 1 ? 's' : ''}`), kg: s.rovers * ECON.roverKg })
  return { items, totalKg: items.reduce((a, b) => a + b.kg, 0) }
}

export interface Payback {
  /** İstasyon kütlesini yerinde üretimle karşılama süresi (yıl); üretim yoksa Infinity */
  years: number
  /** Ömür boyunca yerinde üretilen 1 kg'ın taşıma eşdeğeri maliyeti ($/kg) */
  localPerKg: number
  /** Dünya'dan getirmeye göre kaç kat ucuz (ömür boyunca) */
  advantage: number
  stationCost: number
  /** Ömür boyunca üretilenin Dünya'dan getirilme maliyeti ($) */
  avoidedCost: number
}

export function payback(totalKg: number, kgPerYear: number, costPerKg: number, lifeYears = ECON.lifeYears): Payback {
  const years = kgPerYear > 0 ? totalKg / kgPerYear : Infinity
  const life = kgPerYear * lifeYears
  return {
    years,
    localPerKg: life > 0 ? (totalKg * costPerKg) / life : Infinity,
    advantage: totalKg > 0 ? life / totalKg : 0,
    stationCost: totalKg * costPerKg,
    avoidedCost: life * costPerKg,
  }
}

/** Kulenin lazeri yalnız güneşte besleyen paneli (dikey, güneşi izleyen; %30 verim, ~%5 ısıl kayıp), kg */
export function sunOnlyPanelKg(laserKW: number): number {
  return ((laserKW * 1000) / (1361 * 0.3 * 0.95)) * 2.5
}

/** Başa baş süresi: hafta, ay ya da yıl */
export function fmtYears(y: number): string {
  if (!Number.isFinite(y)) return '∞'
  if (y < 2 / 12) return tt(`${fmt(Math.max(1, y * 52))} hafta`, `${fmt(Math.max(1, y * 52))} weeks`)
  if (y < 1) return tt(`${fmt(y * 12)} ay`, `${fmt(y * 12)} months`)
  return tt(`${fmt(y, 1)} yıl`, `${fmt(y, 1)} years`)
}
