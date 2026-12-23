import { horizonAt, TERRAIN_BINS, type HorizonProfile } from './horizon'

/*
 * Ay kutuplarında zemine düşen enerji: eğimli yüzeye gelen güneş ve çevredeki güneşli arazinin ışınımı.
 * Yıllık simülasyon (solar.ts) ve görev takvimi (mission.ts) aynı modeli kullanır; Diviner ölçümleriyle
 * karşılaştırması validation.ts içindedir.
 */

const DEG = Math.PI / 180
const SUN_DIAM = 0.533 * DEG

/**
 * wallRad: güneşe dönük duvarların tipik eğimi (kutup kraterleri ~20–30°).
 * litScale: LRO'nun ölçtüğü güneş görme oranıyla ağırlıklı görüş faktörünün katsayısı. Oran tüm yönlerin zaman
 *   ortalamasıdır, duvar ise yalnızca güneş karşısındayken aydınlanır; bu yüzden 1'den büyüktür (~2). 80 genel ve 60
 *   kalıcı gölge noktasında seçildi, başka noktalarda sınandı (tests/validation.test.ts).
 * scale: aydınlanma ağırlığı yoksa kullanılan tek katsayı (soğurma × duvarların öz gölgelenmesi).
 */
export const TERRAIN = { scale: 0.3, litScale: 2.5, wallRad: 25 * DEG }

export interface GroundOptions {
  /** Zeminin kendi ufku (gözlemci zemin seviyesinde) */
  horizon: HorizonProfile
  /** Eğim ve baktığı yön (radyan; kuzeyden saat yönünde, yokuş aşağı) */
  slope?: { slopeRad: number; aspectRad: number } | null
  /** Çevre arazinin ışınımı hesaba katılsın mı */
  terrainIR?: boolean
}

/** Güneşin yükseklik ve azimutuna (radyan) göre zeminin aldığı doğrudan güneş ve arazi ışınımı, W/m² */
export function groundFluxModel(o: GroundOptions) {
  const cosT = o.slope ? Math.cos(o.slope.slopeRad) : 1
  const sinT = o.slope ? Math.sin(o.slope.slopeRad) : 0
  const aspect = o.slope?.aspectRad ?? 0
  const cosW = Math.cos(TERRAIN.wallRad)
  const sinW = Math.sin(TERRAIN.wallRad)
  const { angles, litView } = o.horizon

  // Azimut dilimlerinin gökyüzünde kapladığı görüş faktörü (yatay yüzey için sin²h)
  const w = new Float64Array(TERRAIN_BINS)
  if (o.terrainIR) {
    if (litView) for (let k = 0; k < TERRAIN_BINS; k++) w[k] = litView[k] * TERRAIN.litScale
    else
      for (let k = 0; k < angles.length; k++)
        w[Math.floor((k * TERRAIN_BINS) / angles.length)] += (TERRAIN.scale * Math.sin(Math.max(0, angles[k]) * DEG) ** 2) / angles.length
  }
  const on = w.some((v) => v > 0)

  return {
    direct(flux: number, elev: number, az: number): number {
      const vis = Math.max(0, Math.min(1, (elev - horizonAt(o.horizon, az)) / SUN_DIAM + 0.5))
      if (vis <= 0) return 0
      return flux * vis * Math.max(0, Math.sin(elev) * cosT + Math.cos(elev) * sinT * Math.cos(az - aspect))
    },
    /**
     * Dilimdeki duvar noktaya dönüktür; güneşe dönükse yuttuğunu hemen yeniden yayar (düşük ısıl eylemsizlik), yani
     * parlaklığı ≈ S·cos i. Böylece güneşin karşı tarafındaki duvarlar katkı verir, güneş tarafındakiler vermez.
     */
    terrain(flux: number, elev: number, az: number): number {
      if (!on || elev < -TERRAIN.wallRad) return 0
      const a = Math.sin(elev) * cosW
      const b = Math.cos(elev) * sinW
      let q = 0
      for (let k = 0; k < TERRAIN_BINS; k++) {
        if (!w[k]) continue
        const c = a - b * Math.cos(az - ((k + 0.5) / TERRAIN_BINS) * 2 * Math.PI)
        if (c > 0) q += w[k] * c
      }
      return flux * q
    },
  }
}
