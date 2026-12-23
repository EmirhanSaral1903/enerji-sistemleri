import { useEffect, useMemo, useState } from 'react'
import type { NasaData } from './data'
import { fmt, tt } from './i18n'
import { checkTemperature } from './validation'

// Model doğrulaması: 119 bağımsız kutup noktasında model ↔ LRO Diviner ölçümü (tests/validation.test.ts üretir)
interface Stat {
  bias: number
  mae: number
  rmse: number
}
interface Validation {
  n: number
  stats: Record<'yatay' | 'egim' | 'egimArazi', { max: Stat; avg: Stat }>
  /** LRO'nun hiç güneş ölçmediği (kalıcı gölge) ayrı noktalar */
  shadow?: { n: number; stats: Validation['stats'] }
  /** [enlem, boylam, ölçülen en yüksek, ölçülen ort., yatay en yüksek, yatay ort., yeni en yüksek, yeni ort.] */
  points: number[][]
}

const BASE = import.meta.env?.BASE_URL ?? '/'
let cache: Promise<Validation | null> | null = null
const load = () =>
  (cache ??= fetch(`${BASE}data/validation.json`)
    .then((r) => (r.ok ? (r.json() as Promise<Validation>) : null))
    .catch(() => null))

type Kind = 'avg' | 'max'

function Scatter({ v, kind, here }: { v: Validation; kind: Kind; here?: { meas: number; model: number } | null }) {
  const W = 300
  const H = 220
  const pad = 30
  const lo = 0
  const hi = kind === 'avg' ? 200 : 300
  const x = (k: number) => pad + ((k - lo) / (hi - lo)) * (W - pad - 8)
  const y = (k: number) => H - pad - ((k - lo) / (hi - lo)) * (H - pad - 8)
  const mi = kind === 'avg' ? 3 : 2
  const old = kind === 'avg' ? 5 : 4
  const neu = kind === 'avg' ? 7 : 6
  const ticks = kind === 'avg' ? [0, 50, 100, 150, 200] : [0, 100, 200, 300]
  return (
    <svg className="valid-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tt('Model ile ölçüm karşılaştırması', 'Model vs measurement')}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={y(lo)} y2={y(hi)} stroke="#232a40" />
          <line x1={x(lo)} x2={x(hi)} y1={y(t)} y2={y(t)} stroke="#232a40" />
          <text x={x(t)} y={H - pad + 13} textAnchor="middle">{t}</text>
          <text x={pad - 4} y={y(t) + 3} textAnchor="end">{t}</text>
        </g>
      ))}
      <line x1={x(lo)} y1={y(lo)} x2={x(hi)} y2={y(hi)} stroke="#8c93a8" strokeDasharray="3 3" />
      {v.points.map((p, i) => (
        <circle key={`o${i}`} cx={x(p[mi])} cy={y(Math.min(hi, p[old]))} r={2.2} fill="#6b7390" opacity={0.55} />
      ))}
      {v.points.map((p, i) => (
        <circle key={`n${i}`} cx={x(p[mi])} cy={y(Math.min(hi, p[neu]))} r={2.4} fill="#ffcc4d" opacity={0.85} />
      ))}
      {here && <circle cx={x(here.meas)} cy={y(Math.min(hi, here.model))} r={5} fill="none" stroke="#7ff0b0" strokeWidth={2} />}
      <text x={W / 2 + 10} y={H - 4} textAnchor="middle">{tt('Diviner ölçümü (K)', 'Diviner measured (K)')}</text>
      <text x={10} y={H / 2 - 10} textAnchor="middle" transform={`rotate(-90 10 ${H / 2 - 10})`}>{tt('model (K)', 'model (K)')}</text>
    </svg>
  )
}

export function ValidationBlock({ data, lat, lon }: { data: NasaData | null; lat: number; lon: number }) {
  const [v, setV] = useState<Validation | null>(null)
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<Kind>('avg')
  useEffect(() => {
    if (open && !v) load().then(setV)
  }, [open, v])
  // Bu noktanın zemini (direk değil, zemin seviyesinden ufuk): yalnızca blok açıkken hesaplanır
  const check = useMemo(() => (open && data?.diviner ? checkTemperature(data, lat, lon) : null), [open, data, lat, lon])
  const here = check ? { meas: kind === 'avg' ? check.measAvgK : check.measMaxK, model: kind === 'avg' ? check.model.egimArazi.avgK : check.model.egimArazi.maxK } : null
  return (
    <div className="valid">
      <button className="link" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? '▾' : '▸'} {tt('Model doğrulaması: LRO Diviner ölçümleriyle karşılaştırma', 'Model validation against LRO Diviner measurements')}
      </button>
      {open && !v && <p className="muted">{tt('Yükleniyor…', 'Loading…')}</p>}
      {open && v && (
        <>
          <div className="seg" role="group">
            <button className={kind === 'avg' ? 'on' : ''} onClick={() => setKind('avg')}>
              {tt('Yıllık ortalama', 'Annual mean')}
            </button>
            <button className={kind === 'max' ? 'on' : ''} onClick={() => setKind('max')}>
              {tt('Yıllık en yüksek', 'Annual peak')}
            </button>
          </div>
          <Scatter v={v} kind={kind} here={here} />
          <div className="valid-legend">
            <span><i style={{ background: '#6b7390' }} />{tt('eski: yatay zemin', 'old: flat ground')}</span>
            <span><i style={{ background: '#ffcc4d' }} />{tt('yeni: eğim + çevre arazi ışınımı', 'new: slope + terrain radiation')}</span>
            {here && <span><i className="ring" />{tt('bu nokta', 'this spot')}</span>}
          </div>
          {check && (
            <p className="valid-here">
              {tt('Bu noktada zemin', 'Ground at this spot')}: Diviner <b>{fmt(here!.meas)} K</b> · {tt('model', 'model')} <b>{fmt(here!.model)} K</b>{' '}
              ({tt('eski yatay model', 'old flat model')} {fmt(kind === 'avg' ? check.model.yatay.avgK : check.model.yatay.maxK)} K)
            </p>
          )}
          <table className="valid-table">
            <thead>
              <tr>
                <th />
                <th>{tt('ort. mutlak fark', 'mean abs. error')}</th>
                <th>{tt('sistematik fark', 'bias')}</th>
                <th>RMSE</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['yatay', tt('Yatay zemin', 'Flat ground')],
                  ['egim', tt('+ eğim', '+ slope')],
                  ['egimArazi', tt('+ arazi ışınımı', '+ terrain radiation')],
                ] as const
              ).map(([k, label]) => {
                const s = v.stats[k][kind]
                return (
                  <tr key={k} className={k === 'egimArazi' ? 'best' : ''}>
                    <td>{label}</td>
                    <td>{fmt(s.mae)} K</td>
                    <td>{s.bias > 0 ? '+' : ''}{fmt(s.bias)} K</td>
                    <td>{fmt(s.rmse)} K</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {v.shadow && (
            <p className="valid-here">
              {tt(`Kalıcı gölgedeki ${v.shadow.n} ayrı noktada ort. mutlak fark`, `Mean abs. error at ${v.shadow.n} separate permanently shadowed points`)}:{' '}
              <b>{fmt(v.shadow.stats.egimArazi[kind].mae)} K</b> ({tt('yatay zeminde', 'flat ground')} {fmt(v.shadow.stats.yatay[kind].mae)} K)
            </p>
          )}
          <p className="muted">
            {tt(
              `İki kutupta 85°–89,7° arasından rastgele seçilen ${v.n} noktada model, LOLA arazisinden hesaplanan ufuk ve zemin eğimiyle iki yıl saat saat çalıştırıldı ve Diviner Kutup Kaynak Ürünü'nün (Paige vd. 2010, ~480 m) yıllık ortalama ve en yüksek sıcaklığıyla karşılaştırıldı. Çevre arazi ışınımının tek katsayısı başka 140 noktada seçildi; bu noktalar onu hiç görmedi. Diviner'ın en yüksek sıcaklığı 255 K'de kırpılı olduğundan model de kırpıldı. Kalıcı gölgede hata büyür: 240 m arazi modeli küçük ölçekli gölgeleri tam çözemez.`,
              `At ${v.n} random points between 85° and 89.7° at both poles the model was run hour by hour for two years with the horizon and ground slope from LOLA terrain, then compared with the annual mean and peak temperature of the Diviner Polar Resource Product (Paige et al. 2010, ~480 m). The single terrain-radiation coefficient was chosen on a different set of 140 points; these points never saw it. Diviner's peak temperature is clipped at 255 K, so the model is clipped too. Errors grow in permanent shadow: the 240 m terrain model cannot fully resolve small-scale shadows.`,
            )}
          </p>
        </>
      )}
    </div>
  )
}
