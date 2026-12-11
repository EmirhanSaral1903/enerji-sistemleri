import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// GitHub Pages proje sitesi /<depo-adı>/ altında yayınlanır
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/enerji-sistemleri/' : '/',
  plugins: [react()],
}))
