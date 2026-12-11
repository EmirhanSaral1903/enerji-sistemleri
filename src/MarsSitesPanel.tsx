import { useEffect, useState } from 'react'
import type { Pt } from './beam'
import type { NasaData } from './data'
import { fmt, fmtHours, fmtLatLon, fmtMass, tt } from './i18n'
import { analyzeMarsSite, ICE_STRONG, MARS_EDL_MAX_M, MARS_SCORE_WEIGHTS, MARS_SITES, type MarsSiteAnalysis } from './marsIce'
import { MarsIceMap } from './MarsIceMap'
import { fmtYears } from './economics'
import { run } from './workerClient'

interface Props {
  data: NasaData
  onAnalyze: (p: Pt, name: string, note: string, elevationM: number) => void
  onClose: () => void
}

export const MARS_SITE_COLOR = '#ff9f6b'

const fmtC = (c: number | null | undefined) => (c == null ? '—' : `${c >= 0 ? '+' : '−'}${fmt(Math.abs(c), 2)}`)

export function MarsSitesPanel({ data, onAnalyze, onClose }: Props) {
  const [rows, setRows] = useState<MarsSiteAnalysis[] | null>(null)
  const [layer, setLayer] = useState<'0_1' | '1_5'>('1_5')
  useEffect(() => {
    let live = true
    run('marsSites', null, () => MARS_SITES.map((s) => analyzeMarsSite(data, s))).then((all) => {
      if (!live) return
      const local = all.map((a) => ({ ...a, site: MARS_SITES.find((s) => s.id === a.site.id) ?? a.site }))
      setRows(local.sort((a, b) => b.score - a.score))
    })
    return () => {
      live = false
    }
  }, [data])
  const w = MARS_SCORE_WEIGHTS
  return (
    <aside className="panel">
      <button className="close" onClick={onClose} aria-label={tt('Kapat', 'Close')}>×</button>
      <div className="panel-eyebrow">{tt('Mars · İnsanlı iniş', 'Mars · Human landing')}</div>
      <h2>🧑‍🚀 {tt('İnsanlı iniş bölgesi adayları', 'Human landing site candidates')}</h2>
      <p className="note">
        {tt(
          `NASA'nın 2015 insanlı iniş bölgesi çalıştayında önerilen keşif bölgeleri ve SWIM'in öne çıkardığı orta enlem buz ovaları; karşılaştırma için Jezero ve Gale. Bileşik puan: su buzu %${w.ice * 100} (100 km içinde SWIM tutarlılığı ve uzaklık; 1–5 m sondaj buzu %75 sayılır), güneş %${w.sun * 100} (toz iklimiyle yatay panele yıllık ortalama), toz %${w.dust * 100} (düşük optik derinlik).`,
          `Exploration zones proposed at NASA's 2015 human landing site workshop and mid-latitude ice plains highlighted by SWIM; Jezero and Gale for comparison. Combined score: water ice ${w.ice * 100}% (SWIM consistency and distance within 100 km; 1–5 m drill ice counts 75%), sun ${w.sun * 100}% (annual mean on a horizontal panel with the dust climate), dust ${w.dust * 100}% (low optical depth).`,
        )}
      </p>
      <div className="seg" style={{ marginBottom: 0 }}>
        <button className={layer === '0_1' ? 'on' : ''} onClick={() => setLayer('0_1')}>0–1 m</button>
        <button className={layer === '1_5' ? 'on' : ''} onClick={() => setLayer('1_5')}>1–5 m</button>
      </div>
      <MarsIceMap
        data={data}
        bounds={{ lat0: -60, lat1: 60, lon0: -180, lon1: 180 }}
        width={360}
        layer={layer}
        markers={MARS_SITES.map((s, i) => ({ ...s.pt, color: MARS_SITE_COLOR, label: String(i + 1) }))}
        caption={tt('numaralar aşağıdaki bölgeler', 'numbers match the sites below')}
      />
      {!rows ? (
        <p className="muted">{tt('Bölgeler MOLA ve SWIM verisiyle analiz ediliyor…', 'Analysing the sites with MOLA and SWIM data…')}</p>
      ) : (
        <ol className="site-list" style={{ marginTop: 12 }}>
          {rows.map((r) => (
            <SiteCard key={r.site.id} r={r} onAnalyze={onAnalyze} />
          ))}
        </ol>
      )}
      <p className="muted">
        {tt(
          `Noktalar bölgeleri temsil eden yaklaşık konumlardır, resmi iniş noktası değildir. İniş için atmosferde yavaşlamaya yetecek hava gerekir; MOLA'ya göre +${fmt(MARS_EDL_MAX_M / 1000)} km'nin üstü işaretlenir. Su enerjisi için varsayım: ağırlıkça %50 su, 200 K zemin. SWIM tutarlılığı buz miktarı değildir.`,
          `Points are approximate positions representing the regions, not official landing sites. Landing needs enough air to slow down; anything above +${fmt(MARS_EDL_MAX_M / 1000)} km (MOLA) is flagged. Water energy assumes 50% water by mass and 200 K ground. SWIM consistency is not an ice amount.`,
        )}
      </p>
    </aside>
  )
}

function SiteCard({ r, onAnalyze }: { r: MarsSiteAnalysis; onAnalyze: Props['onAnalyze'] }) {
  const n = MARS_SITES.findIndex((s) => s.id === r.site.id) + 1
  const s = r.survey
  const high = r.elevationM > MARS_EDL_MAX_M
  return (
    <li>
      <div className="site-head">
        <span className="rank" style={{ background: MARS_SITE_COLOR }}>{n}</span>
        <b>{r.site.name}</b>
        <b className="mass" title={tt('bileşik puan', 'combined score')}>{fmt(r.score * 100)} {tt('puan', 'pts')}</b>
      </div>
      <div className="site-facts">
        <span className="coords">
          {fmtLatLon(r.site.pt.lat, r.site.pt.lon)} · MOLA {fmt(r.elevationM)} m{high && ` ⚠ ${tt('iniş için yüksek', 'high for landing')}`}
        </span>
        <span className="muted">{r.site.note}</span>
        <span>
          ❄ {tt('Buz tutarlılığı', 'Ice consistency')} 0–1 m <b>{fmtC(r.here?.c01)}</b> · 1–5 m <b>{fmtC(r.here?.c15)}</b>
        </span>
        <span>
          {s?.nearest ? (
            <><b>{fmt(s.nearest.km)} km</b> {tt('kazılabilir güçlü buz (0–1 m)', 'to strong diggable ice (0–1 m)')} · {fmt(s.strongKm2)} km²</>
          ) : s?.nearestDeep ? (
            <><b>{fmt(s.nearestDeep.km)} km</b> {tt('sondajla güçlü buz (1–5 m)', 'to strong drill ice (1–5 m)')}</>
          ) : (
            tt(`100 km içinde güçlü (≥ ${fmt(ICE_STRONG, 1)}) buz yok`, `no strong (≥ ${fmt(ICE_STRONG, 1)}) ice within 100 km`)
          )}
          {r.waterKWhPerKg !== null && ` · ${fmt(r.waterKWhPerKg, 2)} kWh/kg ${tt('su', 'water')}`}
        </span>
        <span>
          ☀ <b>{fmt(r.meanW)} W/m²</b> {tt('yıllık ortalama (yatay)', 'annual mean (horizontal)')} · {tt('toz τ', 'dust τ')} {fmt(r.tauMean, 2)} ({tt('en çok', 'max')} {fmt(r.tauMax, 1)}) · {tt('en uzun gece', 'longest night')} {fmtHours(r.longestDarkH)}
        </span>
        {r.station && (
          <span>
            💧 {tt('10 kW güneş enerjili su fabrikası', '10 kW solar water plant')}: <b>{fmt(r.station.waterKgYr / 1000, 1)} t</b>/{tt('yıl', 'yr')} · {fmtMass(r.station.massKg)} ·{' '}
            {tt('başa baş', 'break-even')} <b>{fmtYears(r.station.paybackYears)}</b>
          </span>
        )}
        <span className="muted">
          {tt('100 kW sürekli güç için', 'For 100 kW continuous')} ≈ {fmt(r.panelM2For100kW)} m² {tt('panel', 'of panels')} · {tt('puan', 'score')}: {tt('buz', 'ice')} {fmt(r.parts.ice * 100)}, {tt('güneş', 'sun')} {fmt(r.parts.sun * 100)}, {tt('toz', 'dust')} {fmt(r.parts.dust * 100)}
        </span>
      </div>
      <div className="site-actions">
        <button onClick={() => onAnalyze(r.site.pt, r.site.name, r.site.note, r.elevationM)}>{tt('İncele', 'Analyse')}</button>
      </div>
    </li>
  )
}
