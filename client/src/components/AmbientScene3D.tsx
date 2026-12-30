import React, { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, Sparkles } from '@react-three/drei';
import * as THREE from 'three';

const FloatingShapes: React.FC<{ theme: 'dark' | 'light' }> = ({ theme }) => {
  const gRef = useRef<THREE.Group>(null);
  const shapes = useMemo(
    () => [
      { pos: [-5.8, 2.2, -5.5] as [number, number, number], scale: 0.65, color: '#6366f1', type: 'oct' },
      { pos: [6.2, 2.6, -6.5] as [number, number, number], scale: 0.52, color: '#f59e0b', type: 'torus' },
      { pos: [-5.0, -2.6, -6.0] as [number, number, number], scale: 0.45, color: '#10b981', type: 'ico' },
      { pos: [5.5, -2.2, -5.2] as [number, number, number], scale: 0.72, color: '#38bdf8', type: 'oct' },
    ],
    [],
  );

  useFrame(({ clock }) => {
    if (!gRef.current) return;
    gRef.current.rotation.y = Math.sin(clock.getElapsedTime() * 0.08) * 0.08;
  });

  const opacity = theme === 'dark' ? 0.24 : 0.14;

  return (
    <group ref={gRef}>
      {shapes.map((s, idx) => (
        <Float key={idx} speed={0.8 + idx * 0.2} rotationIntensity={0.45} floatIntensity={0.55}>
          <mesh position={s.pos} scale={s.scale}>
            {s.type === 'oct' && <octahedronGeometry args={[1, 0]} />}
            {s.type === 'ico' && <icosahedronGeometry args={[1, 0]} />}
            {s.type === 'torus' && <torusGeometry args={[0.9, 0.2, 12, 28]} />}
            <meshStandardMaterial
              color={s.color}
              wireframe
              transparent
              opacity={opacity}
            />
          </mesh>
        </Float>
      ))}
      <Sparkles
        count={42}
        scale={[16, 10, 6]}
        position={[0, 0, -4]}
        size={theme === 'dark' ? 1.8 : 1.4}
        speed={0.25}
        opacity={theme === 'dark' ? 0.35 : 0.2}
        color={theme === 'dark' ? '#fde68a' : '#d97706'}
      />
    </group>
  );
};

export const AmbientScene3D: React.FC<{ theme: 'dark' | 'light' }> = ({ theme }) => {
  return (
    <div className="ambient-canvas" aria-hidden="true">
      <Canvas camera={{ position: [0, 0, 5], fov: 50 }} dpr={[1, 1.5]} gl={{ alpha: true }}>
        <ambientLight intensity={0.8} />
        <FloatingShapes theme={theme} />
      </Canvas>
    </div>
  );
};
