import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'

// Not: drei'nin <Html> bileşeni StrictMode'un çift mount davranışıyla uyumsuz olduğu için StrictMode kullanılmıyor.
createRoot(document.getElementById('root')!).render(<App />)
