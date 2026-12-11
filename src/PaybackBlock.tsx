import { ECON, fmtYears as years, payback, type MassItem } from './economics'
import { fmt, fmtMass, fmtMoney, tt } from './i18n'

interface Props {
  items: MassItem[]
  totalKg: number
  /** Yılda üretilen su ve (aynı enerjiyle) yakıt, kg */
  waterKgYr: number
  propellantKgYr: number
  /** Yakıt modu için elektroliz donanımının ek kütlesi */
  electrolysisKg: number
  costPerKg: number
}

/** İstasyonun taşıma kütlesi ve su / yakıt başa baş süresi */
export function PaybackBlock({ items, totalKg, waterKgYr, propellantKgYr, electrolysisKg, costPerKg }: Props) {
  const w = payback(totalKg, waterKgYr, costPerKg)
  const p = payback(totalKg + electrolysisKg, propellantKgYr, costPerKg)
  const good = w.years <= 2
  return (
    <div className="payback">
      <h4>⚖ {tt('Başa baş: getirmek mi, yerinde üretmek mi?', 'Break-even: ship it or make it?')}</h4>
      <table>
        <tbody>
          {items.map((it) => (
            <tr key={it.key}>
              <td>{it.label}</td>
              <td>{fmtMass(it.kg)}</td>
            </tr>
          ))}
          <tr className="total">
            <td>{tt('İstasyonu Dünya’dan taşımak', 'Shipping the station from Earth')}</td>
            <td>
              {fmtMass(totalKg)} · {fmtMoney(w.stationCost)}
            </td>
          </tr>
        </tbody>
      </table>
      <div className="stats">
        <div className="stat">
          <span className={good ? 'gain' : w.years > ECON.lifeYears ? 'loss' : undefined}>{years(w.years)}</span>
          <small>{tt('su olarak başa baş', 'break-even as water')} ({fmtMass(waterKgYr)}/{tt('yıl', 'yr')})</small>
        </div>
        <div className="stat">
          <span className={p.years > ECON.lifeYears ? 'loss' : undefined}>{years(p.years)}</span>
          <small>
            {tt('yakıt olarak', 'as propellant')} ({fmtMass(propellantKgYr)}/{tt('yıl', 'yr')}, +{fmtMass(electrolysisKg)} {tt('elektroliz', 'electrolysis')})
          </small>
        </div>
        <div className="stat">
          <span>{fmtMoney(w.localPerKg)}</span>
          <small>
            {tt(`yerinde 1 kg su (${ECON.lifeYears} yılda)`, `per kg of local water (over ${ECON.lifeYears} years)`)} · {tt('getirmek', 'shipping')} {fmtMoney(costPerKg)}
          </small>
        </div>
        <div className="stat">
          <span>{fmt(w.advantage, 1)}×</span>
          <small>{tt(`${ECON.lifeYears} yılda istasyon kütlesinin kaç katı su`, `water over ${ECON.lifeYears} years vs station mass`)}</small>
        </div>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>
        {tt(
          `Yalnızca taşıma maliyeti sayılır; bu yüzden başa baş süresi fiyattan bağımsızdır: istasyon kütlesi ÷ yıllık üretim. ${ECON.lifeYears} yılda Dünya’dan getirilmesi gerekmeyen su ${fmtMoney(w.avoidedCost)} eder. Kütleler kavram çalışmalarının mertebesinde kaba varsayımlardır (kule 30 kg/m, lazer 8 kg/kW, fabrika 300 kg + 40 kg/kW, gezgin 500 kg); donanım üretimi ve işletme dahil değildir.`,
          `Only delivery cost is counted, so break-even does not depend on price: station mass ÷ annual output. Over ${ECON.lifeYears} years the water that no longer has to be shipped is worth ${fmtMoney(w.avoidedCost)}. Masses are rough concept-study assumptions (tower 30 kg/m, laser 8 kg/kW, plant 300 kg + 40 kg/kW, rover 500 kg); hardware cost and operations are excluded.`,
        )}
      </p>
    </div>
  )
}
