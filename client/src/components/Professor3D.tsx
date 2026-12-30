import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import type { ProfessorExpression } from '../types';

interface ProfessorProps {
  expression: ProfessorExpression;
  message?: string;
  height?: number;
  compact?: boolean;
  speaking?: boolean;
  onSpeakClick?: () => void;
  onClick?: () => void;
}

const EXPRESSION_META: Record<
  ProfessorExpression,
  { label: string; color: string; bg: string; defaultMsg: string }
> = {
  idle: {
    label: 'Prof. Daigaku',
    color: '#93c5fd',
    bg: 'rgba(59, 130, 246, 0.16)',
    defaultMsg: 'Pronto para dominar mais um capítulo da faculdade? Escolha uma lição!',
  },
  thinking: {
    label: 'Analisando...',
    color: '#c4b5fd',
    bg: 'rgba(139, 92, 246, 0.18)',
    defaultMsg: 'Hmm... estou estruturando as melhores lições direto do seu PDF.',
  },
  writing: {
    label: 'Preparando reforço...',
    color: '#fcd34d',
    bg: 'rgba(245, 158, 11, 0.24)',
    defaultMsg: 'Folheando a apostila e escrevendo no caderno — aguarde um instante!',
  },
  correct: {
    label: 'Muito bem!',
    color: '#6ee7b7',
    bg: 'rgba(16, 185, 129, 0.18)',
    defaultMsg: 'Excelente raciocínio! Continue assim.',
  },
  correct_hard: {
    label: 'Acertou Difícil!',
    color: '#fcd34d',
    bg: 'rgba(245, 158, 11, 0.24)',
    defaultMsg: 'Impressionante! Questão nível prova pesada e você destruiu!',
  },
  wrong: {
    label: 'Quase lá',
    color: '#fda4af',
    bg: 'rgba(251, 113, 133, 0.18)',
    defaultMsg: 'Sem pânico! Essa cobra atenção aos detalhes — leia a explicação.',
  },
  wrong_silly: {
    label: 'Erro bobo?!',
    color: '#fdba74',
    bg: 'rgba(249, 115, 22, 0.24)',
    defaultMsg: 'Ôpa... essa estava fácil na lousa! Respira e lê com calma na próxima!',
  },
  timeout: {
    label: 'Tempo esgotado!',
    color: '#fca5a5',
    bg: 'rgba(239, 68, 68, 0.22)',
    defaultMsg: 'O relógio zerou! Na prova real a gente precisa de ritmo.',
  },
  celebrating: {
    label: 'Lição Concluída!',
    color: '#fde68a',
    bg: 'rgba(245, 158, 11, 0.28)',
    defaultMsg: 'Orgulho da turma! Mais uma etapa vencida no seu PATH!',
  },
};

const ConfettiBurst: React.FC<{ active: boolean }> = ({ active }) => {
  const groupRef = useRef<THREE.Group>(null);
  const particles = useMemo(() => {
    const colors = ['#fcd34d', '#10b981', '#38bdf8', '#fb7185', '#a78bfa', '#ffffff'];
    return Array.from({ length: 28 }, (_, i) => {
      const angle = (i / 28) * Math.PI * 2;
      const radius = 0.75 + (i % 4) * 0.22;
      return {
        angle,
        radius,
        speed: 1.1 + (i % 5) * 0.28,
        yOffset: (i % 6) * 0.2 - 0.3,
        color: colors[i % colors.length],
        size: 0.045 + (i % 3) * 0.02,
      };
    });
  }, []);

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    const t = clock.getElapsedTime();
    groupRef.current.visible = active;
    if (!active) return;
    groupRef.current.children.forEach((child, i) => {
      const p = particles[i];
      const a = p.angle + t * 0.9 * p.speed;
      const bob = Math.sin(t * 2.8 + i) * 0.22;
      child.position.set(Math.cos(a) * p.radius, 0.45 + p.yOffset + bob, Math.sin(a) * 0.65);
      child.rotation.set(t * 2.4 + i, t * 1.9, i);
    });
  });

  return (
    <group ref={groupRef}>
      {particles.map((p, idx) => (
        <mesh key={idx}>
          <octahedronGeometry args={[p.size, 0]} />
          <meshStandardMaterial
            color={p.color}
            emissive={p.color}
            emissiveIntensity={0.65}
            roughness={0.2}
            metalness={0.4}
          />
        </mesh>
      ))}
    </group>
  );
};

const ProfessorRig: React.FC<{
  expression: ProfessorExpression;
  speaking: boolean;
  mouseRef: React.MutableRefObject<{ x: number; y: number }>;
}> = ({ expression, speaking, mouseRef }) => {
  const rootRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const glassesRef = useRef<THREE.Group>(null);
  const leftBrowRef = useRef<THREE.Mesh>(null);
  const rightBrowRef = useRef<THREE.Mesh>(null);
  const leftLidRef = useRef<THREE.Mesh>(null);
  const rightLidRef = useRef<THREE.Mesh>(null);
  const leftPupilRef = useRef<THREE.Mesh>(null);
  const rightPupilRef = useRef<THREE.Mesh>(null);
  const smileRef = useRef<THREE.Mesh>(null);
  const flatMouthRef = useRef<THREE.Mesh>(null);
  const oMouthRef = useRef<THREE.Mesh>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const miniBookRef = useRef<THREE.Group>(null);
  const studyDeskRef = useRef<THREE.Group>(null);
  const flipPage1Ref = useRef<THREE.Group>(null);
  const flipPage2Ref = useRef<THREE.Group>(null);
  const pencilRef = useRef<THREE.Group>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const blinkState = useRef({ nextBlink: 2.5, blinkTimer: 0 });

  const moodColor = useMemo(() => {
    switch (expression) {
      case 'correct':
        return new THREE.Color('#10b981');
      case 'correct_hard':
      case 'celebrating':
      case 'writing':
        return new THREE.Color('#f59e0b');
      case 'wrong_silly':
        return new THREE.Color('#f97316');
      case 'wrong':
      case 'timeout':
        return new THREE.Color('#fb7185');
      case 'thinking':
        return new THREE.Color('#8b5cf6');
      default:
        return new THREE.Color('#6366f1');
    }
  }, [expression]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.getElapsedTime();
    const k = Math.min(1, dt * 8);

    // Body breathing / celebration bounce
    if (rootRef.current) {
      let targetY = -0.36 + Math.sin(t * 2.1) * 0.03;
      let targetRotY = mouseRef.current.x * 0.14;
      if (expression === 'celebrating' || expression === 'correct_hard') {
        targetY = -0.32 + Math.abs(Math.sin(t * 6.5)) * 0.13;
        targetRotY = Math.sin(t * 3.5) * 0.16;
      } else if (expression === 'wrong_silly') {
        targetY = -0.34;
        targetRotY = 0.08;
      }
      rootRef.current.position.y = THREE.MathUtils.lerp(rootRef.current.position.y, targetY, k);
      rootRef.current.rotation.y = THREE.MathUtils.lerp(rootRef.current.rotation.y, targetRotY, k);
    }

    // Head pose per expression
    if (headRef.current) {
      let hx = mouseRef.current.y * -0.14;
      let hy = mouseRef.current.x * 0.28;
      let hz = 0;
      let hPosZ = 0;

      if (expression === 'thinking') {
        hx = -0.06;
        hy = 0.26;
        hz = -0.18;
      } else if (expression === 'writing') {
        // Look down, alternating between the open book (left) and notebook (right)
        hx = 0.26 + Math.sin(t * 2.2) * 0.04;
        hy = Math.sin(t * 1.4) * 0.28;
        hz = Math.sin(t * 1.4) * -0.06;
      } else if (expression === 'correct') {
        hx = Math.sin(t * 8.5) * 0.11;
        hy = mouseRef.current.x * 0.15;
        hz = Math.sin(t * 4) * 0.03;
      } else if (expression === 'correct_hard' || expression === 'celebrating') {
        hx = -0.08 + Math.sin(t * 10) * 0.08;
        hy = Math.sin(t * 5) * 0.18;
        hz = Math.sin(t * 6) * 0.08;
      } else if (expression === 'wrong') {
        hx = 0.08;
        hy = Math.sin(t * 7.2) * 0.22;
        hz = -0.06;
      } else if (expression === 'wrong_silly') {
        // Lean forward peering over lowered glasses!
        hx = 0.14;
        hy = 0.06;
        hz = 0.17;
        hPosZ = 0.16;
      } else if (expression === 'timeout') {
        hx = -0.05;
        hy = Math.sin(t * 12) * 0.12;
        hz = Math.sin(t * 14) * 0.04;
      }

      if (speaking) {
        hx += Math.sin(t * 6.5) * 0.045;
        hz += Math.sin(t * 3.1) * 0.04;
      }

      headRef.current.rotation.x = THREE.MathUtils.lerp(headRef.current.rotation.x, hx, k);
      headRef.current.rotation.y = THREE.MathUtils.lerp(headRef.current.rotation.y, hy, k);
      headRef.current.rotation.z = THREE.MathUtils.lerp(headRef.current.rotation.z, hz, k);
      headRef.current.position.z = THREE.MathUtils.lerp(headRef.current.position.z, hPosZ, k);
    }

    // Glasses slide DOWN the nose on silly errors!
    if (glassesRef.current) {
      let gY = 0.06;
      let gZ = 0.56;
      let gRotX = 0;
      if (expression === 'wrong_silly') {
        gY = -0.055;
        gZ = 0.61;
        gRotX = 0.22;
      } else if (expression === 'writing') {
        gY = 0.032;
        gZ = 0.575;
        gRotX = 0.08;
      } else if (expression === 'correct_hard') {
        gY = 0.085;
      } else if (expression === 'thinking') {
        gY = 0.055;
        gRotX = 0.06;
      }
      glassesRef.current.position.y = THREE.MathUtils.lerp(glassesRef.current.position.y, gY, k);
      glassesRef.current.position.z = THREE.MathUtils.lerp(glassesRef.current.position.z, gZ, k);
      glassesRef.current.rotation.x = THREE.MathUtils.lerp(glassesRef.current.rotation.x, gRotX, k);
    }

    // Eyebrows — laid HORIZONTALLY (base = Math.PI / 2)!
    if (leftBrowRef.current && rightBrowRef.current) {
      const H = Math.PI / 2;
      let ly = 0.26;
      let ry = 0.26;
      let lrz = H + 0.04;
      let rrz = H - 0.04;

      if (expression === 'thinking') {
        ly = 0.24;
        ry = 0.33;
        lrz = H - 0.2;
        rrz = H - 0.14;
      } else if (expression === 'writing') {
        ly = 0.24;
        ry = 0.25;
        lrz = H - 0.14;
        rrz = H + 0.1;
      } else if (expression === 'correct') {
        ly = 0.3;
        ry = 0.3;
        lrz = H + 0.12;
        rrz = H - 0.12;
      } else if (expression === 'correct_hard' || expression === 'celebrating') {
        ly = 0.35;
        ry = 0.35;
        lrz = H + 0.2;
        rrz = H - 0.2;
      } else if (expression === 'wrong') {
        ly = 0.28;
        ry = 0.28;
        lrz = H + 0.28;
        rrz = H - 0.28;
      } else if (expression === 'wrong_silly') {
        // Classic skeptical professor: left flat & low, right arched WAY high!
        ly = 0.21;
        ry = 0.39;
        lrz = H - 0.18;
        rrz = H - 0.22;
      } else if (expression === 'timeout') {
        ly = 0.37;
        ry = 0.37;
        lrz = H + 0.22;
        rrz = H - 0.22;
      }

      if (speaking) {
        ly += Math.sin(t * 7.2) * 0.015;
        ry += Math.sin(t * 7.2 + 0.3) * 0.015;
      }

      leftBrowRef.current.position.y = THREE.MathUtils.lerp(leftBrowRef.current.position.y, ly, k);
      rightBrowRef.current.position.y = THREE.MathUtils.lerp(rightBrowRef.current.position.y, ry, k);
      leftBrowRef.current.rotation.z = THREE.MathUtils.lerp(leftBrowRef.current.rotation.z, lrz, k);
      rightBrowRef.current.rotation.z = THREE.MathUtils.lerp(rightBrowRef.current.rotation.z, rrz, k);
    }

    // Pupils track mouse
    if (leftPupilRef.current && rightPupilRef.current) {
      const px = THREE.MathUtils.clamp(mouseRef.current.x * 0.042, -0.042, 0.042);
      const py = THREE.MathUtils.clamp(mouseRef.current.y * 0.032, -0.032, 0.032);
      const ox = expression === 'thinking' ? 0.032 : expression === 'wrong_silly' ? 0 : expression === 'writing' ? Math.sin(t * 1.4) * 0.025 : px;
      const oy = expression === 'thinking' ? 0.03 : expression === 'wrong_silly' ? 0.024 : expression === 'writing' ? -0.038 : py;
      leftPupilRef.current.position.x = THREE.MathUtils.lerp(leftPupilRef.current.position.x, -0.2 + ox, k);
      rightPupilRef.current.position.x = THREE.MathUtils.lerp(rightPupilRef.current.position.x, 0.2 + ox, k);
      leftPupilRef.current.position.y = THREE.MathUtils.lerp(leftPupilRef.current.position.y, 0.07 + oy, k);
      rightPupilRef.current.position.y = THREE.MathUtils.lerp(rightPupilRef.current.position.y, 0.07 + oy, k);
      const pScale = expression === 'timeout' ? 0.65 : expression === 'correct_hard' ? 1.25 : 1;
      leftPupilRef.current.scale.setScalar(THREE.MathUtils.lerp(leftPupilRef.current.scale.x, pScale, k));
      rightPupilRef.current.scale.setScalar(THREE.MathUtils.lerp(rightPupilRef.current.scale.x, pScale, k));
    }

    // Natural blinking + expressive squint
    if (leftLidRef.current && rightLidRef.current) {
      blinkState.current.nextBlink -= dt;
      if (blinkState.current.nextBlink <= 0) {
        blinkState.current.blinkTimer = 0.14;
        blinkState.current.nextBlink = 2.6 + Math.random() * 2.8;
      }
      if (blinkState.current.blinkTimer > 0) {
        blinkState.current.blinkTimer -= dt;
      }
      const isBlinking = blinkState.current.blinkTimer > 0;
      let lidScale = isBlinking ? 1.05 : 0.08;
      if (!isBlinking && expression === 'wrong_silly') lidScale = 0.38;
      if (!isBlinking && expression === 'timeout') lidScale = 0.02;
      leftLidRef.current.scale.y = THREE.MathUtils.lerp(leftLidRef.current.scale.y, lidScale, Math.min(1, dt * 18));
      rightLidRef.current.scale.y = THREE.MathUtils.lerp(
        rightLidRef.current.scale.y,
        expression === 'wrong_silly' && !isBlinking ? 0.15 : lidScale,
        Math.min(1, dt * 18),
      );
    }

    // Mouth morphing (with lip-sync pulse when speaking!)
    if (smileRef.current && flatMouthRef.current && oMouthRef.current) {
      const showO = expression === 'timeout' || speaking;
      const showSmile =
        !speaking &&
        (expression === 'idle' ||
          expression === 'correct' ||
          expression === 'correct_hard' ||
          expression === 'celebrating' ||
          expression === 'wrong');
      const showFlat = !speaking && (expression === 'wrong_silly' || expression === 'thinking' || expression === 'writing');

      smileRef.current.visible = showSmile;
      flatMouthRef.current.visible = showFlat;
      oMouthRef.current.visible = showO;

      if (showSmile) {
        const rz = expression === 'wrong' ? 0 : Math.PI;
        const sx =
          expression === 'correct_hard' || expression === 'celebrating'
            ? 1.4
            : expression === 'correct'
              ? 1.15
              : 0.78;
        const sy =
          expression === 'correct_hard' || expression === 'celebrating'
            ? 1.3
            : expression === 'wrong'
              ? 0.65
              : 0.75;
        smileRef.current.rotation.z = THREE.MathUtils.lerp(smileRef.current.rotation.z, rz, k);
        smileRef.current.position.y = THREE.MathUtils.lerp(
          smileRef.current.position.y,
          expression === 'wrong' ? -0.25 : -0.17,
          k,
        );
        smileRef.current.scale.x = THREE.MathUtils.lerp(smileRef.current.scale.x, sx, k);
        smileRef.current.scale.y = THREE.MathUtils.lerp(smileRef.current.scale.y, sy, k);
      }

      if (showFlat) {
        flatMouthRef.current.rotation.z = THREE.MathUtils.lerp(
          flatMouthRef.current.rotation.z,
          expression === 'wrong_silly' ? Math.PI / 2 - 0.28 : Math.PI / 2 + 0.08,
          k,
        );
        flatMouthRef.current.position.x = THREE.MathUtils.lerp(
          flatMouthRef.current.position.x,
          expression === 'thinking' ? 0.06 : 0.03,
          k,
        );
        flatMouthRef.current.scale.x = THREE.MathUtils.lerp(
          flatMouthRef.current.scale.x,
          expression === 'thinking' ? 0.6 : 1.05,
          k,
        );
      }

      if (showO) {
        if (speaking) {
          const talkOpen = 0.55 + Math.abs(Math.sin(t * 14.5)) * 0.75;
          oMouthRef.current.scale.set(1.1, talkOpen, 1);
        } else {
          const pulse = 1 + Math.sin(t * 10) * 0.09;
          oMouthRef.current.scale.set(pulse, pulse * 1.15, 1);
        }
      }
    }

    // Arms & gestures (including book-holding + notebook-writing!)
    if (rightArmRef.current && leftArmRef.current) {
      let rRz = -0.22;
      let rRx = 0.12;
      let lRz = 0.25;
      let lRx = 0;
      if (expression === 'thinking') {
        rRx = -0.95;
        rRz = -0.62;
      } else if (expression === 'writing') {
        // Left hand reaches forward steadying the open book
        lRx = -0.78 + Math.sin(t * 2.4) * 0.05;
        lRz = 0.36;
        // Right hand sweeps back & forth writing in the notebook!
        rRx = -0.82 + Math.sin(t * 11) * 0.07;
        rRz = -0.34 + Math.cos(t * 8.5) * 0.16;
      } else if (expression === 'correct_hard' || expression === 'celebrating') {
        rRz = -2.15 + Math.sin(t * 9.5) * 0.25;
        rRx = -0.2;
        lRz = 1.65 + Math.cos(t * 9.5) * 0.2;
      } else if (expression === 'correct') {
        rRz = -1.3 + Math.sin(t * 5) * 0.12;
        rRx = -0.3;
      } else if (expression === 'wrong_silly') {
        rRz = -1.15;
        rRx = -0.55;
      } else if (expression === 'timeout') {
        rRz = -1.85;
        rRx = -0.4;
        lRz = 1.5;
      }

      rightArmRef.current.rotation.z = THREE.MathUtils.lerp(rightArmRef.current.rotation.z, rRz, k);
      rightArmRef.current.rotation.x = THREE.MathUtils.lerp(rightArmRef.current.rotation.x, rRx, k);
      leftArmRef.current.rotation.z = THREE.MathUtils.lerp(leftArmRef.current.rotation.z, lRz, k);
      leftArmRef.current.rotation.x = THREE.MathUtils.lerp(leftArmRef.current.rotation.x, lRx, k);
    }

    // Toggle held mini-book vs active study desk (open book with flipping pages + notebook + pencil)
    const isWriting = expression === 'writing';
    if (miniBookRef.current) {
      miniBookRef.current.visible = !isWriting;
    }
    if (studyDeskRef.current) {
      studyDeskRef.current.visible = isWriting || studyDeskRef.current.scale.x > 0.04;
      const targetScale = isWriting ? 1 : 0.001;
      const ns = THREE.MathUtils.lerp(studyDeskRef.current.scale.x, targetScale, Math.min(1, dt * 10));
      studyDeskRef.current.scale.setScalar(ns);
    }

    // Smooth page-flipping animation on the open textbook
    if (isWriting && flipPage1Ref.current && flipPage2Ref.current) {
      const cycle1 = (t * 1.15) % 1;
      const eased1 = cycle1 < 0.5 ? 2 * cycle1 * cycle1 : 1 - Math.pow(-2 * cycle1 + 2, 2) / 2;
      flipPage1Ref.current.rotation.y = THREE.MathUtils.lerp(0.15, -Math.PI + 0.15, eased1);
      flipPage1Ref.current.rotation.z = Math.sin(eased1 * Math.PI) * 0.16;

      const cycle2 = (t * 1.15 + 0.5) % 1;
      const eased2 = cycle2 < 0.5 ? 2 * cycle2 * cycle2 : 1 - Math.pow(-2 * cycle2 + 2, 2) / 2;
      flipPage2Ref.current.rotation.y = THREE.MathUtils.lerp(0.15, -Math.PI + 0.15, eased2);
      flipPage2Ref.current.rotation.z = Math.sin(eased2 * Math.PI) * 0.12;
    }

    // Animated pencil scribbling across the open notebook pages
    if (isWriting && pencilRef.current) {
      const lineProgress = (t * 2.1) % 1;
      const row = Math.floor((t * 0.65) % 3);
      pencilRef.current.position.x = 0.34 + (lineProgress - 0.5) * 0.28 + Math.sin(t * 28) * 0.012;
      pencilRef.current.position.z = 0.05 + (row - 1) * 0.075 + Math.cos(t * 24) * 0.008;
      pencilRef.current.position.y = 0.23 + Math.abs(Math.sin(t * 16)) * 0.018;
      pencilRef.current.rotation.z = -0.38 + Math.sin(t * 18) * 0.06;
    }

    // Mood halo ring
    if (haloRef.current) {
      const mat = haloRef.current.material as THREE.MeshStandardMaterial;
      mat.color.lerp(moodColor, dt * 5);
      mat.emissive.lerp(moodColor, dt * 5);
      haloRef.current.rotation.z = t * 0.35;
      const haloScale =
        expression === 'correct_hard' || expression === 'celebrating'
          ? 1.12 + Math.sin(t * 6) * 0.05
          : 1 + Math.sin(t * 2) * 0.025;
      haloRef.current.scale.setScalar(haloScale);
    }
  });

  return (
    <group>
      {/* Background academic mood halo */}
      <mesh ref={haloRef} position={[0, 0.25, -1.15]}>
        <torusGeometry args={[1.18, 0.045, 16, 64]} />
        <meshStandardMaterial
          color="#6366f1"
          emissive="#6366f1"
          emissiveIntensity={0.8}
          transparent
          opacity={0.55}
        />
      </mesh>

      <ConfettiBurst active={expression === 'correct_hard' || expression === 'celebrating'} />

      <group ref={rootRef} position={[0, -0.36, 0]}>
        {/* Pedestal / Desk rim */}
        <mesh position={[0, -1.08, 0]}>
          <cylinderGeometry args={[0.92, 1.0, 0.14, 32]} />
          <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.5} />
        </mesh>

        {/* Torso / Navy Tweed Blazer */}
        <mesh position={[0, -0.58, 0]} castShadow>
          <capsuleGeometry args={[0.48, 0.56, 12, 24]} />
          <meshStandardMaterial color="#1e293b" roughness={0.78} metalness={0.05} />
        </mesh>
        {/* Blazer shoulders */}
        <mesh position={[-0.44, -0.26, 0]} scale={[1.15, 0.85, 0.9]}>
          <sphereGeometry args={[0.25, 16, 16]} />
          <meshStandardMaterial color="#1e293b" roughness={0.78} />
        </mesh>
        <mesh position={[0.44, -0.26, 0]} scale={[1.15, 0.85, 0.9]}>
          <sphereGeometry args={[0.25, 16, 16]} />
          <meshStandardMaterial color="#1e293b" roughness={0.78} />
        </mesh>
        {/* Crisp white shirt V */}
        <mesh position={[0, -0.26, 0.34]} rotation={[0.1, 0, Math.PI]}>
          <coneGeometry args={[0.24, 0.42, 4]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.6} />
        </mesh>
        {/* Gold pocket square */}
        <mesh position={[0.28, -0.45, 0.42]} rotation={[0, 0.3, 0.2]}>
          <boxGeometry args={[0.13, 0.08, 0.03]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.45} />
        </mesh>
        {/* Burgundy academic Bow Tie */}
        <group position={[0, -0.13, 0.47]}>
          <mesh position={[-0.085, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
            <coneGeometry args={[0.072, 0.14, 4]} />
            <meshStandardMaterial color="#9f1239" roughness={0.48} />
          </mesh>
          <mesh position={[0.085, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <coneGeometry args={[0.072, 0.14, 4]} />
            <meshStandardMaterial color="#9f1239" roughness={0.48} />
          </mesh>
          <mesh>
            <sphereGeometry args={[0.042, 12, 12]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.3} metalness={0.5} />
          </mesh>
        </group>

        {/* Left Arm holding little burgundy textbook */}
        <group ref={leftArmRef} position={[-0.56, -0.28, 0.08]}>
          <mesh position={[0, -0.26, 0]}>
            <capsuleGeometry args={[0.11, 0.36, 8, 16]} />
            <meshStandardMaterial color="#1e293b" roughness={0.78} />
          </mesh>
          <mesh position={[0, -0.5, 0.14]}>
            <sphereGeometry args={[0.11, 14, 14]} />
            <meshStandardMaterial color="#f1c29b" roughness={0.62} />
          </mesh>
          {/* Mini textbook (hidden when using active open book + notebook desk) */}
          <group ref={miniBookRef} position={[-0.06, -0.45, 0.28]} rotation={[0.35, 0.4, 0.1]}>
            <mesh>
              <boxGeometry args={[0.26, 0.34, 0.07]} />
              <meshStandardMaterial color="#7f1d1d" roughness={0.55} />
            </mesh>
            <mesh position={[0, 0, 0.036]}>
              <boxGeometry args={[0.16, 0.05, 0.01]} />
              <meshStandardMaterial color="#f59e0b" metalness={0.6} roughness={0.3} />
            </mesh>
          </group>
        </group>

        {/* Active Study Desk — Open Book (flipping pages!) + Notebook + Animated Pencil */}
        <group ref={studyDeskRef} position={[0, -0.46, 0.72]} visible={false} scale={[0.001, 0.001, 0.001]}>
          {/* Wooden desktop surface */}
          <mesh position={[0, -0.02, 0]} castShadow>
            <boxGeometry args={[1.55, 0.06, 0.68]} />
            <meshStandardMaterial color="#451a03" roughness={0.68} metalness={0.08} />
          </mesh>
          {/* Brass front trim */}
          <mesh position={[0, -0.02, 0.345]}>
            <boxGeometry args={[1.55, 0.025, 0.012]} />
            <meshStandardMaterial color="#f59e0b" metalness={0.82} roughness={0.22} />
          </mesh>

          {/* OPEN TEXTBOOK (left side) with flipping pages */}
          <group position={[-0.36, 0.03, 0.02]} rotation={[0.14, 0.18, 0]}>
            {/* Burgundy hard cover */}
            <mesh position={[0, -0.01, 0]}>
              <boxGeometry args={[0.64, 0.03, 0.44]} />
              <meshStandardMaterial color="#7f1d1d" roughness={0.52} />
            </mesh>
            {/* Left page stack */}
            <mesh position={[-0.15, 0.025, 0]}>
              <boxGeometry args={[0.28, 0.04, 0.4]} />
              <meshStandardMaterial color="#fef3c7" roughness={0.88} />
            </mesh>
            {/* Right page stack */}
            <mesh position={[0.15, 0.025, 0]}>
              <boxGeometry args={[0.28, 0.04, 0.4]} />
              <meshStandardMaterial color="#fefce8" roughness={0.88} />
            </mesh>
            {/* Center spine */}
            <mesh position={[0, 0.012, 0]}>
              <cylinderGeometry args={[0.022, 0.022, 0.42, 10]} />
              <meshStandardMaterial color="#450a0a" roughness={0.6} />
            </mesh>
            {/* Flipping Page 1 */}
            <group ref={flipPage1Ref} position={[0, 0.052, 0]}>
              <mesh position={[0.135, 0, 0]}>
                <boxGeometry args={[0.27, 0.008, 0.38]} />
                <meshStandardMaterial color="#fffbeb" roughness={0.78} />
              </mesh>
            </group>
            {/* Flipping Page 2 */}
            <group ref={flipPage2Ref} position={[0, 0.058, 0]}>
              <mesh position={[0.135, 0, 0]}>
                <boxGeometry args={[0.27, 0.008, 0.38]} />
                <meshStandardMaterial color="#fef9c3" roughness={0.78} />
              </mesh>
            </group>
          </group>

          {/* OPEN NOTEBOOK (right side) with subtle blue lines */}
          <group position={[0.36, 0.025, 0.04]} rotation={[0.12, -0.14, 0]}>
            {/* Navy cover */}
            <mesh position={[0, -0.008, 0]}>
              <boxGeometry args={[0.5, 0.022, 0.38]} />
              <meshStandardMaterial color="#1e3a8a" roughness={0.55} />
            </mesh>
            {/* Paper sheet */}
            <mesh position={[0, 0.015, 0]}>
              <boxGeometry args={[0.45, 0.022, 0.34]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.82} />
            </mesh>
            {/* Written ink lines */}
            <mesh position={[-0.04, 0.028, -0.08]}>
              <boxGeometry args={[0.3, 0.004, 0.016]} />
              <meshStandardMaterial color="#334155" />
            </mesh>
            <mesh position={[-0.06, 0.028, -0.02]}>
              <boxGeometry args={[0.26, 0.004, 0.016]} />
              <meshStandardMaterial color="#334155" />
            </mesh>
            <mesh position={[-0.02, 0.028, 0.04]}>
              <boxGeometry args={[0.32, 0.004, 0.016]} />
              <meshStandardMaterial color="#f59e0b" />
            </mesh>
            <mesh position={[-0.08, 0.028, 0.1]}>
              <boxGeometry args={[0.2, 0.004, 0.016]} />
              <meshStandardMaterial color="#334155" />
            </mesh>
            {/* Spiral binding */}
            {[-0.12, -0.06, 0, 0.06, 0.12].map((z, i) => (
              <mesh key={i} position={[-0.23, 0.02, z]} rotation={[0, 0, Math.PI / 2]}>
                <torusGeometry args={[0.022, 0.005, 6, 12]} />
                <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.25} />
              </mesh>
            ))}
          </group>

          {/* Animated Gold/Yellow Pencil scribbling on the notebook */}
          <group ref={pencilRef} position={[0.34, 0.23, 0.05]} rotation={[0.22, 0, -0.38]}>
            {/* Shaft */}
            <mesh>
              <cylinderGeometry args={[0.022, 0.022, 0.36, 8]} />
              <meshStandardMaterial color="#f59e0b" roughness={0.35} metalness={0.25} />
            </mesh>
            {/* Wood tip */}
            <mesh position={[0, -0.21, 0]} rotation={[Math.PI, 0, 0]}>
              <coneGeometry args={[0.022, 0.065, 8]} />
              <meshStandardMaterial color="#fde68a" roughness={0.7} />
            </mesh>
            {/* Graphite point */}
            <mesh position={[0, -0.245, 0]} rotation={[Math.PI, 0, 0]}>
              <coneGeometry args={[0.009, 0.024, 6]} />
              <meshStandardMaterial color="#1e293b" roughness={0.4} />
            </mesh>
            {/* Pink eraser */}
            <mesh position={[0, 0.195, 0]}>
              <cylinderGeometry args={[0.023, 0.023, 0.04, 8]} />
              <meshStandardMaterial color="#fb7185" roughness={0.75} />
            </mesh>
          </group>
        </group>

        {/* Right Arm (expressive gesture hand) */}
        <group ref={rightArmRef} position={[0.56, -0.28, 0.08]}>
          <mesh position={[0, -0.26, 0]}>
            <capsuleGeometry args={[0.11, 0.36, 8, 16]} />
            <meshStandardMaterial color="#1e293b" roughness={0.78} />
          </mesh>
          <mesh position={[0, -0.5, 0.08]}>
            <sphereGeometry args={[0.11, 14, 14]} />
            <meshStandardMaterial color="#f1c29b" roughness={0.62} />
          </mesh>
        </group>

        {/* Neck */}
        <mesh position={[0, -0.02, 0]}>
          <cylinderGeometry args={[0.15, 0.18, 0.24, 18]} />
          <meshStandardMaterial color="#e8b38a" roughness={0.64} />
        </mesh>

        {/* HEAD GROUP */}
        <group ref={headRef} position={[0, 0.56, 0]}>
          {/* Head shape */}
          <mesh scale={[1, 1.08, 0.96]} castShadow>
            <sphereGeometry args={[0.56, 32, 32]} />
            <meshStandardMaterial color="#f3c5a0" roughness={0.58} metalness={0.02} />
          </mesh>

          {/* Ears */}
          <mesh position={[-0.54, -0.02, -0.02]} scale={[0.55, 0.9, 0.65]}>
            <sphereGeometry args={[0.14, 14, 14]} />
            <meshStandardMaterial color="#ebb892" roughness={0.62} />
          </mesh>
          <mesh position={[0.54, -0.02, -0.02]} scale={[0.55, 0.9, 0.65]}>
            <sphereGeometry args={[0.14, 14, 14]} />
            <meshStandardMaterial color="#ebb892" roughness={0.62} />
          </mesh>

          {/* Subtle rosy cheeks */}
          <mesh position={[-0.3, -0.08, 0.44]} scale={[1.2, 0.65, 0.4]}>
            <sphereGeometry args={[0.09, 12, 12]} />
            <meshStandardMaterial color="#f09585" transparent opacity={0.35} roughness={0.8} />
          </mesh>
          <mesh position={[0.3, -0.08, 0.44]} scale={[1.2, 0.65, 0.4]}>
            <sphereGeometry args={[0.09, 12, 12]} />
            <meshStandardMaterial color="#f09585" transparent opacity={0.35} roughness={0.8} />
          </mesh>

          {/* Distinguished academic silver-slate hair */}
          <group position={[0, 0.22, -0.06]}>
            <mesh position={[0, 0.24, -0.05]} scale={[1.15, 0.56, 1.05]}>
              <sphereGeometry args={[0.48, 22, 22]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.82} />
            </mesh>
            {/* Left & Right fluffy side puffs */}
            <mesh position={[-0.45, -0.04, 0]} scale={[0.68, 0.92, 0.9]}>
              <sphereGeometry args={[0.25, 16, 16]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.82} />
            </mesh>
            <mesh position={[0.45, -0.04, 0]} scale={[0.68, 0.92, 0.9]}>
              <sphereGeometry args={[0.25, 16, 16]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.82} />
            </mesh>
            {/* Front wave tuft */}
            <mesh position={[-0.1, 0.36, 0.25]} rotation={[0.2, 0.2, 0.25]} scale={[1.25, 0.55, 0.65]}>
              <sphereGeometry args={[0.22, 16, 16]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.78} />
            </mesh>
          </group>

          {/* Nose */}
          <mesh position={[0, -0.01, 0.54]} scale={[0.85, 1, 1.1]}>
            <sphereGeometry args={[0.085, 16, 16]} />
            <meshStandardMaterial color="#e6ad82" roughness={0.58} />
          </mesh>

          {/* Eyes */}
          <mesh position={[-0.2, 0.07, 0.46]}>
            <sphereGeometry args={[0.105, 18, 18]} />
            <meshStandardMaterial color="#ffffff" roughness={0.18} />
          </mesh>
          <mesh position={[0.2, 0.07, 0.46]}>
            <sphereGeometry args={[0.105, 18, 18]} />
            <meshStandardMaterial color="#ffffff" roughness={0.18} />
          </mesh>

          {/* Pupils */}
          <mesh ref={leftPupilRef} position={[-0.2, 0.07, 0.55]}>
            <sphereGeometry args={[0.048, 14, 14]} />
            <meshStandardMaterial color="#0f172a" roughness={0.1} />
          </mesh>
          <mesh ref={rightPupilRef} position={[0.2, 0.07, 0.55]}>
            <sphereGeometry args={[0.048, 14, 14]} />
            <meshStandardMaterial color="#0f172a" roughness={0.1} />
          </mesh>

          {/* Eyelids (for blinking & squinting) */}
          <mesh ref={leftLidRef} position={[-0.2, 0.13, 0.49]} scale={[1.08, 0.08, 1.05]}>
            <sphereGeometry args={[0.102, 14, 14]} />
            <meshStandardMaterial color="#eab58d" roughness={0.62} />
          </mesh>
          <mesh ref={rightLidRef} position={[0.2, 0.13, 0.49]} scale={[1.08, 0.08, 1.05]}>
            <sphereGeometry args={[0.102, 14, 14]} />
            <meshStandardMaterial color="#eab58d" roughness={0.62} />
          </mesh>

          {/* Articulated bushy eyebrows — rotated horizontally (Math.PI / 2)! */}
          <mesh ref={leftBrowRef} position={[-0.21, 0.26, 0.49]} rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[0.034, 0.16, 6, 12]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.85} />
          </mesh>
          <mesh ref={rightBrowRef} position={[0.21, 0.26, 0.49]} rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[0.034, 0.16, 6, 12]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.85} />
          </mesh>

          {/* Round Gold-Rimmed Glasses (animated slide-down!) */}
          <group ref={glassesRef} position={[0, 0.06, 0.56]}>
            <mesh position={[-0.21, 0, 0]}>
              <torusGeometry args={[0.15, 0.018, 12, 32]} />
              <meshStandardMaterial color="#f59e0b" metalness={0.88} roughness={0.18} />
            </mesh>
            <mesh position={[0.21, 0, 0]}>
              <torusGeometry args={[0.15, 0.018, 12, 32]} />
              <meshStandardMaterial color="#f59e0b" metalness={0.88} roughness={0.18} />
            </mesh>
            {/* Subtle tinted lenses */}
            <mesh position={[-0.21, 0, 0]}>
              <circleGeometry args={[0.14, 24]} />
              <meshPhysicalMaterial
                color="#bae6fd"
                transparent
                opacity={0.18}
                roughness={0.05}
                metalness={0.1}
              />
            </mesh>
            <mesh position={[0.21, 0, 0]}>
              <circleGeometry args={[0.14, 24]} />
              <meshPhysicalMaterial
                color="#bae6fd"
                transparent
                opacity={0.18}
                roughness={0.05}
                metalness={0.1}
              />
            </mesh>
            {/* Bridge */}
            <mesh position={[0, 0.01, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.015, 0.015, 0.12, 10]} />
              <meshStandardMaterial color="#f59e0b" metalness={0.88} roughness={0.2} />
            </mesh>
          </group>

          {/* Neat Academic Mustache */}
          <group position={[0, -0.11, 0.51]}>
            <mesh position={[-0.08, 0, 0]} rotation={[0, 0, 1.32]}>
              <capsuleGeometry args={[0.036, 0.11, 6, 10]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.82} />
            </mesh>
            <mesh position={[0.08, 0, 0]} rotation={[0, 0, -1.32]}>
              <capsuleGeometry args={[0.036, 0.11, 6, 10]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.82} />
            </mesh>
          </group>

          {/* Goatee */}
          <mesh position={[0, -0.44, 0.36]} scale={[0.9, 1.15, 0.7]}>
            <sphereGeometry args={[0.11, 14, 14]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.84} />
          </mesh>

          {/* Dynamic Mouth Shapes */}
          <mesh ref={smileRef} position={[0, -0.18, 0.51]} rotation={[0, 0, Math.PI]}>
            <torusGeometry args={[0.11, 0.022, 10, 24, Math.PI]} />
            <meshStandardMaterial color="#7f1d1d" roughness={0.4} />
          </mesh>
          <mesh ref={flatMouthRef} position={[0, -0.22, 0.52]} rotation={[0, 0, Math.PI / 2]} visible={false}>
            <capsuleGeometry args={[0.02, 0.16, 6, 10]} />
            <meshStandardMaterial color="#7f1d1d" roughness={0.45} />
          </mesh>
          <mesh ref={oMouthRef} position={[0, -0.23, 0.52]} visible={false}>
            <torusGeometry args={[0.068, 0.022, 10, 20]} />
            <meshStandardMaterial color="#7f1d1d" roughness={0.4} />
          </mesh>
        </group>
      </group>

      {(expression === 'correct_hard' || expression === 'celebrating') && (
        <Sparkles count={28} scale={3.2} size={3} speed={0.8} color="#fcd34d" />
      )}
      {(expression === 'thinking' || expression === 'writing') && (
        <Sparkles
          count={expression === 'writing' ? 18 : 12}
          scale={2.6}
          size={expression === 'writing' ? 2.4 : 2}
          speed={expression === 'writing' ? 0.75 : 0.5}
          color={expression === 'writing' ? '#fcd34d' : '#c4b5fd'}
        />
      )}
    </group>
  );
};

class WebGLBoundary extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; fallback: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export const Professor3D: React.FC<ProfessorProps> = ({
  expression,
  message,
  height = 240,
  compact = false,
  speaking = false,
  onSpeakClick,
  onClick,
}) => {
  const mouseRef = useRef({ x: 0, y: 0 });
  const meta = EXPRESSION_META[expression] || EXPRESSION_META.idle;

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      mouseRef.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouseRef.current.y = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  const fallback = (
    <div
      style={{
        height,
        display: 'grid',
        placeItems: 'center',
        fontSize: 64,
      }}
    >
      {expression === 'wrong_silly'
        ? '🤨'
        : expression === 'writing'
          ? '✍️'
          : expression === 'correct_hard' || expression === 'celebrating'
            ? '🤩'
            : expression === 'timeout'
              ? '😱'
              : expression === 'wrong'
                ? '🧐'
                : expression === 'correct'
                  ? '😊'
                  : '👨‍🏫'}
    </div>
  );

  return (
    <div onClick={onClick} style={{ cursor: onClick ? 'pointer' : 'default' }}>
      <div className="professor-stage" style={{ height }}>
        <WebGLBoundary fallback={fallback}>
          <Canvas
            camera={{ position: [0, 0.25, 3.35], fov: 36 }}
            dpr={[1, 2]}
            gl={{ antialias: true, alpha: true }}
          >
            <ambientLight intensity={0.65} />
            <directionalLight position={[2.8, 3.5, 4]} intensity={1.35} color="#fff7ed" />
            <directionalLight position={[-3.2, 1.5, 2]} intensity={0.65} color="#bae6fd" />
            <pointLight position={[0, 1.6, -2]} intensity={1.2} color="#f59e0b" />
            <Float speed={1.6} rotationIntensity={0.05} floatIntensity={0.14}>
              <ProfessorRig expression={expression} speaking={speaking} mouseRef={mouseRef} />
            </Float>
          </Canvas>
        </WebGLBoundary>
      </div>

      {!compact && (
        <div className="prof-bubble">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
            <span
              className="prof-tag"
              style={{ color: meta.color, background: meta.bg, marginBottom: 0 }}
            >
              {speaking ? 'Falando...' : meta.label}
            </span>
            {onSpeakClick && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: '3px 8px', fontSize: 11 }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSpeakClick();
                }}
              >
                {speaking ? '⏹ Parar' : '🔊 Ouvir'}
              </button>
            )}
          </div>
          <div>{message || meta.defaultMsg}</div>
        </div>
      )}
    </div>
  );
};
