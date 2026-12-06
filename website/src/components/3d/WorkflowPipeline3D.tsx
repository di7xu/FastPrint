import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { ContactShadows, OrbitControls, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { createPhoneScreenTexture, createSheetTexture } from './canvasTextures';

interface WorkflowPipeline3DProps {
  activeStage: 0 | 1 | 2;
  onSelectStage: (stage: 0 | 1 | 2) => void;
}

export function WorkflowPipeline3D({
  activeStage,
  onSelectStage,
}: WorkflowPipeline3DProps) {
  const packetRef = useRef<THREE.Mesh>(null);
  const lockRingRef = useRef<THREE.Mesh>(null);
  const printedSheetRef = useRef<THREE.Mesh>(null);

  const phoneTexture = useMemo(() => createPhoneScreenTexture(activeStage >= 1), [activeStage]);
  const sheetTexture = useMemo(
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
      phoneTexture.dispose();
      sheetTexture.dispose();
    };
  }, [phoneTexture, sheetTexture]);

  const reduceMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useFrame((state, delta) => {
    const targetX = activeStage === 0 ? -1.85 : activeStage === 1 ? 0 : 1.85;
    if (packetRef.current) {
      packetRef.current.position.x = reduceMotion
        ? targetX
        : THREE.MathUtils.lerp(packetRef.current.position.x, targetX, Math.min(1, delta * 4));
      packetRef.current.rotation.y += reduceMotion ? 0 : delta * 1.4;
    }

    if (lockRingRef.current) {
      const unlocked = activeStage >= 1;
      const targetRot = unlocked ? 0.65 : 0;
      lockRingRef.current.rotation.z = reduceMotion
        ? targetRot
        : THREE.MathUtils.lerp(lockRingRef.current.rotation.z, targetRot, Math.min(1, delta * 5));
    }

    if (printedSheetRef.current) {
      const targetZ =
        activeStage === 2 && !reduceMotion
          ? 0.56 + ((Math.sin(state.clock.elapsedTime * 2) + 1) * 0.5) * 0.24
          : 0.45;
      printedSheetRef.current.position.z = THREE.MathUtils.lerp(
        printedSheetRef.current.position.z,
        targetZ,
        Math.min(1, delta * 4)
      );
    }
  });

  return (
    <>
      <OrbitControls enablePan={false} enableZoom={false} minPolarAngle={0.6} maxPolarAngle={1.35} />

      <group position={[0, -0.35, 0]}>
        {/* Base Rail connecting all 3 hardware nodes */}
        <RoundedBox args={[5.4, 0.14, 1.9]} radius={0.04} position={[0, -0.07, 0]} receiveShadow>
          <meshStandardMaterial color="#181C24" roughness={0.55} metalness={0.2} />
        </RoundedBox>
        <mesh position={[0, 0.01, 0]}>
          <boxGeometry args={[3.9, 0.025, 0.08]} />
          <meshStandardMaterial color="#0D6E6E" emissive="#0D6E6E" emissiveIntensity={0.6} />
        </mesh>

        {/* Moving Encrypted PDF Data Packet */}
        <mesh ref={packetRef} position={[-1.85, 0.24, 0.62]} castShadow>
          <octahedronGeometry args={[0.14, 0]} />
          <meshStandardMaterial color="#2DD4BF" emissive="#0D6E6E" emissiveIntensity={0.9} metalness={0.2} roughness={0.2} />
        </mesh>

        {/* Station 1: Student Phone + PDF Unlock Shield */}
        <group
          position={[-1.85, 0, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectStage(0);
          }}
        >
          <RoundedBox args={[0.74, 1.38, 0.08]} radius={0.05} position={[0, 0.72, 0]} castShadow>
            <meshStandardMaterial
              color={activeStage === 0 ? '#115E59' : '#262C38'}
              metalness={0.45}
              roughness={0.3}
            />
          </RoundedBox>
          <mesh position={[0, 0.72, 0.043]}>
            <planeGeometry args={[0.64, 1.24]} />
            <meshBasicMaterial map={phoneTexture} />
          </mesh>

          {/* 3D Padlock Badge */}
          <group position={[0.45, 1.15, 0.12]}>
            <RoundedBox args={[0.24, 0.22, 0.08]} radius={0.02} castShadow>
              <meshStandardMaterial
                color={activeStage >= 1 ? '#10B981' : '#F59E0B'}
                metalness={0.35}
                roughness={0.3}
              />
            </RoundedBox>
            <mesh ref={lockRingRef} position={[0, 0.14, 0]}>
              <torusGeometry args={[0.08, 0.022, 10, 24, Math.PI]} />
              <meshStandardMaterial color="#E2E8F0" metalness={0.7} roughness={0.2} />
            </mesh>
          </group>
        </group>

        {/* Station 2: Rust Axum Counter Core */}
        <group
          position={[0, 0, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectStage(1);
          }}
        >
          {[0, 1, 2].map((tier) => (
            <RoundedBox
              key={tier}
              args={[1.28 - tier * 0.12, 0.2, 1.02 - tier * 0.08]}
              radius={0.03}
              position={[0, 0.15 + tier * 0.24, 0]}
              castShadow
            >
              <meshStandardMaterial
                color={tier === 1 && activeStage === 1 ? '#C26A18' : '#262D3B'}
                metalness={0.55}
                roughness={0.28}
              />
            </RoundedBox>
          ))}
          <mesh position={[0, 0.77, 0]}>
            <cylinderGeometry args={[0.22, 0.22, 0.08, 24]} />
            <meshStandardMaterial
              color={activeStage === 1 ? '#FBBF24' : '#0D6E6E'}
              emissive={activeStage === 1 ? '#C26A18' : '#0D6E6E'}
              emissiveIntensity={0.8}
            />
          </mesh>
        </group>

        {/* Station 3: Direct Printer */}
        <group
          position={[1.85, 0, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectStage(2);
          }}
        >
          <RoundedBox args={[1.26, 0.6, 1.02]} radius={0.05} position={[0, 0.3, 0]} castShadow>
            <meshStandardMaterial
              color={activeStage === 2 ? '#F5F2EA' : '#D9D5CB'}
              roughness={0.42}
              metalness={0.08}
            />
          </RoundedBox>
          <RoundedBox args={[1.18, 0.1, 0.84]} radius={0.02} position={[0, 0.62, -0.05]}>
            <meshStandardMaterial color="#1E2430" roughness={0.35} />
          </RoundedBox>
          <mesh position={[0.42, 0.5, 0.52]}>
            <sphereGeometry args={[0.03, 12, 12]} />
            <meshStandardMaterial
              color={activeStage === 2 ? '#34D399' : '#64748B'}
              emissive={activeStage === 2 ? '#10B981' : '#000000'}
              emissiveIntensity={1.4}
            />
          </mesh>
          <mesh
            ref={printedSheetRef}
            position={[0, 0.32, 0.45]}
            rotation={[-Math.PI * 0.48, 0, 0]}
            castShadow
          >
            <boxGeometry args={[0.72, 0.88, 0.012]} />
            <meshStandardMaterial map={sheetTexture} roughness={0.7} />
          </mesh>
        </group>

        <ContactShadows position={[0, 0.005, 0]} opacity={0.45} scale={6.5} blur={2} />
      </group>
    </>
  );
}
