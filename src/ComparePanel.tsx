import { bestIndex, download, drawCompareImage, METRICS, rowSubtitle, rowTitle, toCsv, type CompareRow } from './compare'
import { tt } from './i18n'

interface Props {
  rows: CompareRow[]
  setRows: (r: CompareRow[]) => void
  onGo: (r: CompareRow) => void
  onClose: () => void
}

export const MAX_COMPARE = 6

export function ComparePanel({ rows, setRows, onGo, onClose }: Props) {
  const stamp = new Date().toISOString().slice(0, 10)
  return (
    <aside className="panel compare-panel">
      <button className="close" onClick={onClose} aria-label={tt('Kapat', 'Close')}>×</button>
      <div className="panel-eyebrow">{tt('Ay ve Mars', 'Moon and Mars')}</div>
      <h2>⚖ {tt('Yan yana karşılaştırma', 'Side-by-side comparison')}</h2>
      {rows.length === 0 ? (
        <p className="note">
          {tt(
            'Henüz yer eklenmedi. Bir noktayı analiz ederken "Karşılaştırmaya ekle" düğmesine bas; Ay ve Mars noktaları aynı tabloda yer alabilir.',
            'No sites yet. While analysing a point, press "Add to comparison"; Moon and Mars sites can share the table.',
          )}
        </p>
      ) : (
        <>
          <p className="note">
            {tt(
              'Her sütun, eklendiği andaki panel tipi, yükseklik, yük ve taşıma maliyetiyle hesaplanmıştır. ★ en iyi değeri gösterir.',
              'Each column uses the panel type, height, load and delivery cost at the time it was added. ★ marks the best value.',
            )}
          </p>
          <div className="compare-scroll">
            <table className="compare">
              <thead>
                <tr>
                  <th />
                  {rows.map((r) => (
                    <th key={r.id}>
                      <button className="link" style={{ marginLeft: 0 }} onClick={() => onGo(r)} title={tt('Bu noktaya git', 'Go to this site')}>
                        {rowTitle(r)}
                      </button>
                      <button className="link" onClick={() => setRows(rows.filter((x) => x.id !== r.id))} aria-label={tt('Çıkar', 'Remove')}>
                        ✕
                      </button>
                      <div className="sub">{rowSubtitle(r)}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {METRICS.map((m) => {
                  const b = bestIndex(rows, m)
                  return (
                    <tr key={m.csv}>
                      <td>{m.label}</td>
                      {rows.map((r, i) => (
                        <td key={r.id} className={i === b ? 'best' : ''}>
                          {m.format(m.value(r))}
                          {i === b ? ' ★' : ''}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="site-actions" style={{ marginTop: 12 }}>
            <button onClick={() => download(`enerji-karsilastirma-${stamp}.csv`, new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }))}>
              ⬇ CSV
            </button>
            <button onClick={() => drawCompareImage(rows).toBlob((b) => b && download(`enerji-karsilastirma-${stamp}.png`, b), 'image/png')}>
              ⬇ {tt('Görsel (PNG)', 'Image (PNG)')}
            </button>
            <button onClick={() => setRows([])}>{tt('Temizle', 'Clear')}</button>
          </div>
          {rows.length >= MAX_COMPARE && (
            <p className="muted">{tt(`En fazla ${MAX_COMPARE} yer karşılaştırılabilir; yeni eklenen en eskisinin yerini alır.`, `Up to ${MAX_COMPARE} sites; a new one replaces the oldest.`)}</p>
          )}
        </>
      )}
    </aside>
  )
}
