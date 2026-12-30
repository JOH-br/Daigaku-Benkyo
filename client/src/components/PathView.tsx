import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Crown,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Star,
  Swords,
  Trash2,
} from 'lucide-react';
import type { Course, Lesson } from '../types';

interface PathViewProps {
  course: Course;
  generatingUnit: boolean;
  regeneratingUnitId: string | null;
  startingLessonId: string | null;
  onStartLesson: (lesson: Lesson) => void;
  onGenerateNextUnit: (payload?: {
    startPage?: number;
    endPage?: number;
    focusHint?: string;
    density?: string;
  }) => void;
  onRegenerateUnit: (unitId: string, density?: string) => void;
  onDeleteCourse: (courseId: string) => void;
}

const OFFSETS = [0, 88, 128, 54, -56, -118, -50, 62, 118, 22];
const DETOUR_OFFSET_RIGHT = 148;
const DETOUR_OFFSET_LEFT = -148;
const ROW_STEP = 168;
const STAGE_W = 560;
const CENTER_X = STAGE_W / 2;

const DENSITY_OPTIONS = [
  { id: 'auto', label: 'Auto (pelo PDF)' },
  { id: 'curta', label: 'Curta (2+1)' },
  { id: 'media', label: 'Média (5+1)' },
  { id: 'completa', label: 'Completa (9+1)' },
];

export const PathView: React.FC<PathViewProps> = ({
  course,
  generatingUnit,
  regeneratingUnitId,
  startingLessonId,
  onStartLesson,
  onGenerateNextUnit,
  onRegenerateUnit,
  onDeleteCourse,
}) => {
  const [showCustomRange, setShowCustomRange] = useState(false);
  const [density, setDensity] = useState<string>('auto');
  const [startPage, setStartPage] = useState(
    Math.min(course.totalPages, (course.lastGeneratedPage || 0) + 1),
  );
  const [endPage, setEndPage] = useState(
    Math.min(course.totalPages, (course.lastGeneratedPage || 0) + 16),
  );
  const [focusHint, setFocusHint] = useState('');

  let firstPendingId: string | null = null;
  for (const unit of course.units) {
    for (const lesson of unit.lessons) {
      if (!lesson.completed && firstPendingId === null) {
        firstPendingId = lesson.id;
      }
    }
  }

  const allCompleted = course.units.reduce(
    (sum, u) => sum + u.lessons.filter((l) => l.completed).length,
    0,
  );
  const allTotal = course.units.reduce((sum, u) => sum + u.lessons.length, 0);
  const canGenerateMore = (course.lastGeneratedPage || 0) < course.totalPages;

  return (
    <div>
      {/* Course Header */}
      <div className="glass-card card-pad" style={{ marginBottom: 22 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 11,
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: 'var(--gold-light)',
                marginBottom: 6,
              }}
            >
              <BookOpen size={13} /> {course.fileName} · {course.totalPages} págs.
            </div>
            <h2
              style={{
                margin: 0,
                fontFamily: 'var(--font-serif)',
                fontSize: 28,
                lineHeight: 1.15,
              }}
            >
              {course.title}
            </h2>
            <p style={{ margin: '6px 0 0', color: 'var(--text-muted)', fontSize: 13 }}>
              Progresso atual: <strong>{allCompleted}</strong> de <strong>{allTotal}</strong> passos
              concluídos · Mapeado até a pág. <strong>{course.lastGeneratedPage}</strong> de{' '}
              {course.totalPages}
              {course.modelUsed ? ` · IA: ${course.modelUsed}` : ''}
            </p>
          </div>

          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              if (window.confirm(`Remover a trilha "${course.title}"?`)) {
                onDeleteCourse(course.id);
              }
            }}
            title="Remover trilha"
          >
            <Trash2 size={14} /> Excluir
          </button>
        </div>

        <div className="progress-track" style={{ marginTop: 14 }}>
          <div
            className="progress-fill gold"
            style={{ width: `${allTotal > 0 ? Math.round((allCompleted / allTotal) * 100) : 0}%` }}
          />
        </div>
      </div>

      {/* Units & Winding Curved Duolingo PATH */}
      {course.units.map((unit) => {
        const doneCount = unit.lessons.filter((l) => l.completed).length;
        const detourCount = unit.lessons.filter((l) => l.isDetour || l.type === 'reinforcement').length;
        // Find index of the FIRST incomplete detour lesson in this unit (blocks everything after it!)
        const firstOpenDetourIdx = unit.lessons.findIndex(
          (l) => (l.isDetour || l.type === 'reinforcement') && !l.completed,
        );

        const coords = unit.lessons.map((lesson, idx) => {
          const isDetour = Boolean(lesson.isDetour || lesson.type === 'reinforcement');
          let dx = OFFSETS[idx % OFFSETS.length];
          if (isDetour) {
            const prevDx = idx > 0 ? OFFSETS[(idx - 1) % OFFSETS.length] : 0;
            dx = prevDx >= 0 ? DETOUR_OFFSET_LEFT : DETOUR_OFFSET_RIGHT;
          }
          const x = CENTER_X + dx;
          const y = 78 + idx * ROW_STEP;
          return { x, y, dx, isDetour };
        });

        const totalHeight = Math.max(220, unit.lessons.length * ROW_STEP + 30);

        return (
          <motion.section
            key={unit.id}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            style={{ marginBottom: 34 }}
          >
            <div
              className="unit-banner"
              style={{
                background: `linear-gradient(135deg, ${unit.color} 0%, #0f172a 125%)`,
              }}
            >
              <div style={{ position: 'relative', zIndex: 1 }}>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    letterSpacing: '0.1em',
                    textTransform: 'uppercase',
                    opacity: 0.88,
                  }}
                >
                  Unidade {unit.number} · Págs. {unit.pageStart}–{unit.pageEnd}
                  {detourCount > 0 ? ` · ${detourCount} reforço(s)` : ''}
                </span>
                <h2>{unit.title}</h2>
                <p>{unit.subtitle}</p>
              </div>

              <div
                style={{
                  position: 'relative',
                  zIndex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-end',
                  gap: 8,
                }}
              >
                <div
                  style={{
                    padding: '8px 14px',
                    borderRadius: 14,
                    background: 'rgba(0,0,0,0.28)',
                    fontSize: 13,
                    fontWeight: 800,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {doneCount}/{unit.lessons.length} ✓
                </div>
                <button
                  className="btn btn-sm"
                  style={{
                    background: 'rgba(255,255,255,0.18)',
                    color: '#fff',
                    borderColor: 'rgba(255,255,255,0.32)',
                  }}
                  disabled={generatingUnit || regeneratingUnitId === unit.id}
                  onClick={() => onRegenerateUnit(unit.id, density)}
                  title="Regerar esta unidade com a densidade escolhida abaixo, tabelas, diagramas visuais e dissertativas"
                >
                  {regeneratingUnitId === unit.id ? (
                    <>
                      <Loader2 size={13} className="spin" /> Atualizando...
                    </>
                  ) : (
                    <>
                      <RefreshCw size={13} /> Aprofundar / Recriar
                    </>
                  )}
                </button>
              </div>
            </div>

            {firstOpenDetourIdx !== -1 && (
              <div
                style={{
                  maxWidth: 540,
                  margin: '0 auto 14px',
                  padding: '10px 14px',
                  borderRadius: 14,
                  background: 'rgba(249, 115, 22, 0.14)',
                  border: '1px solid rgba(249, 115, 22, 0.48)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  fontSize: 13,
                  color: '#fdba74',
                }}
              >
                <ShieldAlert size={18} style={{ flexShrink: 0 }} />
                <span>
                  <strong>Rota desviada para Reforço!</strong> Conclua a curva de reforço destacada
                  abaixo para desbloquear o próximo passo da trilha.
                </span>
              </div>
            )}

            {/* Winding Path Stage with Curved SVG Connectors */}
            <div className="path-stage" style={{ height: totalHeight }}>
              <svg
                className="path-svg-layer"
                viewBox={`0 0 ${STAGE_W} ${totalHeight}`}
                preserveAspectRatio="xMidYMin meet"
              >
                {unit.lessons.map((lesson, idx) => {
                  if (idx === unit.lessons.length - 1) return null;
                  const a = coords[idx];
                  const b = coords[idx + 1];
                  const nextIsDetour = b.isDetour;
                  const involvesDetour = a.isDetour || nextIsDetour;
                  const midY = (a.y + b.y) / 2;
                  // Dramatic curve when detouring off or returning to main path
                  const c1x = a.isDetour ? a.x : a.x + (b.x - a.x) * 0.25;
                  const c2x = nextIsDetour ? b.x : b.x - (b.x - a.x) * 0.25;
                  const d = `M ${a.x} ${a.y} C ${c1x} ${midY}, ${c2x} ${midY}, ${b.x} ${b.y}`;
                  const segDone = lesson.completed;
                  const color = involvesDetour
                    ? '#f97316'
                    : segDone
                      ? '#10b981'
                      : 'rgba(148, 163, 184, 0.35)';

                  return (
                    <path
                      key={`seg-${lesson.id}`}
                      d={d}
                      fill="none"
                      stroke={color}
                      strokeWidth={involvesDetour ? 5 : 6}
                      strokeLinecap="round"
                      strokeDasharray={involvesDetour ? '10 9' : segDone ? undefined : '6 10'}
                      opacity={involvesDetour ? 0.92 : segDone ? 0.85 : 0.65}
                    />
                  );
                })}
              </svg>

              {unit.lessons.map((lesson, idx) => {
                const { x, y, isDetour } = coords[idx];
                const unitFirstPendingIdx = unit.lessons.findIndex((l) => !l.completed);
                const isFirstPending = lesson.id === firstPendingId;
                const isBoss = lesson.type === 'boss';
                const hasSkippedPrev = isBoss && unit.lessons.slice(0, idx).some((p) => !p.completed);

                // STRICT RULE:
                // 1) If ANY incomplete reinforcement detour exists, ALL steps (including Boss!) are locked except the active reinforcement.
                // 2) Otherwise, strictly ONE step at a time (plus completed steps for review).
                // 3) EXCEPT the final Boss Challenge, which is accessible ahead of time — BUT becomes 100% dissertative!
                const blockedByDetour =
                  firstOpenDetourIdx !== -1 && idx !== firstOpenDetourIdx && !lesson.completed;
                const isUnlocked =
                  firstOpenDetourIdx !== -1
                    ? lesson.completed || idx === firstOpenDetourIdx
                    : lesson.completed || idx === unitFirstPendingIdx || isBoss;

                const isStarting = startingLessonId === lesson.id;

                const bg = lesson.completed
                  ? 'linear-gradient(145deg, #10b981, #047857)'
                  : isDetour
                    ? 'linear-gradient(145deg, #f97316, #c2410c)'
                    : isBoss
                      ? hasSkippedPrev
                        ? 'linear-gradient(145deg, #9333ea, #b45309)'
                        : 'linear-gradient(145deg, #f59e0b, #b45309)'
                      : idx === unitFirstPendingIdx
                        ? `linear-gradient(145deg, #f59e0b, ${unit.color})`
                        : `linear-gradient(145deg, ${unit.color}, #312e81)`;

                return (
                  <motion.div
                    key={lesson.id}
                    className="path-node-row"
                    style={{
                      position: 'absolute',
                      left: `${(x / STAGE_W) * 100}%`,
                      top: y,
                      transform: 'translate(-50%, -44px)',
                      width: 218,
                    }}
                    initial={{ opacity: 0, scale: 0.88 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: Math.min(idx * 0.06, 0.45) }}
                  >
                    {isDetour && !lesson.completed && (
                      <div className="detour-pill">
                        <AlertTriangle size={11} /> Reforço Obrigatório
                      </div>
                    )}
                    {isBoss && hasSkippedPrev && isUnlocked && !lesson.completed && (
                      <div
                        className="detour-pill"
                        style={{
                          background: 'rgba(147, 51, 234, 0.28)',
                          borderColor: 'rgba(192, 132, 252, 0.65)',
                          color: '#e9d5ff',
                        }}
                      >
                        100% Dissertativo se pular
                      </div>
                    )}
                    {isFirstPending && !isDetour && firstOpenDetourIdx === -1 && (
                      <div className="node-start-pill">COMEÇAR</div>
                    )}
                    <button
                      className={`path-node-btn ${isBoss ? 'boss' : ''} ${isDetour ? 'detour' : ''} ${
                        !isUnlocked ? 'locked' : ''
                      } ${isFirstPending || (isDetour && idx === firstOpenDetourIdx) ? 'current' : ''}`}
                      style={{ background: isUnlocked ? bg : undefined }}
                      disabled={!isUnlocked || isStarting}
                      onClick={() => onStartLesson(lesson)}
                      title={
                        blockedByDetour
                          ? 'Conclua o reforço obrigatório do Professor para liberar este passo.'
                          : !isUnlocked
                            ? 'Conclua o passo anterior primeiro.'
                            : isBoss && hasSkippedPrev
                              ? 'Desafio liberado antecipadamente — como você pulou etapas, será 100% dissertativo!'
                              : lesson.description
                      }
                    >
                      {isStarting ? (
                        <Loader2 size={28} className="spin" color="#fff" />
                      ) : !isUnlocked ? (
                        <Lock size={28} />
                      ) : lesson.completed ? (
                        isBoss ? (
                          <Crown size={36} color="#fef3c7" />
                        ) : (
                          <Check size={34} color="#ffffff" strokeWidth={3} />
                        )
                      ) : isDetour ? (
                        <ShieldAlert size={30} color="#fff" />
                      ) : isBoss ? (
                        <Crown size={36} color="#fff" />
                      ) : lesson.type === 'review' ? (
                        <Swords size={30} color="#fff" />
                      ) : (
                        <Sparkles size={30} color="#fff" />
                      )}
                    </button>

                    <div className="node-caption">
                      <strong>{lesson.title}</strong>
                      <small>
                        {blockedByDetour
                          ? 'Bloqueado pelo reforço'
                          : !isUnlocked
                            ? 'Conclua o passo anterior'
                            : isBoss && hasSkippedPrev
                              ? 'Desafio 100% Dissertativo'
                              : `${lesson.pageRef} · +${lesson.xpReward} XP · ${lesson.questions.length} q.`}
                      </small>
                      {lesson.completed && (
                        <div className="node-stars">
                          {[1, 2, 3].map((s) => (
                            <Star
                              key={s}
                              size={14}
                              fill={s <= lesson.stars ? '#fbbf24' : 'transparent'}
                              color={s <= lesson.stars ? '#fbbf24' : '#475569'}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.section>
        );
      })}

      {/* Generate Next Unit from PDF */}
      <div className="glass-card card-pad" style={{ textAlign: 'center' }}>
        <h3 style={{ margin: '0 0 6px', fontFamily: 'var(--font-serif)', fontSize: 21 }}>
          Continuar explorando o PDF
        </h3>
        <p style={{ margin: '0 0 14px', color: 'var(--text-muted)', fontSize: 13 }}>
          {canGenerateMore
            ? `Escolha a profundidade da Unidade ${course.units.length + 1} (no modo Auto, muitos temas geram 9 passos + 1 Desafio Final!).`
            : 'Você já chegou ao fim do PDF! Escolha qualquer intervalo de páginas para aprofundar.'}
        </p>

        <div className="density-pills" role="group" aria-label="Tamanho da trilha">
          {DENSITY_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`density-pill ${density === opt.id ? 'active' : ''}`}
              onClick={() => setDensity(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            className="btn btn-primary"
            disabled={generatingUnit}
            onClick={() => onGenerateNextUnit({ density })}
          >
            {generatingUnit ? (
              <>
                <Loader2 size={16} className="spin" /> Professor gerando Unidade{' '}
                {course.units.length + 1}...
              </>
            ) : (
              <>
                <Plus size={16} /> Gerar Unidade {course.units.length + 1}
              </>
            )}
          </button>

          <button
            className="btn btn-ghost"
            disabled={generatingUnit}
            onClick={() => setShowCustomRange((v) => !v)}
          >
            Escolher páginas / capítulo
          </button>
        </div>

        {showCustomRange && (
          <div
            style={{
              marginTop: 18,
              paddingTop: 16,
              borderTop: '1px solid var(--border)',
              display: 'grid',
              gap: 12,
              textAlign: 'left',
              maxWidth: 460,
              marginLeft: 'auto',
              marginRight: 'auto',
            }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Página inicial
                <input
                  type="number"
                  className="input-field"
                  min={1}
                  max={course.totalPages}
                  value={startPage}
                  onChange={(e) => setStartPage(Number(e.target.value))}
                  style={{ marginTop: 4 }}
                />
              </label>
              <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Página final
                <input
                  type="number"
                  className="input-field"
                  min={startPage}
                  max={course.totalPages}
                  value={endPage}
                  onChange={(e) => setEndPage(Number(e.target.value))}
                  style={{ marginTop: 4 }}
                />
              </label>
            </div>
            <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Dica de foco / tema do capítulo (opcional)
              <input
                type="text"
                className="input-field"
                placeholder="Ex: Capítulo 3 - Termodinâmica"
                value={focusHint}
                onChange={(e) => setFocusHint(e.target.value)}
                style={{ marginTop: 4 }}
              />
            </label>
            <button
              className="btn btn-indigo btn-full"
              disabled={generatingUnit}
              onClick={() => onGenerateNextUnit({ startPage, endPage, focusHint, density })}
            >
              Gerar Unidade (Págs. {startPage}–{endPage})
            </button>
          </div>
        )}

        {course.outline && course.outline.length > 0 && (
          <div style={{ marginTop: 18, textAlign: 'left' }}>
            <div className="section-label">Sumário detectado no PDF (clique para usar)</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 130, overflowY: 'auto' }}>
              {course.outline.slice(0, 20).map((item, i) => (
                <button
                  key={i}
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    if (item.page) {
                      setStartPage(item.page);
                      setEndPage(Math.min(course.totalPages, item.page + 14));
                    }
                    setFocusHint(item.title);
                    setShowCustomRange(true);
                  }}
                >
                  {item.title.slice(0, 34)}
                  {item.page ? ` · p.${item.page}` : ''}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
