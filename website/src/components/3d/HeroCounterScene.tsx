import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { ContactShadows, Float, OrbitControls, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import {
  createMonitorScreenTexture,
  createQrStandeeTexture,
  createSheetTexture,
} from './canvasTextures';

export type HeroHotspot = 'monitor' | 'qr' | 'printer' | 'paper';

interface HeroCounterSceneProps {
  selectedHotspot: HeroHotspot;
  onSelectHotspot: (spot: HeroHotspot) => void;
}

export function HeroCounterScene({
  selectedHotspot,
  onSelectHotspot,
}: HeroCounterSceneProps) {
  const groupRef = useRef<THREE.Group>(null);
  const emergingSheetRef = useRef<THREE.Mesh>(null);
  const targetRotation = useRef(0);

  const monitorTexture = useMemo(() => createMonitorScreenTexture(), []);
  const qrTexture = useMemo(() => createQrStandeeTexture(), []);
  const paperTexture = useMemo(
    () =>
      createSheetTexture({
        colorMode: 'color',
        pagesPerSheet: 1,
        sideLabel: 'FRONT PAGE',
      }),
    []
  );

  useEffect(() => {
    return () => {
      monitorTexture.dispose();
      qrTexture.dispose();
      paperTexture.dispose();
    };
  }, [monitorTexture, qrTexture, paperTexture]);

  useEffect(() => {
    if (selectedHotspot === 'monitor') targetRotation.current = 0.08;
    if (selectedHotspot === 'qr') targetRotation.current = -0.45;
    if (selectedHotspot === 'printer') targetRotation.current = 0.42;
    if (selectedHotspot === 'paper') targetRotation.current = 0.25;
  }, [selectedHotspot]);

  const reduceMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useFrame((state, delta) => {
    if (groupRef.current && !reduceMotion) {
      const targetY =
        targetRotation.current + Math.sin(state.clock.elapsedTime * 0.45) * 0.05;
      groupRef.current.rotation.y = THREE.MathUtils.lerp(
        groupRef.current.rotation.y,
        targetY,
        Math.min(1, delta * 3.2)
      );
    }
    if (emergingSheetRef.current && !reduceMotion) {
      const cycle = (Math.sin(state.clock.elapsedTime * 1.4) + 1) * 0.5;
      emergingSheetRef.current.position.z = 0.52 + cycle * 0.28;
    }
  });

  return (
    <>
      <OrbitControls
        enablePan={false}
        enableZoom={false}
        minPolarAngle={Math.PI * 0.22}
        maxPolarAngle={Math.PI * 0.48}
        minAzimuthAngle={-0.75}
        maxAzimuthAngle={0.75}
      />

      <group ref={groupRef} position={[0, -0.45, 0]}>
        {/* Counter Desk Surface */}
        <RoundedBox args={[5.4, 0.2, 3.0]} radius={0.06} position={[0, -0.1, 0]} receiveShadow>
          <meshStandardMaterial color="#1C212B" roughness={0.62} metalness={0.18} />
        </RoundedBox>
        <mesh position={[0, 0.005, 1.42]} receiveShadow>
          <boxGeometry args={[5.2, 0.015, 0.04]} />
          <meshStandardMaterial color="#0D6E6E" emissive="#0D6E6E" emissiveIntensity={0.35} />
        </mesh>

        {/* 1. Desktop Counter Monitor */}
        <group
          position={[-0.25, 0, -0.22]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectHotspot('monitor');
          }}
        >
          {/* Base + Neck */}
          <RoundedBox args={[0.92, 0.05, 0.56]} radius={0.02} position={[0, 0.025, 0]} castShadow>
            <meshStandardMaterial color="#2A313D" metalness={0.55} roughness={0.35} />
          </RoundedBox>
          <mesh position={[0, 0.42, -0.1]} castShadow>
            <boxGeometry args={[0.14, 0.8, 0.09]} />
            <meshStandardMaterial color="#252B36" metalness={0.5} roughness={0.4} />
          </mesh>
          {/* Monitor Chassis */}
          <RoundedBox args={[2.56, 1.56, 0.09]} radius={0.04} position={[0, 1.05, 0]} castShadow>
            <meshStandardMaterial
              color={selectedHotspot === 'monitor' ? '#24303C' : '#141820'}
              metalness={0.45}
              roughness={0.35}
            />
          </RoundedBox>
          {/* Active Screen */}
          <mesh position={[0, 1.05, 0.048]}>
            <planeGeometry args={[2.42, 1.42]} />
            <meshBasicMaterial map={monitorTexture} />
          </mesh>
        </group>

        {/* 2. Acrylic Shop QR Standee */}
        <Float speed={reduceMotion ? 0 : 1.4} rotationIntensity={0.02} floatIntensity={0.06}>
          <group
            position={[1.55, 0, 0.45]}
            rotation={[0, -0.32, 0]}
            onClick={(e) => {
              e.stopPropagation();
              onSelectHotspot('qr');
            }}
          >
            <RoundedBox args={[0.88, 0.08, 0.44]} radius={0.02} position={[0, 0.04, 0]} castShadow>
              <meshStandardMaterial color="#0D6E6E" metalness={0.3} roughness={0.25} />
            </RoundedBox>
            <RoundedBox
              args={[0.82, 1.08, 0.05]}
              radius={0.02}
              position={[0, 0.59, -0.02]}
              rotation={[-0.14, 0, 0]}
              castShadow
            >
              <meshStandardMaterial color="#E6F4F1" roughness={0.18} metalness={0.08} />
            </RoundedBox>
            <mesh position={[0, 0.6, 0.01]} rotation={[-0.14, 0, 0]}>
              <planeGeometry args={[0.74, 0.98]} />
              <meshBasicMaterial map={qrTexture} />
            </mesh>
          </group>
        </Float>

        {/* 3. Laser Printer Hardware */}
        <group
          position={[-1.95, 0, 0.38]}
          rotation={[0, 0.28, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectHotspot('printer');
          }}
        >
          <RoundedBox args={[1.18, 0.56, 1.04]} radius={0.05} position={[0, 0.28, 0]} castShadow>
            <meshStandardMaterial color="#E6E4DC" roughness={0.45} metalness={0.06} />
          </RoundedBox>
          <RoundedBox args={[1.1, 0.09, 0.85]} radius={0.02} position={[0, 0.58, -0.05]} castShadow>
            <meshStandardMaterial color="#232833" roughness={0.4} metalness={0.2} />
          </RoundedBox>
          {/* Output Slot + Status LED */}
          <mesh position={[0, 0.34, 0.52]}>
            <boxGeometry args={[0.86, 0.06, 0.04]} />
            <meshStandardMaterial color="#111318" />
          </mesh>
          <mesh position={[0.42, 0.48, 0.525]}>
            <sphereGeometry args={[0.028, 12, 12]} />
            <meshStandardMaterial color="#10B981" emissive="#10B981" emissiveIntensity={1.4} />
          </mesh>
          {/* Animated Emerging A4 Sheet */}
          <mesh
            ref={emergingSheetRef}
            position={[0, 0.33, 0.65]}
            rotation={[-Math.PI * 0.49, 0, 0]}
            castShadow
            onClick={(e) => {
              e.stopPropagation();
              onSelectHotspot('paper');
            }}
          >
            <boxGeometry args={[0.66, 0.84, 0.01]} />
            <meshStandardMaterial map={paperTexture} roughness={0.65} />
          </mesh>
        </group>

        {/* 4. Finished A4 Paper Stack */}
        <group
          position={[0.56, 0, 0.82]}
          rotation={[0, -0.15, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectHotspot('paper');
          }}
        >
          {[0, 1, 2, 3].map((i) => (
            <mesh
              key={i}
              position={[i * 0.008, 0.02 + i * 0.016, i * -0.006]}
              rotation={[-Math.PI / 2, 0, i * 0.03]}
              castShadow
            >
              <boxGeometry args={[0.56, 0.76, 0.012]} />
              <meshStandardMaterial map={paperTexture} color="#FFFFFF" roughness={0.75} />
            </mesh>
          ))}
        </group>

        <ContactShadows position={[0, 0.004, 0]} opacity={0.45} scale={7} blur={2.1} far={3} />
      </group>
    </>
  );
}
