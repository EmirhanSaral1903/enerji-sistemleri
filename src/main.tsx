import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'

// Not: drei'nin <Html> bileşeni StrictMode'un çift mount davranışıyla uyumsuz olduğu için StrictMode kullanılmıyor.
createRoot(document.getElementById('root')!).render(<App />)

// Yayında çevrimdışı çalışma: veri ve kod ilk açılıştan sonra önbellekten gelir (public/sw.js)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch((e) => console.warn('Service worker kaydedilemedi:', e))
  })
}
