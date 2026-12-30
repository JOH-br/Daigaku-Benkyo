import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Flame,
  Heart,
  Lightbulb,
  RotateCcw,
  Star,
  Timer,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import { sound } from '../sound';
import { Professor3D } from './Professor3D';
import type {
  AnswerResponse,
  AppState,
  Badge,
  Course,
  Difficulty,
  Lesson,
  ProfessorExpression,
} from '../types';

interface LessonPlayerProps {
  courseId: string;
  lesson: Lesson;
  appState: AppState;
  onExit: () => void;
  onStateUpdate: (state: AppState, newBadges?: Badge[]) => void;
  onCourseUpdate: (course: Course) => void;
}

const DIFF_META: Record<Difficulty, { label: string; timeLabel: string; className: string }> = {
  basica: { label: 'Básica', timeLabel: '30s', className: 'diff-basica' },
  mediana: { label: 'Mediana', timeLabel: '60s', className: 'diff-mediana' },
  dificil: { label: 'Difícil', timeLabel: '1m30', className: 'diff-dificil' },
};

function formatClock(sec: number) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}:${String(r).padStart(2, '0')}` : `${r}s`;
}

export const LessonPlayer: React.FC<LessonPlayerProps> = ({
  courseId,
  lesson,
  appState,
  onExit,
  onStateUpdate,
  onCourseUpdate,
}) => {
  const teachings = lesson.teachings || [];
  const questions = lesson.questions || [];
  const totalSteps = teachings.length + questions.length;

  const [stepIndex, setStepIndex] = useState(0);
  const [phase, setPhase] = useState<'teach' | 'quiz' | 'summary'>(
    teachings.length > 0 ? 'teach' : 'quiz',
  );
  const [questionIndex, setQuestionIndex] = useState(0);

  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<AnswerResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [expression, setExpression] = useState<ProfessorExpression>('idle');
  const [profMessage, setProfMessage] = useState<string>(
    'Leia o resumo com calma antes do cronômetro disparar! Vamos nessa.',
  );

  const [combo, setCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [earnedXpTotal, setEarnedXpTotal] = useState(0);
  const [summaryData, setSummaryData] = useState<{
    bonusXp: number;
    stars: number;
    scorePct: number;
    allUnitDone: boolean;
  } | null>(null);

  const currentQuestion = phase === 'quiz' ? questions[questionIndex] : null;
  const maxTime = currentQuestion?.timerSeconds ?? 30;
  const [timeLeft, setTimeLeft] = useState(maxTime);
  const startedAtRef = useRef<number>(Date.now());
  const handledTimeoutRef = useRef(false);

  const soundOn = appState.profile.soundEnabled;

  // Reset question timer on each new question
  useEffect(() => {
    if (phase !== 'quiz' || !currentQuestion) return;
    setTimeLeft(currentQuestion.timerSeconds);
    startedAtRef.current = Date.now();
    handledTimeoutRef.current = false;
    setSelectedIdx(null);
    setFeedback(null);
    setExpression(currentQuestion.difficulty === 'dificil' ? 'thinking' : 'idle');
    setProfMessage(
      currentQuestion.difficulty === 'dificil'
        ? 'Atenção: essa é nível difícil! Você tem 1m30. Mostra serviço!'
        : currentQuestion.difficulty === 'mediana'
          ? 'Questão mediana — 60 segundos. Leia cada alternativa!'
          : 'Questão básica — 30 segundos. Cuidado com erro bobo, hein!',
    );
  }, [phase, questionIndex, currentQuestion]);

  // Countdown tick
  useEffect(() => {
    if (phase !== 'quiz' || feedback || !currentQuestion) return;
    const interval = window.setInterval(() => {
      setTimeLeft((prev) => {
        const next = Math.max(0, prev - 0.1);
        if (Math.ceil(next) !== Math.ceil(prev) && next > 0 && next <= 5) {
          sound.tick(soundOn);
        }
        if (next === 0 && !handledTimeoutRef.current) {
          handledTimeoutRef.current = true;
          handleSubmit(null, true);
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, feedback, currentQuestion?.id, soundOn]);

  // Keyboard shortcuts (1-4 to pick option, Enter to continue)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phase !== 'quiz' || !currentQuestion) return;
      if (!feedback && ['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx < currentQuestion.options.length) {
          handleSubmit(idx, false);
        }
      } else if (feedback && e.key === 'Enter') {
        handleNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  async function handleSubmit(optionIndex: number | null, timedOut: boolean) {
    if (!currentQuestion || submitting || feedback) return;
    setSubmitting(true);
    setSelectedIdx(optionIndex);
    const timeSpent = Math.min(
      currentQuestion.timerSeconds,
      Math.max(0.5, (Date.now() - startedAtRef.current) / 1000),
    );

    try {
      const resp = await api.submitAnswer(courseId, lesson.id, {
        questionId: currentQuestion.id,
        selectedIndex: optionIndex,
        timedOut,
        timeSpent,
        currentCombo: combo,
      });

      setFeedback(resp);
      setCombo(resp.newCombo);
      setEarnedXpTotal((x) => x + resp.xpEarned);
      if (resp.correct) setCorrectCount((c) => c + 1);
      setExpression(resp.expression);
      setProfMessage(resp.professorMessage);
      onStateUpdate(resp.state, resp.newlyUnlockedBadges);

      if (resp.expression === 'correct_hard') sound.correctHard(soundOn);
      else if (resp.correct) sound.correct(soundOn);
      else if (resp.expression === 'wrong_silly') sound.silly(soundOn);
      else if (timedOut) sound.timeout(soundOn);
      else sound.wrong(soundOn);
    } catch (err) {
      setProfMessage((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleNext() {
    sound.click(soundOn);
    if (phase === 'teach') {
      if (stepIndex + 1 < teachings.length) {
        setStepIndex(stepIndex + 1);
      } else {
        setPhase('quiz');
        setStepIndex(teachings.length);
        setQuestionIndex(0);
      }
      return;
    }

    if (phase === 'quiz') {
      // Check out of hearts in 'lives' mode
      if (appState.profile.studyMode === 'lives' && appState.profile.hearts <= 0) {
        setProfMessage('Suas vidas acabaram! Recarregue ou ative o modo Estudo Livre para continuar.');
        return;
      }

      if (questionIndex + 1 < questions.length) {
        setQuestionIndex(questionIndex + 1);
        setStepIndex(teachings.length + questionIndex + 1);
      } else {
        // Complete lesson!
        try {
          const done = await api.completeLesson(courseId, lesson.id, {
            correctCount,
            totalCount: questions.length,
          });
          setSummaryData({
            bonusXp: done.bonusXp,
            stars: done.stars,
            scorePct: done.scorePct,
            allUnitDone: done.allUnitDone,
          });
          setEarnedXpTotal((x) => x + done.bonusXp);
          setPhase('summary');
          setExpression('celebrating');
          setProfMessage(
            done.stars === 3
              ? 'Gabaritou 100%! Você honrou o Daigaku no Benkyō!'
              : done.allUnitDone
                ? 'Unidade INTEIRA concluída! Você é fera demais!'
                : 'Lição finalizada com sucesso! Bora pra próxima?',
          );
          sound.celebrate(soundOn);
          onCourseUpdate(done.course);
          onStateUpdate(done.state, done.newlyUnlockedBadges);
        } catch (err) {
          setProfMessage((err as Error).message);
        }
      }
    }
  }

  const progressPct =
    phase === 'summary'
      ? 100
      : Math.round(((stepIndex + (feedback ? 1 : 0)) / Math.max(1, totalSteps)) * 100);

  const timerRatio = Math.max(0, Math.min(1, timeLeft / maxTime));
  const timerColor =
    timeLeft <= 6 ? '#fb7185' : timeLeft <= maxTime * 0.4 ? '#f59e0b' : '#10b981';
  const ringRadius = 24;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const outOfHearts =
    appState.profile.studyMode === 'lives' && appState.profile.hearts <= 0 && feedback && !feedback.correct;

  return (
    <div className="lesson-shell">
      {/* Header Progress */}
      <div className="glass-card lesson-header">
        <button className="icon-btn" onClick={onExit} title="Voltar para a trilha">
          <X size={18} />
        </button>

        <div style={{ flex: 1 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 12,
              marginBottom: 6,
              color: 'var(--text-muted)',
              fontWeight: 700,
            }}
          >
            <span>
              {lesson.title} · {lesson.pageRef}
            </span>
            <span className="mono">{progressPct}%</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill gold" style={{ width: `${progressPct}%` }} />
          </div>
        </div>

        {combo >= 2 && (
          <div className="hud-pill" style={{ borderColor: 'rgba(249,115,22,0.5)', color: '#fdba74' }}>
            <Flame size={15} /> {combo}x
          </div>
        )}

        <div className="hud-pill">
          {appState.profile.studyMode === 'lives' ? (
            <>
              <Heart size={15} color="#fb7185" fill="#fb7185" />
              <span className="mono">{appState.profile.hearts}</span>
            </>
          ) : (
            <span style={{ color: 'var(--sky)', fontSize: 12 }}>Estudo Livre ∞</span>
          )}
        </div>
      </div>

      {/* Main Content + 3D Professor */}
      <div className="lesson-grid">
        <AnimatePresence mode="wait">
          {phase === 'teach' && teachings[stepIndex] && (
            <motion.div
              key={`teach-${stepIndex}`}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="glass-card card-pad"
              style={{ padding: 28 }}
            >
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 12px',
                  borderRadius: 999,
                  background: 'rgba(99, 102, 241, 0.18)',
                  color: '#a5b4fc',
                  fontSize: 11,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  marginBottom: 14,
                }}
              >
                <BookOpen size={13} /> Ensinamento {stepIndex + 1}/{teachings.length}
              </div>

              <h2
                style={{
                  margin: '0 0 14px',
                  fontFamily: 'var(--font-serif)',
                  fontSize: 28,
                  lineHeight: 1.2,
                }}
              >
                {teachings[stepIndex].title}
              </h2>

              <p
                style={{
                  fontSize: 16,
                  lineHeight: 1.72,
                  color: 'var(--text)',
                  whiteSpace: 'pre-line',
                }}
              >
                {teachings[stepIndex].content}
              </p>

              {teachings[stepIndex].keyTakeaway && (
                <div
                  style={{
                    marginTop: 20,
                    padding: '14px 16px',
                    borderRadius: 14,
                    background: 'rgba(245, 158, 11, 0.12)',
                    border: '1px solid rgba(245, 158, 11, 0.35)',
                    display: 'flex',
                    gap: 12,
                    alignItems: 'flex-start',
                  }}
                >
                  <Lightbulb size={20} color="#fbbf24" style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        letterSpacing: '0.07em',
                        textTransform: 'uppercase',
                        color: '#fbbf24',
                        marginBottom: 3,
                      }}
                    >
                      Dica de ouro
                    </div>
                    <div style={{ fontSize: 14, lineHeight: 1.5 }}>
                      {teachings[stepIndex].keyTakeaway}
                    </div>
                  </div>
                </div>
              )}

              <div style={{ marginTop: 26, display: 'flex', justifyContent: 'flex-end' }}>
                <button className="btn btn-primary" onClick={handleNext}>
                  {stepIndex + 1 < teachings.length ? 'Próximo conceito' : 'Ir para as questões!'}{' '}
                  <ArrowRight size={16} />
                </button>
              </div>
            </motion.div>
          )}

          {phase === 'quiz' && currentQuestion && (
            <motion.div
              key={`q-${currentQuestion.id}`}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="glass-card card-pad"
              style={{ padding: 26 }}
            >
              {/* Top row: difficulty + timer */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  marginBottom: 18,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className={`diff-badge ${DIFF_META[currentQuestion.difficulty].className}`}>
                    <Timer size={12} /> {DIFF_META[currentQuestion.difficulty].label} ·{' '}
                    {DIFF_META[currentQuestion.difficulty].timeLabel}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
                    Questão {questionIndex + 1}/{questions.length} · {currentQuestion.pageRef}
                  </span>
                </div>

                {/* Circular Countdown Timer */}
                <div className={`timer-ring-wrap ${!feedback && timeLeft <= 6 ? 'urgent' : ''}`}>
                  <svg width="60" height="60" viewBox="0 0 60 60">
                    <circle
                      cx="30"
                      cy="30"
                      r={ringRadius}
                      fill="none"
                      stroke="rgba(148,163,184,0.18)"
                      strokeWidth="5"
                    />
                    <circle
                      cx="30"
                      cy="30"
                      r={ringRadius}
                      fill="none"
                      stroke={feedback ? 'rgba(148,163,184,0.35)' : timerColor}
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringCircumference * (1 - timerRatio)}
                      transform="rotate(-90 30 30)"
                      style={{ transition: 'stroke-dashoffset 0.1s linear, stroke 0.3s ease' }}
                    />
                    <text
                      x="30"
                      y="35"
                      textAnchor="middle"
                      fill={feedback ? '#94a3b8' : timerColor}
                      fontSize="13"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {formatClock(timeLeft)}
                    </text>
                  </svg>
                </div>
              </div>

              <h3 style={{ margin: 0, fontSize: 20, lineHeight: 1.45, fontWeight: 700 }}>
                {currentQuestion.prompt}
              </h3>

              <div className="option-list">
                {currentQuestion.options.map((opt, idx) => {
                  const isCorrectOpt = feedback && idx === feedback.correctIndex;
                  const isWrongPicked =
                    feedback && selectedIdx === idx && idx !== feedback.correctIndex;
                  const cls = isCorrectOpt
                    ? 'correct'
                    : isWrongPicked
                      ? 'wrong'
                      : selectedIdx === idx
                        ? 'selected'
                        : '';
                  return (
                    <button
                      key={idx}
                      className={`option-btn ${cls}`}
                      disabled={Boolean(feedback) || submitting}
                      onClick={() => handleSubmit(idx, false)}
                    >
                      <span className="option-key">{idx + 1}</span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>

              {/* Feedback Drawer */}
              {feedback && (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  style={{
                    marginTop: 20,
                    padding: 16,
                    borderRadius: 16,
                    background: feedback.correct
                      ? 'rgba(16, 185, 129, 0.14)'
                      : feedback.isSilly
                        ? 'rgba(249, 115, 22, 0.16)'
                        : 'rgba(251, 113, 133, 0.14)',
                    border: `1px solid ${
                      feedback.correct
                        ? 'rgba(16,185,129,0.45)'
                        : feedback.isSilly
                          ? 'rgba(249,115,22,0.5)'
                          : 'rgba(251,113,133,0.45)'
                    }`,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap',
                      marginBottom: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
                      {feedback.correct ? (
                        <CheckCircle2 color="#10b981" size={20} />
                      ) : feedback.expression === 'timeout' ? (
                        <Clock color="#fb7185" size={20} />
                      ) : (
                        <XCircle color={feedback.isSilly ? '#f97316' : '#fb7185'} size={20} />
                      )}
                      <span>
                        {feedback.correct
                          ? feedback.isHard
                            ? 'Gabaritou uma DIFÍCIL!'
                            : feedback.isFast
                              ? 'Acerto relâmpago!'
                              : 'Resposta correta!'
                          : feedback.isSilly
                            ? 'Ops... Erro bobo!'
                            : feedback.expression === 'timeout'
                              ? 'Tempo esgotado!'
                              : 'Resposta incorreta'}
                      </span>
                    </div>

                    {feedback.xpEarned > 0 && (
                      <span className="mono" style={{ color: '#fcd34d', fontWeight: 800, fontSize: 13 }}>
                        +{feedback.xpEarned} XP
                      </span>
                    )}
                  </div>

                  <p style={{ margin: '0 0 14px', fontSize: 14, lineHeight: 1.55 }}>
                    {feedback.explanation}
                  </p>

                  {outOfHearts ? (
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <button
                        className="btn btn-primary"
                        onClick={async () => {
                          const r = await api.refillHearts();
                          onStateUpdate(r.state);
                          handleNext();
                        }}
                      >
                        <RotateCcw size={15} /> Recarregar 5 vidas
                      </button>
                      <button
                        className="btn btn-indigo"
                        onClick={async () => {
                          const r = await api.updateProfile({ studyMode: 'free' });
                          onStateUpdate(r.state);
                          handleNext();
                        }}
                      >
                        Ativar Estudo Livre ∞
                      </button>
                    </div>
                  ) : (
                    <button
                      className={`btn ${feedback.correct ? 'btn-emerald' : 'btn-primary'}`}
                      onClick={handleNext}
                    >
                      {questionIndex + 1 < questions.length ? 'Próxima questão' : 'Concluir lição'}{' '}
                      <ArrowRight size={16} />
                    </button>
                  )}
                </motion.div>
              )}
            </motion.div>
          )}

          {phase === 'summary' && summaryData && (
            <motion.div
              key="summary"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              className="glass-card card-pad"
              style={{ padding: 34, textAlign: 'center' }}
            >
              <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginBottom: 14 }}>
                {[1, 2, 3].map((s) => (
                  <motion.div
                    key={s}
                    initial={{ scale: 0, rotate: -30 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ delay: s * 0.14, type: 'spring' }}
                  >
                    <Star
                      size={46}
                      fill={s <= summaryData.stars ? '#fbbf24' : 'transparent'}
                      color={s <= summaryData.stars ? '#fbbf24' : '#475569'}
                    />
                  </motion.div>
                ))}
              </div>

              <h2 style={{ margin: '0 0 8px', fontFamily: 'var(--font-serif)', fontSize: 32 }}>
                {summaryData.allUnitDone ? 'Unidade Dominada!' : 'Lição Concluída!'}
              </h2>
              <p style={{ margin: '0 0 24px', color: 'var(--text-muted)', fontSize: 15 }}>
                Você acertou <strong>{correctCount}</strong> de <strong>{questions.length}</strong> questões ({summaryData.scorePct}%)
              </p>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 12,
                  maxWidth: 420,
                  margin: '0 auto 28px',
                }}
              >
                <div className="glass-card" style={{ padding: 14 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700 }}>XP GANHO</div>
                  <div className="mono" style={{ fontSize: 22, fontWeight: 800, color: '#fcd34d' }}>
                    +{earnedXpTotal}
                  </div>
                </div>
                <div className="glass-card" style={{ padding: 14 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700 }}>PRECISÃO</div>
                  <div className="mono" style={{ fontSize: 22, fontWeight: 800, color: '#10b981' }}>
                    {summaryData.scorePct}%
                  </div>
                </div>
                <div className="glass-card" style={{ padding: 14 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700 }}>BÔNUS</div>
                  <div className="mono" style={{ fontSize: 22, fontWeight: 800, color: '#38bdf8' }}>
                    +{summaryData.bonusXp}
                  </div>
                </div>
              </div>

              <button className="btn btn-primary" onClick={onExit}>
                Voltar para o PATH <ArrowRight size={16} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Right Side: Live 3D Professor */}
        <div className="glass-card card-pad" style={{ position: 'sticky', top: 84 }}>
          <div className="section-label">
            <span>Professor 3D</span>
            <span style={{ color: 'var(--gold-light)' }}>Ao vivo</span>
          </div>
          <Professor3D expression={expression} message={profMessage} height={275} />
          <div
            style={{
              marginTop: 12,
              paddingTop: 12,
              borderTop: '1px solid var(--border)',
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 12,
              color: 'var(--text-muted)',
            }}
          >
            <span>XP nesta aula</span>
            <strong className="mono" style={{ color: '#fcd34d' }}>
              +{earnedXpTotal} XP
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
};
