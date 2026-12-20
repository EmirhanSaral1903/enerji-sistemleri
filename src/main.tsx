import { createRoot } from 'react-dom/client'
import App from './App'
// Yazı tipleri paketle birlikte sunulur (çevrimdışı çalışır, dış sunucuya istek gitmez); Türkçe için latin-ext
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource/barlow-condensed/latin-ext-600.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-ext-400.css'
import './index.css'

// Not: drei'nin <Html> bileşeni StrictMode'un çift mount davranışıyla uyumsuz olduğu için StrictMode kullanılmıyor.
createRoot(document.getElementById('root')!).render(<App />)

// Yayında çevrimdışı çalışma: veri ve kod ilk açılıştan sonra önbellekten gelir (public/sw.js)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch((e) => console.warn('Service worker kaydedilemedi:', e))
  })
}
