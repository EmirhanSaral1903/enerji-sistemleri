import { useEffect, useState } from 'react'
import type { BeamConfig, Pt } from './beam'
import type { NasaData } from './data'
import { fmt, fmtHours as fmtH, fmtLatLon, getLang, pct, tt } from './i18n'
import { TimeChart } from './TimeChart'
import { simulateTraverse, type TraverseResult } from './traverse'
import { run } from './workerClient'

interface Props {
  data: NasaData
  towers: Pt[]
  route: Pt[]
  cfg: BeamConfig
  sunTimeMs?: number | null
  onJumpTime?: (ms: number) => void
}

const SPEEDS = [0.1, 0.2, 0.3, 0.5, 0.8]
const BATTERIES = [2, 5, 10, 20]
const DRIVE_W = [200, 450, 1000, 2000]

const fmtHours = (h: number) => (h > 0 && h < 10 ? `${fmt(h, 1)} ${tt('saat', 'h')}` : fmtH(h))
const toInput = (ms: number) => new Date(ms).toISOString().slice(0, 16)

/** Zamanlı gezinti: gezgin rotayı gerçek tarihte, kulelerin o anki güneş durumuyla kat eder */
export function TraverseBlock({ data, towers, route, cfg, sunTimeMs, onJumpTime }: Props) {
  const [startMs, setStartMs] = useState(() => Math.round((sunTimeMs ?? Date.now()) / 3600e3) * 3600e3)
  const [speed, setSpeed] = useState(0.3)
  const [battery, setBattery] = useState(5)
  const [driveW, setDriveW] = useState(450)
  const [storage, setStorage] = useState(false)

  const [r, setR] = useState<TraverseResult | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    setBusy(true)
    const args = { towers, route, cfg, startMs, speedKmh: speed, driveW, idleW: Math.round(driveW / 3), batteryKWh: battery, towerStorage: storage }
    run('traverse', args, () => simulateTraverse({ ...args, data })).then((res) => {
      if (!live) return
      setR(res)
      setBusy(false)
    })
    return () => {
      live = false
    }
  }, [data, towers, route, cfg, startMs, speed, driveW, battery, storage])
  const dateFmt = new Intl.DateTimeFormat(getLang() === 'en' ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })
  const endMs = r ? r.startMs + r.hours * 3600e3 : 0

  return (
    <div className="traverse">
      <h4>{tt('Zamanlı gezinti', 'Timed traverse')}</h4>
      <p className="muted" style={{ marginTop: 0 }}>
        {tt(
          'Kuleler güneşle çalışır: kule kendi ufkuna göre karanlıktaysa ışın da kesilir. Gezgin bataryayla sürer, yedek seviyesine inince ışın altında durup şarj eder.',
          'Towers run on sunlight: when a tower is dark by its own horizon, the beam stops too. The rover drives on its battery and stops to charge under a beam when it reaches its reserve.',
        )}
      </p>
      <div className="row2">
        <label>
          {tt('Yola çıkış (UTC)', 'Departure (UTC)')}
          <input
            type="datetime-local"
            value={toInput(startMs)}
            onChange={(e) => {
              const v = Date.parse(e.target.value + 'Z')
              if (Number.isFinite(v)) setStartMs(v)
            }}
          />
        </label>
        <label>
          {tt('Hız', 'Speed')}
          <select value={speed} onChange={(e) => setSpeed(+e.target.value)}>
            {SPEEDS.map((s) => (
              <option key={s} value={s}>{fmt(s, 1)} km/{tt('sa', 'h')}</option>
            ))}
          </select>
        </label>
        <label>
          {tt('Sürüş gücü', 'Driving power')}
          <select value={driveW} onChange={(e) => setDriveW(+e.target.value)}>
            {DRIVE_W.map((w) => (
              <option key={w} value={w}>{fmt(w)} W{w === 450 ? ' (VIPER)' : ''}</option>
            ))}
          </select>
        </label>
        <label>
          {tt('Gezgin bataryası', 'Rover battery')}
          <select value={battery} onChange={(e) => setBattery(+e.target.value)}>
            {BATTERIES.map((b) => (
              <option key={b} value={b}>{fmt(b)} kWh</option>
            ))}
          </select>
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={storage} onChange={(e) => setStorage(e.target.checked)} />
        {tt('Kulede gece deposu var (karanlıkta da yayın yapar)', 'Towers have night storage (keep beaming in the dark)')}
      </label>

      {!r ? (
        <p className="muted">{tt('Hesaplanıyor…', 'Computing…')}</p>
      ) : (
      <div style={{ opacity: busy ? 0.5 : 1, transition: 'opacity .2s' }}>
      <div className={r.outcome === 'arrived' && r.unmetH === 0 ? 'los ok' : 'los bad'}>
        {r.outcome === 'arrived'
          ? tt(
              `✓ ${fmt(r.lengthKm, 1)} km'lik rota ${fmtHours(r.hours)} sürüyor; varış ${dateFmt.format(new Date(endMs))} UTC.`,
              `✓ The ${fmt(r.lengthKm, 1)} km route takes ${fmtHours(r.hours)}; arrival ${dateFmt.format(new Date(endMs))} UTC.`,
            )
          : r.outcome === 'stranded'
            ? tt(
                `✗ Gezgin ${fmt(r.distKm[r.distKm.length - 1], 1)}. km'de, ışının ulaşmadığı yerde enerjisiz kalıyor (${r.strandedAt ? fmtLatLon(r.strandedAt.lat, r.strandedAt.lon) : ''}). Bataryayı büyüt ya da kör parçaya kule ekle.`,
                `✗ The rover runs out of energy at km ${fmt(r.distKm[r.distKm.length - 1], 1)}, where no beam reaches (${r.strandedAt ? fmtLatLon(r.strandedAt.lat, r.strandedAt.lon) : ''}). Use a bigger battery or add a tower over the blind stretch.`,
              )
            : tt(
                `✗ 30 günde varılamadı; ${fmt(r.distKm[r.distKm.length - 1], 1)} km ilerlenebildi.`,
                `✗ No arrival within 30 days; only ${fmt(r.distKm[r.distKm.length - 1], 1)} km covered.`,
              )}
        {r.unmetH > 0 &&
          tt(
            ` Batarya ${fmtHours(r.unmetH)} boyunca boş kaldı (ısıtıcılar çalışamaz).`,
            ` The battery was empty for ${fmtHours(r.unmetH)} (heaters cannot run).`,
          )}
      </div>
      <TimeChart
        startMs={r.startMs}
        stepH={r.stepH}
        line={r.soc}
        lineLabel={tt('gezgin bataryası', 'rover battery')}
        area={r.rxKW}
        areaLabel={tt('ulaşan ışın', 'beam received')}
        areaUnit="kW"
        areaRef={driveW / 1000}
        flags={r.short}
        flagLabel={tt('batarya boş', 'battery empty')}
        onPickTime={onJumpTime}
        extra={(i) => `${fmt(r.distKm[i], 2)} km`}
      />
      <div className="stats">
        <div className="stat"><span>{fmtHours(r.driveH)}</span><small>{tt('sürüş', 'driving')}</small></div>
        <div className="stat"><span>{fmtHours(r.chargeH)}</span><small>{tt('ışın altında şarj', 'charging under a beam')}</small></div>
        <div className="stat"><span>{fmtHours(r.waitDarkH)}</span><small>{tt('kule karanlıkta, bekleme', 'waiting, tower dark')}</small></div>
        <div className="stat"><span>{pct(r.minSoc)}</span><small>{tt('en düşük batarya', 'lowest battery')}</small></div>
      </div>
      <p className="muted">
        {tt('Kulelerin bu sürede güneş alma oranı', 'Tower sunlight during this period')}:{' '}
        {r.towerSun.map((s, i) => `K${i + 1} ${pct(s)}`).join(' · ')}. {tt('Alınan toplam enerji', 'Total energy received')}: <b>{fmt(r.receivedKWh, 1)} kWh</b>.{' '}
        {tt('Bekleme gücü sürüş gücünün üçte biri kabul edilir.', 'Idle power is taken as a third of driving power.')}
      </p>
      {r.maxSlopeDeg > 0 && (
        <p className="muted" style={{ marginTop: 0 }}>
          {tt('Arazi', 'Terrain')}: {tt('en dik eğim', 'steepest slope')} <b>{fmt(r.maxSlopeDeg, 1)}°</b>, {tt('toplam tırmanış', 'total climb')} <b>{fmt(r.climbM)} m</b>
          {r.outcome === 'arrived' && <>, {tt('sürüş düz zemine göre', 'driving is')} <b>×{fmt(r.slowFactor, 2)}</b> {tt('uzun', 'slower than on flat ground')}</>}
          , {tt('tırmanışa giden enerji', 'energy spent climbing')} <b>{fmt(r.climbKWh, 2)} kWh</b>.{' '}
          {tt(
            'Yokuşta tekerlek kayması hızı düşürür (25°’de %70); 500 kg’lık gezgin tırmanış için ek güç çeker.',
            'Wheel slip slows the rover on slopes (70% at 25°); the 500 kg rover draws extra power to climb.',
          )}
          {r.maxSlopeDeg > 20 &&
            tt(' 20°’nin üstü VIPER gibi gezginler için tehlikelidir: yukarıdan rotayı eğime göre planla.', ' Above 20° is risky for rovers such as VIPER: plan the route by slope above.')}
        </p>
      )}
      </div>
      )}
    </div>
  )
}
