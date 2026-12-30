import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  FlaskConical,
  Flame,
  Heart,
  Lightbulb,
  Loader2,
  PenLine,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Star,
  Timer,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import { sound } from '../sound';
import { speech } from '../speech';
import { Professor3D } from './Professor3D';
import { VisualExampleCard } from './VisualExampleCard';
import type {
  AnswerResponse,
  AppState,
  Badge,
  Course,
  Difficulty,
  Lesson,
  ProfessorExpression,
  Question,
} from '../types';

interface LessonPlayerProps {
  courseId: string;
  unitId: string;
  lesson: Lesson;
  appState: AppState;
  onExit: () => void;
  onStateUpdate: (state: AppState, newBadges?: Badge[]) => void;
  onCourseUpdate: (course: Course) => void;
  onLessonUpdate: (lesson: Lesson) => void;
}

interface ShuffledQuestion extends Question {
  // Maps displayed index -> original backend option index
  optionMap: number[];
  displayOptions: string[];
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

function buildShuffledQuestions(raw: Question[]): ShuffledQuestion[] {
  // 1. Shuffle question order (keep dissertative near the end for better pedagogical flow)
  const mcqs = raw.filter((q) => q.questionType !== 'dissertativa');
  const essays = raw.filter((q) => q.questionType === 'dissertativa');

  const fisherYates = <T,>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const ordered = [...fisherYates(mcqs), ...fisherYates(essays)];

  // 2. Shuffle options INSIDE each MCQ, keeping index mapping back to backend
  return ordered.map((q) => {
    if (q.questionType === 'dissertativa' || !q.options?.length) {
      return { ...q, optionMap: [], displayOptions: [] };
    }
    const indices = q.options.map((_, idx) => idx);
    const shuffledIdx = fisherYates(indices);
    return {
      ...q,
      optionMap: shuffledIdx,
      displayOptions: shuffledIdx.map((orig) => q.options[orig]),
    };
  });
}

export const LessonPlayer: React.FC<LessonPlayerProps> = ({
  courseId,
  unitId,
  lesson,
  appState,
  onExit,
  onStateUpdate,
  onCourseUpdate,
  onLessonUpdate,
}) => {
  const teachings = lesson.teachings || [];
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const questions = useMemo(
    () => buildShuffledQuestions(lesson.questions || []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lesson.id, lesson.questions, shuffleSeed],
  );
  const totalSteps = teachings.length + questions.length;

  const [stepIndex, setStepIndex] = useState(0);
  const [phase, setPhase] = useState<'teach' | 'quiz' | 'summary'>(
    teachings.length > 0 ? 'teach' : 'quiz',
  );
  const [questionIndex, setQuestionIndex] = useState(0);

  const [selectedDisplayIdx, setSelectedDisplayIdx] = useState<number | null>(null);
  const [essayText, setEssayText] = useState('');
  const [feedback, setFeedback] = useState<AnswerResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [refreshingQuestions, setRefreshingQuestions] = useState(false);
  const [hadLowDissertative, setHadLowDissertative] = useState(false);
  const isBusy = submitting || finishing || refreshingQuestions;

  const [expression, setExpression] = useState<ProfessorExpression>('idle');
  const [profMessage, setProfMessage] = useState<string>(
    lesson.forcedFullDissertative
      ? 'Você pulou etapas para vir direto ao Desafio! Agora todas as questões são 100% dissertativas.'
      : 'Leia ou clique em "Ouvir" para eu explicar a lição e as dicas antes do cronômetro!',
  );

  // Track neural TTS speaking + loading state for Professor 3D lip-sync
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isAudioLoading, setIsAudioLoading] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const [combo, setCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [earnedXpTotal, setEarnedXpTotal] = useState(0);
  const [summaryData, setSummaryData] = useState<{
    bonusXp: number;
    stars: number;
    scorePct: number;
    allUnitDone: boolean;
    autoReinforcementsCreated?: number;
    autoReinforcementTitles?: string[];
  } | null>(null);

  const currentQuestion = phase === 'quiz' ? questions[questionIndex] : null;
  const isDissertative = currentQuestion?.questionType === 'dissertativa';
  const maxTime = currentQuestion?.timerSeconds ?? 30;
  const [timeLeft, setTimeLeft] = useState(maxTime);
  const startedAtRef = useRef<number>(Date.now());
  const handledTimeoutRef = useRef(false);

  const soundOn = appState.profile.soundEnabled;

  useEffect(() => {
    const unsub = speech.subscribe((active, id, loading) => {
      setIsSpeaking(active);
      setSpeakingId(id);
      setIsAudioLoading(loading);
    });
    return () => {
      unsub();
      speech.stop();
    };
  }, []);

  // Reset question timer & input on each new question
  useEffect(() => {
    speech.stop();
    if (phase !== 'quiz' || !currentQuestion) return;
    setTimeLeft(currentQuestion.timerSeconds);
    startedAtRef.current = Date.now();
    handledTimeoutRef.current = false;
    setSelectedDisplayIdx(null);
    setEssayText('');
    setFeedback(null);
    setExpression(
      currentQuestion.questionType === 'dissertativa' || currentQuestion.difficulty === 'dificil'
        ? 'thinking'
        : 'idle',
    );
    setProfMessage(
      currentQuestion.questionType === 'dissertativa'
        ? `Questão dissertativa! Você tem ${formatClock(currentQuestion.timerSeconds)}. Escreva com termos técnicos do PDF!`
        : currentQuestion.difficulty === 'dificil'
          ? 'Atenção: nível difícil! Você tem 1m30. Analise cada alternativa com rigor.'
          : currentQuestion.difficulty === 'mediana'
            ? 'Questão mediana — 60 segundos. Leia com atenção às nuances!'
            : 'Questão básica — 30 segundos. Cuidado com erro bobo, hein!',
    );
  }, [phase, questionIndex, currentQuestion]);

  // Countdown tick (pauses while submitting dissertative grading!)
  useEffect(() => {
    if (phase !== 'quiz' || feedback || submitting || !currentQuestion) return;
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
  }, [phase, feedback, submitting, currentQuestion?.id, soundOn]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phase !== 'quiz' || !currentQuestion || isBusy) return;
      if (isDissertative) {
        if (!feedback && (e.ctrlKey || e.metaKey) && e.key === 'Enter' && essayText.trim().length > 0) {
          handleSubmit(null, false);
        }
        return;
      }
      if (!feedback && ['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx < currentQuestion.displayOptions.length) {
          handleSubmit(idx, false);
        }
      } else if (feedback && e.key === 'Enter') {
        handleNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  async function handleSubmit(displayOptionIndex: number | null, timedOut: boolean) {
    if (!currentQuestion || submitting || feedback) return;
    speech.stop();
    setSubmitting(true);
    setSelectedDisplayIdx(displayOptionIndex);
    if (isDissertative && !timedOut) {
      setExpression('thinking');
      setProfMessage('Estou lendo e corrigindo sua dissertação com rigor...');
    }

    const timeSpent = Math.min(
      currentQuestion.timerSeconds,
      Math.max(0.5, (Date.now() - startedAtRef.current) / 1000),
    );

    const origOptionIndex =
      displayOptionIndex !== null && currentQuestion.optionMap.length > 0
        ? currentQuestion.optionMap[displayOptionIndex]
        : null;

    try {
      const resp = await api.submitAnswer(courseId, lesson.id, {
        questionId: currentQuestion.id,
        selectedIndex: origOptionIndex,
        textAnswer: isDissertative ? essayText : undefined,
        timedOut,
        timeSpent,
        currentCombo: combo,
      });

      setFeedback(resp);
      setCombo(resp.newCombo);
      setEarnedXpTotal((x) => x + resp.xpEarned);
      if (resp.correct) setCorrectCount((c) => c + 1);
      if (resp.dissertative && resp.dissertative.score < 6) {
        setHadLowDissertative(true);
      }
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
      setExpression('wrong');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRefreshQuestions() {
    if (isBusy) return;
    speech.stop();
    setRefreshingQuestions(true);
    setExpression('writing');
    setProfMessage('Folheando o material e escrevendo questões 100% inéditas no caderno...');
    try {
      const resp = await api.refreshLessonQuestions(courseId, lesson.id, true);
      onCourseUpdate(resp.course);
      onLessonUpdate(resp.lesson);
      setShuffleSeed((s) => s + 1);
      setPhase('quiz');
      setStepIndex(teachings.length);
      setQuestionIndex(0);
      setCorrectCount(0);
      setCombo(0);
      setEarnedXpTotal(0);
      setSummaryData(null);
      setFeedback(null);
      setProfMessage('Pronto! Questões inéditas embarcadas — sem repetição e sem vício de letra!');
      setExpression('idle');
    } catch (err) {
      setProfMessage((err as Error).message);
      setExpression('wrong');
    } finally {
      setRefreshingQuestions(false);
    }
  }

  async function handleNext() {
    if (isBusy) return;
    speech.stop();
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
      if (appState.profile.hearts <= 0) {
        setProfMessage('Suas vidas acabaram! Recarregue os corações para continuar a lição.');
        return;
      }

      if (questionIndex + 1 < questions.length) {
        setQuestionIndex(questionIndex + 1);
        setStepIndex(teachings.length + questionIndex + 1);
      } else {
        setSubmitting(true);
        setFinishing(true);
        setExpression('writing');
        setProfMessage(
          'Folheando a apostila e anotando no caderno sua avaliação final e eventuais aulas de reforço...',
        );
        try {
          const done = await api.completeLesson(courseId, lesson.id, {
            correctCount,
            totalCount: questions.length,
            hadLowDissertative,
          });
          setSummaryData({
            bonusXp: done.bonusXp,
            stars: done.stars,
            scorePct: done.scorePct,
            allUnitDone: done.allUnitDone,
            autoReinforcementsCreated: done.autoReinforcementsCreated,
            autoReinforcementTitles: done.autoReinforcementTitles,
          });
          setEarnedXpTotal((x) => x + done.bonusXp);
          setPhase('summary');
          if ((done.autoReinforcementsCreated || 0) > 0) {
            setExpression('wrong_silly');
            setProfMessage(
              `Seu desempenho ficou abaixo do esperado. Adicionei ${done.autoReinforcementsCreated} aula(s) de reforço obrigatória(s) bloqueando todos os passos (até o Desafio)!`,
            );
          } else {
            setExpression('celebrating');
            setProfMessage(
              done.stars === 3
                ? 'Gabaritou 100%! Você honrou o Daigaku no Benkyō!'
                : done.allUnitDone
                  ? 'Unidade INTEIRA concluída! Você é fera demais!'
                  : 'Lição aprovada! O próximo passo do PATH está liberado.',
            );
          }
          sound.celebrate(soundOn);
          onCourseUpdate(done.course);
          onStateUpdate(done.state, done.newlyUnlockedBadges);
        } catch (err) {
          setExpression('wrong');
          setProfMessage((err as Error).message);
        } finally {
          setSubmitting(false);
          setFinishing(false);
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
  const outOfHearts = appState.profile.hearts <= 0 && feedback && !feedback.correct;

  const currentCard = phase === 'teach' ? teachings[stepIndex] : null;
  const fullCardSpeech = currentCard
    ? `${currentCard.title}. ${currentCard.content}. ${
        currentCard.example ? `Exemplo prático: ${currentCard.example}.` : ''
      } ${currentCard.keyTakeaway ? `Dica de ouro: ${currentCard.keyTakeaway}.` : ''}`
    : '';

  const displayCorrectIdx =
    feedback && currentQuestion?.optionMap?.length
      ? currentQuestion.optionMap.indexOf(feedback.correctIndex)
      : -1;

  return (
    <div className="lesson-shell">
      {/* Header Progress */}
      <div className="glass-card lesson-header">
        <button
          className="icon-btn"
          disabled={isBusy}
          onClick={() => {
            if (isBusy) return;
            speech.stop();
            onExit();
          }}
          title={isBusy ? 'Aguarde o Professor concluir...' : 'Voltar para a trilha'}
        >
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

        <button
          className="btn btn-ghost btn-sm"
          disabled={isBusy}
          onClick={handleRefreshQuestions}
          title="Gerar questões novas (embaralhadas + dissertativa) com a IA"
        >
          {refreshingQuestions ? (
            <Loader2 size={14} className="spin" />
          ) : (
            <RefreshCw size={14} />
          )}
          Questões inéditas
        </button>

        {combo >= 2 && (
          <div className="hud-pill" style={{ borderColor: 'rgba(249,115,22,0.5)', color: '#fdba74' }}>
            <Flame size={15} /> {combo}x
          </div>
        )}

        <div className="hud-pill">
          <Heart size={15} color="#fb7185" fill="#fb7185" />
          <span className="mono">
            {appState.profile.hearts}/{appState.profile.maxHearts}
          </span>
        </div>
      </div>

      {/* Main Content + 3D Professor */}
      <div className="lesson-grid">
        <AnimatePresence mode="wait">
          {phase === 'teach' && currentCard && (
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
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                  marginBottom: 14,
                }}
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
                  }}
                >
                  <BookOpen size={13} /> Ensinamento {stepIndex + 1}/{teachings.length}
                </div>

                {speech.isSupported() && (
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => speech.speak(fullCardSpeech, `teach-${stepIndex}`)}
                  >
                    {speakingId === `teach-${stepIndex}` ? (
                      isAudioLoading ? (
                        <>
                          <Loader2 size={14} className="spin" color="#fbbf24" /> Gerando voz...
                        </>
                      ) : (
                        <>
                          <VolumeX size={14} color="#fb7185" /> Parar leitura
                        </>
                      )
                    ) : (
                      <>
                        <Volume2 size={14} color="#fbbf24" /> Professor lê a lição
                      </>
                    )}
                  </button>
                )}
              </div>

              <h2
                style={{
                  margin: '0 0 14px',
                  fontFamily: 'var(--font-serif)',
                  fontSize: 28,
                  lineHeight: 1.2,
                }}
              >
                {currentCard.title}
              </h2>

              <p
                style={{
                  fontSize: 15.5,
                  lineHeight: 1.75,
                  color: 'var(--text)',
                  whiteSpace: 'pre-line',
                }}
              >
                {currentCard.content}
              </p>

              {/* Real rendered HTML Table when provided */}
              {currentCard.table &&
                currentCard.table.headers?.length > 0 &&
                currentCard.table.rows?.length > 0 && (
                  <div className="teaching-table-wrap">
                    {currentCard.table.caption && (
                      <div className="teaching-table-caption">📊 {currentCard.table.caption}</div>
                    )}
                    <table className="teaching-table">
                      <thead>
                        <tr>
                          {currentCard.table.headers.map((h, i) => (
                            <th key={i}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {currentCard.table.rows.map((row, rIdx) => (
                          <tr key={rIdx}>
                            {currentCard.table!.headers.map((_, cIdx) => (
                              <td key={cIdx}>{row[cIdx] ?? ''}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

              {/* Animated Visual Event Diagram */}
              {currentCard.visualExample && (
                <VisualExampleCard visual={currentCard.visualExample} />
              )}

              {/* Concrete Practical Example */}
              {currentCard.example && (
                <div className="example-box">
                  <FlaskConical size={20} color="#38bdf8" style={{ flexShrink: 0, marginTop: 2 }} />
                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        letterSpacing: '0.07em',
                        textTransform: 'uppercase',
                        color: '#38bdf8',
                        marginBottom: 4,
                      }}
                    >
                      Exemplo prático
                    </div>
                    <div style={{ fontSize: 14, lineHeight: 1.58, whiteSpace: 'pre-line' }}>
                      {currentCard.example}
                    </div>
                  </div>
                </div>
              )}

              {/* Key Takeaway Tip + dedicated Read Tip button */}
              {currentCard.keyTakeaway && (
                <div
                  style={{
                    marginTop: 18,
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
                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 3,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          letterSpacing: '0.07em',
                          textTransform: 'uppercase',
                          color: '#fbbf24',
                        }}
                      >
                        Dica de ouro
                      </span>
                      {speech.isSupported() && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '2px 8px', fontSize: 11 }}
                          onClick={() =>
                            speech.speak(`Dica de ouro: ${currentCard.keyTakeaway}`, `tip-${stepIndex}`)
                          }
                        >
                          {speakingId === `tip-${stepIndex}` ? '⏹' : '🔊 Ouvir dica'}
                        </button>
                      )}
                    </div>
                    <div style={{ fontSize: 14, lineHeight: 1.52 }}>
                      {currentCard.keyTakeaway}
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
              key={`q-${currentQuestion.id}-${shuffleSeed}`}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="glass-card card-pad"
              style={{ padding: 26 }}
            >
              {/* Top row: difficulty + questionType + timer */}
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
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className={`diff-badge ${DIFF_META[currentQuestion.difficulty].className}`}>
                    <Timer size={12} /> {DIFF_META[currentQuestion.difficulty].label} ·{' '}
                    {formatClock(currentQuestion.timerSeconds)}
                  </span>
                  {isDissertative && (
                    <span className="diff-badge diff-dissertativa">
                      <PenLine size={12} /> Dissertativa
                    </span>
                  )}
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
                    Questão {questionIndex + 1}/{questions.length} · {currentQuestion.pageRef}
                  </span>
                  {speech.isSupported() && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: '4px 9px', fontSize: 11 }}
                      onClick={() => speech.speak(currentQuestion.prompt, `q-${currentQuestion.id}`)}
                    >
                      {speakingId === `q-${currentQuestion.id}` ? '⏹' : '🔊 Ler'}
                    </button>
                  )}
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

              <h3 style={{ margin: 0, fontSize: 20, lineHeight: 1.48, fontWeight: 700 }}>
                {currentQuestion.prompt}
              </h3>

              {/* Either Dissertative Textarea OR Shuffled Multiple Choice */}
              {isDissertative ? (
                <div>
                  <textarea
                    className="essay-textarea"
                    placeholder="Desenvolva sua resposta com suas palavras, citando os conceitos e exemplos aprendidos... (Ctrl+Enter para enviar)"
                    value={essayText}
                    disabled={Boolean(feedback) || submitting}
                    onChange={(e) => setEssayText(e.target.value)}
                  />
                  {!feedback && (
                    <div
                      style={{
                        marginTop: 12,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                      }}
                    >
                      <small style={{ color: 'var(--text-muted)' }}>
                        {essayText.trim().length} caracteres · correção rigorosa pela IA
                      </small>
                      <button
                        className="btn btn-indigo"
                        disabled={submitting || essayText.trim().length < 5}
                        onClick={() => handleSubmit(null, false)}
                      >
                        {submitting ? (
                          <>
                            <Loader2 size={15} className="spin" /> Professor corrigindo...
                          </>
                        ) : (
                          <>
                            <PenLine size={15} /> Enviar dissertação
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="option-list">
                  {currentQuestion.displayOptions.map((opt, dIdx) => {
                    const isCorrectOpt = feedback && dIdx === displayCorrectIdx;
                    const isWrongPicked =
                      feedback && selectedDisplayIdx === dIdx && dIdx !== displayCorrectIdx;
                    const cls = isCorrectOpt
                      ? 'correct'
                      : isWrongPicked
                        ? 'wrong'
                        : selectedDisplayIdx === dIdx
                          ? 'selected'
                          : '';
                    return (
                      <button
                        key={dIdx}
                        className={`option-btn ${cls}`}
                        disabled={Boolean(feedback) || submitting}
                        onClick={() => handleSubmit(dIdx, false)}
                      >
                        <span className="option-key">{String.fromCharCode(65 + dIdx)}</span>
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>
              )}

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
                        {feedback.dissertative
                          ? `Nota ${feedback.dissertative.score.toFixed(1)} / 10 — ${
                              feedback.correct ? 'Aprovado!' : 'Precisa aprofundar'
                            }`
                          : feedback.correct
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

                  <p style={{ margin: '0 0 10px', fontSize: 14, lineHeight: 1.58 }}>
                    {feedback.explanation}
                  </p>

                  {feedback.dissertative && (
                    <div className="rubric-box">
                      {feedback.dissertative.coveredPoints.length > 0 && (
                        <div style={{ marginBottom: 8 }}>
                          <strong style={{ color: '#10b981' }}>✅ Pontos acertados:</strong>
                          <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                            {feedback.dissertative.coveredPoints.map((pt, i) => (
                              <li key={i}>{pt}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {feedback.dissertative.missingPoints.length > 0 && (
                        <div style={{ marginBottom: 8 }}>
                          <strong style={{ color: '#f59e0b' }}>⚠️ Faltou desenvolver:</strong>
                          <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                            {feedback.dissertative.missingPoints.map((pt, i) => (
                              <li key={i}>{pt}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, marginTop: 8 }}>
                        <strong style={{ color: '#c4b5fd' }}>📘 Resposta modelo (Nota 10):</strong>
                        <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
                          {feedback.dissertative.modelAnswer}
                        </p>
                      </div>
                    </div>
                  )}

                  {feedback.weakPoint && !lesson.isDetour && (
                    <div
                      style={{
                        marginTop: 12,
                        padding: '10px 14px',
                        borderRadius: 12,
                        background: 'rgba(249, 115, 22, 0.14)',
                        border: '1px solid rgba(249, 115, 22, 0.42)',
                        fontSize: 12.5,
                        lineHeight: 1.45,
                      }}
                    >
                      <strong style={{ color: '#fdba74' }}>
                        <ShieldAlert size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                        Registrado na avaliação do Professor!
                      </strong>{' '}
                      Se o desempenho final ficar abaixo do esperado, o Professor gerará reforço
                      obrigatório automaticamente bloqueando toda a trilha.
                    </div>
                  )}

                  <div style={{ marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    {outOfHearts ? (
                      <button
                        className="btn btn-primary"
                        disabled={isBusy}
                        onClick={async () => {
                          if (isBusy) return;
                          const r = await api.refillHearts();
                          onStateUpdate(r.state);
                          handleNext();
                        }}
                      >
                        {finishing ? (
                          <>
                            <Loader2 size={15} className="spin" /> Preparando avaliação...
                          </>
                        ) : (
                          <>
                            <RotateCcw size={15} /> Recarregar 5 vidas
                          </>
                        )}
                      </button>
                    ) : (
                      <button
                        className={`btn ${feedback.correct ? 'btn-emerald' : 'btn-primary'}`}
                        disabled={isBusy}
                        onClick={handleNext}
                      >
                        {finishing ? (
                          <>
                            <Loader2 size={16} className="spin" /> Professor avaliando e preparando reforço...
                          </>
                        ) : (
                          <>
                            {questionIndex + 1 < questions.length ? 'Próxima questão' : 'Concluir lição'}{' '}
                            <ArrowRight size={16} />
                          </>
                        )}
                      </button>
                    )}
                  </div>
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

              {(summaryData.autoReinforcementsCreated || 0) > 0 && (
                <div
                  style={{
                    maxWidth: 480,
                    margin: '0 auto 22px',
                    padding: '14px 16px',
                    borderRadius: 14,
                    background: 'rgba(249, 115, 22, 0.16)',
                    border: '1px solid rgba(249, 115, 22, 0.5)',
                    textAlign: 'left',
                    fontSize: 13.5,
                  }}
                >
                  <strong style={{ color: '#fdba74', display: 'block', marginBottom: 4 }}>
                    <ShieldAlert size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                    Reforço Obrigatório Adicionado pelo Professor!
                  </strong>
                  <p style={{ margin: '0 0 6px', color: 'var(--text)' }}>
                    Todos os passos seguintes (incluindo o Desafio Final) estão bloqueados até você
                    concluir:
                  </p>
                  <ul style={{ margin: 0, paddingLeft: 18, color: '#fde68a' }}>
                    {(summaryData.autoReinforcementTitles || []).map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              )}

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

              <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                <button
                  className="btn btn-indigo"
                  disabled={isBusy}
                  onClick={handleRefreshQuestions}
                >
                  {refreshingQuestions ? (
                    <>
                      <Loader2 size={15} className="spin" /> Preparando questões...
                    </>
                  ) : (
                    <>
                      <RefreshCw size={15} /> Refazer com questões inéditas
                    </>
                  )}
                </button>
                <button
                  className="btn btn-primary"
                  disabled={isBusy}
                  onClick={() => {
                    speech.stop();
                    onExit();
                  }}
                >
                  Voltar para o PATH <ArrowRight size={16} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Right Side: Live 3D Professor with Lip-Sync Neural TTS */}
        <div className="glass-card card-pad" style={{ position: 'sticky', top: 84 }}>
          <div className="section-label">
            <span>Professor 3D</span>
            <span style={{ color: finishing || refreshingQuestions ? '#fcd34d' : isSpeaking ? '#10b981' : isAudioLoading ? '#f59e0b' : 'var(--gold-light)' }}>
              {finishing ? 'Escrevendo reforço...' : refreshingQuestions ? 'Folheando apostila...' : isAudioLoading ? 'Preparando voz...' : isSpeaking ? 'Falando 🔊' : 'Voz Neural'}
            </span>
          </div>
          <Professor3D
            expression={expression}
            message={profMessage}
            height={275}
            speaking={isSpeaking}
            onSpeakClick={
              !isBusy && speech.isSupported()
                ? () => speech.speak(profMessage, 'prof-bubble')
                : undefined
            }
          />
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

      {/* Blocking Modal Overlay while Professor flips book & writes notebook (reinforcement / fresh questions) */}
      <AnimatePresence>
        {(finishing || refreshingQuestions) && (
          <motion.div
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{ zIndex: 75 }}
          >
            <motion.div
              className="glass-card modal-card"
              style={{ maxWidth: 480, textAlign: 'center', padding: 28 }}
              initial={{ scale: 0.92, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0 }}
            >
              <Professor3D
                expression="writing"
                height={260}
                message={
                  finishing
                    ? 'Aguarde um momento! Estou folheando sua apostila e anotando no caderno sua avaliação final e eventuais aulas de reforço...'
                    : 'Folheando o material e escrevendo no caderno um novo conjunto de questões inéditas...'
                }
              />
              <div className="writing-status-row">
                <Loader2 size={18} className="spin" color="#fcd34d" />
                <span>
                  {finishing
                    ? 'Gerando avaliação e reforço obrigatório...'
                    : 'Escrevendo questões inéditas...'}
                </span>
              </div>
              <div className="indeterminate-track">
                <div className="indeterminate-bar" />
              </div>
              <small style={{ display: 'block', marginTop: 10, color: 'var(--text-muted)' }}>
                Os botões estão travados temporariamente — não feche esta tela.
              </small>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
