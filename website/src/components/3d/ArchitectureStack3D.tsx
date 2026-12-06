import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { ContactShadows, OrbitControls, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { ArchitectureLayer } from '../../types';

interface ArchitectureStack3DProps {
  layers: ArchitectureLayer[];
  activeLayerId: string;
  onSelectLayer: (id: string) => void;
}

export function ArchitectureStack3D({
  layers,
  activeLayerId,
  onSelectLayer,
}: ArchitectureStack3DProps) {
  const stackRef = useRef<THREE.Group>(null);
  const ordered = layers.toSorted((a, b) => a.order - b.order);

  const reduceMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useFrame((state) => {
    if (stackRef.current && !reduceMotion) {
      stackRef.current.rotation.y =
        -0.52 + Math.sin(state.clock.elapsedTime * 0.35) * 0.08;
    }
  });

  return (
    <>
      <OrbitControls enablePan={false} enableZoom={false} minPolarAngle={0.4} maxPolarAngle={1.32} />

      <group ref={stackRef} position={[0, -0.95, 0]}>
        {ordered.map((layer, index) => {
          const isSelected = layer.id === activeLayerId;
          const baseY = index * 0.48;
          const xOffset = isSelected ? 0.32 : 0;

          return (
            <group
              key={layer.id}
              position={[xOffset, baseY, 0]}
              onClick={(e) => {
                e.stopPropagation();
                onSelectLayer(layer.id);
              }}
            >
              <RoundedBox
                args={[2.45, 0.22, 1.78]}
                radius={0.04}
                castShadow
                receiveShadow
              >
                <meshStandardMaterial
                  color={isSelected ? layer.accentHex : '#232936'}
                  metalness={isSelected ? 0.28 : 0.45}
                  roughness={isSelected ? 0.22 : 0.42}
                  emissive={isSelected ? layer.accentHex : '#000000'}
                  emissiveIntensity={isSelected ? 0.35 : 0}
                />
              </RoundedBox>
              {/* Front Accent Strip */}
              <mesh position={[0, 0, 0.9]}>
                <boxGeometry args={[2.1, 0.06, 0.02]} />
                <meshStandardMaterial
                  color={layer.accentHex}
                  emissive={layer.accentHex}
                  emissiveIntensity={isSelected ? 1.1 : 0.4}
                />
              </mesh>
            </group>
          );
        })}

        {/* Vertical Bus Spine */}
        <mesh position={[-1.08, 0.95, -0.7]}>
          <cylinderGeometry args={[0.045, 0.045, 2.25, 16]} />
          <meshStandardMaterial color="#0D6E6E" emissive="#0D6E6E" emissiveIntensity={0.45} />
        </mesh>

        <ContactShadows position={[0, -0.15, 0]} opacity={0.45} scale={6} blur={2.4} />
      </group>
    </>
  );
}
