import { useMemo, useState } from 'react'
import type { BodyId } from './bodies'
import type { HorizonProfile } from './horizon'
import { fmt, fmtHours, fmtMass, getLang, pct, tt } from './i18n'
import { findLightestSystem, simulateMission, type MissionInput } from './mission'
import { run } from './workerClient'
import type { SimOptions, SimResult, Sizing } from './solar'
import { TimeChart } from './TimeChart'
import { STORM_2018 } from './dust2018'

interface Props {
  body: BodyId
  lat: number
  lon: number
  opts: SimOptions
  horizon: HorizonProfile | null
  groundHorizon: HorizonProfile | null
  slope: MissionInput['slope']
  /** Profil yoksa eşdeğer ufuk açısı (derece) */
  horizonDeg: number
  elevationM: number
  res: SimResult
  size: Sizing
  loadKW: number
  /** Güneş zamanı açıksa başlangıç olarak o an önerilir */
  sunTimeMs?: number | null
  onJumpTime?: (ms: number) => void
}

const DURATIONS = [30, 90, 180, 365, 687]
const STORAGE_SCALES = [0.25, 0.5, 0.75, 1, 1.5, 2, 3]
const PANEL_SCALES = [0.75, 1, 1.1, 1.25, 1.5, 2, 3]

const dayStartUTC = (ms: number) => Math.floor(ms / 86400e3) * 86400e3
const toDateInput = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export function MissionTimeline(p: Props) {
  const [startMs, setStartMs] = useState(() => dayStartUTC(p.sunTimeMs ?? Date.now()))
  const [days, setDays] = useState(p.body === 'moon' ? 365 : 687)
  const [scale, setScale] = useState(1)
  const [pScale, setPScale] = useState(1)
  const [storm, setStorm] = useState(false)
  const [view, setView] = useState<'energy' | 'temp'>('energy')
  const isMars = p.body === 'mars'

  const storageKWh = p.size.storageKWh * scale
  const base = useMemo(() => {
    if (!Number.isFinite(p.size.panelAreaM2)) return null
    return {
      body: p.body,
      lat: p.lat,
      lon: p.lon,
      startMs,
      days,
      panel: p.opts.panel,
      efficiency: p.opts.efficiency,
      thermalFactor: 1 - p.res.thermalLoss,
      horizon: p.horizon,
      groundHorizon: p.groundHorizon,
      slope: p.slope,
      horizonDeg: p.horizonDeg,
      elevationM: p.elevationM,
      dust: p.opts.dust,
      tau: p.opts.tau,
      storm2018: isMars && storm,
      loadKW: p.loadKW,
      panelAreaM2: p.size.panelAreaM2,
      storageKWh,
      heaterW: p.size.heaterW,
      thermal: true,
      boxAreaM2: p.size.boxAreaM2 * Math.pow(scale, 2 / 3),
      stepH: isMars ? 0.5 : 1,
    }
  }, [p.body, p.lat, p.lon, startMs, days, p.opts, p.res.thermalLoss, p.horizon, p.groundHorizon, p.slope, p.horizonDeg, p.elevationM, p.loadKW, p.size, storageKWh, scale, isMars, storm])
  const result = useMemo(() => (base ? simulateMission({ ...base, panelAreaM2: base.panelAreaM2 * pScale }) : null), [base, pScale])
  // Kesinti varsa: bu takvimde kesintisiz çalışan en hafif panel + batarya bileşimi (yakıt hücresi kütlesiyle)
  const [fix, setFix] = useState<{ key: unknown; p: number; b: number; massKg: number } | 'none' | null>(null)
  const [busy, setBusy] = useState(false)
  const findFix = () => {
    if (!base) return
    setBusy(true)
    const key = base
    const args = { base: { ...base, panelAreaM2: p.size.panelAreaM2, storageKWh: p.size.storageKWh, boxAreaM2: p.size.boxAreaM2 }, p: PANEL_SCALES, b: STORAGE_SCALES }
    run('missionFix', args, () => findLightestSystem(args.base, args.p, args.b)).then((best) => {
      setFix(best ? { ...best, key } : 'none')
      setBusy(false)
    })
  }
  const fixNow = fix === 'none' || (fix && fix.key === base) ? fix : null

  // Fırtına: en kötü sol ile fırtına öncesi ortalamanın oranı (Opportunity ~%4 görmüştü)
  const stormRatio = useMemo(() => {
    if (!result || !storm) return null
    const perDay = 24 / result.stepH
    const dayMean = (ms: number, n: number) => {
      const i0 = Math.round((ms - result.startMs) / 3600e3 / result.stepH)
      if (i0 < 0 || i0 + n * perDay > result.genKW.length) return null
      let s = 0
      for (let i = i0; i < i0 + n * perDay; i++) s += result.genKW[i]
      return s / (n * perDay)
    }
    const before = dayMean(STORM_2018.startMs - 20 * 86400e3, 15)
    const worst = dayMean(STORM_2018.peakMs - 86400e3, 3)
    return before && worst !== null ? worst / before : null
  }, [result, storm])

  const dateFmt = new Intl.DateTimeFormat(getLang() === 'en' ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  const daysFrom = (ms: number) => (ms - startMs) / 86400e3

  return (
    <section>
      <h3>{tt('Görev takvimi (gerçek tarihlerle)', 'Mission timeline (real dates)')}</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        {tt(
          'Yukarıdaki boyutlandırma yıllık ortalamaya göredir. Burada aynı panel ve batarya, seçilen tarihten itibaren güneşin gerçek konumuyla saat saat çalıştırılır.',
          'The sizing above uses annual averages. Here the same panels and battery run hour by hour with the real position of the Sun from the chosen date.',
        )}
      </p>
      <div className="row2">
        <label>
          {tt('Başlangıç (UTC)', 'Start (UTC)')}
          <input
            type="date"
            value={toDateInput(startMs)}
            onChange={(e) => {
              const v = Date.parse(e.target.value + 'T00:00:00Z')
              if (Number.isFinite(v)) setStartMs(v)
            }}
          />
        </label>
        <label>
          {tt('Süre', 'Duration')}
          <select value={days} onChange={(e) => setDays(+e.target.value)}>
            {DURATIONS.filter((d) => d !== 687 || isMars).map((d) => (
              <option key={d} value={d}>
                {d === 687 ? tt('1 Mars yılı', '1 Mars year') : `${d} ${tt('gün', 'days')}`}
              </option>
            ))}
          </select>
        </label>
        <label>
          {tt('Panel alanı', 'Panel area')}
          <select value={pScale} onChange={(e) => setPScale(+e.target.value)}>
            {PANEL_SCALES.map((s) => (
              <option key={s} value={s}>
                {s === 1 ? tt('önerilen', 'sized') : `× ${fmt(s, 2)}`} · {fmt(p.size.panelAreaM2 * s)} m²
              </option>
            ))}
          </select>
        </label>
        <label>
          {tt('Batarya', 'Battery')}
          <select value={scale} onChange={(e) => setScale(+e.target.value)}>
            {STORAGE_SCALES.map((s) => (
              <option key={s} value={s}>
                {s === 1 ? tt('önerilen', 'sized') : `× ${fmt(s, 2)}`} · {fmt(p.size.storageKWh * s)} kWh
              </option>
            ))}
          </select>
        </label>
      </div>
      {isMars && (
        <label className="check">
          <input
            type="checkbox"
            checked={storm}
            onChange={(e) => {
              setStorm(e.target.checked)
              if (e.target.checked) {
                setStartMs(STORM_2018.replayStartMs)
                setDays(STORM_2018.replayDays)
              }
            }}
          />
          {tt('2018 küresel toz fırtınasını oynat (Opportunity’yi susturan fırtına)', 'Replay the 2018 global dust storm (the one that silenced Opportunity)')}
        </label>
      )}
      {storm && result && (
        <p className="muted" style={{ marginTop: 0 }}>
          {tt('Bu noktada en yüksek toz optik derinliği', 'Peak dust optical depth here')}: <b>τ ≈ {fmt(result.tauMax, 1)}</b>.{' '}
          {stormRatio !== null &&
            tt(
              `Fırtınanın doruğunda (10 Haziran 2018) panel üretimi fırtına öncesine göre %${fmt(stormRatio * 100, 1)} düzeyine iniyor. Opportunity'nin üretimi fırtına başında 645 Wh/sol'dü, 10 Haziran'da 22 Wh/sol'e indi (≈%3,4).`,
              `At the storm peak (10 June 2018) panel output falls to ${fmt(stormRatio * 100, 1)}% of the pre-storm level. Opportunity went from 645 Wh/sol at the start of the storm to 22 Wh/sol on 10 June (≈3.4%).`,
            )}
        </p>
      )}
      {!result ? (
        <p className="warn">{tt('Bu noktada panel üretimi yok; takvim hesaplanamaz.', 'No panel output here; the timeline cannot be computed.')}</p>
      ) : (
        <>
          <div className={result.unmetH > 0 ? 'los bad' : 'los ok'}>
            {result.unmetH > 0
              ? tt(
                  `✗ Batarya ${fmtHours(result.unmetH)} boyunca yetmiyor (toplam ${fmt(result.unmetKWh)} kWh eksik). İlk kez ${dateFmt.format(new Date(result.minSocAtMs))} civarında boşalıyor.`,
                  `✗ The battery falls short for ${fmtHours(result.unmetH)} (${fmt(result.unmetKWh)} kWh missing in total). It first runs empty around ${dateFmt.format(new Date(result.minSocAtMs))}.`,
                )
              : tt(
                  `✓ ${days} gün boyunca yük kesintisiz karşılanıyor. Batarya en fazla %${fmt((1 - result.minSoc) * 100)} boşalıyor (${dateFmt.format(new Date(result.minSocAtMs))}).`,
                  `✓ The load is met without interruption for ${days} days. The battery drains at most ${fmt((1 - result.minSoc) * 100)}% (${dateFmt.format(new Date(result.minSocAtMs))}).`,
                )}
          </div>
          {result.unmetH > 0 && !fixNow && (
            <button className="primary" style={{ marginBottom: 8 }} onClick={findFix} disabled={busy}>
              {busy ? tt('Aranıyor…', 'Searching…') : tt('Kesintisiz en hafif sistemi bul', 'Find the lightest gap-free system')}
            </button>
          )}
          {fixNow && (
            <p className={fixNow === 'none' ? 'warn' : 'muted'} style={{ marginTop: 0 }}>
              {fixNow === 'none' ? (
                tt('Panel 3, batarya 3 katına çıksa bile kesinti kalıyor: burada güneş tek başına yetmiyor.', 'Gaps remain even with 3× panels and 3× battery: solar alone is not enough here.')
              ) : (
                <>
                  {tt('Bu takvimde kesintisiz çalışan en hafif bileşim', 'Lightest gap-free combination for this period')}:{' '}
                  <b>
                    {tt('panel', 'panels')} × {fmt(fixNow.p, 2)} ({fmt(p.size.panelAreaM2 * fixNow.p)} m²), {tt('batarya', 'battery')} × {fmt(fixNow.b, 2)} ({fmt(p.size.storageKWh * fixNow.b)} kWh)
                  </b>
                  , {tt('panel + yakıt hücresi', 'panels + fuel cell')} {fmtMass(fixNow.massKg)}.{' '}
                  {(fixNow.p !== pScale || fixNow.b !== scale) && (
                    <button
                      className="link"
                      style={{ marginLeft: 0 }}
                      onClick={() => {
                        setPScale(fixNow.p)
                        setScale(fixNow.b)
                      }}
                    >
                      {tt('Uygula', 'Apply')}
                    </button>
                  )}
                </>
              )}
            </p>
          )}
          {result.thermal && (
            <div className="seg" role="tablist" style={{ marginTop: 0 }}>
              <button className={view === 'energy' ? 'on' : ''} onClick={() => setView('energy')}>{tt('Enerji', 'Energy')}</button>
              <button className={view === 'temp' ? 'on' : ''} onClick={() => setView('temp')}>{tt('Sıcaklık ve ısıtıcı', 'Temperature and heater')}</button>
            </div>
          )}
          {view === 'temp' && result.thermal ? (
            <TimeChart
              startMs={result.startMs}
              stepH={result.stepH}
              line={result.thermal.surfK}
              lineRange={[Math.floor((result.thermal.minSurfK - 10) / 20) * 20, Math.ceil((result.thermal.maxSurfK + 10) / 20) * 20]}
              lineFmt={(v) => `${fmt(v - 273.15)}°`}
              lineBand
              lineColor="#ff8a65"
              lineLabel={tt('yüzey sıcaklığı (°C)', 'surface temperature (°C)')}
              area={result.thermal.heaterKW}
              areaColor="#64b5f6"
              areaLabel={tt('ısıtıcı', 'heater')}
              areaUnit="kW"
              flags={result.short}
              flagLabel={tt('yük karşılanamadı', 'load not met')}
              onPickTime={p.onJumpTime}
            />
          ) : (
          <TimeChart
            startMs={result.startMs}
            stepH={result.stepH}
            line={result.soc}
            lineLabel={tt('batarya', 'battery')}
            area={result.genKW}
            areaLabel={tt('panel gücü', 'panel power')}
            areaUnit="kW"
            areaRef={p.loadKW}
            flags={result.short}
            flagLabel={tt('yük karşılanamadı', 'load not met')}
            onPickTime={p.onJumpTime}
          />
          )}
          {view === 'temp' && result.thermal && (
            <>
              <div className="stats">
                <div className="stat">
                  <span>{fmt(result.thermal.minSurfK - 273.15)} … {fmt(result.thermal.maxSurfK - 273.15)} °C</span>
                  <small>{tt('yüzey sıcaklığı aralığı', 'surface temperature range')}</small>
                </div>
                <div className="stat">
                  <span>{fmt(result.thermal.peakHeaterW)} W</span>
                  <small>{tt('en yüksek ısıtıcı gücü', 'peak heater power')}{p.size.heaterW > 0 && ` (${tt('yıllık modelde', 'annual model')} ${fmt(p.size.heaterW)} W)`}</small>
                </div>
                <div className="stat">
                  <span>{fmt(result.thermal.heaterKWh)} kWh</span>
                  <small>{tt('ısıtmaya giden enerji', 'energy spent on heating')} · {pct(result.thermal.heaterShare, 1)} {tt('toplam tüketimin', 'of consumption')}</small>
                </div>
                <div className="stat">
                  <span>{fmt(result.thermal.panelTempMaxK - 273.15)} °C</span>
                  <small>{tt('en sıcak panel', 'hottest panel')}</small>
                </div>
              </div>
              <p className="muted" style={{ marginTop: 0 }}>
                {isMars
                  ? tt(
                      'Yüzey sıcaklığı regolitte ısı iletimiyle saat saat hesaplanır (ısıl eylemsizlik 250, atmosferden kızılötesi; kutup kışında CO₂ buzu 148 K’de tutar). Depolama kutusu 0 °C’de tutulur; ince CO₂ atmosferi yalıtımı zayıflattığı için ısıtıcı her gece çalışır.',
                      'Surface temperature is computed hour by hour with heat conduction in the regolith (thermal inertia 250, infrared from the atmosphere; CO₂ frost holds 148 K in polar winter). The storage box is kept at 0 °C; the thin CO₂ air weakens insulation, so the heater runs every night.',
                    )
                  : tt(
                      'Yüzey sıcaklığı LRO Diviner’a uyan regolit modeliyle (Hayne vd. 2017) saat saat hesaplanır: ekvatorda öğle ~110 °C, gece sonu ~−180 °C, kalıcı gölgede −250 °C. Grafikte bant gün içi aralığı, çizgi en düşük değeri gösterir. Depolama kutusu 0 °C’de tutulur; ısıtıcı gücü bataryadan çekilir.',
                      'Surface temperature is computed hour by hour with a regolith model matched to LRO Diviner (Hayne et al. 2017): ~110 °C at equatorial noon, ~−180 °C before dawn, −250 °C in permanent shadow. The band shows the range in each column, the line the minimum. The storage box is kept at 0 °C; heater power is drawn from the battery.',
                    )}
              </p>
            </>
          )}
          <div className="stats">
            {!isMars && (
              <div className="stat">
                <span>{result.firstDark ? (daysFrom(result.firstDark.atMs) < 0.05 ? tt('hemen', 'at once') : `${fmt(daysFrom(result.firstDark.atMs), 1)} ${tt('gün', 'd')}`) : '—'}</span>
                <small>
                  {result.firstDark
                    ? `${tt('ilk karanlığa kadar', 'until first darkness')} (${fmtHours(result.firstDark.hours)})`
                    : tt('görev boyunca hiç karanlık yok', 'no darkness during the mission')}
                </small>
              </div>
            )}
            <div className="stat">
              <span>{result.longestDark ? fmtHours(result.longestDark.hours) : '—'}</span>
              <small>
                {tt('en uzun karanlık', 'longest darkness')}
                {result.longestDark && ` · ${dateFmt.format(new Date(result.longestDark.atMs))}`}
              </small>
            </div>
            <div className="stat">
              <span>{pct(result.sunFraction)}</span>
              <small>{tt('bu dönemde güneş alan süre', 'time in sunlight in this period')} ({tt('yıllık', 'annual')} {pct(p.res.sunFraction)})</small>
            </div>
            <div className="stat">
              <span>{fmt(result.meanGenKW, 1)} kW</span>
              <small>{tt('ortalama panel gücü', 'mean panel power')} / {fmt(p.loadKW)} kW {tt('yük', 'load')}</small>
            </div>
          </div>
          <p className="muted">
            {tt('Karanlık dönem sayısı', 'Dark spells')}: <b>{result.darkSpells}</b>.{' '}
            {result.eclipseH > 0 && (
              <>
                {tt('Ay tutulmalarında güneşsiz geçen süre', 'Time without sun during lunar eclipses')}: <b>{fmtHours(result.eclipseH)}</b>.{' '}
              </>
            )}
            {p.onJumpTime && tt('Grafiğe tıklayınca güneş zamanı o ana gider. ', 'Click the chart to jump the sun time to that moment. ')}
            {isMars
              ? tt('Mars’ta güneşin yeri Mars24 algoritmasıyla, toz o tarihin Ls değerine göre hesaplanır.', 'On Mars the Sun follows the Mars24 algorithm and dust follows the Ls of each date.')
              : p.horizon
                ? tt('Ay kutbunda güneşin gerçek yönü LOLA arazi ufkuyla karşılaştırılır; Ay tutulmaları (Dünya gölgesi) dahildir.', 'At the lunar pole the real direction of the Sun is checked against the LOLA terrain horizon; lunar eclipses (Earth’s shadow) are included.')
                : tt('Ay tutulmaları (Dünya gölgesi) dahildir.', 'Lunar eclipses (Earth’s shadow) are included.')}
          </p>
        </>
      )}
    </section>
  )
}
