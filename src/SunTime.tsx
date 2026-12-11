import type { BodyId } from './bodies'
import { marsLocalSolarTime, sunAltAz, type SunPoint } from './ephemeris'
import { fmt, fmtLatLon, getLang, tt } from './i18n'

export const SPEEDS = [1, 6, 24, 168] // saat / saniye

interface Props {
  body: BodyId
  timeMs: number
  setTimeMs: (ms: number) => void
  playing: boolean
  setPlaying: (p: boolean) => void
  speedH: number
  setSpeedH: (h: number) => void
  sun: SunPoint
  pick: { lat: number; lon: number } | null
}

const marsSeason = (ls: number, lat: number) => {
  const north = lat >= 0
  const i = Math.floor(ls / 90) % 4
  const n = [tt('ilkbahar', 'spring'), tt('yaz', 'summer'), tt('sonbahar', 'autumn'), tt('kış', 'winter')]
  return n[north ? i : (i + 2) % 4]
}

/** Güneşin gerçek konumunu zamana göre gösteren çubuk (oynat, hız, tarih seçimi) */
export function TimeBar({ body, timeMs, setTimeMs, playing, setPlaying, speedH, setSpeedH, sun, pick }: Props) {
  const locale = getLang() === 'en' ? 'en-GB' : 'tr-TR'
  const date = new Date(timeMs)
  const local = new Date(timeMs - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  const here = pick ? sunAltAz(sun, pick.lat, pick.lon) : null

  return (
    <div className="timebar">
      <div className="tb-row">
        <button onClick={() => setTimeMs(timeMs - 86400000)} title={tt('1 gün geri', '1 day back')}>⏪</button>
        <button className="play" onClick={() => setPlaying(!playing)} title={playing ? tt('Duraklat', 'Pause') : tt('Oynat', 'Play')}>
          {playing ? '⏸' : '▶'}
        </button>
        <button onClick={() => setTimeMs(timeMs + 86400000)} title={tt('1 gün ileri', '1 day forward')}>⏩</button>
        <select value={speedH} onChange={(e) => setSpeedH(+e.target.value)} title={tt('Hız', 'Speed')}>
          {SPEEDS.map((h) => (
            <option key={h} value={h}>
              {h < 24 ? `${h} ${tt('saat', 'h')}` : h === 24 ? tt('1 gün', '1 day') : tt('1 hafta', '1 week')}/{tt('sn', 's')}
            </option>
          ))}
        </select>
        <input
          type="datetime-local"
          value={local}
          onChange={(e) => {
            const v = Date.parse(e.target.value)
            if (Number.isFinite(v)) setTimeMs(v)
          }}
        />
        <button onClick={() => setTimeMs(Date.now())}>{tt('Şimdi', 'Now')}</button>
      </div>
      <div className="tb-info">
        <span>
          {date.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC
        </span>
        <span>
          ☀ {tt('tepede', 'overhead')}: {fmtLatLon(sun.lat, sun.lon, 1)}
        </span>
        {body === 'moon' && sun.phase !== undefined && (
          <span>
            {tt('Ay evresi', 'Lunar phase')}: {fmt(sun.phase * 29.53, 1)} {tt('gün', 'd')}
          </span>
        )}
        {body === 'mars' && sun.ls !== undefined && (
          <span>
            Ls {fmt(sun.ls)}° ({tt('kuzeyde', 'north')} {marsSeason(sun.ls, 1)})
          </span>
        )}
        {here && (
          <span className={here.el > 0 ? 'up' : 'down'}>
            {tt('Seçili noktada', 'At the selected point')}: {tt('yükseklik', 'elevation')} {fmt(here.el, 1)}°, {tt('azimut', 'azimuth')} {fmt(here.az)}°
            {body === 'mars' && pick && ` · ${tt('yerel saat', 'local time')} ${fmtClock(marsLocalSolarTime(sun, pick.lon))}`}
          </span>
        )}
      </div>
    </div>
  )
}

function fmtClock(h: number) {
  const hh = Math.floor(h)
  const mm = Math.floor((h - hh) * 60)
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}
