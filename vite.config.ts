/// <reference types="node" />
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { elemSize, packBin } from './src/packbin'

/**
 * Derleme sonunda:
 *  - dist/data altındaki her .bin için delta + gzip sıkıştırılmış .bin.dz üretir (bkz. src/packbin.ts)
 *  - service worker'ın kurulumda önbelleğe alacağı dosya listesini (precache.json) yazar ve sw.js'teki sürümü
 *    bu listenin özetiyle değiştirir: her yeni yayında eski önbellekler silinir
 */
function packData(): Plugin {
  let outDir = 'dist'
  return {
    name: 'pack-data',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir
    },
    closeBundle() {
      const walk = (dir: string) => {
        for (const f of readdirSync(dir)) {
          const p = join(dir, f)
          if (statSync(p).isDirectory()) walk(p)
          else if (f.endsWith('.bin')) {
            const raw = readFileSync(p)
            writeFileSync(p + '.dz', gzipSync(packBin(new Uint8Array(raw), elemSize(f)), { level: 9 }))
          }
        }
      }
      walk(join(outDir, 'data'))

      const assets = readdirSync(join(outDir, 'assets')).map((f) => `assets/${f}`)
      // Açılışta gereken veri (Mars 16 ppd parçaları hariç; onlar kullanıldıkça önbelleğe girer)
      const data = readdirSync(join(outDir, 'data'))
        .filter((f) => f.endsWith('.dz') || f.endsWith('.json'))
        .map((f) => `data/${f}`)
      const textures = readdirSync(join(outDir, 'textures')).map((f) => `textures/${f}`)
      const list = { assets: ['', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', ...assets], data: [...data, ...textures] }
      writeFileSync(join(outDir, 'precache.json'), JSON.stringify(list))
      const version = createHash('sha1').update(JSON.stringify(list)).digest('hex').slice(0, 10)
      const sw = join(outDir, 'sw.js')
      writeFileSync(sw, readFileSync(sw, 'utf8').replace("const VERSION = 'dev'", `const VERSION = '${version}'`))
    },
  }
}

// GitHub Pages projeyi /enerji-sistemleri/ alt yolunda yayınlar (vite preview de aynı yolu kullanır); geliştirmede kök yol.
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/enerji-sistemleri/' : '/',
  plugins: [react(), packData()],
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
