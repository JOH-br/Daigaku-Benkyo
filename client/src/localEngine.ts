import type {
  AnswerResponse,
  AppState,
  Badge,
  CompleteLessonResponse,
  Course,
  CourseSummary,
  Difficulty,
  Lesson,
  ProfessorExpression,
  Question,
  StatsResponse,
  TeachingCard,
  TeachingTable,
  TodayLog,
  Unit,
  VisualExample,
  WeakPoint,
} from './types';

const KEY_STORAGE = 'daigaku_gemini_api_key';
const DB_STORAGE = 'daigaku_local_db_v1';
const PDF_DB_NAME = 'daigaku_pdfs_v1';
const PDF_STORE = 'files';

const MODEL_CHAIN = [
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite',
  'gemini-3.1-flash-lite-preview',
  'gemini-2.5-flash',
];
const TTS_MODEL = 'gemini-2.5-flash-preview-tts';
const ALLOWED_GOALS = [10, 20, 30, 60, 120, 180];

const BADGE_CATALOG: Array<Omit<Badge, 'unlocked' | 'unlockedAt'>> = [
  { id: 'first_lesson', title: 'Primeira Aula', description: 'Concluiu sua primeira lição no Daigaku no Benkyō.', icon: 'graduation', color: '#38bdf8', rarity: 'comum' },
  { id: 'goal_crusher', title: 'Meta Batida', description: 'Atingiu 100% da sua meta diária de estudo.', icon: 'target', color: '#10b981', rarity: 'rara' },
  { id: 'hard_master', title: 'Mestre da Prova', description: 'Acertou uma questão difícil (1m30) e impressionou o Professor.', icon: 'crown', color: '#f59e0b', rarity: 'epica' },
  { id: 'combo_5', title: 'Em Chamas', description: 'Acertou 5 questões seguidas sem errar.', icon: 'flame', color: '#f97316', rarity: 'rara' },
  { id: 'streak_3', title: 'Ritmo Acadêmico', description: 'Manteve uma sequência de 3 dias seguidos de estudo.', icon: 'calendar', color: '#a78bfa', rarity: 'rara' },
  { id: 'streak_7', title: 'Ofensiva de Ouro', description: '7 dias consecutivos estudando com o Professor.', icon: 'star', color: '#eab308', rarity: 'lendaria' },
  { id: 'pdf_explorer', title: 'Explorador de PDF', description: 'Transformou seu primeiro PDF da faculdade em uma trilha.', icon: 'book', color: '#6366f1', rarity: 'comum' },
  { id: 'speed_scholar', title: 'Mente Rápida', description: 'Acertou uma questão usando menos de 35% do tempo disponível.', icon: 'zap', color: '#06b6d4', rarity: 'rara' },
  { id: 'redemption', title: 'Sem Erro Bobo', description: 'Concluiu uma lição com 100% de acerto (3 estrelas).', icon: 'shield', color: '#22c55e', rarity: 'epica' },
  { id: 'unit_champion', title: 'Unidade Dominada', description: 'Concluiu todas as lições de uma unidade completa.', icon: 'trophy', color: '#f59e0b', rarity: 'lendaria' },
  { id: 'xp_500', title: 'Calouro Aplicado', description: 'Alcançou 500 XP acumulados.', icon: 'award', color: '#ec4899', rarity: 'rara' },
  { id: 'xp_1500', title: 'Veterano Honrado', description: 'Alcançou 1.500 XP acumulados.', icon: 'gem', color: '#fbbf24', rarity: 'lendaria' },
];

interface StoredGeminiFile {
  uri: string;
  name: string;
  mimeType: string;
  uploadedAt: string;
}

interface StoredCourse extends Course {
  isScanned?: boolean;
  geminiFile?: StoredGeminiFile | null;
  units: Array<
    Unit & {
      lessons: Array<Lesson & { bossEssayQuestions?: Question[] }>;
    }
  >;
}

interface LocalDb {
  profile: {
    xp: number;
    level: number;
    streak: number;
    longestStreak: number;
    lastStudyDate: string | null;
    dailyGoalMinutes: number;
    hearts: number;
    maxHearts: number;
    soundEnabled: boolean;
    theme: 'dark' | 'light';
    bestCombo: number;
    activeCourseId: string | null;
  };
  badges: Record<string, string>;
  studyLog: Record<string, TodayLog>;
  courses: StoredCourse[];
  questionHistory: Array<{
    id: string;
    courseId: string;
    courseTitle: string;
    lessonId: string;
    lessonTitle: string;
    questionType: 'multipla' | 'dissertativa';
    difficulty: Difficulty;
    timerSeconds: number;
    timeSpent: number;
    correct: boolean;
    score: number;
    isSilly: boolean;
    isHard: boolean;
    timedOut: boolean;
    prompt: string;
    correctAnswer: string;
    explanation: string;
    pageRef: string;
    timestamp: string;
  }>;
  weakPoints: WeakPoint[];
}

// ---------- API KEY STORAGE ----------
export function getSavedGeminiKey(): string {
  try {
    return localStorage.getItem(KEY_STORAGE)?.trim() || '';
  } catch {
    return '';
  }
}

export function saveGeminiKey(key: string): void {
  localStorage.setItem(KEY_STORAGE, key.trim());
}

export function clearGeminiKey(): void {
  localStorage.removeItem(KEY_STORAGE);
}

export async function testGeminiApiKey(apiKey: string): Promise<void> {
  const resp = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
    headers: { 'x-goog-api-key': apiKey.trim() },
  });
  if (!resp.ok) {
    if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
      throw new Error('Chave da API inválida ou sem permissão. Confira no Google AI Studio.');
    }
    throw new Error(`Erro ao validar chave (HTTP ${resp.status}).`);
  }
}

// ---------- HELPERS ----------
function randId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}

function todayKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function yesterdayKey(): string {
  const dt = new Date();
  dt.setDate(dt.getDate() - 1);
  return todayKey(dt);
}

function defaultDb(): LocalDb {
  return {
    profile: {
      xp: 0,
      level: 1,
      streak: 0,
      longestStreak: 0,
      lastStudyDate: null,
      dailyGoalMinutes: 30,
      hearts: 5,
      maxHearts: 5,
      soundEnabled: true,
      theme: 'dark',
      bestCombo: 0,
      activeCourseId: null,
    },
    badges: {},
    studyLog: {},
    courses: [],
    questionHistory: [],
    weakPoints: [],
  };
}

function loadDb(): LocalDb {
  try {
    const raw = localStorage.getItem(DB_STORAGE);
    if (!raw) return defaultDb();
    const parsed = JSON.parse(raw);
    const base = defaultDb();
    return {
      ...base,
      ...parsed,
      profile: { ...base.profile, ...(parsed.profile || {}) },
      badges: parsed.badges || {},
      studyLog: parsed.studyLog || {},
      courses: Array.isArray(parsed.courses) ? parsed.courses : [],
      questionHistory: Array.isArray(parsed.questionHistory) ? parsed.questionHistory : [],
      weakPoints: Array.isArray(parsed.weakPoints) ? parsed.weakPoints : [],
    };
  } catch {
    return defaultDb();
  }
}

function saveDb(db: LocalDb): void {
  localStorage.setItem(DB_STORAGE, JSON.stringify(db));
}

// IndexedDB for storing uploaded PDF files locally so user can generate more units later
function openPdfDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(PDF_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(PDF_STORE)) {
        req.result.createObjectStore(PDF_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function storePdfBlob(courseId: string, file: File): Promise<void> {
  try {
    const idb = await openPdfDb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(PDF_STORE, 'readwrite');
      tx.objectStore(PDF_STORE).put(file, courseId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal on restricted WebViews
  }
}

async function getPdfBlob(courseId: string): Promise<File | null> {
  try {
    const idb = await openPdfDb();
    return await new Promise<File | null>((resolve) => {
      const tx = idb.transaction(PDF_STORE, 'readonly');
      const req = tx.objectStore(PDF_STORE).get(courseId);
      req.onsuccess = () => resolve((req.result as File) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

// ---------- GAMIFICATION ----------
function getTodayLog(db: LocalDb): TodayLog {
  const k = todayKey();
  if (!db.studyLog[k]) {
    db.studyLog[k] = {
      seconds: 0, xp: 0, lessonsCompleted: 0, questionsAnswered: 0,
      correct: 0, wrong: 0, sillyErrors: 0, hardCorrects: 0, timeouts: 0,
    };
  }
  return db.studyLog[k];
}

function computeLevel(xp: number) {
  let level = 1;
  let remaining = xp;
  while (remaining >= level * 150) {
    remaining -= level * 150;
    level += 1;
  }
  return { level, xpIntoLevel: remaining, xpForNextLevel: level * 150 };
}

function refreshStreak(db: LocalDb) {
  const last = db.profile.lastStudyDate;
  if (!last || (last !== todayKey() && last !== yesterdayKey())) {
    db.profile.streak = 0;
  }
}

function registerStudyActivity(db: LocalDb) {
  const t = todayKey();
  if (db.profile.lastStudyDate === t) return;
  db.profile.streak = db.profile.lastStudyDate === yesterdayKey() ? (db.profile.streak || 0) + 1 : 1;
  db.profile.lastStudyDate = t;
  if (db.profile.streak > db.profile.longestStreak) db.profile.longestStreak = db.profile.streak;
}

function unlockBadge(db: LocalDb, id: string): Badge | null {
  if (db.badges[id]) return null;
  const def = BADGE_CATALOG.find((b) => b.id === id);
  if (!def) return null;
  const unlockedAt = new Date().toISOString();
  db.badges[id] = unlockedAt;
  return { ...def, unlocked: true, unlockedAt };
}

function checkGlobalBadges(db: LocalDb): Badge[] {
  const out: Badge[] = [];
  const tryIt = (id: string) => { const b = unlockBadge(db, id); if (b) out.push(b); };
  if (db.courses.length >= 1) tryIt('pdf_explorer');
  if (db.profile.xp >= 500) tryIt('xp_500');
  if (db.profile.xp >= 1500) tryIt('xp_1500');
  if (db.profile.streak >= 3) tryIt('streak_3');
  if (db.profile.streak >= 7) tryIt('streak_7');
  if (db.profile.bestCombo >= 5) tryIt('combo_5');
  if (getTodayLog(db).seconds >= db.profile.dailyGoalMinutes * 60) tryIt('goal_crusher');
  return out;
}

function buildState(db: LocalDb): AppState {
  refreshStreak(db);
  const today = getTodayLog(db);
  const levelInfo = computeLevel(db.profile.xp);
  const courses: CourseSummary[] = db.courses.map((c) => {
    const totalLessons = c.units.reduce((a, u) => a + u.lessons.length, 0);
    const completedLessons = c.units.reduce((a, u) => a + u.lessons.filter((l) => l.completed).length, 0);
    return {
      id: c.id, title: c.title, fileName: c.fileName, totalPages: c.totalPages,
      lastGeneratedPage: c.lastGeneratedPage, unitsCount: c.units.length,
      totalLessons, completedLessons, createdAt: c.createdAt,
    };
  });

  const goalSec = db.profile.dailyGoalMinutes * 60;
  return {
    geminiReady: Boolean(getSavedGeminiKey()),
    profile: { ...db.profile, ...levelInfo },
    allowedGoals: ALLOWED_GOALS,
    today,
    missions: [
      {
        id: 'm_time',
        title: `Estudar ${db.profile.dailyGoalMinutes >= 60 ? `${db.profile.dailyGoalMinutes / 60}h` : `${db.profile.dailyGoalMinutes} min`} hoje`,
        current: Math.min(Math.floor(today.seconds / 60), db.profile.dailyGoalMinutes),
        target: db.profile.dailyGoalMinutes,
        unit: 'min',
        done: today.seconds >= goalSec,
        xpBonus: 50,
      },
      {
        id: 'm_lessons',
        title: 'Concluir 2 lições hoje',
        current: Math.min(today.lessonsCompleted, 2),
        target: 2,
        unit: 'lições',
        done: today.lessonsCompleted >= 2,
        xpBonus: 40,
      },
      {
        id: 'm_hard',
        title: 'Acertar 1 questão difícil (1m30)',
        current: Math.min(today.hardCorrects, 1),
        target: 1,
        unit: 'acerto',
        done: today.hardCorrects >= 1,
        xpBonus: 60,
      },
    ],
    badges: BADGE_CATALOG.map((b) => ({
      ...b, unlocked: Boolean(db.badges[b.id]), unlockedAt: db.badges[b.id] || null,
    })),
    courses,
    weakPoints: db.weakPoints.slice(0, 60),
  };
}

function computeUnitAccess(unit: Unit) {
  const lessons = unit.lessons || [];
  const firstOpenDetourIdx = lessons.findIndex((l) => (l.isDetour || l.type === 'reinforcement') && !l.completed);
  const firstPendingIdx = lessons.findIndex((l) => !l.completed);
  return lessons.map((lesson, idx) => {
    const isBoss = lesson.type === 'boss';
    if (firstOpenDetourIdx !== -1) {
      const unlocked = lesson.completed || idx === firstOpenDetourIdx;
      return { lessonId: lesson.id, unlocked, blockedByDetour: !unlocked, forcedFullDissertative: false };
    }
    if (lesson.completed || idx === firstPendingIdx) {
      return { lessonId: lesson.id, unlocked: true, blockedByDetour: false, forcedFullDissertative: false };
    }
    if (isBoss) {
      return {
        lessonId: lesson.id,
        unlocked: true,
        blockedByDetour: false,
        forcedFullDissertative: lessons.slice(0, idx).some((p) => !p.completed),
      };
    }
    return { lessonId: lesson.id, unlocked: false, blockedByDetour: false, forcedFullDissertative: false };
  });
}

// ---------- PDF EXTRACTION (IN BROWSER) ----------
async function extractPdfRange(file: File, startPage?: number, endPage?: number) {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjsLib.getDocument({ data }).promise;
  try {
    const totalPages = doc.numPages;
    const from = Math.max(1, Math.min(startPage || 1, totalPages));
    const to = Math.max(from, Math.min(endPage || from + 14, totalPages));
    let text = '';
    for (let p = from; p <= to; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const pageText = tc.items.map((it: any) => it.str || '').join(' ').replace(/\s+/g, ' ').trim();
      page.cleanup();
      if (pageText.length > 30) {
        const block = `\n\n--- [PÁGINA ${p}] ---\n${pageText}`;
        if (text.length + block.length > 22000) break;
        text += block;
      }
    }
    return { totalPages, pageStart: from, pageEnd: to, text: text.trim() };
  } finally {
    await (doc as any).destroy?.();
  }
}

async function uploadPdfToGemini(file: File, displayName: string): Promise<StoredGeminiFile> {
  const apiKey = getSavedGeminiKey();
  const startResp = await fetch('https://generativelanguage.googleapis.com/upload/v1beta/files', {
    method: 'POST',
    headers: {
      'x-goog-api-key': apiKey,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(file.size),
      'X-Goog-Upload-Header-Content-Type': 'application/pdf',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: displayName } }),
  });
  if (!startResp.ok) throw new Error(`Erro ao enviar PDF para IA (${startResp.status}).`);
  const uploadUrl = startResp.headers.get('x-goog-upload-url');
  if (!uploadUrl) throw new Error('API Gemini não retornou URL de upload.');

  const upResp = await fetch(uploadUrl, {
    method: 'POST',
    headers: { 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' },
    body: file,
  });
  if (!upResp.ok) throw new Error(`Falha no upload do PDF (${upResp.status}).`);
  const json = await upResp.json();
  let info = json.file || json;
  for (let i = 0; i < 20 && info.state === 'PROCESSING'; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const chk = await fetch(`https://generativelanguage.googleapis.com/v1beta/${info.name}`, {
      headers: { 'x-goog-api-key': apiKey },
    });
    if (chk.ok) info = await chk.json();
  }
  return { uri: info.uri, name: info.name, mimeType: info.mimeType || 'application/pdf', uploadedAt: new Date().toISOString() };
}

// ---------- GEMINI HELPERS ----------
function extractJson(raw: string): any {
  const t = raw.trim();
  if (t.startsWith('{')) return JSON.parse(t);
  const f = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (f) return JSON.parse(f[1].trim());
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a !== -1 && b > a) return JSON.parse(t.slice(a, b + 1));
  throw new Error('Resposta da IA sem JSON válido.');
}

async function callGeminiJson(parts: any[], temperature = 0.45): Promise<{ parsed: any; model: string }> {
  const apiKey = getSavedGeminiKey();
  if (!apiKey) throw new Error('Informe sua chave da API Gemini nas configurações.');
  let lastErr: Error | null = null;
  for (const model of MODEL_CHAIN) {
    try {
      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { temperature, responseMimeType: 'application/json' },
        }),
      });
      if (!resp.ok) throw new Error(`Gemini ${model} (${resp.status})`);
      const data = await resp.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('Resposta vazia.');
      return { parsed: extractJson(text), model };
    } catch (err) {
      lastErr = err as Error;
    }
  }
  throw lastErr || new Error('Todos os modelos Gemini falharam.');
}

function shuffleOptions(options: string[], correctIndex: number) {
  const tagged = options.map((text, idx) => ({ text, ok: idx === correctIndex }));
  for (let i = tagged.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [tagged[i], tagged[j]] = [tagged[j], tagged[i]];
  }
  return { options: tagged.map((x) => x.text), correctIndex: Math.max(0, tagged.findIndex((x) => x.ok)) };
}

function computeTarget(pageStart: number, pageEnd: number, charLen: number, density: string) {
  if (density === 'curta') return { reg: 2, total: 3 };
  if (density === 'media') return { reg: 5, total: 6 };
  if (density === 'completa') return { reg: 9, total: 10 };
  if (pageEnd - pageStart + 1 >= 10 || charLen >= 14000) return { reg: 9, total: 10 };
  if (pageEnd - pageStart + 1 >= 5 || charLen >= 5500) return { reg: 5, total: 6 };
  return { reg: 2, total: 3 };
}

function normalizeQuestion(q: any, fallbackDiff: Difficulty, fallbackPage: string): Question | null {
  if (!q?.prompt) return null;
  const qType = q.questionType === 'dissertativa' ? 'dissertativa' : 'multipla';
  const diff: Difficulty = q.difficulty === 'basica' || q.difficulty === 'mediana' || q.difficulty === 'dificil' ? q.difficulty : fallbackDiff;
  const base = {
    id: randId('q'),
    questionType: qType as 'multipla' | 'dissertativa',
    difficulty: qType === 'dissertativa' && diff === 'basica' ? 'mediana' : diff,
    timerSeconds: qType === 'dissertativa' ? (diff === 'dificil' ? 120 : 90) : diff === 'basica' ? 30 : diff === 'dificil' ? 90 : 60,
    prompt: String(q.prompt).trim(),
    explanation: String(q.explanation || 'Revise os conceitos da lição.').trim(),
    pageRef: String(q.pageRef || fallbackPage).trim(),
    professorQuipCorrect: String(q.professorQuipCorrect || 'Muito bem!').trim(),
    professorQuipHard: String(q.professorQuipHard || 'Espetacular! Gabaritou difícil!').trim(),
    professorQuipWrong: String(q.professorQuipWrong || 'Quase lá — revise com calma.').trim(),
    professorQuipSilly: String(q.professorQuipSilly || 'Ôpa! Erro bobo nessa básica, hein!').trim(),
  };
  if (qType === 'dissertativa') {
    return {
      ...base,
      options: [],
      correctIndex: 0,
      expectedPoints: Array.isArray(q.expectedPoints) ? q.expectedPoints.map(String) : [base.explanation],
      modelAnswer: String(q.modelAnswer || base.explanation).trim(),
    };
  }
  const opts = Array.isArray(q.options) ? q.options.map((o: any) => String(o).trim()).filter(Boolean).slice(0, 4) : [];
  if (opts.length < 2) return null;
  const ci = Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < opts.length ? q.correctIndex : 0;
  const sh = shuffleOptions(opts, ci);
  return { ...base, options: sh.options, correctIndex: sh.correctIndex };
}

function normalizeLesson(raw: any, unitNum: number, idx: number, isLast: boolean, pStart: number, pEnd: number, isDetour = false): Lesson {
  const pageRef = String(raw.pageRef || `Págs. ${pStart}-${pEnd}`).trim();
  const teachings: TeachingCard[] = (Array.isArray(raw.teachings) ? raw.teachings : []).slice(0, 3).map((t: any) => {
    let table: TeachingTable | null = null;
    if (t.table?.headers?.length >= 2 && t.table?.rows?.length > 0) {
      table = { caption: t.table.caption || '', headers: t.table.headers.map(String), rows: t.table.rows.map((r: any) => r.map(String)) };
    }
    let visualExample: VisualExample | null = null;
    if (t.visualExample?.steps?.length >= 2) {
      visualExample = {
        title: String(t.visualExample.title || 'Etapas'),
        style: t.visualExample.style === 'timeline' ? 'timeline' : 'flow',
        steps: t.visualExample.steps.slice(0, 5).map((s: any, i: number) => ({
          icon: String(s.icon || 'zap'),
          label: String(s.label || `Etapa ${i + 1}`),
          detail: String(s.detail || ''),
          color: String(s.color || '#38bdf8'),
        })),
      };
    }
    return {
      title: String(t.title || 'Conceito'),
      content: String(t.content || ''),
      example: t.example ? String(t.example) : '',
      table,
      visualExample,
      keyTakeaway: String(t.keyTakeaway || ''),
    };
  });
  const questions = (Array.isArray(raw.questions) ? raw.questions : [])
    .map((q: any) => normalizeQuestion(q, idx === 0 ? 'basica' : isLast ? 'dificil' : 'mediana', pageRef))
    .filter(Boolean) as Question[];
  const type = isDetour ? 'reinforcement' : raw.type === 'boss' || isLast ? 'boss' : raw.type === 'review' ? 'review' : 'lesson';
  return {
    id: randId(isDetour ? 'detour' : 'les'),
    order: idx + 1,
    type,
    isDetour,
    title: String(raw.title || `Lição ${idx + 1}`),
    description: String(raw.description || 'Domine este tópico.'),
    pageRef,
    xpReward: type === 'boss' ? 160 : isDetour ? 95 : 65 + Math.min(60, idx * 8),
    teachings,
    questions,
    completed: false,
    bestScore: 0,
    stars: 0,
    attempts: 0,
  };
}

function unitPrompt(courseTitle: string, unitNum: number, pStart: number, pEnd: number, text: string, target: { reg: number; total: number }, hint = '') {
  return `Você é um professor universitário brasileiro exigente, brilhante e didático. Crie a Unidade ${unitNum} de "${courseTitle}" (págs. ${pStart}-${pEnd}). ${hint ? `Foco: ${hint}` : ''}
${text ? `TEXTO DO PDF:\n"""${text}"""` : 'Leia VISUALMENTE as páginas indicadas do PDF anexado (incluindo tabelas e diagramas).'}
Gere EXATAMENTE ${target.total} lições (${target.reg} lições/revisões + 1 Desafio Final "boss").
Cada lição: 1-2 ensinamentos profundos com "content", "example", "table" (OBRIGATÓRIO se citar tabela, senão null), "visualExample" (diagrama flow/timeline com 3-4 steps), "keyTakeaway".
Questões: 3-4 por lição (múltipla escolha plausível sem pegadinha óbvia + 1 dissertativa com expectedPoints e modelAnswer). Distribua correctIndex entre 0,1,2,3.
Responda APENAS JSON: {"title":"","subtitle":"","lessons":[{"type":"lesson|review|boss","title":"","description":"","pageRef":"","teachings":[...],"questions":[...]}]}`;
}

async function generateUnit(file: File | null, geminiFile: StoredGeminiFile | null, title: string, unitNum: number, pStart: number, pEnd: number, density: string, hint = '') {
  let text = '';
  let totalPages = pEnd;
  let isScanned = false;
  let usedGf = geminiFile;

  if (file) {
    try {
      const ext = await extractPdfRange(file, pStart, pEnd);
      totalPages = ext.totalPages;
      text = ext.text;
    } catch {
      text = '';
    }
  }
  const target = computeTarget(pStart, pEnd, text.length, density);
  let parts: any[];
  if (text.length >= 250) {
    parts = [{ text: unitPrompt(title, unitNum, pStart, Math.min(pEnd, totalPages), text, target, hint) }];
  } else {
    isScanned = true;
    if (!usedGf?.uri && file) usedGf = await uploadPdfToGemini(file, title);
    if (!usedGf?.uri) throw new Error('Reenvie o PDF para ler as páginas escaneadas.');
    parts = [
      { fileData: { mimeType: usedGf.mimeType, fileUri: usedGf.uri } },
      { text: unitPrompt(title, unitNum, pStart, Math.min(pEnd, totalPages), '', target, hint) },
    ];
  }
  const { parsed, model } = await callGeminiJson(parts, 0.5);
  const rawLessons = (Array.isArray(parsed?.lessons) ? parsed.lessons : []).slice(0, 12);
  const palette = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];
  const unit: Unit = {
    id: randId('unit'),
    number: unitNum,
    title: String(parsed.title || `Unidade ${unitNum}`),
    subtitle: String(parsed.subtitle || `Págs. ${pStart}-${pEnd}`),
    pageStart: pStart,
    pageEnd: Math.min(pEnd, totalPages),
    color: palette[(unitNum - 1) % palette.length],
    lessons: rawLessons.map((l: any, i: number) => normalizeLesson(l, unitNum, i, i === rawLessons.length - 1, pStart, pEnd)).filter((l: Lesson) => l.questions.length > 0),
  };
  return { unit, totalPages, isScanned, geminiFile: usedGf, modelUsed: isScanned ? `${model} (visão PDF)` : model };
}

// ---------- NEURAL TTS (DIRECT FROM DEVICE) ----------
function pcmToWavBlob(base64Pcm: string, sampleRate = 24000): Blob {
  const bin = atob(base64Pcm);
  const pcm = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) pcm[i] = bin.charCodeAt(i);
  const buf = new ArrayBuffer(44 + pcm.length);
  const v = new DataView(buf);
  const ws = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); v.setUint32(4, 36 + pcm.length, true); ws(8, 'WAVE');
  ws(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  ws(36, 'data'); v.setUint32(40, pcm.length, true);
  new Uint8Array(buf, 44).set(pcm);
  return new Blob([buf], { type: 'audio/wav' });
}

export async function synthesizeLocalSpeech(text: string): Promise<Blob> {
  const apiKey = getSavedGeminiKey();
  if (!apiKey) throw new Error('Sem chave Gemini');
  const prompt = `Fale em português do Brasil como um professor universitário carismático, fluido e natural:\n\n${text.slice(0, 1600)}`;
  const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Orus' } } },
      },
    }),
  });
  if (!resp.ok) throw new Error(`TTS falhou (${resp.status})`);
  const json = await resp.json();
  const inline = json?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!inline?.data) throw new Error('Áudio vazio');
  const rate = Number(String(inline.mimeType || '').match(/rate=(\d+)/i)?.[1]) || 24000;
  return pcmToWavBlob(inline.data, rate);
}

// ---------- PUBLIC LOCAL API ----------
export const localApi = {
  getState: async (): Promise<AppState> => buildState(loadDb()),
  getLocalPdfs: async () => ({ pdfs: [] }),
  getCourse: async (id: string) => {
    const c = loadDb().courses.find((x) => x.id === id);
    if (!c) throw new Error('Curso não encontrado.');
    return { course: c as Course };
  },

  uploadPdf: async (fd: FormData) => {
    const file = fd.get('pdf') as File;
    if (!file) throw new Error('Selecione um arquivo PDF.');
    const title = String(fd.get('title') || '').trim() || file.name.replace(/\.pdf$/i, '');
    const pStart = Number(fd.get('startPage')) || 1;
    const pEnd = Number(fd.get('endPage')) || pStart + 14;
    const density = String(fd.get('density') || 'auto');

    const { unit, totalPages, isScanned, geminiFile, modelUsed } = await generateUnit(file, null, title, 1, pStart, pEnd, density);
    const db = loadDb();
    const course: StoredCourse = {
      id: randId('course'), title, fileName: file.name, totalPages, outline: [],
      lastGeneratedPage: unit.pageEnd, modelUsed, isScanned, geminiFile, createdAt: new Date().toISOString(), units: [unit],
    };
    await storePdfBlob(course.id, file);
    db.courses.unshift(course);
    db.profile.activeCourseId = course.id;
    const newlyUnlockedBadges = checkGlobalBadges(db);
    saveDb(db);
    return { course: course as Course, newlyUnlockedBadges, state: buildState(db) };
  },

  generateNextUnit: async (courseId: string, payload: { startPage?: number; endPage?: number; focusHint?: string; density?: string } = {}) => {
    const db = loadDb();
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) throw new Error('Curso não encontrado.');
    const file = await getPdfBlob(courseId);
    const pStart = payload.startPage || Math.min(course.totalPages, course.lastGeneratedPage + 1);
    const pEnd = payload.endPage || Math.min(course.totalPages, pStart + 14);
    const res = await generateUnit(file, course.geminiFile || null, course.title, course.units.length + 1, pStart, pEnd, payload.density || 'auto', payload.focusHint);
    course.units.push(res.unit);
    if (res.geminiFile) course.geminiFile = res.geminiFile;
    if (res.unit.pageEnd > course.lastGeneratedPage) course.lastGeneratedPage = res.unit.pageEnd;
    saveDb(db);
    return { course: course as Course, state: buildState(db) };
  },

  regenerateUnit: async (courseId: string, unitId: string, focusHint?: string, density = 'auto') => {
    const db = loadDb();
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) throw new Error('Curso não encontrado.');
    const idx = course.units.findIndex((u) => u.id === unitId);
    if (idx === -1) throw new Error('Unidade não encontrada.');
    const old = course.units[idx];
    const file = await getPdfBlob(courseId);
    const res = await generateUnit(file, course.geminiFile || null, course.title, old.number, old.pageStart, old.pageEnd, density, focusHint || old.title);
    res.unit.id = old.id;
    course.units[idx] = res.unit;
    if (res.geminiFile) course.geminiFile = res.geminiFile;
    saveDb(db);
    return { course: course as Course, state: buildState(db) };
  },

  deleteCourse: async (courseId: string) => {
    const db = loadDb();
    db.courses = db.courses.filter((c) => c.id !== courseId);
    if (db.profile.activeCourseId === courseId) db.profile.activeCourseId = db.courses[0]?.id || null;
    saveDb(db);
    return { state: buildState(db) };
  },

  startLesson: async (courseId: string, lessonId: string) => {
    const db = loadDb();
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) throw new Error('Curso não encontrado.');
    for (const unit of course.units) {
      const lesson = unit.lessons.find((l) => l.id === lessonId) as (Lesson & { bossEssayQuestions?: Question[] }) | undefined;
      if (!lesson) continue;
      const access = computeUnitAccess(unit).find((a) => a.lessonId === lessonId);
      if (!access?.unlocked) {
        throw new Error(access?.blockedByDetour ? 'Bloqueado pelo reforço obrigatório!' : 'Conclua o passo anterior primeiro.');
      }
      if (access.forcedFullDissertative) {
        if (!lesson.bossEssayQuestions?.length) {
          const prompt = `O aluno PULOU etapas e entrou no Desafio Final "${lesson.title}" (${course.title}). Crie 4 questões 100% DISSERTATIVAS difíceis cobrindo o tema. JSON: {"questions":[{"questionType":"dissertativa","difficulty":"dificil","prompt":"","expectedPoints":[""],"modelAnswer":"","explanation":"","pageRef":"${lesson.pageRef}"}]}`;
          const { parsed } = await callGeminiJson([{ text: prompt }], 0.45);
          lesson.bossEssayQuestions = (parsed.questions || []).map((q: any) => normalizeQuestion({ ...q, questionType: 'dissertativa', difficulty: 'dificil' }, 'dificil', lesson.pageRef)).filter(Boolean) as Question[];
          saveDb(db);
        }
        return { lesson: { ...lesson, questions: lesson.bossEssayQuestions, forcedFullDissertative: true }, forcedFullDissertative: true };
      }
      return { lesson, forcedFullDissertative: false };
    }
    throw new Error('Lição não encontrada.');
  },

  refreshLessonQuestions: async (courseId: string, lessonId: string) => {
    const db = loadDb();
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) throw new Error('Curso não encontrado.');
    for (const unit of course.units) {
      const lesson = unit.lessons.find((l) => l.id === lessonId);
      if (!lesson) continue;
      const prev = lesson.questions.map((q) => q.prompt).join(' | ');
      const prompt = `Crie 5 questões INÉDITAS e difíceis (4 múltipla escolha sem pegadinha óbvia + 1 dissertativa) para "${lesson.title}" (${course.title}). NÃO repita: ${prev}. JSON: {"questions":[...]}`;
      const { parsed, model } = await callGeminiJson([{ text: prompt }], 0.72);
      lesson.questions = (parsed.questions || []).map((q: any) => normalizeQuestion(q, 'mediana', lesson.pageRef)).filter(Boolean) as Question[];
      saveDb(db);
      return { lesson, course: course as Course, modelUsed: model };
    }
    throw new Error('Lição não encontrada.');
  },

  submitAnswer: async (courseId: string, lessonId: string, payload: { questionId: string; selectedIndex: number | null; textAnswer?: string; timedOut?: boolean; timeSpent: number; currentCombo: number }): Promise<AnswerResponse> => {
    const db = loadDb();
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) throw new Error('Curso não encontrado.');
    let foundUnit: Unit | null = null;
    let foundLesson: (Lesson & { bossEssayQuestions?: Question[] }) | null = null;
    for (const u of course.units) {
      const l = u.lessons.find((x) => x.id === lessonId);
      if (l) { foundUnit = u; foundLesson = l; break; }
    }
    if (!foundUnit || !foundLesson) throw new Error('Lição não encontrada.');
    const q = foundLesson.questions.find((x) => x.id === payload.questionId) || (foundLesson.bossEssayQuestions || []).find((x) => x.id === payload.questionId);
    if (!q) throw new Error('Questão não encontrada.');

    const isDiss = q.questionType === 'dissertativa';
    let isCorrect = false;
    let isSilly = false;
    let dissRes: any = null;

    if (isDiss && !payload.timedOut) {
      const text = String(payload.textAnswer || '').trim();
      if (text.length < 6) {
        dissRes = { score: 0, coveredPoints: [], missingPoints: q.expectedPoints || [q.explanation], feedback: 'Resposta curta demais!', professorMessage: 'Desenvolva melhor sua resposta!' };
        isSilly = true;
      } else {
        const prompt = `Corrija com rigor a resposta dissertativa de "${course.title}".\nEnunciado: ${q.prompt}\nRubrica: ${(q.expectedPoints || []).join('; ')}\nModelo: ${q.modelAnswer}\nAluno: """${text}"""\nJSON: {"score":0-10,"coveredPoints":[""],"missingPoints":[""],"feedback":"","professorMessage":""}`;
        const { parsed } = await callGeminiJson([{ text: prompt }], 0.25);
        const score = Math.max(0, Math.min(10, Number(parsed.score) || 5));
        isCorrect = score >= 6;
        isSilly = score <= 3 && text.length < 60;
        dissRes = { score, coveredPoints: parsed.coveredPoints || [], missingPoints: parsed.missingPoints || [], feedback: parsed.feedback || q.explanation, professorMessage: parsed.professorMessage || (isCorrect ? 'Boa resposta!' : 'Precisa aprofundar.') };
      }
    } else if (!payload.timedOut) {
      isCorrect = Number(payload.selectedIndex) === q.correctIndex;
      isSilly = !isCorrect && q.difficulty === 'basica';
    }

    const isHard = q.difficulty === 'dificil' || isDiss;
    const isFast = isCorrect && !isDiss && payload.timeSpent <= q.timerSeconds * 0.35;
    const today = getTodayLog(db);
    today.questionsAnswered += 1;
    registerStudyActivity(db);

    let xpEarned = 0;
    let newCombo = payload.currentCombo;
    let expression: ProfessorExpression = 'idle';
    let professorMessage = '';
    const badges: Badge[] = [];

    if (isCorrect) {
      today.correct += 1;
      newCombo += 1;
      if (newCombo > db.profile.bestCombo) db.profile.bestCombo = newCombo;
      xpEarned = (isDiss ? Math.round(30 + (dissRes?.score || 7) * 4) : isHard ? 35 : q.difficulty === 'mediana' ? 20 : 12) + (isFast ? 8 : 0);
      db.profile.xp += xpEarned; today.xp += xpEarned;
      if (isHard) { today.hardCorrects += 1; expression = 'correct_hard'; professorMessage = dissRes?.professorMessage || q.professorQuipHard; const b = unlockBadge(db, 'hard_master'); if (b) badges.push(b); }
      else { expression = 'correct'; professorMessage = dissRes?.professorMessage || q.professorQuipCorrect; }
      if (isFast) { const b = unlockBadge(db, 'speed_scholar'); if (b) badges.push(b); }
    } else if (payload.timedOut) {
      today.wrong += 1; today.timeouts += 1; newCombo = 0; expression = 'timeout'; professorMessage = 'Tempo esgotado!';
      if (db.profile.hearts > 0) db.profile.hearts -= 1;
    } else {
      today.wrong += 1; newCombo = 0;
      if (isSilly) { today.sillyErrors += 1; expression = 'wrong_silly'; professorMessage = dissRes?.professorMessage || q.professorQuipSilly; }
      else { expression = 'wrong'; professorMessage = dissRes?.professorMessage || q.professorQuipWrong; }
      if (db.profile.hearts > 0) db.profile.hearts -= 1;
    }

    let weakPoint: WeakPoint | null = null;
    if ((isDiss && dissRes && dissRes.score < 7.5 && dissRes.missingPoints?.length) || (!isCorrect && !isDiss)) {
      weakPoint = {
        id: randId('wp'), courseId: course.id, courseTitle: course.title, unitId: foundUnit.id, unitTitle: foundUnit.title,
        lessonId: foundLesson.id, lessonTitle: foundLesson.title, questionType: q.questionType || 'multipla',
        score: dissRes?.score ?? 0, prompt: q.prompt, missingPoints: isDiss ? dissRes.missingPoints : [q.explanation],
        pageRef: q.pageRef, createdAt: new Date().toISOString(), resolved: false, reinforcementLessonIds: [],
      };
      db.weakPoints.unshift(weakPoint);
    }

    db.questionHistory.unshift({
      id: randId('h'), courseId: course.id, courseTitle: course.title, lessonId: foundLesson.id, lessonTitle: foundLesson.title,
      questionType: q.questionType || 'multipla', difficulty: q.difficulty, timerSeconds: q.timerSeconds, timeSpent: Math.round(payload.timeSpent),
      correct: isCorrect, score: dissRes?.score ?? (isCorrect ? 10 : 0), isSilly, isHard, timedOut: Boolean(payload.timedOut),
      prompt: q.prompt, correctAnswer: isDiss ? q.modelAnswer || q.explanation : q.options[q.correctIndex],
      explanation: dissRes?.feedback || q.explanation, pageRef: q.pageRef, timestamp: new Date().toISOString(),
    });
    badges.push(...checkGlobalBadges(db));
    saveDb(db);

    return {
      questionType: q.questionType, correct: isCorrect, correctIndex: q.correctIndex, explanation: dissRes?.feedback || q.explanation,
      expression, professorMessage, isSilly, isHard, isFast, xpEarned, newCombo, weakPoint,
      dissertative: dissRes ? { score: dissRes.score, coveredPoints: dissRes.coveredPoints, missingPoints: dissRes.missingPoints, modelAnswer: q.modelAnswer || q.explanation } : null,
      newlyUnlockedBadges: badges, state: buildState(db),
    };
  },

  completeLesson: async (courseId: string, lessonId: string, payload: { correctCount: number; totalCount: number; hadLowDissertative?: boolean }): Promise<CompleteLessonResponse> => {
    const db = loadDb();
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) throw new Error('Curso não encontrado.');
    let unit: Unit | null = null;
    let lesson: Lesson | null = null;
    for (const u of course.units) { const l = u.lessons.find((x) => x.id === lessonId); if (l) { unit = u; lesson = l; break; } }
    if (!unit || !lesson) throw new Error('Lição não encontrada.');

    const ratio = Math.max(0, Math.min(1, payload.correctCount / Math.max(1, payload.totalCount)));
    const scorePct = Math.round(ratio * 100);
    const stars = ratio >= 1 ? 3 : ratio >= 0.7 ? 2 : ratio >= 0.4 ? 1 : 0;

    let createdDetours: Lesson[] = [];
    const openWps = db.weakPoints.filter((w) => w.lessonId === lesson!.id && !w.resolved && !w.reinforcementLessonIds.length);
    if (!lesson.isDetour && (scorePct < 65 || payload.hadLowDissertative)) {
      try {
        const pts = [...new Set(openWps.flatMap((w) => w.missingPoints))].slice(0, 5);
        const prompt = `Crie 1 aula de REFORÇO OBRIGATÓRIO para "${course.title}" focada em: ${pts.join('; ') || lesson.title}. Inclua 1 ensinamento com visualExample e 3 questões (2 múltipla + 1 dissertativa). JSON: {"lessons":[{"type":"reinforcement","title":"Reforço: ...","description":"","pageRef":"${lesson.pageRef}","teachings":[...],"questions":[...]}]}`;
        const { parsed } = await callGeminiJson([{ text: prompt }], 0.45);
        createdDetours = (parsed.lessons || []).slice(0, 1).map((l: any, i: number) => normalizeLesson(l, unit!.number, i, false, unit!.pageStart, unit!.pageEnd, true));
        for (const d of createdDetours) d.weakPointIds = openWps.map((w) => w.id);
        for (const w of openWps) w.reinforcementLessonIds = createdDetours.map((d) => d.id);
        const idx = unit.lessons.findIndex((x) => x.id === lesson!.id);
        unit.lessons.splice(lesson.type === 'boss' ? Math.max(0, idx) : idx + 1, 0, ...createdDetours);
      } catch {
        // Non-fatal if quota/offline
      }
    }

    const first = !lesson.completed;
    lesson.attempts += 1;
    if (!(lesson.type === 'boss' && createdDetours.length > 0)) lesson.completed = true;
    if (scorePct > lesson.bestScore) lesson.bestScore = scorePct;
    if (stars > lesson.stars) lesson.stars = stars;

    if (lesson.isDetour) {
      for (const wp of db.weakPoints) {
        if ((lesson.weakPointIds || []).includes(wp.id)) wp.resolved = true;
      }
    }

    const bonusXp = first ? lesson.xpReward : Math.round(lesson.xpReward * 0.4);
    const today = getTodayLog(db);
    today.lessonsCompleted += 1; today.xp += bonusXp; db.profile.xp += bonusXp;
    registerStudyActivity(db);

    const badges: Badge[] = [];
    const fb = unlockBadge(db, 'first_lesson'); if (fb) badges.push(fb);
    if (stars === 3) { const rb = unlockBadge(db, 'redemption'); if (rb) badges.push(rb); }
    const allUnitDone = unit.lessons.every((l) => l.completed);
    if (allUnitDone) { const ub = unlockBadge(db, 'unit_champion'); if (ub) badges.push(ub); }
    badges.push(...checkGlobalBadges(db));
    saveDb(db);

    return {
      bonusXp, stars, scorePct, allUnitDone,
      autoReinforcementsCreated: createdDetours.length,
      autoReinforcementTitles: createdDetours.map((d) => d.title),
      newlyUnlockedBadges: badges, course: course as Course, state: buildState(db),
    };
  },

  addStudyTime: async (seconds: number) => {
    const db = loadDb();
    const today = getTodayLog(db);
    today.seconds += Math.max(0, Math.min(300, seconds));
    registerStudyActivity(db);
    const newlyUnlockedBadges = checkGlobalBadges(db);
    saveDb(db);
    return { ok: true, todaySeconds: today.seconds, newlyUnlockedBadges, state: buildState(db) };
  },

  updateProfile: async (payload: { dailyGoalMinutes?: number; soundEnabled?: boolean; theme?: 'dark' | 'light'; activeCourseId?: string }) => {
    const db = loadDb();
    if (payload.dailyGoalMinutes && ALLOWED_GOALS.includes(payload.dailyGoalMinutes)) db.profile.dailyGoalMinutes = payload.dailyGoalMinutes;
    if (typeof payload.soundEnabled === 'boolean') db.profile.soundEnabled = payload.soundEnabled;
    if (payload.theme === 'dark' || payload.theme === 'light') db.profile.theme = payload.theme;
    if (payload.activeCourseId) db.profile.activeCourseId = payload.activeCourseId;
    const newlyUnlockedBadges = checkGlobalBadges(db);
    saveDb(db);
    return { state: buildState(db), newlyUnlockedBadges };
  },

  refillHearts: async () => {
    const db = loadDb();
    db.profile.hearts = db.profile.maxHearts;
    saveDb(db);
    return { state: buildState(db) };
  },

  getStats: async (): Promise<StatsResponse> => {
    const db = loadDb();
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const dt = new Date(); dt.setDate(dt.getDate() - i);
      const log = db.studyLog[todayKey(dt)] || { seconds: 0, xp: 0, correct: 0, wrong: 0, lessonsCompleted: 0 };
      days.push({
        date: todayKey(dt),
        label: dt.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''),
        minutes: Math.round((log.seconds / 60) * 10) / 10,
        xp: log.xp || 0, correct: log.correct || 0, wrong: log.wrong || 0, lessonsCompleted: log.lessonsCompleted || 0,
      });
    }
    const byDifficulty = {
      basica: { total: 0, correct: 0, avgTime: 0, accuracy: 0 },
      mediana: { total: 0, correct: 0, avgTime: 0, accuracy: 0 },
      dificil: { total: 0, correct: 0, avgTime: 0, accuracy: 0 },
    };
    let sillyTotal = 0; let timeoutTotal = 0;
    const sums = { basica: 0, mediana: 0, dificil: 0 };
    for (const h of db.questionHistory) {
      byDifficulty[h.difficulty].total += 1;
      if (h.correct) byDifficulty[h.difficulty].correct += 1;
      sums[h.difficulty] += h.timeSpent || 0;
      if (h.isSilly) sillyTotal += 1;
      if (h.timedOut) timeoutTotal += 1;
    }
    (['basica', 'mediana', 'dificil'] as const).forEach((k) => {
      const b = byDifficulty[k];
      b.avgTime = b.total ? Math.round(sums[k] / b.total) : 0;
      b.accuracy = b.total ? Math.round((b.correct / b.total) * 100) : 0;
    });
    return { days, byDifficulty, sillyTotal, timeoutTotal, totalAnswered: db.questionHistory.length, recentMistakes: db.questionHistory.filter((h) => !h.correct).slice(0, 12) };
  },

  exportBackupJson: () => {
    const db = loadDb();
    return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), data: db }, null, 2);
  },

  importBackup: async (raw: any) => {
    const data = raw?.data || raw;
    if (!data?.profile) throw new Error('Backup inválido.');
    saveDb({ ...defaultDb(), ...data });
    return { ok: true, state: buildState(loadDb()) };
  },
};
