/// <reference lib="webworker" />
/*
 * Ağır hesaplar için arka plan işçisi: arayüz donmadan çalışır. NASA verisi açılışta bir kez kopyalanır.
 * İletiler: { id, type, args } → { id, result } | { id, error } | { id, progress }
 */
import type { NasaData } from './data'
import { setLang, type Lang } from './i18n'
import { suggestTower } from './route'
import { analyzeRegion, ARTEMIS_REGIONS } from './artemis'
import { simulateTraverse, type TraverseInput } from './traverse'
import { findLightestSystem, type MissionInput } from './mission'
import { candidateStream, evaluateSite, rankSites, type SiteQuery, type SiteResult } from './siteFinder'
import type { BeamConfig, Pt } from './beam'
import { planRoute, type PlanOptions } from './pathfind'
import { simulateStation, type StationInput } from './station'
import { analyzeMarsSite, MARS_SITES } from './marsIce'

declare const self: DedicatedWorkerGlobalScope

let data: NasaData | null = null
const need = () => {
  if (!data) throw new Error('veri yok')
  return data
}

self.onmessage = (e: MessageEvent<{ id: number; type: string; args: never }>) => {
  const { id, type, args } = e.data
  const reply = (result: unknown) => self.postMessage({ id, result })
  try {
    switch (type) {
      case 'init': {
        const a = args as { data: NasaData; lang: Lang }
        data = a.data
        setLang(a.lang)
        reply(true)
        break
      }
      case 'suggestTower': {
        const a = args as { towers: Pt[]; route: Pt[]; cfg: BeamConfig }
        reply(suggestTower(need(), a.towers, a.route, a.cfg))
        break
      }
      case 'artemis':
        reply(ARTEMIS_REGIONS.map((r) => analyzeRegion(need(), r)))
        break
      case 'marsSites':
        reply(MARS_SITES.map((s) => analyzeMarsSite(need(), s)))
        break
      case 'traverse':
        reply(simulateTraverse({ ...(args as Omit<TraverseInput, 'data'>), data: need() }))
        break
      case 'planRoute': {
        const a = args as { waypoints: Pt[]; opts: PlanOptions }
        reply(planRoute(need(), a.waypoints, a.opts))
        break
      }
      case 'station':
        reply(simulateStation(need(), args as StationInput))
        break
      case 'missionFix': {
        const a = args as { base: MissionInput; p: number[]; b: number[] }
        reply(findLightestSystem(a.base, a.p, a.b))
        break
      }
      case 'siteSearch': {
        const a = args as { q: SiteQuery; cfg: BeamConfig }
        const d = need()
        const want = a.q.candidates ?? 30
        const results: SiteResult[] = []
        let done = 0
        let last = 0
        for (const p of candidateStream(d, a.q, a.cfg)) {
          if (!p) continue
          const r = evaluateSite(d, a.q, p, a.cfg)
          if (r) results.push(r)
          done++
          if (performance.now() - last > 120) {
            last = performance.now()
            self.postMessage({ id, progress: { done, total: want, results: rankSites(results, a.q), finished: false } })
          }
          if (done >= want) break
        }
        reply({ done, total: done, results: rankSites(results, a.q), finished: true })
        break
      }
      default:
        throw new Error(`bilinmeyen iş: ${type}`)
    }
  } catch (err) {
    self.postMessage({ id, error: String(err) })
  }
}
