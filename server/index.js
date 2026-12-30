import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import {
  ALLOWED_GOALS,
  BADGE_CATALOG,
  buildMissions,
  checkGlobalBadges,
  computeLevel,
  computeUnitAccess,
  getTodayLog,
  loadDb,
  refreshStreak,
  registerStudyActivity,
  saveDb,
  serializeCourseSummary,
  shouldTriggerAutoReinforcement,
  todayKey,
  unlockBadge,
} from './store.js';
import { extractPagesRange, findMeaningfulChunk, inspectPdf } from './pdfService.js';
import {
  convertQuestionsToDissertative,
  generateFreshQuestionsForLesson,
  generateReinforcementLessons,
  generateUnitFromPdfFile,
  generateUnitFromText,
  gradeDissertativeAnswer,
  isGeminiConfigured,
  uploadPdfToGeminiFiles,
} from './geminiService.js';
import { synthesizeProfessorSpeech } from './ttsService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const CLIENT_DIST = path.join(PROJECT_ROOT, 'client', 'dist');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const safeBase = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${safeBase}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
      cb(null, true);
    } else {
      cb(new Error('Envie apenas arquivos PDF.'));
    }
  },
});

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

function formatTitleFromFile(fileName) {
  return path
    .basename(fileName, path.extname(fileName))
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildStatePayload(db) {
  refreshStreak(db);
  const levelInfo = computeLevel(db.profile.xp);
  const today = getTodayLog(db);
  const badges = BADGE_CATALOG.map((b) => ({
    ...b,
    unlocked: Boolean(db.badges[b.id]),
    unlockedAt: db.badges[b.id] || null,
  }));

  return {
    geminiReady: isGeminiConfigured(),
    profile: {
      ...db.profile,
      ...levelInfo,
    },
    allowedGoals: ALLOWED_GOALS,
    today,
    missions: buildMissions(db),
    badges,
    courses: db.courses.map(serializeCourseSummary),
    weakPoints: (db.weakPoints || []).slice(0, 60),
  };
}

function findLesson(db, courseId, lessonId) {
  const course = db.courses.find((c) => c.id === courseId);
  if (!course) return null;
  for (const unit of course.units) {
    const lesson = unit.lessons.find((l) => l.id === lessonId);
    if (lesson) return { course, unit, lesson };
  }
  return null;
}

// ---------- HEALTH & STATE ----------

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiReady: isGeminiConfigured(),
    timestamp: new Date().toISOString(),
  });
});

// Natural Neural Professor Voice TTS (Gemini 2.5 Flash Preview TTS + WAV disk cache)
app.post('/api/tts', async (req, res) => {
  try {
    const text = String(req.body?.text || '').trim();
    if (!text) return res.status(400).json({ error: 'Texto vazio.' });
    const voice = req.body?.voice ? String(req.body.voice) : undefined;
    const { wavBuffer, cached } = await synthesizeProfessorSpeech(text, voice);
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('X-TTS-Cached', cached ? '1' : '0');
    res.send(wavBuffer);
  } catch (err) {
    console.warn('[tts]', err.message);
    res.status(502).json({ error: err.message });
  }
});

app.get('/api/report', (_req, res) => {
  const db = loadDb();
  res.json({
    weakPoints: db.weakPoints || [],
    openCount: (db.weakPoints || []).filter((w) => !w.resolved).length,
    resolvedCount: (db.weakPoints || []).filter((w) => w.resolved).length,
  });
});

app.get('/api/state', (_req, res) => {
  const db = loadDb();
  res.json(buildStatePayload(db));
});

// ---------- LOCAL PDF DISCOVERY ----------

app.get('/api/local-pdfs', (_req, res) => {
  try {
    const entries = fs.readdirSync(PROJECT_ROOT, { withFileTypes: true });
    const pdfs = entries
      .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.pdf'))
      .map((e) => {
        const fullPath = path.join(PROJECT_ROOT, e.name);
        const stat = fs.statSync(fullPath);
        return {
          fileName: e.name,
          title: formatTitleFromFile(e.name),
          sizeBytes: stat.size,
          modifiedAt: stat.mtime.toISOString(),
        };
      });
    res.json({ pdfs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/local-pdfs/inspect', async (req, res) => {
  try {
    const fileName = path.basename(String(req.body?.fileName || ''));
    const fullPath = path.join(PROJECT_ROOT, fileName);
    if (!fileName || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'PDF local não encontrado na pasta do projeto.' });
    }
    const info = await inspectPdf(fullPath);
    res.json({ fileName, title: formatTitleFromFile(fileName), ...info });
  } catch (err) {
    console.error('[inspect]', err);
    res.status(500).json({ error: err.message });
  }
});

// ---------- COURSE CREATION & GENERATION ----------

async function generateUnitSmart({ filePath, courseTitle, unitNumber, startPage, endPage, focusHint, density = 'auto', existingGeminiFile }) {
  const info = await inspectPdf(filePath);
  const chunk =
    startPage && endPage
      ? await extractPagesRange(filePath, startPage, endPage)
      : await findMeaningfulChunk(filePath, info.firstContentPage, 14);

  // If the PDF has rich selectable text, use fast extracted text mode
  if (chunk.text && chunk.text.trim().length >= 250) {
    const res = await generateUnitFromText({
      courseTitle,
      unitNumber,
      pageStart: chunk.actualStart,
      pageEnd: chunk.actualEnd,
      text: chunk.text,
      focusHint,
      density,
    });
    return {
      ...res,
      info,
      pageStart: chunk.actualStart,
      pageEnd: chunk.actualEnd,
      geminiFile: existingGeminiFile || null,
      isScanned: false,
    };
  }

  // Otherwise, automatically use Gemini Files API multimodal vision (handles scanned/image PDFs!)
  const pageStart = startPage || info.firstContentPage || 1;
  const pageEnd = endPage || Math.min(info.totalPages, pageStart + 11);

  let geminiFile = existingGeminiFile || null;
  if (!geminiFile?.uri) {
    geminiFile = await uploadPdfToGeminiFiles(filePath, courseTitle);
  }

  try {
    const res = await generateUnitFromPdfFile({
      courseTitle,
      unitNumber,
      pageStart,
      pageEnd,
      fileUri: geminiFile.uri,
      mimeType: geminiFile.mimeType || 'application/pdf',
      focusHint,
      density,
    });
    return {
      ...res,
      info,
      pageStart,
      pageEnd,
      geminiFile,
      isScanned: true,
    };
  } catch (err) {
    // Retry once with a fresh upload in case cached Gemini file expired (>48h)
    if (existingGeminiFile?.uri) {
      geminiFile = await uploadPdfToGeminiFiles(filePath, courseTitle);
      const res = await generateUnitFromPdfFile({
        courseTitle,
        unitNumber,
        pageStart,
        pageEnd,
        fileUri: geminiFile.uri,
        mimeType: geminiFile.mimeType || 'application/pdf',
        focusHint,
        density,
      });
      return { ...res, info, pageStart, pageEnd, geminiFile, isScanned: true };
    }
    throw err;
  }
}

app.post('/api/courses/from-local', async (req, res) => {
  try {
    const fileName = path.basename(String(req.body?.fileName || ''));
    const fullPath = path.join(PROJECT_ROOT, fileName);
    if (!fileName || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'PDF local não encontrado.' });
    }

    const customTitle = String(req.body?.title || '').trim();
    const startPage = req.body?.startPage ? Number(req.body.startPage) : null;
    const endPage = req.body?.endPage ? Number(req.body.endPage) : null;
    const focusHint = String(req.body?.focusHint || '').trim();
    const density = String(req.body?.density || 'auto');
    const title = customTitle || formatTitleFromFile(fileName);

    const { unit, modelUsed, info, pageEnd, geminiFile, isScanned } = await generateUnitSmart({
      filePath: fullPath,
      courseTitle: title,
      unitNumber: 1,
      startPage,
      endPage,
      focusHint,
      density,
    });

    const db = loadDb();
    const course = {
      id: `course-${crypto.randomBytes(4).toString('hex')}`,
      title,
      fileName,
      filePath: fullPath,
      totalPages: info.totalPages,
      outline: info.outline || [],
      lastGeneratedPage: pageEnd,
      modelUsed,
      isScanned,
      geminiFile,
      createdAt: new Date().toISOString(),
      units: [unit],
    };

    db.courses.unshift(course);
    db.profile.activeCourseId = course.id;
    const newlyUnlockedBadges = checkGlobalBadges(db);
    saveDb();

    res.json({ course, newlyUnlockedBadges, state: buildStatePayload(db) });
  } catch (err) {
    console.error('[from-local]', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/courses/upload', upload.single('pdf'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Nenhum arquivo PDF recebido.' });
    }
    const fullPath = req.file.path;
    const title = String(req.body?.title || '').trim() || formatTitleFromFile(req.file.originalname);
    const startPage = req.body?.startPage ? Number(req.body.startPage) : null;
    const endPage = req.body?.endPage ? Number(req.body.endPage) : null;
    const density = String(req.body?.density || 'auto');

    const { unit, modelUsed, info, pageEnd, geminiFile, isScanned } = await generateUnitSmart({
      filePath: fullPath,
      courseTitle: title,
      unitNumber: 1,
      startPage,
      endPage,
      focusHint: '',
      density,
    });

    const db = loadDb();
    const course = {
      id: `course-${crypto.randomBytes(4).toString('hex')}`,
      title,
      fileName: req.file.originalname,
      filePath: fullPath,
      totalPages: info.totalPages,
      outline: info.outline || [],
      lastGeneratedPage: pageEnd,
      modelUsed,
      isScanned,
      geminiFile,
      createdAt: new Date().toISOString(),
      units: [unit],
    };

    db.courses.unshift(course);
    db.profile.activeCourseId = course.id;
    const newlyUnlockedBadges = checkGlobalBadges(db);
    saveDb();

    res.json({ course, newlyUnlockedBadges, state: buildStatePayload(db) });
  } catch (err) {
    console.error('[upload]', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/courses/:id', (req, res) => {
  const db = loadDb();
  const course = db.courses.find((c) => c.id === req.params.id);
  if (!course) return res.status(404).json({ error: 'Curso não encontrado.' });
  res.json({ course });
});

app.post('/api/courses/:id/generate-unit', async (req, res) => {
  try {
    const db = loadDb();
    const course = db.courses.find((c) => c.id === req.params.id);
    if (!course) return res.status(404).json({ error: 'Curso não encontrado.' });
    if (!course.filePath || !fs.existsSync(course.filePath)) {
      return res.status(404).json({ error: 'Arquivo PDF original não está mais disponível no disco.' });
    }

    const nextStart = req.body?.startPage
      ? Number(req.body.startPage)
      : Math.min(course.totalPages, (course.lastGeneratedPage || 0) + 1);
    const nextEnd = req.body?.endPage
      ? Number(req.body.endPage)
      : Math.min(course.totalPages, nextStart + 15);
    const focusHint = String(req.body?.focusHint || '').trim();
    const density = String(req.body?.density || 'auto');

    if (nextStart > course.totalPages) {
      return res.status(400).json({ error: 'Você já gerou trilhas até a última página deste PDF!' });
    }

    const unitNumber = course.units.length + 1;
    const { unit, pageEnd, geminiFile, isScanned } = await generateUnitSmart({
      filePath: course.filePath,
      courseTitle: course.title,
      unitNumber,
      startPage: nextStart,
      endPage: nextEnd,
      focusHint,
      density,
      existingGeminiFile: course.geminiFile,
    });

    course.units.push(unit);
    if (geminiFile) course.geminiFile = geminiFile;
    if (isScanned) course.isScanned = true;
    if (pageEnd > (course.lastGeneratedPage || 0)) {
      course.lastGeneratedPage = pageEnd;
    }
    saveDb();

    res.json({ course, unit, state: buildStatePayload(db) });
  } catch (err) {
    console.error('[generate-unit]', err);
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/courses/:id', (req, res) => {
  const db = loadDb();
  const idx = db.courses.findIndex((c) => c.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Curso não encontrado.' });
  db.courses.splice(idx, 1);
  if (db.profile.activeCourseId === req.params.id) {
    db.profile.activeCourseId = db.courses[0]?.id || null;
  }
  saveDb();
  res.json({ state: buildStatePayload(db) });
});

// Upgrade / regenerate an existing unit with deep teachings, real tables, unbiased MCQs & dissertatives
app.post('/api/courses/:id/units/:unitId/regenerate', async (req, res) => {
  try {
    const db = loadDb();
    const course = db.courses.find((c) => c.id === req.params.id);
    if (!course) return res.status(404).json({ error: 'Curso não encontrado.' });
    const uIdx = course.units.findIndex((u) => u.id === req.params.unitId);
    if (uIdx === -1) return res.status(404).json({ error: 'Unidade não encontrada.' });
    const oldUnit = course.units[uIdx];

    const density = String(req.body?.density || 'auto');
    const { unit, modelUsed, geminiFile } = await generateUnitSmart({
      filePath: course.filePath,
      courseTitle: course.title,
      unitNumber: oldUnit.number,
      startPage: oldUnit.pageStart,
      endPage: oldUnit.pageEnd,
      focusHint: req.body?.focusHint || oldUnit.title,
      density,
      existingGeminiFile: course.geminiFile,
    });

    // Keep unit id stable for UI convenience
    unit.id = oldUnit.id;
    course.units[uIdx] = unit;
    if (geminiFile) course.geminiFile = geminiFile;
    course.modelUsed = modelUsed;
    saveDb();

    res.json({ course, unit, state: buildStatePayload(db) });
  } catch (err) {
    console.error('[regenerate-unit]', err);
    res.status(500).json({ error: err.message });
  }
});

// ---------- BACKUP EXPORT / IMPORT ----------

app.get('/api/backup/export', (_req, res) => {
  const db = loadDb();
  const safeCourses = db.courses.map((c) => {
    const { geminiFile: _gf, ...rest } = c;
    return rest;
  });
  res.setHeader('Content-Disposition', 'attachment; filename="daigaku-benkyo-backup.json"');
  res.json({
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      profile: db.profile,
      badges: db.badges,
      studyLog: db.studyLog,
      questionHistory: db.questionHistory,
      weakPoints: db.weakPoints || [],
      courses: safeCourses,
    },
  });
});

app.post('/api/backup/import', (req, res) => {
  try {
    const payload = req.body?.data || req.body;
    if (!payload || typeof payload !== 'object' || !payload.profile) {
      return res.status(400).json({ error: 'Arquivo de backup inválido.' });
    }
    const db = loadDb();
    db.profile = { ...db.profile, ...payload.profile };
    db.badges = payload.badges || {};
    db.studyLog = payload.studyLog || {};
    db.questionHistory = Array.isArray(payload.questionHistory) ? payload.questionHistory : [];
    db.weakPoints = Array.isArray(payload.weakPoints) ? payload.weakPoints : [];
    if (Array.isArray(payload.courses)) {
      db.courses = payload.courses;
    }
    saveDb();
    res.json({ ok: true, state: buildStatePayload(db) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Strict entry gate for a lesson: enforces sequential locking, detour blocking & 100% dissertative Boss when skipping!
app.post('/api/lessons/:courseId/:lessonId/start', async (req, res) => {
  try {
    const db = loadDb();
    const found = findLesson(db, req.params.courseId, req.params.lessonId);
    if (!found) return res.status(404).json({ error: 'Lição não encontrada.' });

    const accessList = computeUnitAccess(found.unit);
    const access = accessList.find((a) => a.lessonId === found.lesson.id);
    if (!access || !access.unlocked) {
      return res.status(403).json({
        error: access?.blockedByDetour
          ? 'Bloqueado! Conclua a aula de reforço obrigatória antes de avançar.'
          : 'Conclua o passo anterior primeiro para desbloquear esta lição.',
      });
    }

    let payloadLesson = found.lesson;
    if (access.forcedFullDissertative) {
      if (!Array.isArray(found.lesson.bossEssayQuestions) || found.lesson.bossEssayQuestions.length === 0) {
        let fileUri = found.course.geminiFile?.uri || null;
        let mimeType = found.course.geminiFile?.mimeType || 'application/pdf';
        if (found.course.isScanned && !fileUri && found.course.filePath && fs.existsSync(found.course.filePath)) {
          const gf = await uploadPdfToGeminiFiles(found.course.filePath, found.course.title);
          found.course.geminiFile = gf;
          fileUri = gf.uri;
          mimeType = gf.mimeType;
        }
        const { questions } = await convertQuestionsToDissertative({
          courseTitle: found.course.title,
          unitTitle: found.unit.title,
          lesson: found.lesson,
          fileUri,
          mimeType,
        });
        found.lesson.bossEssayQuestions = questions;
        saveDb();
      }
      payloadLesson = {
        ...found.lesson,
        questions: found.lesson.bossEssayQuestions,
        forcedFullDissertative: true,
      };
    }

    res.json({
      lesson: payloadLesson,
      forcedFullDissertative: Boolean(access.forcedFullDissertative),
    });
  } catch (err) {
    console.error('[lesson-start]', err);
    res.status(500).json({ error: err.message });
  }
});

// Generate fresh non-repeated questions (including dissertatives) for a lesson
app.post('/api/lessons/:courseId/:lessonId/refresh-questions', async (req, res) => {
  try {
    const db = loadDb();
    const found = findLesson(db, req.params.courseId, req.params.lessonId);
    if (!found) return res.status(404).json({ error: 'Lição não encontrada.' });

    const includeDissertative = req.body?.includeDissertative !== false;
    let fileUri = found.course.geminiFile?.uri || null;
    let mimeType = found.course.geminiFile?.mimeType || 'application/pdf';

    if (found.course.isScanned && !fileUri && found.course.filePath && fs.existsSync(found.course.filePath)) {
      const gf = await uploadPdfToGeminiFiles(found.course.filePath, found.course.title);
      found.course.geminiFile = gf;
      fileUri = gf.uri;
      mimeType = gf.mimeType;
    }

    const { questions, modelUsed } = await generateFreshQuestionsForLesson({
      courseTitle: found.course.title,
      lesson: found.lesson,
      includeDissertative,
      fileUri,
      mimeType,
    });

    found.lesson.questions = questions;
    saveDb();

    res.json({ lesson: found.lesson, course: found.course, modelUsed });
  } catch (err) {
    console.error('[refresh-questions]', err);
    res.status(500).json({ error: err.message });
  }
});

// ---------- LESSONS, ANSWERS & GAMIFICATION ----------

app.post('/api/lessons/:courseId/:lessonId/answer', async (req, res) => {
  try {
    const db = loadDb();
    const found = findLesson(db, req.params.courseId, req.params.lessonId);
    if (!found) return res.status(404).json({ error: 'Lição não encontrada.' });

    const {
      questionId,
      selectedIndex,
      textAnswer,
      timedOut = false,
      timeSpent = 0,
      currentCombo = 0,
    } = req.body || {};
    const question =
      found.lesson.questions.find((q) => q.id === questionId) ||
      (found.lesson.bossEssayQuestions || []).find((q) => q.id === questionId);
    if (!question) return res.status(404).json({ error: 'Questão não encontrada.' });

    const isDissertative = question.questionType === 'dissertativa';
    let isCorrect = false;
    let isSilly = false;
    const isHard = question.difficulty === 'dificil' || isDissertative;
    let dissertativeResult = null;

    if (isDissertative && !timedOut) {
      dissertativeResult = await gradeDissertativeAnswer({
        question,
        studentAnswer: textAnswer,
        courseTitle: found.course.title,
      });
      isCorrect = dissertativeResult.correct;
      isSilly = dissertativeResult.isSilly;
    } else if (!timedOut) {
      isCorrect = Number(selectedIndex) === question.correctIndex;
      isSilly = !isCorrect && question.difficulty === 'basica';
    }

    const isFast = isCorrect && !isDissertative && timeSpent > 0 && timeSpent <= question.timerSeconds * 0.35;

    const today = getTodayLog(db);
    today.questionsAnswered += 1;
    registerStudyActivity(db);

    let xpEarned = 0;
    let newCombo = currentCombo;
    let expression = 'idle';
    let professorMessage = '';
    const newlyUnlockedBadges = [];

    if (isCorrect) {
      today.correct += 1;
      newCombo += 1;
      if (newCombo > (db.profile.bestCombo || 0)) db.profile.bestCombo = newCombo;

      const baseXp = isDissertative
        ? Math.round(30 + (dissertativeResult?.score || 7) * 4)
        : question.difficulty === 'dificil'
          ? 35
          : question.difficulty === 'mediana'
            ? 20
            : 12;
      const speedBonus = isFast ? 8 : 0;
      const comboBonus = newCombo >= 3 ? Math.min(15, newCombo * 2) : 0;
      xpEarned = baseXp + speedBonus + comboBonus;

      db.profile.xp += xpEarned;
      today.xp += xpEarned;

      if (isDissertative) {
        today.hardCorrects += 1;
        expression = (dissertativeResult?.score || 0) >= 8.5 ? 'correct_hard' : 'correct';
        professorMessage = dissertativeResult.professorMessage;
        const b = unlockBadge(db, 'hard_master');
        if (b) newlyUnlockedBadges.push(b);
      } else if (isHard) {
        today.hardCorrects += 1;
        expression = 'correct_hard';
        professorMessage = question.professorQuipHard;
        const b = unlockBadge(db, 'hard_master');
        if (b) newlyUnlockedBadges.push(b);
      } else if (newCombo >= 4) {
        expression = 'correct_hard';
        professorMessage = `${question.professorQuipCorrect} Sequência de ${newCombo} seguidas!`;
      } else {
        expression = 'correct';
        professorMessage = question.professorQuipCorrect;
      }

      if (isFast) {
        const b = unlockBadge(db, 'speed_scholar');
        if (b) newlyUnlockedBadges.push(b);
      }
    } else if (timedOut) {
      today.wrong += 1;
      today.timeouts += 1;
      newCombo = 0;
      expression = 'timeout';
      professorMessage = 'Acabou o tempo! Na prova o relógio não espera — vamos revisar esse conceito.';
      if (db.profile.hearts > 0) {
        db.profile.hearts -= 1;
      }
    } else {
      today.wrong += 1;
      newCombo = 0;
      if (isSilly) {
        today.sillyErrors += 1;
        expression = 'wrong_silly';
        professorMessage = dissertativeResult?.professorMessage || question.professorQuipSilly;
      } else {
        expression = 'wrong';
        professorMessage = dissertativeResult?.professorMessage || question.professorQuipWrong;
      }
      if (db.profile.hearts > 0) {
        db.profile.hearts -= 1;
      }
    }

    db.questionHistory.unshift({
      id: crypto.randomBytes(4).toString('hex'),
      courseId: found.course.id,
      courseTitle: found.course.title,
      lessonId: found.lesson.id,
      lessonTitle: found.lesson.title,
      questionType: question.questionType || 'multipla',
      difficulty: question.difficulty,
      timerSeconds: question.timerSeconds,
      timeSpent: Math.round(Number(timeSpent) || 0),
      correct: isCorrect,
      score: dissertativeResult?.score ?? (isCorrect ? 10 : 0),
      isSilly,
      isHard,
      timedOut: Boolean(timedOut),
      prompt: question.prompt,
      correctAnswer: isDissertative
        ? question.modelAnswer || question.explanation
        : question.options[question.correctIndex],
      explanation: dissertativeResult?.feedback || question.explanation,
      pageRef: question.pageRef,
      timestamp: new Date().toISOString(),
    });
    if (db.questionHistory.length > 300) {
      db.questionHistory.length = 300;
    }

    // Record weak points into the Deepening Report (Relatório de Aprofundamento)
    let createdWeakPoint = null;
    if (
      (isDissertative && dissertativeResult && dissertativeResult.score < 7.5 && dissertativeResult.missingPoints?.length > 0) ||
      (!isCorrect && !isDissertative)
    ) {
      if (!Array.isArray(db.weakPoints)) db.weakPoints = [];
      createdWeakPoint = {
        id: `wp-${crypto.randomBytes(4).toString('hex')}`,
        courseId: found.course.id,
        courseTitle: found.course.title,
        unitId: found.unit.id,
        unitTitle: found.unit.title,
        lessonId: found.lesson.id,
        lessonTitle: found.lesson.title,
        questionType: question.questionType || 'multipla',
        score: dissertativeResult?.score ?? 0,
        prompt: question.prompt,
        missingPoints: isDissertative
          ? dissertativeResult.missingPoints
          : [question.explanation],
        pageRef: question.pageRef,
        createdAt: new Date().toISOString(),
        resolved: false,
        reinforcementLessonIds: [],
      };
      db.weakPoints.unshift(createdWeakPoint);
      if (db.weakPoints.length > 80) db.weakPoints.length = 80;
    }

    newlyUnlockedBadges.push(...checkGlobalBadges(db));
    saveDb();

    res.json({
      questionType: question.questionType || 'multipla',
      correct: isCorrect,
      correctIndex: question.correctIndex,
      explanation: dissertativeResult?.feedback || question.explanation,
      expression,
      professorMessage,
      isSilly,
      isHard,
      isFast,
      xpEarned,
      newCombo,
      weakPoint: createdWeakPoint,
      dissertative: dissertativeResult
        ? {
            score: dissertativeResult.score,
            coveredPoints: dissertativeResult.coveredPoints,
            missingPoints: dissertativeResult.missingPoints,
            modelAnswer: question.modelAnswer || question.explanation,
          }
        : null,
      newlyUnlockedBadges,
      state: buildStatePayload(db),
    });
  } catch (err) {
    console.error('[answer]', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/lessons/:courseId/:lessonId/complete', async (req, res) => {
  const db = loadDb();
  const found = findLesson(db, req.params.courseId, req.params.lessonId);
  if (!found) return res.status(404).json({ error: 'Lição não encontrada.' });

  const { correctCount = 0, totalCount = 1, hadLowDissertative = false } = req.body || {};
  const ratio = Math.max(0, Math.min(1, correctCount / Math.max(1, totalCount)));
  const scorePct = Math.round(ratio * 100);
  const stars = ratio >= 1 ? 3 : ratio >= 0.7 ? 2 : ratio >= 0.4 ? 1 : 0;

  // PROFESSOR DECIDES AUTOMATICALLY: if performance is below standard,
  // generate mandatory reinforcement detour lessons blocking ALL remaining steps (including Boss!)
  let autoReinforcements = [];
  const openLessonWeakPoints = (db.weakPoints || []).filter(
    (w) => w.lessonId === found.lesson.id && !w.resolved && (w.reinforcementLessonIds || []).length === 0,
  );
  const needsAutoReinforcement = shouldTriggerAutoReinforcement({
    scorePct,
    hadLowDissertative: hadLowDissertative || openLessonWeakPoints.some((w) => w.questionType === 'dissertativa' && w.score < 6),
    isDetour: Boolean(found.lesson.isDetour || found.lesson.type === 'reinforcement'),
  });

  if (needsAutoReinforcement) {
    try {
      const focusPoints = [
        ...new Set(
          openLessonWeakPoints.flatMap((w) => w.missingPoints || []),
        ),
      ].slice(0, 6);
      if (focusPoints.length === 0) {
        focusPoints.push(`Revisão aprofundada dos conceitos de "${found.lesson.title}" (${found.lesson.pageRef})`);
      }

      let fileUri = found.course.geminiFile?.uri || null;
      let mimeType = found.course.geminiFile?.mimeType || 'application/pdf';
      if (found.course.isScanned && !fileUri && found.course.filePath && fs.existsSync(found.course.filePath)) {
        const gf = await uploadPdfToGeminiFiles(found.course.filePath, found.course.title);
        found.course.geminiFile = gf;
        fileUri = gf.uri;
        mimeType = gf.mimeType;
      }

      const { lessons: detourLessons } = await generateReinforcementLessons({
        courseTitle: found.course.title,
        unitNumber: found.unit.number,
        pageStart: found.unit.pageStart,
        pageEnd: found.unit.pageEnd,
        detourAfterId: found.lesson.id,
        focusPoints,
        fileUri,
        mimeType,
      });

      const wpIds = openLessonWeakPoints.map((w) => w.id);
      for (const dl of detourLessons) {
        dl.weakPointIds = wpIds;
      }
      for (const wp of openLessonWeakPoints) {
        wp.reinforcementLessonIds = detourLessons.map((d) => d.id);
      }

      const lessonIdx = found.unit.lessons.findIndex((l) => l.id === found.lesson.id);
      const insertPos = Math.min(found.unit.lessons.length, Math.max(0, lessonIdx + 1));
      // If Boss was completed/failed poorly, place reinforcement BEFORE the Boss!
      const finalPos = found.lesson.type === 'boss' ? Math.max(0, lessonIdx) : insertPos;
      found.unit.lessons.splice(finalPos, 0, ...detourLessons);
      found.unit.lessons.forEach((l, i) => {
        l.order = i + 1;
      });
      autoReinforcements = detourLessons;
    } catch (err) {
      console.warn('[auto-reinforce] Falha ao gerar reforço automático:', err.message);
    }
  }

  const firstTime = !found.lesson.completed;
  found.lesson.attempts = (found.lesson.attempts || 0) + 1;
  // If Boss triggered auto-reinforcement, don't mark Boss mastered yet
  if (!(found.lesson.type === 'boss' && autoReinforcements.length > 0)) {
    found.lesson.completed = true;
  }
  if (scorePct > (found.lesson.bestScore || 0)) {
    found.lesson.bestScore = scorePct;
  }
  if (stars > (found.lesson.stars || 0)) {
    found.lesson.stars = stars;
  }

  const bonusXp = firstTime ? found.lesson.xpReward : Math.round(found.lesson.xpReward * 0.4);
  const today = getTodayLog(db);
  today.lessonsCompleted += 1;
  today.xp += bonusXp;
  db.profile.xp += bonusXp;
  registerStudyActivity(db);

  const newlyUnlockedBadges = [];
  const firstBadge = unlockBadge(db, 'first_lesson');
  if (firstBadge) newlyUnlockedBadges.push(firstBadge);

  if (stars === 3) {
    const perfBadge = unlockBadge(db, 'redemption');
    if (perfBadge) newlyUnlockedBadges.push(perfBadge);
  }

  // If this was a detour reinforcement lesson, resolve linked weak points!
  if (found.lesson.isDetour && Array.isArray(db.weakPoints)) {
    for (const wp of db.weakPoints) {
      if (
        (found.lesson.weakPointIds || []).includes(wp.id) ||
        (wp.reinforcementLessonIds || []).includes(found.lesson.id)
      ) {
        const allReinforceDone = (wp.reinforcementLessonIds || []).every((rid) => {
          const l = found.unit.lessons.find((x) => x.id === rid);
          return !l || l.completed;
        });
        if (allReinforceDone) wp.resolved = true;
      }
    }
  }

  const allUnitDone = found.unit.lessons.every((l) => l.completed);
  if (allUnitDone) {
    const unitBadge = unlockBadge(db, 'unit_champion');
    if (unitBadge) newlyUnlockedBadges.push(unitBadge);
  }

  newlyUnlockedBadges.push(...checkGlobalBadges(db));
  saveDb();

  res.json({
    bonusXp,
    stars,
    scorePct,
    allUnitDone,
    autoReinforcementsCreated: autoReinforcements.length,
    autoReinforcementTitles: autoReinforcements.map((d) => d.title),
    newlyUnlockedBadges,
    course: found.course,
    state: buildStatePayload(db),
  });
});

// ---------- STUDY TIME & PROFILE ----------

app.post('/api/study-time', (req, res) => {
  const seconds = Math.max(0, Math.min(300, Math.round(Number(req.body?.seconds) || 0)));
  if (seconds === 0) return res.json({ ok: true, newlyUnlockedBadges: [] });

  const db = loadDb();
  const today = getTodayLog(db);
  today.seconds += seconds;
  registerStudyActivity(db);

  const newlyUnlockedBadges = checkGlobalBadges(db);
  saveDb();

  res.json({
    ok: true,
    todaySeconds: today.seconds,
    dailyGoalMinutes: db.profile.dailyGoalMinutes,
    newlyUnlockedBadges,
    state: buildStatePayload(db),
  });
});

app.patch('/api/profile', (req, res) => {
  const db = loadDb();
  const { dailyGoalMinutes, soundEnabled, theme, activeCourseId } = req.body || {};

  if (dailyGoalMinutes !== undefined && ALLOWED_GOALS.includes(Number(dailyGoalMinutes))) {
    db.profile.dailyGoalMinutes = Number(dailyGoalMinutes);
  }
  if (typeof soundEnabled === 'boolean') {
    db.profile.soundEnabled = soundEnabled;
  }
  if (theme === 'dark' || theme === 'light') {
    db.profile.theme = theme;
  }
  if (activeCourseId && db.courses.some((c) => c.id === activeCourseId)) {
    db.profile.activeCourseId = activeCourseId;
  }

  const newlyUnlockedBadges = checkGlobalBadges(db);
  saveDb();
  res.json({ state: buildStatePayload(db), newlyUnlockedBadges });
});

app.post('/api/profile/refill-hearts', (_req, res) => {
  const db = loadDb();
  db.profile.hearts = db.profile.maxHearts;
  saveDb();
  res.json({ state: buildStatePayload(db) });
});

// ---------- STATS ----------

app.get('/api/stats', (_req, res) => {
  const db = loadDb();
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const dt = new Date();
    dt.setDate(dt.getDate() - i);
    const key = todayKey(dt);
    const label = dt.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
    const log = db.studyLog[key] || { seconds: 0, xp: 0, correct: 0, wrong: 0, lessonsCompleted: 0 };
    days.push({
      date: key,
      label,
      minutes: Math.round((log.seconds / 60) * 10) / 10,
      xp: log.xp || 0,
      correct: log.correct || 0,
      wrong: log.wrong || 0,
      lessonsCompleted: log.lessonsCompleted || 0,
    });
  }

  const byDifficulty = {
    basica: { total: 0, correct: 0, avgTime: 0, timeSum: 0 },
    mediana: { total: 0, correct: 0, avgTime: 0, timeSum: 0 },
    dificil: { total: 0, correct: 0, avgTime: 0, timeSum: 0 },
  };
  let sillyTotal = 0;
  let timeoutTotal = 0;
  for (const h of db.questionHistory) {
    const bucket = byDifficulty[h.difficulty];
    if (!bucket) continue;
    bucket.total += 1;
    if (h.correct) bucket.correct += 1;
    bucket.timeSum += h.timeSpent || 0;
    if (h.isSilly) sillyTotal += 1;
    if (h.timedOut) timeoutTotal += 1;
  }
  for (const k of Object.keys(byDifficulty)) {
    const b = byDifficulty[k];
    b.avgTime = b.total > 0 ? Math.round(b.timeSum / b.total) : 0;
    b.accuracy = b.total > 0 ? Math.round((b.correct / b.total) * 100) : 0;
    delete b.timeSum;
  }

  const recentMistakes = db.questionHistory.filter((h) => !h.correct).slice(0, 12);

  res.json({
    days,
    byDifficulty,
    sillyTotal,
    timeoutTotal,
    totalAnswered: db.questionHistory.length,
    recentMistakes,
  });
});

// Serve built frontend in production
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
}

const PORT = Number(process.env.PORT) || 3001;
app.listen(PORT, () => {
  console.log(`\n🎓 Daigaku no Benkyō Server ativo em http://localhost:${PORT}`);
  console.log(`   Gemini API: ${isGeminiConfigured() ? 'PRONTA ✅' : 'NÃO CONFIGURADA ⚠️'}`);
  console.log(`   Pasta do projeto: ${PROJECT_ROOT}\n`);
});
