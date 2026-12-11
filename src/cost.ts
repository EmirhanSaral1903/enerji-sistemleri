import type { BodyId } from './bodies'
import { tt } from './i18n'

/*
 * Yüzeye taşıma maliyeti (ABD doları / kg). Varsayılanlar belgelenmiş görevlerden kaba ortalamalardır:
 *  - Ay: NASA CLPS sözleşmeleri, örneğin Intuitive Machines IM-1 ≈ 118 M$ / ~100 kg yük → ~1,2 M$/kg
 *  - Mars: Mars 2020 görevi ≈ 2,7 milyar $ / ~1 t gezgin → ~2,6 M$/kg (tüm görev maliyeti)
 * Kaydırıcının alt ucu, yeniden kullanılabilir ağır roketlerle hedeflenen iddialı gelecek senaryolarıdır.
 */
export const COST_STEPS = [50e3, 100e3, 250e3, 500e3, 1.2e6, 2.6e6, 5e6]

export const DEFAULT_COST: Record<BodyId, number> = { moon: 1.2e6, mars: 2.6e6 }

export function costNote(body: BodyId, perKg: number): string {
  if (perKg === DEFAULT_COST[body])
    return body === 'moon'
      ? tt('NASA CLPS sözleşmelerine göre (IM-1: ~118 M$ / ~100 kg).', 'Based on NASA CLPS contracts (IM-1: ~$118 M / ~100 kg).')
      : tt('Mars 2020 görevine göre (~2,7 milyar $ / ~1 t gezgin).', 'Based on Mars 2020 (~$2.7 B / ~1 t rover).')
  if (perKg <= 250e3) return tt('Yeniden kullanılabilir ağır roketlerle hedeflenen iddialı senaryo.', 'Ambitious scenario targeted by reusable heavy launchers.')
  return tt('Özel senaryo.', 'Custom scenario.')
}
