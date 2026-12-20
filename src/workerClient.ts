import type { NasaData } from './data'
import { getLang } from './i18n'

/*
 * Arka plan işçisinin istemcisi. İşçi kurulamazsa (eski tarayıcı) çağıran taraf aynı hesabı doğrudan yapar.
 */

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void; progress?: (p: unknown) => void }

let worker: Worker | null = null
let seq = 0
const pending = new Map<number, Pending>()

/** Arka planda iş varken <html data-busy> işaretlenir (uçtan uca testler hesabın bittiğini buradan anlar) */
function markBusy() {
  if (typeof document === 'undefined') return
  if (pending.size) document.documentElement.dataset.busy = String(pending.size)
  else delete document.documentElement.dataset.busy
}

export function startWorker(d: NasaData) {
  if (worker || typeof Worker === 'undefined') return
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  } catch {
    worker = null
    return
  }
  worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string; progress?: unknown }>) => {
    const p = pending.get(e.data.id)
    if (!p) return
    if (e.data.progress !== undefined) {
      p.progress?.(e.data.progress)
      return
    }
    pending.delete(e.data.id)
    markBusy()
    if (e.data.error) p.reject(new Error(e.data.error))
    else p.resolve(e.data.result)
  }
  worker.onerror = () => {
    for (const p of pending.values()) p.reject(new Error('işçi hatası'))
    pending.clear()
    markBusy()
    worker = null
  }
  // Mars parçaları burada gerekmiyor; yalnızca Ay ve küresel haritalar kopyalanır
  void call('init', { data: { ...d, marsTiles: new Map() }, lang: getLang() })
}

export function hasWorker(): boolean {
  return worker !== null
}

export function call<T>(type: string, args: unknown, progress?: (p: unknown) => void): Promise<T> {
  if (!worker) return Promise.reject(new Error('işçi yok'))
  const id = ++seq
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject, progress })
    markBusy()
    worker!.postMessage({ id, type, args })
  })
}

/** İşçide çalıştır; işçi yoksa ya da hata verirse yerinde hesapla */
export async function run<T>(type: string, args: unknown, local: () => T, progress?: (p: unknown) => void): Promise<T> {
  if (hasWorker()) {
    try {
      return await call<T>(type, args, progress)
    } catch (e) {
      console.warn('İşçi başarısız, yerinde hesaplanıyor:', e)
    }
  }
  // Arayüzün "hesaplanıyor" durumunu çizebilmesi için bir kare bekle
  await new Promise((r) => setTimeout(r, 20))
  return local()
}
