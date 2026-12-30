import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

export const ALLOWED_GOALS = [10, 20, 30, 60, 120, 180];

export const BADGE_CATALOG = [
  {
    id: 'first_lesson',
    title: 'Primeira Aula',
    description: 'Concluiu sua primeira lição no Daigaku no Benkyō.',
    icon: 'graduation',
    color: '#38bdf8',
    rarity: 'comum',
  },
  {
    id: 'goal_crusher',
    title: 'Meta Batida',
    description: 'Atingiu 100% da sua meta diária de estudo.',
    icon: 'target',
    color: '#10b981',
    rarity: 'rara',
  },
  {
    id: 'hard_master',
    title: 'Mestre da Prova',
    description: 'Acertou uma questão difícil (1m30) e impressionou o Professor.',
    icon: 'crown',
    color: '#f59e0b',
    rarity: 'epica',
  },
  {
    id: 'combo_5',
    title: 'Em Chamas',
    description: 'Acertou 5 questões seguidas sem errar.',
    icon: 'flame',
    color: '#f97316',
    rarity: 'rara',
  },
  {
    id: 'streak_3',
    title: 'Ritmo Acadêmico',
    description: 'Manteve uma sequência de 3 dias seguidos de estudo.',
    icon: 'calendar',
    color: '#a78bfa',
    rarity: 'rara',
  },
  {
    id: 'streak_7',
    title: 'Ofensiva de Ouro',
    description: '7 dias consecutivos estudando com o Professor.',
    icon: 'star',
    color: '#eab308',
    rarity: 'lendaria',
  },
  {
    id: 'pdf_explorer',
    title: 'Explorador de PDF',
    description: 'Transformou seu primeiro PDF da faculdade em uma trilha.',
    icon: 'book',
    color: '#6366f1',
    rarity: 'comum',
  },
  {
    id: 'speed_scholar',
    title: 'Mente Rápida',
    description: 'Acertou uma questão usando menos de 35% do tempo disponível.',
    icon: 'zap',
    color: '#06b6d4',
    rarity: 'rara',
  },
  {
    id: 'redemption',
    title: 'Sem Erro Bobo',
    description: 'Concluiu uma lição com 100% de acerto (3 estrelas).',
    icon: 'shield',
    color: '#22c55e',
    rarity: 'epica',
  },
  {
    id: 'unit_champion',
    title: 'Unidade Dominada',
    description: 'Concluiu todas as lições de uma unidade completa.',
    icon: 'trophy',
    color: '#f59e0b',
    rarity: 'lendaria',
  },
  {
    id: 'xp_500',
    title: 'Calouro Aplicado',
    description: 'Alcançou 500 XP acumulados.',
    icon: 'award',
    color: '#ec4899',
    rarity: 'rara',
  },
  {
    id: 'xp_1500',
    title: 'Veterano Honrado',
    description: 'Alcançou 1.500 XP acumulados.',
    icon: 'gem',
    color: '#fbbf24',
    rarity: 'lendaria',
  },
];

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function yesterdayKey() {
  const dt = new Date();
  dt.setDate(dt.getDate() - 1);
  return todayKey(dt);
}

export function defaultDb() {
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
    badges: {}, // badgeId -> unlockedAt ISO string
    studyLog: {}, // YYYY-MM-DD -> stats
    courses: [],
    questionHistory: [], // capped at last 300 entries
    weakPoints: [], // deepening report items generated automatically by Professor
  };
}

let dbCache = null;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadDb() {
  if (dbCache) return dbCache;
  ensureDir();
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
      const base = defaultDb();
      dbCache = {
        ...base,
        ...raw,
        profile: { ...base.profile, ...(raw.profile || {}) },
        badges: raw.badges || {},
        studyLog: raw.studyLog || {},
        courses: Array.isArray(raw.courses) ? raw.courses : [],
        questionHistory: Array.isArray(raw.questionHistory) ? raw.questionHistory : [],
        weakPoints: Array.isArray(raw.weakPoints) ? raw.weakPoints : [],
      };
      return dbCache;
    } catch (err) {
      console.error('Erro ao ler db.json, criando backup e reiniciando:', err.message);
      fs.copyFileSync(DB_PATH, `${DB_PATH}.bak`);
    }
  }
  dbCache = defaultDb();
  saveDb();
  return dbCache;
}

export function saveDb() {
  ensureDir();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(dbCache, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function getTodayLog(db = loadDb()) {
  const key = todayKey();
  if (!db.studyLog[key]) {
    db.studyLog[key] = {
      seconds: 0,
      xp: 0,
      lessonsCompleted: 0,
      questionsAnswered: 0,
      correct: 0,
      wrong: 0,
      sillyErrors: 0,
      hardCorrects: 0,
      timeouts: 0,
    };
  }
  return db.studyLog[key];
}

export function computeLevel(xp) {
  // Progressive leveling: 150 XP for Lv2, growing smoothly
  let level = 1;
  let remaining = xp;
  while (remaining >= level * 150) {
    remaining -= level * 150;
    level += 1;
  }
  return {
    level,
    xpIntoLevel: remaining,
    xpForNextLevel: level * 150,
  };
}

export function refreshStreak(db = loadDb()) {
  const last = db.profile.lastStudyDate;
  if (!last) {
    db.profile.streak = 0;
    return;
  }
  const today = todayKey();
  const yesterday = yesterdayKey();
  if (last !== today && last !== yesterday) {
    db.profile.streak = 0;
  }
}

export function registerStudyActivity(db) {
  const today = todayKey();
  const yesterday = yesterdayKey();
  if (db.profile.lastStudyDate === today) {
    return;
  }
  if (db.profile.lastStudyDate === yesterday) {
    db.profile.streak = (db.profile.streak || 0) + 1;
  } else {
    db.profile.streak = 1;
  }
  db.profile.lastStudyDate = today;
  if (db.profile.streak > (db.profile.longestStreak || 0)) {
    db.profile.longestStreak = db.profile.streak;
  }
}

export function unlockBadge(db, badgeId) {
  if (db.badges[badgeId]) return null;
  const def = BADGE_CATALOG.find((b) => b.id === badgeId);
  if (!def) return null;
  const unlockedAt = new Date().toISOString();
  db.badges[badgeId] = unlockedAt;
  return { ...def, unlockedAt };
}

export function checkGlobalBadges(db) {
  const unlocked = [];
  const tryUnlock = (id) => {
    const res = unlockBadge(db, id);
    if (res) unlocked.push(res);
  };

  if (db.courses.length >= 1) tryUnlock('pdf_explorer');
  if (db.profile.xp >= 500) tryUnlock('xp_500');
  if (db.profile.xp >= 1500) tryUnlock('xp_1500');
  if (db.profile.streak >= 3) tryUnlock('streak_3');
  if (db.profile.streak >= 7) tryUnlock('streak_7');
  if (db.profile.bestCombo >= 5) tryUnlock('combo_5');

  const todayLog = getTodayLog(db);
  if (todayLog.seconds >= db.profile.dailyGoalMinutes * 60) {
    tryUnlock('goal_crusher');
  }

  return unlocked;
}

export function buildMissions(db) {
  const today = getTodayLog(db);
  const goalSec = db.profile.dailyGoalMinutes * 60;
  return [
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
  ];
}

export function computeUnitAccess(unit) {
  const lessons = unit?.lessons || [];
  const firstOpenDetourIdx = lessons.findIndex(
    (l) => (l.isDetour || l.type === 'reinforcement') && !l.completed,
  );
  const firstPendingIdx = lessons.findIndex((l) => !l.completed);

  return lessons.map((lesson, idx) => {
    const isDetour = Boolean(lesson.isDetour || lesson.type === 'reinforcement');
    const isBoss = lesson.type === 'boss';

    // If there is ANY incomplete reinforcement detour, ALL steps (including Boss!)
    // except the active reinforcement itself are strictly LOCKED!
    if (firstOpenDetourIdx !== -1) {
      const unlocked = lesson.completed || idx === firstOpenDetourIdx;
      return {
        lessonId: lesson.id,
        unlocked,
        blockedByDetour: !unlocked,
        forcedFullDissertative: false,
      };
    }

    // Completed lessons can always be reviewed
    if (lesson.completed) {
      return {
        lessonId: lesson.id,
        unlocked: true,
        blockedByDetour: false,
        forcedFullDissertative: false,
      };
    }

    // Strictly ONE uncompleted step at a time...
    if (idx === firstPendingIdx) {
      return {
        lessonId: lesson.id,
        unlocked: true,
        blockedByDetour: false,
        forcedFullDissertative: false,
      };
    }

    // ...EXCEPT the final Boss Challenge: allowed to skip ahead,
    // BUT if ANY previous step is incomplete, the Boss becomes 100% DISSERTATIVE!
    if (isBoss) {
      const hasSkippedPrevious = lessons.slice(0, idx).some((prev) => !prev.completed);
      return {
        lessonId: lesson.id,
        unlocked: true,
        blockedByDetour: false,
        forcedFullDissertative: hasSkippedPrevious,
      };
    }

    return {
      lessonId: lesson.id,
      unlocked: false,
      blockedByDetour: false,
      forcedFullDissertative: false,
    };
  });
}

export function shouldTriggerAutoReinforcement({ scorePct, hadLowDissertative, isDetour }) {
  if (isDetour) return false;
  return scorePct < 65 || Boolean(hadLowDissertative);
}

export function serializeCourseSummary(course) {
  const totalLessons = course.units.reduce((acc, u) => acc + u.lessons.length, 0);
  const completedLessons = course.units.reduce(
    (acc, u) => acc + u.lessons.filter((l) => l.completed).length,
    0,
  );
  return {
    id: course.id,
    title: course.title,
    fileName: course.fileName,
    totalPages: course.totalPages,
    lastGeneratedPage: course.lastGeneratedPage,
    unitsCount: course.units.length,
    totalLessons,
    completedLessons,
    createdAt: course.createdAt,
  };
}
