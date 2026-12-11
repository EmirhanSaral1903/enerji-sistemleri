import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// GitHub Pages projeyi /enerji-sistemleri/ alt yolunda yayınlar; geliştirmede kök yol kullanılır.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/enerji-sistemleri/' : '/',
  plugins: [react()],
  build: {
    // three.js tek başına ~740 kB; bölünemeyen tek kütüphane olduğu için sınır onun üstünde tutulur
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      output: {
        // Büyük kütüphaneler ayrı dosyalara: uygulama kodu değişince tarayıcı bunları önbellekten kullanır
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three[\\/]/, priority: 3 },
            { name: 'r3f', test: /node_modules[\\/](@react-three|camera-controls|three-stdlib|meshline|maath|zustand|its-fine|suspend-react)/, priority: 2 },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 1 },
          ],
        },
      },
    },
  },
}))
