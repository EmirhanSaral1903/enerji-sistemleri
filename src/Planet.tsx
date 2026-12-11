import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import type { BodyDef } from './bodies'
import { loadPlanetTexture } from './textures'

/** Enlem/boylamı Three.js SphereGeometry UV eşlemesine uygun yerel koordinata çevirir */
export function latLonToVec(lat: number, lon: number, r: number): THREE.Vector3 {
  const phi = ((lon + 180) / 360) * 2 * Math.PI
  const theta = ((90 - lat) * Math.PI) / 180
  return new THREE.Vector3(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)).multiplyScalar(r)
}

interface Props {
  body: BodyDef
  focused: boolean
  anyFocused: boolean
  pick: { lat: number; lon: number } | null
  heat: THREE.Texture | null
  bump: THREE.Texture | null
  targetRotY: number | null
  onFocus: () => void
  onPick: (lat: number, lon: number) => void
}

export function Planet({ body, focused, anyFocused, pick, heat, bump, targetRotY, onFocus, onPick }: Props) {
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
    if (!e.uv) return
    onPick(e.uv.y * 180 - 90, e.uv.x * 360 - 180)
  }

  const markerPos = pick ? latLonToVec(pick.lat, pick.lon, r) : null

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

        {markerPos && (
          <group position={markerPos} quaternion={new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), markerPos.clone().normalize())}>
            <mesh position={[0, r * 0.06, 0]} raycast={() => null}>
              <cylinderGeometry args={[r * 0.004, r * 0.004, r * 0.12, 8]} />
              <meshBasicMaterial color="#00e5ff" />
            </mesh>
            <mesh position={[0, r * 0.13, 0]} raycast={() => null}>
              <sphereGeometry args={[r * 0.02, 16, 16]} />
              <meshBasicMaterial color="#00e5ff" />
            </mesh>
          </group>
        )}
      </group>

    </group>
  )
}
