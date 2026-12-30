import React, { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

interface Badge3DProps {
  color: string;
  rarity: 'comum' | 'rara' | 'epica' | 'lendaria';
  unlocked: boolean;
  height?: number;
}

const MedalMesh: React.FC<{ color: string; rarity: string; unlocked: boolean }> = ({
  color,
  rarity,
  unlocked,
}) => {
  const medalRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const tint = unlocked ? color : '#475569';

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (medalRef.current) {
      medalRef.current.rotation.y = t * (unlocked ? 0.85 : 0.25);
    }
    if (ringRef.current) {
      ringRef.current.rotation.x = Math.PI / 2 + Math.sin(t * 1.4) * 0.35;
      ringRef.current.rotation.z = t * 0.9;
    }
  });

  return (
    <Float speed={2} rotationIntensity={0.18} floatIntensity={0.28}>
      <group ref={medalRef}>
        {/* Outer bezel */}
        <mesh>
          <torusGeometry args={[0.88, 0.14, 20, 48]} />
          <meshStandardMaterial
            color={unlocked ? '#f59e0b' : '#334155'}
            metalness={0.85}
            roughness={0.18}
            emissive={unlocked ? tint : '#000000'}
            emissiveIntensity={unlocked ? 0.18 : 0}
          />
        </mesh>

        {/* Disc body */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.82, 0.82, 0.16, 40]} />
          <meshStandardMaterial
            color={tint}
            metalness={0.72}
            roughness={0.25}
            emissive={unlocked ? tint : '#000000'}
            emissiveIntensity={unlocked ? 0.35 : 0}
          />
        </mesh>

        {/* Center faceted gem */}
        <mesh position={[0, 0, 0.15]} scale={[0.9, 0.9, 0.55]}>
          <octahedronGeometry args={[0.42, 0]} />
          <meshStandardMaterial
            color={unlocked ? '#ffffff' : '#64748b'}
            emissive={unlocked ? tint : '#000000'}
            emissiveIntensity={unlocked ? 0.9 : 0}
            roughness={0.08}
            metalness={0.3}
          />
        </mesh>
        <mesh position={[0, 0, -0.15]} scale={[0.9, 0.9, 0.55]}>
          <octahedronGeometry args={[0.42, 0]} />
          <meshStandardMaterial
            color={unlocked ? '#ffffff' : '#64748b'}
            emissive={unlocked ? tint : '#000000'}
            emissiveIntensity={unlocked ? 0.9 : 0}
            roughness={0.08}
            metalness={0.3}
          />
        </mesh>

        {/* Orbit ring for rare/epic/legendary */}
        {unlocked && rarity !== 'comum' && (
          <mesh ref={ringRef}>
            <torusGeometry args={[1.25, 0.03, 12, 48]} />
            <meshStandardMaterial
              color={rarity === 'lendaria' ? '#fde047' : tint}
              emissive={rarity === 'lendaria' ? '#f59e0b' : tint}
              emissiveIntensity={0.8}
              metalness={0.8}
              roughness={0.15}
            />
          </mesh>
        )}
      </group>
    </Float>
  );
};

export const Badge3D: React.FC<Badge3DProps> = ({ color, rarity, unlocked, height = 220 }) => {
  return (
    <div style={{ height, width: '100%' }}>
      <Canvas camera={{ position: [0, 0, 3.6], fov: 38 }} dpr={[1, 2]} gl={{ alpha: true }}>
        <ambientLight intensity={0.7} />
        <directionalLight position={[3, 4, 4]} intensity={1.4} />
        <directionalLight position={[-3, -2, 2]} intensity={0.7} color="#bae6fd" />
        <MedalMesh color={color} rarity={rarity} unlocked={unlocked} />
        <OrbitControls enableZoom={false} enablePan={false} />
      </Canvas>
    </div>
  );
};
