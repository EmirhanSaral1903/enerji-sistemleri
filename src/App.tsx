import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { CameraControls, Stars } from '@react-three/drei'
import { BODIES, type BodyId, type Preset } from './bodies'
import { Planet } from './Planet'
import { AnalysisPanel } from './Panel'
import { PANEL_LABELS, type SimOptions } from './solar'
import { colorScale, elevationTexture } from './textures'
import { loadNasaData, sampleElevation, type NasaData } from './data'
import { buildHeatMap } from './heatmap'

interface Pick {
  lat: number
  lon: number
  name?: string
  note?: string
}

const DEFAULT_OPTS: Record<BodyId, SimOptions> = {
  moon: { panel: 'yatay', heightM: 0, tau: 0, efficiency: 0.3 },
  mars: { panel: 'yatay', heightM: 0, tau: 0.5, efficiency: 0.3 },
}

/** Gezegen etiketlerini her karede ekran koordinatına taşır (drei Html yerine) */
function LabelTracker({ refs }: { refs: Record<BodyId, React.RefObject<HTMLDivElement | null>> }) {
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, size }) => {
    for (const id of Object.keys(refs) as BodyId[]) {
      const el = refs[id].current
      if (!el) continue
      const b = BODIES[id]
      v.set(b.position[0], b.position[1] - b.sceneRadius - 0.3, b.position[2]).project(camera)
      el.style.transform = `translate(-50%, -50%) translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px)`
    }
  })
  return null
}

const HOME: [number, number, number, number, number, number] = [0, 1.2, 9, 0, 0, 0]

export default function App() {
  const controls = useRef<CameraControls>(null)
  const [focus, setFocus] = useState<BodyId | null>(null)
  const [picks, setPicks] = useState<Record<BodyId, Pick | null>>({ moon: null, mars: null })
  const [opts, setOptsState] = useState(DEFAULT_OPTS)
  const [showHeat, setShowHeat] = useState(false)
  const [rotTarget, setRotTarget] = useState<number | null>(null)
  const moonLabel = useRef<HTMLDivElement>(null)
  const marsLabel = useRef<HTMLDivElement>(null)

  const [data, setData] = useState<NasaData | null>(null)
  const [dataError, setDataError] = useState(false)

  useEffect(() => {
    loadNasaData().then(setData, (e) => {
      console.warn('NASA verisi yüklenemedi, tahmini modele dönülüyor:', e)
      setDataError(true)
    })
  }, [])

  const setOpts = (id: BodyId, o: SimOptions) => setOptsState((s) => ({ ...s, [id]: o }))

  const bumps = useMemo(() => {
    if (!data) return null
    const { width, height } = data.meta.elev
    return { moon: elevationTexture(data.elev.moon, width, height), mars: elevationTexture(data.elev.mars, width, height) }
  }, [data])

  // Isı haritası: panel tipi ve τ'ya göre; rakım ve kutup aydınlanması veriden gelir
  const heatPanel = focus ? opts[focus].panel : 'yatay'
  const heatTau = focus ? opts[focus].tau : 0
  const heat = useMemo(() => {
    if (!showHeat || !focus || !data) return null
    return buildHeatMap(focus, { ...opts[focus], panel: heatPanel, tau: heatTau }, data)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showHeat, focus, heatPanel, heatTau, data])

  /** Seçilen noktayı kaydeder; Mars'ta rakımı MOLA'dan alır */
  const applyPick = (id: BodyId, p: Pick, fallbackHeight?: number) => {
    setPicks((s) => ({ ...s, [id]: p }))
    if (id === 'mars') {
      const h = data ? Math.round(sampleElevation(data, 'mars', p.lat, p.lon)) : fallbackHeight
      if (h !== undefined) setOptsState((s) => ({ ...s, mars: { ...s.mars, heightM: h } }))
    } else if (fallbackHeight !== undefined) {
      setOptsState((s) => ({ ...s, moon: { ...s.moon, heightM: fallbackHeight } }))
    }
  }

  useEffect(() => {
    const c = controls.current
    if (!c) return
    if (!focus) {
      c.setLookAt(...HOME, true)
      return
    }
    const b = BODIES[focus]
    const [x, y, z] = b.position
    c.setLookAt(x, y + b.sceneRadius * 0.4, z + b.sceneRadius * 3.4, x, y, z, true)
  }, [focus])

  const goToPreset = (id: BodyId, p: Preset) => {
    const b = BODIES[id]
    applyPick(id, { lat: p.lat, lon: p.lon, name: p.name, note: p.note }, p.heightM)
    // Gezegeni, seçilen nokta kameraya bakacak şekilde döndür
    const phi = ((p.lon + 180) / 360) * 2 * Math.PI
    const px = -Math.cos(phi)
    const pz = Math.sin(phi)
    setRotTarget(-Math.atan2(px, pz))
    const lat = (p.lat * Math.PI) / 180
    const dist = b.sceneRadius * 3
    const [x, y, z] = b.position
    controls.current?.setLookAt(x, y + Math.sin(lat) * dist, z + Math.cos(lat) * dist, x, y, z, true)
  }

  const focusedBody = focus ? BODIES[focus] : null
  const pick = focus ? picks[focus] : null

  return (
    <div className="app">
      <Canvas camera={{ position: [0, 1.2, 9], fov: 45 }} dpr={[1, 2]} onCreated={(s) => { if (import.meta.env.DEV) (window as unknown as { __r3f: unknown }).__r3f = s }}>
        <color attach="background" args={['#03040a']} />
        <ambientLight intensity={0.22} />
        <directionalLight position={[8, 3, 6]} intensity={3} />
        <Stars radius={120} depth={60} count={6000} factor={4} fade speed={0.5} />
        <Suspense fallback={null}>
          {(Object.keys(BODIES) as BodyId[]).map((id) => (
            <Planet
              key={id}
              body={BODIES[id]}
              focused={focus === id}
              anyFocused={focus !== null}
              pick={picks[id]}
              heat={focus === id && heat ? heat.texture : null}
              bump={bumps ? bumps[id] : null}
              targetRotY={focus === id ? rotTarget : null}
              onFocus={() => {
                setRotTarget(null)
                setFocus(id)
              }}
              onPick={(lat, lon) => applyPick(id, { lat, lon })}
            />
          ))}
        </Suspense>
        <LabelTracker refs={{ moon: moonLabel, mars: marsLabel }} />
        <CameraControls
          ref={controls}
          minDistance={focusedBody ? focusedBody.sceneRadius * 1.25 : 3}
          maxDistance={20}
          smoothTime={0.6}
        />
      </Canvas>

      <header className="topbar">
        <div className="brand">
          <span className="logo">☀</span>
          <div>
            <div className="title">Ay &amp; Mars Enerji Atlası</div>
            <div className="subtitle">Güneş enerjisi santrali nereye kurulmalı?</div>
          </div>
        </div>
        {focus && (
          <div className="toolbar">
            <button
              onClick={() => {
                setFocus(null)
                setShowHeat(false)
              }}
            >
              ← Tüm gezegenler
            </button>
            <select
              value=""
              onChange={(e) => {
                const p = BODIES[focus].presets[+e.target.value]
                if (p) goToPreset(focus, p)
              }}
            >
              <option value="" disabled>Önemli bölgeler…</option>
              {BODIES[focus].presets.map((p, i) => (
                <option key={p.name} value={i}>{p.name}</option>
              ))}
            </select>
            <button className={showHeat ? 'active' : ''} disabled={!data} onClick={() => setShowHeat((v) => !v)}>
              {showHeat ? 'Isı haritasını gizle' : 'Isı haritasını göster'}
            </button>
          </div>
        )}
      </header>

      {showHeat && heat && focus && (
        <div className="legend">
          <div className="legend-title">Ortalama güneş gücü · {PANEL_LABELS[opts[focus].panel]}</div>
          <div
            className="legend-bar"
            style={{
              background: `linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1].map((t) => `rgb(${colorScale(t).join(',')})`).join(',')})`,
            }}
          />
          <div className="legend-scale">
            <span>0</span>
            <span>{Math.round(heat.max)} W/m²</span>
          </div>
          <div className="legend-note">
            {focus === 'mars'
              ? 'Enlem + MOLA rakımı (yüksek bölgelerde toz kolonu incelir).'
              : 'Enlem geometrisi; 85°\'den sonraki kutup bölgeleri LRO ölçümüyle hesaplanıyor.'}
          </div>
        </div>
      )}

      {(['moon', 'mars'] as BodyId[]).map((id) => (
        <div
          key={id}
          ref={id === 'moon' ? moonLabel : marsLabel}
          className="planet-label"
          style={{ display: focus ? 'none' : 'block' }}
        >
          <div className="planet-name">{BODIES[id].name}</div>
          <div className="planet-hint">incelemek için tıkla</div>
        </div>
      ))}

      {!focus && <div className="hint">İncelemek istediğin gökcismine tıkla</div>}
      <div className="credits">
        {dataError
          ? 'NASA verisi bulunamadı: tahmini model kullanılıyor (npm run data)'
          : 'Veri: NASA LRO LOLA/LROC · MGS MOLA · Viking MDIM2.1 (USGS)'}
      </div>
      {focus && !pick && <div className="hint">Analiz için yüzeyde bir noktaya tıkla · sürükleyerek döndür · tekerlekle yakınlaş</div>}

      {focusedBody && pick && focus && (
        <AnalysisPanel
          body={focusedBody}
          pick={pick}
          opts={opts[focus]}
          setOpts={(o) => setOpts(focus, o)}
          data={data}
          onPick={(lat, lon) => applyPick(focus, { lat, lon })}
          onClose={() => setPicks((s) => ({ ...s, [focus]: null }))}
        />
      )}
    </div>
  )
}
