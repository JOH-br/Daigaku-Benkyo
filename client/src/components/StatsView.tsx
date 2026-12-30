import React, { useEffect, useState } from 'react';
import { AlertTriangle, Clock, Loader2, Target, TrendingUp } from 'lucide-react';
import { api } from '../api';
import type { StatsResponse } from '../types';

export const StatsView: React.FC = () => {
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getStats()
      .then(setStats)
      .finally(() => setLoading(false));
  }, []);

  if (loading || !stats) {
    return (
      <div className="glass-card card-pad" style={{ textAlign: 'center', padding: 48 }}>
        <Loader2 size={24} className="spin" />
        <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Carregando suas estatísticas...</p>
      </div>
    );
  }

  const maxMinutes = Math.max(10, ...stats.days.map((d) => d.minutes));

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      {/* Top KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14 }}>
        <div className="glass-card card-pad">
          <div className="section-label">
            <span>Questões respondidas</span>
            <Target size={14} color="#38bdf8" />
          </div>
          <div className="mono" style={{ fontSize: 30, fontWeight: 800 }}>
            {stats.totalAnswered}
          </div>
        </div>
        <div className="glass-card card-pad">
          <div className="section-label">
            <span>Erros bobos</span>
            <AlertTriangle size={14} color="#f97316" />
          </div>
          <div className="mono" style={{ fontSize: 30, fontWeight: 800, color: '#fdba74' }}>
            {stats.sillyTotal}
          </div>
        </div>
        <div className="glass-card card-pad">
          <div className="section-label">
            <span>Tempo esgotado</span>
            <Clock size={14} color="#fb7185" />
          </div>
          <div className="mono" style={{ fontSize: 30, fontWeight: 800, color: '#fda4af' }}>
            {stats.timeoutTotal}
          </div>
        </div>
      </div>

      {/* 7-day Study Minutes Chart */}
      <div className="glass-card card-pad">
        <div className="section-label">
          <span>Tempo de estudo — últimos 7 dias (min)</span>
          <TrendingUp size={15} color="#fbbf24" />
        </div>
        <div className="bar-chart">
          {stats.days.map((d) => (
            <div key={d.date} className="bar-col">
              <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {d.minutes > 0 ? `${d.minutes}m` : ''}
              </span>
              <div
                className="bar-fill"
                style={{ height: `${Math.max(4, Math.round((d.minutes / maxMinutes) * 120))}px` }}
                title={`${d.minutes} min · +${d.xp} XP · ${d.lessonsCompleted} lições`}
              />
              <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'capitalize' }}>
                {d.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Accuracy by Difficulty */}
      <div className="glass-card card-pad">
        <div className="section-label">Desempenho por nível de questão</div>
        <div style={{ display: 'grid', gap: 14 }}>
          {(['basica', 'mediana', 'dificil'] as const).map((level) => {
            const b = stats.byDifficulty[level];
            const label =
              level === 'basica'
                ? 'Básica (30s)'
                : level === 'mediana'
                  ? 'Mediana (60s)'
                  : 'Difícil (1m30)';
            return (
              <div key={level}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                  <strong>{label}</strong>
                  <span className="mono" style={{ color: 'var(--text-muted)' }}>
                    {b.accuracy}% acerto · {b.correct}/{b.total} · média {b.avgTime}s
                  </span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${b.accuracy}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent mistakes review */}
      {stats.recentMistakes.length > 0 && (
        <div className="glass-card card-pad">
          <div className="section-label">Caderno de Revisão (últimos erros)</div>
          <div style={{ display: 'grid', gap: 12 }}>
            {stats.recentMistakes.map((m) => (
              <div
                key={m.id}
                style={{
                  padding: 14,
                  borderRadius: 14,
                  border: '1px solid var(--border)',
                  background: 'rgba(15, 23, 42, 0.35)',
                }}
              >
                <div style={{ display: 'flex', gap: 8, marginBottom: 6, flexWrap: 'wrap', fontSize: 11 }}>
                  <span className={`diff-badge diff-${m.difficulty}`}>
                    {m.isSilly ? 'Erro bobo' : m.timedOut ? 'Tempo esgotado' : m.difficulty}
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>
                    {m.courseTitle} · {m.pageRef}
                  </span>
                </div>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{m.prompt}</div>
                <div style={{ fontSize: 13, color: '#10b981', marginBottom: 4 }}>
                  <strong>Correta:</strong> {m.correctAnswer}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  {m.explanation}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
