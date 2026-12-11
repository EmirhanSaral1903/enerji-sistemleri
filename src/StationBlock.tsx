import { useEffect, useMemo, useState } from 'react'
import { DEFAULT_BEAM, type Pt } from './beam'
import type { NasaData } from './data'
import { fmt, fmtHours, fmtMass, pct, tt } from './i18n'
import { DEFAULT_ISRU, type IceSpot } from './isru'
import { PolarMap } from './PolarMap'
import { sizeSystem, type SimResult } from './solar'
import { simulateStation, type StationResult } from './station'
import { TimeChart } from './TimeChart'
import { ECON, stationMass } from './economics'
import { PaybackBlock } from './PaybackBlock'
import { run } from './workerClient'

interface Props {
  data: NasaData
  tower: Pt
  target: IceSpot
  waterWt: number
  /** Kule noktasının yıllık güneş simülasyonu (kule güç sistemi boyutu için) */
  res: SimResult
  /** Dünya'dan yüzeye taşıma maliyeti ($/kg), başa baş hesabı için */
  costPerKg: number
  onOpenBeam?: (tx: Pt, rx: Pt, route: Pt[]) => void
}

const POWERS = [10, 50, 100]
const START = Date.UTC(2027, 0, 1)

/** Su üretim istasyonu: kule → lazer → buz fabrikası → gezginle üsse taşıma, bir yıl saat saat */
export function StationBlock({ data, tower, target, waterWt, res, costPerKg, onOpenBeam }: Props) {
  const [powerKW, setPowerKW] = useState(10)
  const [storage, setStorage] = useState(false)
  const [r, setR] = useState<StationResult | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    setBusy(true)
    const args = {
      tower,
      ice: target.pt,
      iceDepthM: target.depthM,
      iceTavgK: target.tavgK,
      cfg: { ...DEFAULT_BEAM, towerM: 50, powerKW },
      towerStorage: storage,
      startMs: START,
      days: 365,
      isru: { ...DEFAULT_ISRU, waterWt },
    }
    run('station', args, () => simulateStation(data, args)).then((res) => {
      if (!live) return
      setR(res)
      setBusy(false)
    })
    return () => {
      live = false
    }
  }, [data, tower, target, waterWt, powerKW, storage])

  // Kulenin lazeri besleyen güneş sistemi: depo varsa 7/24, yoksa yalnız güneşte
  const towerSize = useMemo(() => {
    if (storage) return sizeSystem(powerKW, res)
    const s = sizeSystem(powerKW, { ...res, longestDarkH: 0, sunFraction: 1, meanElectric: res.sunFraction > 0 ? res.meanElectric / res.sunFraction : 0, heaterWPerM2: 0 })
    return { ...s, storageKWh: 0, rfcMassKg: 0 }
  }, [powerKW, storage, res])

  const mass = useMemo(
    () =>
      r
        ? stationMass({ towerM: 50, laserKW: powerKW, plantKW: r.deliveredKW, powerSystemKg: towerSize.panelMassKg + towerSize.rfcMassKg, rovers: r.haul.roversNeeded })
        : null,
    [r, powerKW, towerSize],
  )

  const tons = (kg: number) => (kg >= 1000 ? `${fmt(kg / 1000, 1)} t` : `${fmt(kg)} kg`)

  return (
    <div className="traverse">
      <h4>💧 {tt('Su üretim istasyonu', 'Water production station')}</h4>
      <p className="muted" style={{ marginTop: 0 }}>
        {tt(
          'Bu noktaya 50 m kule kurulur; lazer, ışınla ulaşılan en yakın buzdaki fabrikayı besler. Gezgin suyu eğime ve ışına göre planlanan rotadan üsse taşır. 2027 boyunca saat saat, kulenin gerçek güneş durumuyla hesaplanır.',
          'A 50 m tower is built here; its laser powers a plant at the nearest beam-reachable ice. A rover hauls the water back to base along a route planned by slope and beam. Computed hour by hour through 2027 with the tower’s real sunlight.',
        )}
      </p>
      <div className="row2">
        <label>
          {tt('Lazer gücü', 'Laser power')}
          <select value={powerKW} onChange={(e) => setPowerKW(+e.target.value)}>
            {POWERS.map((p) => (
              <option key={p} value={p}>{p} kW</option>
            ))}
          </select>
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={storage} onChange={(e) => setStorage(e.target.checked)} />
        {tt('Kulede gece deposu var (lazer karanlıkta da çalışır)', 'Tower has night storage (laser keeps running in the dark)')}
      </label>
      {!r ? (
        <p className="muted">{tt('Hesaplanıyor…', 'Computing…')}</p>
      ) : (
        <div style={{ opacity: busy ? 0.5 : 1, transition: 'opacity .2s' }}>
          <div className="los ok">
            {tt(
              `Yılda ${tons(r.totalWaterKg)} su ya da (elektrolizle) ${tons(r.propellantKg)} roket yakıtı. Fabrikaya ${fmt(r.distanceKm, 1)} km öteden ${fmt(r.deliveredKW, 1)} kW ulaşıyor; ışın zamanın ${pct(r.uptime)}'inde açık.`,
              `${tons(r.totalWaterKg)} of water per year, or ${tons(r.propellantKg)} of propellant after electrolysis. ${fmt(r.deliveredKW, 1)} kW reaches the plant ${fmt(r.distanceKm, 1)} km away; the beam is on ${pct(r.uptime)} of the time.`,
            )}
          </div>
          <TimeChart
            startMs={r.startMs}
            stepH={r.stepH}
            line={r.waterKg}
            lineRange={[0, Math.max(1, r.totalWaterKg)]}
            lineFmt={(v) => tons(v)}
            lineColor="#64b5f6"
            lineLabel={tt('birikmiş su', 'water produced')}
            area={r.beamKW}
            areaColor="#ffcc4d"
            areaLabel={tt('fabrikaya ulaşan ışın', 'beam at the plant')}
            areaUnit="kW"
          />
          <div className="stats">
            <div className="stat">
              <span>{fmt(r.kWhPerKg, 2)} kWh</span>
              <small>{tt('1 kg su (taşıma dahil)', 'per kg of water (incl. hauling)')}</small>
            </div>
            <div className="stat">
              <span>{fmt(r.haul.trips)}</span>
              <small>{tt('yıllık sefer', 'trips per year')} · {fmt(r.haul.kmOneWay, 1)} km, {fmtHours(r.haul.hoursPerTrip)} {tt('gidiş-dönüş', 'round trip')}</small>
            </div>
            <div className="stat">
              <span>{r.haul.roversNeeded}</span>
              <small>{tt('gezgin gerekir', 'rovers needed')} ({tt('tek gezgin yükü', 'single-rover load')} {pct(r.haul.roverLoad)})</small>
            </div>
            <div className="stat">
              <span>{fmt(towerSize.panelAreaM2)} m²</span>
              <small>
                {tt('kulede panel', 'panels on the tower')}
                {storage && ` + ${fmt(towerSize.storageKWh)} kWh ${tt('depo', 'storage')}`} · {fmtMass(towerSize.panelMassKg + towerSize.rfcMassKg)}
              </small>
            </div>
          </div>
          {r.route && (
            <p className="muted" style={{ marginTop: 0 }}>
              {tt('Taşıma rotası', 'Haul route')}: {tt('en dik eğim', 'steepest slope')} {fmt(r.route.profile.maxSlopeDeg, 1)}°, {tt('tırmanış', 'climb')} {fmt(r.route.profile.climbM)} m,{' '}
              {tt('sefer başına', 'per trip')} {fmt(r.haul.kWhPerTrip, 1)} kWh ({tt('fabrikanın enerjisinden düşülür', 'taken from the plant’s energy')}).
            </p>
          )}
          <PolarMap
            data={data}
            center={tower}
            layer="ice"
            winPx={Math.max(80, ((r.distanceKm * 1000) / data.meta.moonIllum.pixelM) * 3)}
            markers={[
              { ...tower, color: '#ffcc4d', label: tt('kule', 'tower') },
              { ...target.pt, color: '#ffffff', label: tt('fabrika', 'plant') },
            ]}
            paths={r.route ? [{ pts: r.route.pts, color: '#3ddc84', width: 3 }] : []}
            onPick={() => {}}
            caption={tt('yeşil = taşıma rotası', 'green = haul route')}
          />
          {mass && (
            <PaybackBlock
              items={mass.items}
              totalKg={mass.totalKg}
              waterKgYr={r.totalWaterKg}
              propellantKgYr={r.propellantKg}
              electrolysisKg={r.deliveredKW * ECON.electrolyzerKgPerKW}
              costPerKg={costPerKg}
            />
          )}
          {onOpenBeam && r.route && (
            <button className="primary" style={{ marginTop: 8 }} onClick={() => onOpenBeam(tower, target.pt, r.route!.pts)}>
              ⚡ {tt('Işınlama modunda aç (rota ve zamanlı gezintiyle)', 'Open in beaming mode (with route and timed traverse)')}
            </button>
          )}
          <p className="muted">
            {tt(
              'Gezgin 100 kg su taşır, 0,3 km/sa hızla gider, 450 W çeker (VIPER benzeri). Su oranı yukarıdaki kaydırıcıdan gelir. Kule güç sistemi yıllık güneş simülasyonuyla boyutlanır; depo yoksa panel yalnız güneşte lazeri besleyecek kadardır.',
              'The rover carries 100 kg of water, drives at 0.3 km/h and draws 450 W (VIPER-like). Water content comes from the slider above. The tower power system is sized from the annual solar simulation; without storage the panels only feed the laser in sunlight.',
            )}
          </p>
        </div>
      )}
    </div>
  )
}
