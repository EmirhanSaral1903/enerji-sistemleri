import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import type { BodyDef } from './bodies'
import { loadPlanetTexture } from './textures'

/** Enlem/boylamı Three.js SphereGeometry UV eşlemesine uygun yerel koordinata çevirir */
export function latLonToVec(lat: number, lon: number, r: number): THREE.Vector3 {
  const phi = ((lon + 180) / 360) * 2 * Math.PI
  const theta = ((90 - lat) * Math.PI) / 180
  return new THREE.Vector3(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)).multiplyScalar(r)
}

/** Kameraya uzaklığa göre ölçeklenen, ekranda sabit boyutta görünen iğne işaretçi */
function ScreenMarker({ pos, color }: { pos: THREE.Vector3; color: string }) {
  const inner = useRef<THREE.Group>(null)
  const world = useRef(new THREE.Vector3())
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), pos.clone().normalize())
  useFrame(({ camera }) => {
    const g = inner.current
    if (!g) return
    g.getWorldPosition(world.current)
    g.scale.setScalar(camera.position.distanceTo(world.current) * 0.04)
  })
  return (
    <group position={pos} quaternion={quat}>
      <group ref={inner}>
        <mesh position={[0, 0.5, 0]} raycast={() => null}>
          <cylinderGeometry args={[0.03, 0.03, 1, 8]} />
          <meshBasicMaterial color={color} />
        </mesh>
        <mesh position={[0, 1.1, 0]} raycast={() => null}>
          <sphereGeometry args={[0.17, 16, 16]} />
          <meshBasicMaterial color={color} />
        </mesh>
      </group>
    </group>
  )
}

/** Gezegenle birlikte dönen güneş ışığı: subsolar noktanın yönünden gelir */
function SunLight({ lat, lon }: { lat: number; lon: number }) {
  const light = useRef<THREE.DirectionalLight>(null)
  const target = useRef<THREE.Object3D>(null)
  useEffect(() => {
    if (light.current && target.current) light.current.target = target.current
  }, [])
  const p = latLonToVec(lat, lon, 20)
  return (
    <>
      <object3D ref={target} />
      <directionalLight ref={light} position={[p.x, p.y, p.z]} intensity={3.4} />
    </>
  )
}

interface Props {
  body: BodyDef
  focused: boolean
  anyFocused: boolean
  pick: { lat: number; lon: number } | null
  heat: THREE.Texture | null
  /** Su buzu katmanı (saydam arka planlı eşdikdörtgen doku) */
  ice?: THREE.Texture | null
  bump: THREE.Texture | null
  targetRotY: number | null
  onFocus: () => void
  onPick: (lat: number, lon: number) => void
  beam?: { tx: { lat: number; lon: number } | null; rx: { lat: number; lon: number } | null; clear: boolean | null } | null
  /** Ek işaretçiler (ör. bulunan en iyi yerler) */
  markers?: { lat: number; lon: number; color: string }[]
  /** Yüzeyde çizgiler (ör. gezgin rotası) */
  paths?: { pts: { lat: number; lon: number }[]; color: string }[]
  /** Gerçek zamanlı güneş: subsolar nokta */
  sun?: { lat: number; lon: number } | null
}

export function Planet({ body, focused, anyFocused, pick, heat, ice, bump, targetRotY, onFocus, onPick, beam, markers, sun, paths }: Props) {
  const group = useRef<THREE.Group>(null)
  const [map, setMap] = useState<THREE.Texture | null>(null)
  const [hovered, setHovered] = useState(false)
  const r = body.sceneRadius

  useEffect(() => {
    loadPlanetTexture(body.id, setMap)
  }, [body.id])

  useEffect(() => {
    document.body.style.cursor = hovered ? (focused ? 'crosshair' : 'pointer') : 'auto'
  }, [hovered, focused])

  useFrame((_, dt) => {
    const g = group.current
    if (!g) return
    if (!focused) {
      g.rotation.y += dt * 0.06
    } else if (targetRotY !== null) {
      const diff = ((((targetRotY - g.rotation.y + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI
      g.rotation.y += diff * Math.min(1, dt * 3)
    }
  })

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 4) return // sürükleme, tıklama değil
    e.stopPropagation()
    if (!focused) {
      onFocus()
      return
    }
    // Tıklanan noktanın yönünden kesin enlem/boylam (UV enterpolasyonundan daha hassas)
    const v = e.object.worldToLocal(e.point.clone()).normalize()
    const lat = (Math.asin(Math.max(-1, Math.min(1, v.y))) * 180) / Math.PI
    let lon = (Math.atan2(v.z, -v.x) * 180) / Math.PI - 180
    if (lon < -180) lon += 360
    onPick(lat, lon)
  }

  const markerPos = pick && !beam && !markers ? latLonToVec(pick.lat, pick.lon, r) : null
  const txPos = beam?.tx ? latLonToVec(beam.tx.lat, beam.tx.lon, r) : null
  const rxPos = beam?.rx ? latLonToVec(beam.rx.lat, beam.rx.lon, r) : null

  return (
    <group position={body.position}>
      <group ref={group}>
        <mesh
          onClick={handleClick}
          onPointerOver={(e) => {
            e.stopPropagation()
            setHovered(true)
          }}
          onPointerOut={() => setHovered(false)}
        >
          <sphereGeometry args={[r, 128, 64]} />
          <meshStandardMaterial
            key={`${map ? 'tex' : 'plain'}-${bump ? 'bump' : 'flat'}`}
            map={map}
            bumpMap={bump}
            bumpScale={body.id === 'moon' ? 3 : 2}
            color={map ? '#ffffff' : body.id === 'moon' ? '#888888' : '#b5643a'}
            roughness={1}
            metalness={0}
          />
        </mesh>

        {heat && (
          <mesh raycast={() => null} scale={1.004}>
            <sphereGeometry args={[r, 96, 48]} />
            <meshBasicMaterial map={heat} transparent opacity={0.55} depthWrite={false} />
          </mesh>
        )}

        {ice && (
          <mesh raycast={() => null} scale={1.005} renderOrder={2}>
            <sphereGeometry args={[r, 192, 96]} />
            <meshBasicMaterial map={ice} transparent depthWrite={false} />
          </mesh>
        )}

        {sun && <SunLight lat={sun.lat} lon={sun.lon} />}
        {paths?.map((p, i) =>
          p.pts.length > 1 ? (
            <Line key={i} points={p.pts.map((q) => latLonToVec(q.lat, q.lon, r * 1.0006))} color={p.color} lineWidth={3} />
          ) : null,
        )}
        {markerPos && <ScreenMarker pos={markerPos} color="#00e5ff" />}
        {txPos && <ScreenMarker pos={txPos} color="#ffcc4d" />}
        {markers?.map((m, i) => (
          <ScreenMarker key={`${i}-${m.lat}-${m.lon}`} pos={latLonToVec(m.lat, m.lon, r)} color={m.color} />
        ))}
        {rxPos && <ScreenMarker pos={rxPos} color="#00e5ff" />}
        {txPos && rxPos && (
          <Line
            points={[txPos.clone().multiplyScalar(1.0006), rxPos.clone().multiplyScalar(1.0006)]}
            color={beam?.clear ? '#3ddc84' : '#ff5252'}
            lineWidth={3}
          />
        )}
      </group>

    </group>
  )
}
