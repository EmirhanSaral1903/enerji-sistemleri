import { useMemo, useState } from 'react'
import type { Pt } from './beam'
import type { NasaData } from './data'
import { fmt, pct, tt } from './i18n'
import { ICE_STRONG, MARS_ISRU, marsWaterEnergy, sampleMarsIce, surveyMarsIce } from './marsIce'
import { MarsIceMap } from './MarsIceMap'
import type { SimResult } from './solar'

interface Props {
  data: NasaData
  pick: Pt
  res: SimResult
  onPick: (lat: number, lon: number) => void
}

const fmtC = (c: number | null) => (c === null ? '—' : `${c >= 0 ? '+' : '−'}${fmt(Math.abs(c), 2)}`)
const word = (c: number | null) =>
  c === null
    ? tt('veri yok', 'no data')
    : c >= ICE_STRONG
      ? tt('buzla güçlü tutarlı', 'strongly consistent with ice')
      : c > 0
        ? tt('buzla zayıf tutarlı', 'weakly consistent with ice')
        : c > -ICE_STRONG
          ? tt('belirsiz', 'uncertain')
          : tt('buzla tutarsız', 'inconsistent with ice')

/** Mars analiz panelinde SWIM su buzu ve yerinde su üretimi bölümü */
export function MarsIceBlock({ data, pick, res, onPick }: Props) {
  const [layer, setLayer] = useState<'0_1' | '1_5'>('0_1')
  const [waterWt, setWaterWt] = useState(MARS_ISRU.waterWt)
  const here = sampleMarsIce(data, pick.lat, pick.lon)
  const survey = useMemo(() => surveyMarsIce(data, pick, 100), [data, pick])
  if (!here || !survey)
    return (
      <section>
        <h3>{tt('Su buzu (NASA SWIM)', 'Water ice (NASA SWIM)')}</h3>
        <p className="muted">
          {tt(
            'SWIM buz haritası 60° K ile 60° G arasını kapsar. Daha yüksek enlemlerde buz kutup başlıklarında ve hemen yüzeyin altındadır (Phoenix 68° K’de 5 cm altında buz buldu).',
            'The SWIM ice map covers 60° N to 60° S. At higher latitudes ice lies in the polar caps and just below the surface (Phoenix found ice 5 cm down at 68° N).',
          )}
        </p>
      </section>
    )
  const target = survey.nearest ?? survey.nearestDeep
  const water = target ? marsWaterEnergy(target, { ...MARS_ISRU, waterWt }) : null
  // 100 m² panelin yıllık ortalama elektriği suya giderse
  const kw100 = (res.meanElectric * 100) / 1000
  return (
    <section>
      <h3>{tt('Su buzu ve yerinde üretim (NASA SWIM)', 'Water ice and in-situ production (NASA SWIM)')}</h3>
      <p>
        {tt('Bu noktada buz tutarlılığı', 'Ice consistency here')}: 0–1 m <b>{fmtC(here.c01)}</b> ({word(here.c01)}) · 1–5 m <b>{fmtC(here.c15)}</b> ({word(here.c15)}).
      </p>
      <div className="stats">
        <div className="stat">
          <span>{fmt(survey.strongKm2)} km²</span>
          <small>{tt('100 km içinde ilk 1 metrede buzla güçlü tutarlı alan', 'area within 100 km strongly consistent with ice in the top metre')} (≥ {fmt(ICE_STRONG, 1)})</small>
        </div>
        <div className="stat">
          <span>{pct(survey.positiveFraction)}</span>
          <small>{tt('çevrenin buzla tutarlı kısmı (0–1 m)', 'share of surroundings consistent with ice (0–1 m)')}</small>
        </div>
        <div className="stat">
          <span>{survey.nearest ? `${fmt(survey.nearest.km)} km` : '—'}</span>
          <small>{tt('kazıyla ulaşılan (0–1 m) güçlü buza uzaklık', 'distance to strong shallow (0–1 m) ice')}</small>
        </div>
        <div className="stat">
          <span>{survey.nearestDeep ? `${fmt(survey.nearestDeep.km)} km` : '—'}</span>
          <small>{tt('sondajla ulaşılan (1–5 m) güçlü buza uzaklık', 'distance to strong drillable (1–5 m) ice')}</small>
        </div>
      </div>
      <div className="seg" style={{ marginBottom: 0 }}>
        <button className={layer === '0_1' ? 'on' : ''} onClick={() => setLayer('0_1')}>0–1 m</button>
        <button className={layer === '1_5' ? 'on' : ''} onClick={() => setLayer('1_5')}>1–5 m</button>
      </div>
      <MarsIceMap
        data={data}
        center={pick}
        spanDeg={8}
        layer={layer}
        markers={[{ ...pick, color: '#00e5ff' }, ...(target ? [{ ...target.pt, color: '#ffffff', label: tt('b', 'i') }] : [])]}
        line={target && target.km > 1 ? { a: pick, b: target.pt, color: '#ffcc4d' } : null}
        onPick={onPick}
        caption={tt('tıklayarak nokta seç', 'click to pick a point')}
      />
      {water && target && (
        <>
          <label style={{ marginTop: 12 }}>
            {tt('Buzlu zemindeki su (ağırlıkça)', 'Water in the icy ground (by mass)')}: <b>%{fmt(waterWt * 100)}</b>
            <input type="range" min={0.05} max={0.95} step={0.05} value={waterWt} onChange={(e) => setWaterWt(+e.target.value)} />
          </label>
          <table>
            <tbody>
              <tr><td>{tt('1 kg su için kazılan zemin', 'Ground dug per kg of water')}</td><td>{fmt(water.regolithKg, 1)} kg</td></tr>
              <tr><td>{tt('· ısıtma', '· heating')} (200 → 373 K)</td><td>{fmt(water.heatKWh, 2)} kWh</td></tr>
              <tr><td>{tt('· buharlaştırma', '· vaporisation')}</td><td>{fmt(water.sublimationKWh, 2)} kWh</td></tr>
              <tr><td>{tt('· kazı', '· excavation')} ({target.c01 >= ICE_STRONG ? tt('~0,3 m örtü', '~0.3 m overburden') : tt('~1,5 m örtü, sondaj', '~1.5 m overburden, drilling')})</td><td>{fmt(water.excavationKWh, 3)} kWh</td></tr>
              <tr className="total"><td>{tt('1 kg su', '1 kg of water')}</td><td>{fmt(water.kWhPerKg, 2)} kWh</td></tr>
              <tr><td>{tt('Elektrolizle (O₂ + H₂)', 'Electrolysed (O₂ + H₂)')}</td><td>{fmt(water.withElectrolysisKWh, 1)} kWh/kg</td></tr>
            </tbody>
          </table>
          <div className="los ok" style={{ marginTop: 10 }}>
            {tt(
              `Bu noktada 100 m² panel yılda ortalama ${fmt(kw100, 1)} kW üretir; tamamı suya giderse yılda yaklaşık ${fmt((kw100 * 8766) / water.kWhPerKg / 1000, 1)} ton su ya da ${fmt((kw100 * 8766) / water.withElectrolysisKWh / 1000, 1)} ton roket yakıtı (oksijen + hidrojen). Starship'in dönüş için Mars'ta üretmesi gereken ~1.000 ton metan-oksijen için atmosferdeki CO₂ ile birlikte yüzlerce ton su gerekir.`,
              `At this spot 100 m² of panels average ${fmt(kw100, 1)} kW; if all of it goes to water, that is about ${fmt((kw100 * 8766) / water.kWhPerKg / 1000, 1)} t of water or ${fmt((kw100 * 8766) / water.withElectrolysisKWh / 1000, 1)} t of propellant (oxygen + hydrogen) per year. The ~1,000 t of methane-oxygen a Starship needs to return would take hundreds of tonnes of water together with atmospheric CO₂.`,
            )}
          </div>
        </>
      )}
      <p className="muted">
        {tt(
          'SWIM (Morgan vd. 2021) nötron, ısıl, jeomorfoloji ve radar verilerini birleştirerek her 3 km’lik hücre için buzla tutarlılığı −1 ile +1 arasında verir; buz miktarı ya da olasılığı değildir. Burada 0,25°’lik (~15 km) ortalamaya indirgenmiştir. Orta enlem buzu çoğunlukla gözeneklerden fazla, neredeyse saf buz katmanlarıdır (Dundas vd. 2018); varsayılan %50 su.',
          'SWIM (Morgan et al. 2021) combines neutron, thermal, geomorphic and radar data to give an ice consistency from −1 to +1 for each 3 km cell; it is not an amount or a probability. Here it is averaged to 0.25° (~15 km). Mid-latitude ice is mostly excess ice, nearly pure layers (Dundas et al. 2018); 50% water by default.',
        )}
      </p>
    </section>
  )
}
