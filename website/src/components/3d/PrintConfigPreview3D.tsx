import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { ContactShadows, OrbitControls, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { createSheetTexture } from './canvasTextures';

interface PrintConfigPreview3DProps {
  sides: 'single' | 'double';
  colorMode: 'bw' | 'color';
  pagesPerSheet: 1 | 2;
  pdfUnlocked: boolean;
}

export function PrintConfigPreview3D({
  sides,
  colorMode,
  pagesPerSheet,
  pdfUnlocked,
}: PrintConfigPreview3DProps) {
  const sheetRef = useRef<THREE.Group>(null);
  const shackleRef = useRef<THREE.Mesh>(null);

  const frontTexture = useMemo(
    () =>
      createSheetTexture({
        colorMode,
        pagesPerSheet,
        sideLabel: 'FRONT PAGE',
      }),
    [colorMode, pagesPerSheet]
  );

  const backTexture = useMemo(
    () =>
      createSheetTexture({
        colorMode,
        pagesPerSheet,
        sideLabel: 'BACK PAGE (DUPLEX)',
      }),
    [colorMode, pagesPerSheet]
  );

  useEffect(() => {
    return () => {
      frontTexture.dispose();
      backTexture.dispose();
    };
  }, [frontTexture, backTexture]);

  const reduceMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useFrame((state, delta) => {
    if (sheetRef.current) {
      const targetRotY = sides === 'double' ? Math.PI : 0;
      sheetRef.current.rotation.y = reduceMotion
        ? targetRotY
        : THREE.MathUtils.lerp(sheetRef.current.rotation.y, targetRotY, Math.min(1, delta * 4.5));
      if (!reduceMotion) {
        sheetRef.current.position.y =
          0.95 + Math.sin(state.clock.elapsedTime * 1.4) * 0.04;
      }
    }

    if (shackleRef.current) {
      const targetPos = pdfUnlocked ? 0.24 : 0.16;
      const targetRot = pdfUnlocked ? -0.55 : 0;
      shackleRef.current.position.y = reduceMotion
        ? targetPos
        : THREE.MathUtils.lerp(shackleRef.current.position.y, targetPos, Math.min(1, delta * 5));
      shackleRef.current.rotation.z = reduceMotion
        ? targetRot
        : THREE.MathUtils.lerp(shackleRef.current.rotation.z, targetRot, Math.min(1, delta * 5));
    }
  });

  return (
    <>
      <OrbitControls enablePan={false} enableZoom={false} minPolarAngle={0.5} maxPolarAngle={1.45} />

      <group position={[0, -0.55, 0]}>
        {/* Pedestal */}
        <mesh position={[0, 0.05, 0]} receiveShadow>
          <cylinderGeometry args={[1.55, 1.72, 0.1, 48]} />
          <meshStandardMaterial color="#1A1F29" metalness={0.35} roughness={0.45} />
        </mesh>

        {/* Interactive A4 Paper Sheet */}
        <group ref={sheetRef} position={[-0.15, 0.95, 0]}>
          <RoundedBox args={[1.38, 1.94, 0.025]} radius={0.01} castShadow>
            <meshStandardMaterial color="#FAF8F3" roughness={0.75} />
          </RoundedBox>
          {/* Front Print Face */}
          <mesh position={[0, 0, 0.015]}>
            <planeGeometry args={[1.32, 1.88]} />
            <meshBasicMaterial map={frontTexture} />
          </mesh>
          {/* Back Duplex Face */}
          <mesh position={[0, 0, -0.015]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[1.32, 1.88]} />
            {sides === 'double' ? (
              <meshBasicMaterial map={backTexture} />
            ) : (
              <meshStandardMaterial color="#F1EFE8" roughness={0.85} />
            )}
          </mesh>
        </group>

        {/* Companion PDF Security Shield Padlock */}
        <group position={[1.18, 0.56, 0.35]} rotation={[0, -0.35, 0]}>
          <RoundedBox args={[0.42, 0.36, 0.14]} radius={0.04} castShadow>
            <meshStandardMaterial
              color={pdfUnlocked ? '#0D6E6E' : '#C26A18'}
              metalness={0.35}
              roughness={0.28}
            />
          </RoundedBox>
          <mesh ref={shackleRef} position={[0, 0.16, 0]}>
            <torusGeometry args={[0.13, 0.032, 12, 28, Math.PI]} />
            <meshStandardMaterial color="#E2E8F0" metalness={0.8} roughness={0.2} />
          </mesh>
        </group>

        <ContactShadows position={[0, 0.105, 0]} opacity={0.45} scale={4.5} blur={2.2} />
      </group>
    </>
  );
}
