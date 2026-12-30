import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  BarChart3,
  BookOpen,
  Clock,
  FilePlus2,
  Flame,
  Heart,
  KeyRound,
  Loader2,
  Map as MapIcon,
  Moon,
  Pause,
  Play,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { api, detectRuntimeMode, isStandaloneMode } from './api';
import { getSavedGeminiKey, saveGeminiKey } from './localEngine';
import { sound } from './sound';
import { speech } from './speech';
import { AmbientScene3D } from './components/AmbientScene3D';
import { Professor3D } from './components/Professor3D';
import { PathView } from './components/PathView';
import { LessonPlayer } from './components/LessonPlayer';
import { UploadModal } from './components/UploadModal';
import { BadgesPanel } from './components/BadgesPanel';
import { StatsView } from './components/StatsView';
import { ApiKeyModal } from './components/ApiKeyModal';
import type {
  AppState,
  Badge,
  Course,
  Lesson,
  LocalPdfInfo,
  ProfessorExpression,
} from './types';

type Tab = 'path' | 'badges' | 'stats';

const DEMO_EXPRESSIONS: Array<{ expr: ProfessorExpression; msg: string }> = [
  { expr: 'idle', msg: 'Conclua um passo por vez. Se pular direto para o Desafio, ele será 100% dissertativo!' },
];

function formatGoalLabel(min: number) {
  return min >= 60 ? `${min / 60}h` : `${min} min`;
}

function formatStudyTimer(totalSeconds: number) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const [appState, setAppState] = useState<AppState | null>(null);
  const [activeCourse, setActiveCourse] = useState<Course | null>(null);
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);
  const [localPdfs, setLocalPdfs] = useState<LocalPdfInfo[]>([]);
  const [tab, setTab] = useState<Tab>('path');
  const [showUpload, setShowUpload] = useState(false);
  const [showApiKeyModal, setShowApiKeyModal] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [savedKey, setSavedKey] = useState(() => getSavedGeminiKey());
  const [generatingUnit, setGeneratingUnit] = useState(false);
  const [regeneratingUnitId, setRegeneratingUnitId] = useState<string | null>(null);
  const [startingLessonId, setStartingLessonId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [badgeToast, setBadgeToast] = useState<Badge | null>(null);
  const [mainSpeaking, setMainSpeaking] = useState(false);

  useEffect(() => speech.subscribe((active) => setMainSpeaking(active)), []);

  // Live daily study stopwatch
  const [timerRunning, setTimerRunning] = useState(true);
  const [displaySeconds, setDisplaySeconds] = useState(0);
  const unsyncedSecRef = useRef(0);

  // Professor demo mood on main screen
  const [profIdx, setProfIdx] = useState(0);

  const enqueueBadges = (badges?: Badge[]) => {
    if (!badges || badges.length === 0) return;
    setBadgeToast(badges[0]);
    if (appState?.profile.soundEnabled !== false) {
      sound.celebrate(true);
    }
    window.setTimeout(() => setBadgeToast(null), 5500);
  };

  // Load initial state (auto-detects standalone .exe/.apk vs local dev backend!)
  useEffect(() => {
    (async () => {
      try {
        const mode = await detectRuntimeMode();
        const isLocal = mode === 'standalone';
        setStandalone(isLocal);
        if (isLocal && !getSavedGeminiKey()) {
          setShowApiKeyModal(true);
        }
        const [st, local] = await Promise.all([api.getState(), api.getLocalPdfs()]);
        setAppState(st);
        setDisplaySeconds(st.today.seconds || 0);
        setLocalPdfs(local.pdfs || []);
        const targetId = st.profile.activeCourseId || st.courses[0]?.id;
        if (targetId) {
          const c = await api.getCourse(targetId);
          setActiveCourse(c.course);
        }
      } catch (err) {
        setError((err as Error).message);
      }
    })();
  }, []);

  // Apply theme to document
  useEffect(() => {
    const theme = appState?.profile.theme || 'dark';
    document.documentElement.setAttribute('data-theme', theme);
  }, [appState?.profile.theme]);

  // Real-time study stopwatch ticking + periodic sync every 15s
  useEffect(() => {
    if (!appState || !timerRunning) return;
    const tick = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      setDisplaySeconds((prev) => prev + 1);
      unsyncedSecRef.current += 1;

      if (unsyncedSecRef.current >= 15) {
        const batch = unsyncedSecRef.current;
        unsyncedSecRef.current = 0;
        api
          .addStudyTime(batch)
          .then((r) => {
            if (r.state) setAppState(r.state);
            if (r.newlyUnlockedBadges?.length) enqueueBadges(r.newlyUnlockedBadges);
          })
          .catch(() => {
            unsyncedSecRef.current += batch;
          });
      }
    }, 1000);
    return () => window.clearInterval(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(appState), timerRunning]);

  const flushStudyTime = async () => {
    if (unsyncedSecRef.current <= 0) return;
    const batch = unsyncedSecRef.current;
    unsyncedSecRef.current = 0;
    try {
      const r = await api.addStudyTime(batch);
      if (r.state) setAppState(r.state);
    } catch {
      unsyncedSecRef.current += batch;
    }
  };

  async function selectCourse(courseId: string) {
    setActiveLesson(null);
    setTab('path');
    try {
      const [c, p] = await Promise.all([
        api.getCourse(courseId),
        api.updateProfile({ activeCourseId: courseId }),
      ]);
      setActiveCourse(c.course);
      setAppState(p.state);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleGenerateNextUnit(payload?: {
    startPage?: number;
    endPage?: number;
    focusHint?: string;
    density?: string;
  }) {
    if (!activeCourse) return;
    setGeneratingUnit(true);
    setError(null);
    try {
      const resp = await api.generateNextUnit(activeCourse.id, payload);
      setActiveCourse(resp.course);
      setAppState(resp.state);
      sound.celebrate(appState?.profile.soundEnabled ?? true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGeneratingUnit(false);
    }
  }

  async function handleRegenerateUnit(unitId: string, density = 'auto') {
    if (!activeCourse) return;
    setRegeneratingUnitId(unitId);
    setError(null);
    try {
      const resp = await api.regenerateUnit(activeCourse.id, unitId, undefined, density);
      setActiveCourse(resp.course);
      setAppState(resp.state);
      sound.celebrate(appState?.profile.soundEnabled ?? true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRegeneratingUnitId(null);
    }
  }

  async function handleStartLesson(lesson: Lesson) {
    if (!activeCourse) return;
    setError(null);
    setStartingLessonId(lesson.id);
    try {
      const resp = await api.startLesson(activeCourse.id, lesson.id);
      sound.click(appState?.profile.soundEnabled ?? true);
      setActiveLesson(resp.lesson);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setStartingLessonId(null);
    }
  }

  async function handleDeleteCourse(courseId: string) {
    try {
      const resp = await api.deleteCourse(courseId);
      setAppState(resp.state);
      setActiveLesson(null);
      const nextId = resp.state.profile.activeCourseId || resp.state.courses[0]?.id;
      if (nextId) {
        const c = await api.getCourse(nextId);
        setActiveCourse(c.course);
      } else {
        setActiveCourse(null);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (!appState) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          textAlign: 'center',
          padding: 24,
        }}
      >
        <div>
          <Loader2 size={32} className="spin" color="#f59e0b" />
          <h2 style={{ fontFamily: 'var(--font-serif)', marginBottom: 4 }}>Daigaku no Benkyō</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
            {error || 'Abrindo a sala do Professor...'}
          </p>
        </div>
      </div>
    );
  }

  const { profile, today, missions, badges, courses, allowedGoals } = appState;
  const goalSeconds = profile.dailyGoalMinutes * 60;
  const goalPct = Math.min(100, Math.round((displaySeconds / Math.max(1, goalSeconds)) * 100));
  const currentDemo = DEMO_EXPRESSIONS[profIdx % DEMO_EXPRESSIONS.length];

  return (
    <div className="app-shell">
      <AmbientScene3D theme={profile.theme} />

      {/* Sticky Top HUD */}
      <header className="topbar">
        <div
          className="brand"
          onClick={() => {
            setActiveLesson(null);
            setTab('path');
          }}
        >
          <div className="brand-mark">学</div>
          <div className="brand-text">
            <h1>Daigaku no Benkyō</h1>
            <span>大学の勉強 · Estudo da Faculdade</span>
          </div>
        </div>

        <div className="hud-pills">
          {/* Live Study Stopwatch */}
          <button
            className={`hud-pill clickable ${timerRunning ? 'timer-active' : ''}`}
            onClick={() => {
              if (timerRunning) flushStudyTime();
              setTimerRunning((v) => !v);
            }}
            title={timerRunning ? 'Clique para pausar o contador de estudo' : 'Clique para retomar'}
          >
            {timerRunning ? <Pause size={14} color="#10b981" /> : <Play size={14} color="#f59e0b" />}
            <Clock size={14} color="var(--text-muted)" />
            <span className="mono">{formatStudyTimer(displaySeconds)}</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              / {formatGoalLabel(profile.dailyGoalMinutes)}
            </span>
          </button>

          {/* Streak */}
          <div className="hud-pill" title={`Recorde: ${profile.longestStreak} dias`}>
            <Flame size={15} color="#f97316" fill={profile.streak > 0 ? '#f97316' : 'transparent'} />
            <span className="mono">{profile.streak}</span>
          </div>

          {/* XP & Level */}
          <div className="hud-pill" title={`Nível ${profile.level}`}>
            <Zap size={15} color="#fbbf24" fill="#fbbf24" />
            <span className="mono">{profile.xp} XP</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Nv.{profile.level}</span>
          </div>

          {/* Hearts indicator */}
          <div className="hud-pill mode-lives" title="Suas vidas (corações)">
            <Heart size={15} fill="#fb7185" />
            <span className="mono">
              {profile.hearts}/{profile.maxHearts}
            </span>
          </div>

          {standalone && (
            <button
              className="icon-btn"
              onClick={() => setShowApiKeyModal(true)}
              title="Configurar sua chave da API Gemini"
            >
              <KeyRound size={16} color={savedKey ? '#10b981' : '#f59e0b'} />
            </button>
          )}

          <button
            className="icon-btn"
            onClick={async () => {
              const r = await api.updateProfile({ soundEnabled: !profile.soundEnabled });
              setAppState(r.state);
            }}
            title={profile.soundEnabled ? 'Silenciar efeitos' : 'Ativar efeitos'}
          >
            {profile.soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>

          <button
            className="icon-btn"
            onClick={async () => {
              const r = await api.updateProfile({
                theme: profile.theme === 'dark' ? 'light' : 'dark',
              });
              setAppState(r.state);
            }}
            title="Alternar tema claro/escuro"
          >
            {profile.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      {activeLesson && activeCourse ? (
        <main style={{ width: '100%', maxWidth: 1180, margin: '0 auto', padding: 24, flex: 1 }}>
          <LessonPlayer
            courseId={activeCourse.id}
            unitId={
              activeCourse.units.find((u) => u.lessons.some((l) => l.id === activeLesson.id))?.id ||
              activeCourse.units[0]?.id ||
              ''
            }
            lesson={activeLesson}
            appState={appState}
            onExit={() => {
              setActiveLesson(null);
              flushStudyTime();
            }}
            onStateUpdate={(st, newBadges) => {
              setAppState(st);
              if (newBadges?.length) enqueueBadges(newBadges);
            }}
            onCourseUpdate={(c) => setActiveCourse(c)}
            onLessonUpdate={(updatedLesson) => setActiveLesson(updatedLesson)}
          />
        </main>
      ) : (
        <main className="main-layout">
          {/* Left Navigation Rail */}
          <aside className="left-rail">
            <nav className="glass-card nav-list">
              <button
                className={`nav-item ${tab === 'path' ? 'active' : ''}`}
                onClick={() => setTab('path')}
              >
                <MapIcon size={18} /> Trilha (PATH)
              </button>
              <button
                className={`nav-item ${tab === 'badges' ? 'active' : ''}`}
                onClick={() => setTab('badges')}
              >
                <Award size={18} /> Badges & Missões
              </button>
              <button
                className={`nav-item ${tab === 'stats' ? 'active' : ''}`}
                onClick={() => setTab('stats')}
              >
                <BarChart3 size={18} /> Estatísticas
              </button>
            </nav>

            <div className="glass-card card-pad">
              <div className="section-label">
                <span>Meus PDFs</span>
                <BookOpen size={13} />
              </div>
              <button className="btn btn-primary btn-full btn-sm" onClick={() => setShowUpload(true)}>
                <FilePlus2 size={15} /> Importar PDF
              </button>

              {courses.length > 0 && (
                <div className="course-chip-list">
                  {courses.map((c) => (
                    <button
                      key={c.id}
                      className={`course-chip ${activeCourse?.id === c.id ? 'active' : ''}`}
                      onClick={() => selectCourse(c.id)}
                    >
                      <strong>{c.title}</strong>
                      <small>
                        {c.completedLessons}/{c.totalLessons} lições · {c.unitsCount} unid.
                      </small>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </aside>

          {/* Center Main Area */}
          <section>
            {error && (
              <div
                style={{
                  marginBottom: 16,
                  padding: '12px 16px',
                  borderRadius: 14,
                  background: 'rgba(251,113,133,0.16)',
                  border: '1px solid rgba(251,113,133,0.45)',
                  color: '#fda4af',
                  fontSize: 13,
                }}
              >
                {error}
              </div>
            )}

            {tab === 'path' &&
              (activeCourse ? (
                <PathView
                  course={activeCourse}
                  generatingUnit={generatingUnit}
                  regeneratingUnitId={regeneratingUnitId}
                  startingLessonId={startingLessonId}
                  onStartLesson={handleStartLesson}
                  onGenerateNextUnit={handleGenerateNextUnit}
                  onRegenerateUnit={handleRegenerateUnit}
                  onDeleteCourse={handleDeleteCourse}
                />
              ) : (
                <div className="glass-card card-pad" style={{ padding: 36, textAlign: 'center' }}>
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '5px 12px',
                      borderRadius: 999,
                      background: 'rgba(245, 158, 11, 0.16)',
                      color: 'var(--gold-light)',
                      fontSize: 11,
                      fontWeight: 800,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      marginBottom: 14,
                    }}
                  >
                    <Sparkles size={13} /> Bem-vindo ao seu Campus 3D
                  </div>

                  <h2
                    style={{
                      margin: '0 0 10px',
                      fontFamily: 'var(--font-serif)',
                      fontSize: 34,
                      lineHeight: 1.15,
                    }}
                  >
                    Transforme seu PDF da faculdade em uma trilha viciante
                  </h2>
                  <p
                    style={{
                      margin: '0 auto 26px',
                      maxWidth: 520,
                      color: 'var(--text-muted)',
                      fontSize: 15,
                      lineHeight: 1.6,
                    }}
                  >
                    O <strong>Prof. Daigaku</strong> lê sua apostila com IA, monta unidades, ensinamentos
                    diretos e questões cronometradas (<strong>30s</strong> básicas · <strong>60s</strong>{' '}
                    medianas · <strong>1m30</strong> difíceis) — com reações 3D para cada acerto e erro bobo!
                  </p>

                  {localPdfs.length > 0 && (
                    <div
                      style={{
                        maxWidth: 460,
                        margin: '0 auto 20px',
                        padding: 14,
                        borderRadius: 16,
                        background: 'rgba(16, 185, 129, 0.1)',
                        border: '1px solid rgba(16, 185, 129, 0.3)',
                        fontSize: 13,
                      }}
                    >
                      ✨ Detectei <strong>{localPdfs[0].fileName}</strong> (
                      {(localPdfs[0].sizeBytes / (1024 * 1024)).toFixed(1)} MB) pronto na sua pasta!
                    </div>
                  )}

                  <button className="btn btn-primary" onClick={() => setShowUpload(true)}>
                    <FilePlus2 size={18} />{' '}
                    {localPdfs.length > 0
                      ? `Gerar Trilha de "${localPdfs[0].title}"`
                      : 'Enviar Meu Primeiro PDF'}
                  </button>
                </div>
              ))}

            {tab === 'badges' && <BadgesPanel badges={badges} missions={missions} />}
            {tab === 'stats' && (
              <StatsView
                weakPoints={appState.weakPoints || []}
                onStateUpdate={(st) => setAppState(st)}
              />
            )}
          </section>

          {/* Right Rail: 3D Professor + Daily Goal + Missions */}
          <aside className="right-rail">
            <div className="glass-card card-pad">
              <div className="section-label">
                <span>Prof. Daigaku 3D</span>
                <span style={{ fontSize: 10, opacity: 0.8 }}>tutor</span>
              </div>
              <Professor3D
                expression={generatingUnit || regeneratingUnitId || startingLessonId ? 'thinking' : currentDemo.expr}
                speaking={mainSpeaking}
                message={
                  startingLessonId
                    ? 'Preparando sua aula... (se pulou para o Desafio, ele será 100% dissertativo!)'
                    : generatingUnit || regeneratingUnitId
                      ? 'Estou aprofundando o conteúdo, montando tabelas e criando questões inéditas + dissertativas...'
                      : currentDemo.msg
                }
                height={225}
                onSpeakClick={
                  speech.isSupported()
                    ? () => speech.speak(currentDemo.msg, 'main-prof')
                    : undefined
                }
              />
            </div>

            {/* Daily Study Goal Selector */}
            <div className="glass-card card-pad">
              <div className="section-label">
                <span>Meta diária de estudo</span>
                <span className="mono" style={{ color: goalPct >= 100 ? '#10b981' : 'var(--gold-light)' }}>
                  {goalPct}%
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 8 }}>
                <strong className="mono" style={{ fontSize: 22 }}>
                  {formatStudyTimer(displaySeconds)}
                </strong>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  meta: {formatGoalLabel(profile.dailyGoalMinutes)}
                </span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${goalPct}%` }} />
              </div>

              <div className="goal-grid">
                {allowedGoals.map((g) => (
                  <button
                    key={g}
                    className={`goal-btn ${profile.dailyGoalMinutes === g ? 'active' : ''}`}
                    onClick={async () => {
                      const r = await api.updateProfile({ dailyGoalMinutes: g });
                      setAppState(r.state);
                      if (r.newlyUnlockedBadges?.length) enqueueBadges(r.newlyUnlockedBadges);
                    }}
                  >
                    {formatGoalLabel(g)}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Missions */}
            <div className="glass-card card-pad">
              <div className="section-label">Missões de hoje</div>
              <div style={{ display: 'grid', gap: 11 }}>
                {missions.map((m) => (
                  <div key={m.id}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 12,
                        marginBottom: 4,
                        fontWeight: 600,
                      }}
                    >
                      <span>{m.title}</span>
                      <span className="mono" style={{ color: m.done ? '#10b981' : 'var(--text-muted)' }}>
                        {m.current}/{m.target}
                      </span>
                    </div>
                    <div className="progress-track" style={{ height: 6 }}>
                      <div
                        className="progress-fill gold"
                        style={{ width: `${Math.min(100, (m.current / m.target) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </main>
      )}

      {/* Upload Modal */}
      {showUpload && (
        <UploadModal
          onClose={() => setShowUpload(false)}
          onCreated={(course, st, newBadges) => {
            setShowUpload(false);
            setActiveCourse(course);
            setAppState(st);
            setTab('path');
            enqueueBadges(newBadges);
          }}
        />
      )}

      {/* User Gemini API Key Onboarding / Settings (zero-terminal standalone .exe/.apk!) */}
      {showApiKeyModal && (
        <ApiKeyModal
          initialKey={savedKey}
          canClose={Boolean(savedKey) || !isStandaloneMode()}
          onClose={() => setShowApiKeyModal(false)}
          onSave={async (key) => {
            saveGeminiKey(key);
            setSavedKey(key);
            setShowApiKeyModal(false);
            const st = await api.getState();
            setAppState(st);
          }}
        />
      )}

      {/* Badge Unlock Toast */}
      <AnimatePresence>
        {badgeToast && (
          <motion.div
            className="badge-toast"
            initial={{ opacity: 0, y: 40, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            onClick={() => setBadgeToast(null)}
          >
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                background: `${badgeToast.color}28`,
                border: `1px solid ${badgeToast.color}`,
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <Award size={26} color={badgeToast.color} />
            </div>
            <div>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: '0.09em',
                  textTransform: 'uppercase',
                  color: '#fbbf24',
                }}
              >
                Nova Badge Desbloqueada!
              </div>
              <div style={{ fontWeight: 800, fontSize: 15 }}>{badgeToast.title}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{badgeToast.description}</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
