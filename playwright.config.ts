import { defineConfig, devices } from '@playwright/test'
import { ms } from './e2e/slow'

/*
 * Uçtan uca arayüz testleri (e2e/*.e2e.ts). Yayın derlemesi (vite build) GitHub Pages ile aynı alt yolda
 * vite preview ile sunulur; böylece service worker ve çevrimdışı çalışma da sınanır.
 * Çalıştırma: npm run build && npm run e2e
 */
const PORT = 4179
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  timeout: ms(90_000),
  expect: { timeout: ms(20_000) },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/enerji-sistemleri/`,
    locale: 'tr-TR',
    viewport: { width: 1280, height: 860 },
    trace: 'retain-on-failure',
    // Başsız Chromium'da WebGL için yazılım çiziciyi aç
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], locale: 'tr-TR', viewport: { width: 1280, height: 860 } } }],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/enerji-sistemleri/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
