import { tt } from './i18n'

export interface TourStep {
  title: string
  text: string
  /** Adım açılınca uygulama durumunu kurar (kamera, panel, mod) */
  run: () => void
}

interface Props {
  steps: TourStep[]
  index: number
  setIndex: (i: number | null) => void
}

export function Tour({ steps, index, setIndex }: Props) {
  const s = steps[index]
  const go = (i: number) => {
    steps[i].run()
    setIndex(i)
  }
  return (
    <div className="tour" role="dialog" aria-label={tt('Tanıtım turu', 'Guided tour')}>
      <div className="tour-head">
        <span className="tour-count">
          {index + 1} / {steps.length}
        </span>
        <b>{s.title}</b>
        <button className="close" onClick={() => setIndex(null)} aria-label={tt('Turu kapat', 'Close tour')}>
          ×
        </button>
      </div>
      <p>{s.text}</p>
      <div className="tour-dots">
        {steps.map((_, i) => (
          <button key={i} className={i === index ? 'on' : ''} onClick={() => go(i)} aria-label={`${i + 1}`} />
        ))}
      </div>
      <div className="tour-actions">
        <button onClick={() => go(index - 1)} disabled={index === 0}>
          ← {tt('Geri', 'Back')}
        </button>
        {index < steps.length - 1 ? (
          <button className="next" onClick={() => go(index + 1)}>
            {tt('İleri', 'Next')} →
          </button>
        ) : (
          <button className="next" onClick={() => setIndex(null)}>
            {tt('Bitir', 'Finish')} ✓
          </button>
        )}
      </div>
    </div>
  )
}

/** İlk ziyarette turu öneren küçük kart */
export function TourOffer({ onStart, onDismiss }: { onStart: () => void; onDismiss: () => void }) {
  return (
    <div className="tour offer">
      <p>
        <b>{tt('İlk kez mi buradasın?', 'First time here?')}</b>{' '}
        {tt('Bir dakikalık turla Ay’ın güney kutbundan Mars’taki toz fırtınasına kadar öne çıkan her şeyi gör.', 'Take a one-minute tour from the lunar south pole to the dust storm on Mars.')}
      </p>
      <div className="tour-actions">
        <button onClick={onDismiss}>{tt('Hayır, teşekkürler', 'No thanks')}</button>
        <button className="next" onClick={onStart}>
          {tt('Turu başlat', 'Start the tour')} →
        </button>
      </div>
    </div>
  )
}
