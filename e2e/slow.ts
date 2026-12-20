/*
 * Zaman bütçesi çarpanı. CI'daki temiz makinede 1; yerelde (pille çalışan dizüstü, arka planda başka uygulamalar)
 * yazılım WebGL'i ve yıllık simülasyonlar birkaç kat yavaşlayabildiğinden 2,5. E2E_SLOW ile değiştirilebilir.
 */
export const SLOW = Number(process.env.E2E_SLOW ?? (process.env.CI ? 1 : 2.5))
export const ms = (base: number) => Math.round(base * SLOW)
