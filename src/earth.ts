import { earthAltAz, moonGeometry } from './ephemeris'
import { horizonAt, type HorizonProfile } from './horizon'

/*
 * Ay'dan Dünya'nın görünürlüğü ve doğrudan iletişim pencereleri.
 *
 * Ay'ın bir yüzü Dünya'ya döndüğü için Dünya gökyüzünde neredeyse sabittir; librasyon onu ~±7° sallar. Kutup
 * bölgelerinde Dünya ufkun birkaç derece üstünde ya da altında gidip gelir; arazi onu saatlerce ya da günlerce
 * gizleyebilir. Bu sürelerde iniş aracı Dünya ile doğrudan konuşamaz (röle uydusu gerekir). NASA Artemis iniş
 * bölgelerini seçerken güneş ışığıyla birlikte bu ölçütü kullanır.
 */

export interface EarthVisibility {
  /** Dünya merkezinin arazi ufkunun üstünde olduğu zaman oranı */
  fraction: number
  longestOutage: { atMs: number; hours: number } | null
  outages: number
  /** Ufuk grafiği için Dünya'nın gökyüzündeki izi (derece) */
  track: { az: number; el: number }[]
  startMs: number
  days: number
}

const DEG = Math.PI / 180

export function earthVisibility(lat: number, lon: number, horizon: HorizonProfile | null, startMs: number, days = 730, stepH = 2): EarthVisibility {
  const n = Math.round((days * 24) / stepH)
  let vis = 0
  let run = 0
  let runStart = 0
  let outages = 0
  let longest: EarthVisibility['longestOutage'] = null
  const track: { az: number; el: number }[] = []
  const every = Math.max(1, Math.floor(n / 900))
  const close = () => {
    if (run <= 0) return
    outages++
    if (!longest || run > longest.hours) longest = { atMs: runStart, hours: run }
    run = 0
  }
  for (let i = 0; i < n; i++) {
    const t = startMs + i * stepH * 3600e3
    const { el, az } = earthAltAz(moonGeometry(t), lat, lon)
    const h = horizon ? horizonAt(horizon, az * DEG) / DEG : 0
    if (i % every === 0) track.push({ az, el })
    if (el > h) {
      vis++
      close()
    } else {
      if (run === 0) runStart = t
      run += stepH
    }
  }
  close()
  return { fraction: vis / n, longestOutage: longest, outages, track, startMs, days }
}
