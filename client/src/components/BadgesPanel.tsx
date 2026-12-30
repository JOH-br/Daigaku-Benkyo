import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  Crown,
  Flame,
  Gem,
  GraduationCap,
  Lock,
  Shield,
  Star,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import { Badge3D } from './Badge3D';
import type { Badge, Mission } from '../types';

const ICONS: Record<string, React.FC<{ size?: number; color?: string }>> = {
  graduation: GraduationCap,
  target: Target,
  crown: Crown,
  flame: Flame,
  calendar: Calendar,
  star: Star,
  book: BookOpen,
  zap: Zap,
  shield: Shield,
  trophy: Trophy,
  award: Award,
  gem: Gem,
};

interface BadgesPanelProps {
  badges: Badge[];
  missions: Mission[];
}

export const BadgesPanel: React.FC<BadgesPanelProps> = ({ badges, missions }) => {
  const [selected, setSelected] = useState<Badge>(
    badges.find((b) => b.unlocked) || badges[0],
  );
  const unlockedCount = badges.filter((b) => b.unlocked).length;

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      {/* Interactive 3D Badge Showcase */}
      {selected && (
        <div
          className="glass-card card-pad"
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(200px, 260px) 1fr',
            gap: 20,
            alignItems: 'center',
          }}
        >
          <Badge3D
            color={selected.color}
            rarity={selected.rarity}
            unlocked={selected.unlocked}
            height={210}
          />
          <div>
            <span
              className={`rarity-${selected.rarity}`}
              style={{
                fontSize: 11,
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.1em',
              }}
            >
              Medalha 3D · {selected.rarity}
            </span>
            <h2 style={{ margin: '6px 0 8px', fontFamily: 'var(--font-serif)', fontSize: 28 }}>
              {selected.title}
            </h2>
            <p style={{ margin: '0 0 12px', color: 'var(--text-muted)', fontSize: 14, lineHeight: 1.5 }}>
              {selected.description}
            </p>
            <div style={{ fontSize: 12, fontWeight: 700 }}>
              {selected.unlocked ? (
                <span style={{ color: '#10b981' }}>
                  ✓ Desbloqueada em{' '}
                  {selected.unlockedAt ? new Date(selected.unlockedAt).toLocaleDateString('pt-BR') : 'hoje'}
                </span>
              ) : (
                <span style={{ color: 'var(--text-dim)' }}>
                  <Lock size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                  Ainda bloqueada — continue estudando! (Arraste a medalha para girar)
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Daily Missions */}
      <div className="glass-card card-pad">
        <div className="section-label">Missões Diárias</div>
        <div style={{ display: 'grid', gap: 12 }}>
          {missions.map((m) => (
            <div key={m.id}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 13,
                  marginBottom: 6,
                  fontWeight: 600,
                }}
              >
                <span>{m.title}</span>
                <span className="mono" style={{ color: m.done ? '#10b981' : 'var(--gold-light)' }}>
                  {m.current}/{m.target} {m.unit} {m.done ? '✓' : `(+${m.xpBonus} XP)`}
                </span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${Math.min(100, (m.current / m.target) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Collection Grid */}
      <div className="glass-card card-pad">
        <div className="section-label">
          <span>Coleção de Badges</span>
          <span>
            {unlockedCount}/{badges.length} desbloqueadas
          </span>
        </div>
        <div className="badges-grid">
          {badges.map((b) => {
            const Icon = ICONS[b.icon] || Award;
            return (
              <div
                key={b.id}
                className={`badge-card ${b.unlocked ? '' : 'locked'}`}
                onClick={() => setSelected(b)}
                style={{
                  borderColor: selected?.id === b.id ? b.color : undefined,
                }}
              >
                <div
                  style={{
                    width: 56,
                    height: 56,
                    margin: '0 auto 10px',
                    borderRadius: 18,
                    background: `${b.color}22`,
                    border: `1px solid ${b.color}66`,
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <Icon size={26} color={b.color} />
                </div>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>{b.title}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                  {b.description}
                </div>
                <div
                  className={`rarity-${b.rarity}`}
                  style={{
                    marginTop: 8,
                    fontSize: 10,
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                  }}
                >
                  {b.rarity}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
