import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  CheckCircle2,
  Database,
  FileText,
  Filter,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Play,
  Server,
  Shield,
  Target,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import type { VisualExample } from '../types';

const ICON_MAP: Record<string, React.FC<{ size?: number; color?: string }>> = {
  database: Database,
  filter: Filter,
  brain: Brain,
  trending: TrendingUp,
  shield: Shield,
  lock: Lock,
  key: KeyRound,
  check: CheckCircle2,
  alert: AlertTriangle,
  users: Users,
  server: Server,
  file: FileText,
  zap: Zap,
  target: Target,
  layers: Layers,
  globe: Globe,
};

interface VisualExampleCardProps {
  visual: VisualExample;
}

export const VisualExampleCard: React.FC<VisualExampleCardProps> = ({ visual }) => {
  const steps = visual.steps || [];
  const [activeIdx, setActiveIdx] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing || steps.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % steps.length);
    }, 2200);
    return () => window.clearInterval(timer);
  }, [playing, steps.length]);

  if (steps.length < 2) return null;

  return (
    <div className="visual-story-card">
      <div className="visual-story-header">
        <div>
          <span className="visual-story-kicker">
            {visual.style === 'timeline' ? 'Linha do Tempo Visual' : 'Acontecimento em Etapas'}
          </span>
          <h4>{visual.title}</h4>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            setActiveIdx(0);
            setPlaying((p) => !p);
          }}
        >
          <Play size={12} /> {playing ? 'Pausar' : 'Animar'}
        </button>
      </div>

      <div className={`visual-story-track ${visual.style === 'timeline' ? 'timeline' : 'flow'}`}>
        {steps.map((step, idx) => {
          const Icon = ICON_MAP[step.icon] || Zap;
          const isActive = idx === activeIdx;
          const isDone = idx < activeIdx;
          return (
            <React.Fragment key={idx}>
              <motion.button
                type="button"
                className={`visual-step ${isActive ? 'active' : ''} ${isDone ? 'done' : ''}`}
                style={
                  isActive
                    ? {
                        borderColor: step.color,
                        boxShadow: `0 0 24px ${step.color}44`,
                      }
                    : undefined
                }
                initial={{ opacity: 0, y: 12 }}
                animate={{
                  opacity: 1,
                  y: isActive ? -4 : 0,
                  scale: isActive ? 1.03 : 1,
                }}
                transition={{ duration: 0.35 }}
                onClick={() => {
                  setPlaying(false);
                  setActiveIdx(idx);
                }}
              >
                <div
                  className="visual-step-icon"
                  style={{
                    background: `${step.color}22`,
                    borderColor: `${step.color}66`,
                    color: step.color,
                  }}
                >
                  <Icon size={20} color={step.color} />
                  <span className="visual-step-num" style={{ background: step.color }}>
                    {idx + 1}
                  </span>
                </div>
                <strong className="visual-step-label">{step.label}</strong>
                <span className="visual-step-detail">{step.detail}</span>
              </motion.button>

              {idx < steps.length - 1 && (
                <div
                  className={`visual-step-arrow ${idx < activeIdx ? 'lit' : ''}`}
                  aria-hidden="true"
                >
                  <ArrowRight size={18} />
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
