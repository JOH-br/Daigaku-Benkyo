import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_MODELS = [
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite',
  'gemini-3.1-flash-lite-preview',
  'gemini-2.5-flash',
];

export function isGeminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 10);
}

function getModelChain() {
  const raw = process.env.GEMINI_MODELS;
  if (raw && raw.trim()) {
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return DEFAULT_MODELS;
}

export function computeLessonTarget({ pageStart = 1, pageEnd = 10, charCount = 0, density = 'auto' }) {
  if (density === 'curta') return { regularCount: 2, totalCount: 3, label: 'Curta (2 + 1 Desafio)' };
  if (density === 'media') return { regularCount: 5, totalCount: 6, label: 'Média (5 + 1 Desafio)' };
  if (density === 'completa') return { regularCount: 9, totalCount: 10, label: 'Completa (9 + 1 Desafio)' };

  const pages = Math.max(1, pageEnd - pageStart + 1);
  if (pages >= 10 || charCount >= 14000) {
    return { regularCount: 9, totalCount: 10, label: 'Completa (9 + 1 Desafio)' };
  }
  if (pages >= 5 || charCount >= 5500) {
    return { regularCount: 5, totalCount: 6, label: 'Média (5 + 1 Desafio)' };
  }
  return { regularCount: 2, totalCount: 3, label: 'Curta (2 + 1 Desafio)' };
}

function timerForQuestion(difficulty, questionType) {
  if (questionType === 'dissertativa') {
    return difficulty === 'dificil' ? 120 : 90;
  }
  if (difficulty === 'basica') return 30;
  if (difficulty === 'dificil') return 90;
  return 60;
}

function shuffleOptionsWithAnswer(options, correctIndex) {
  const tagged = options.map((text, idx) => ({ text, isCorrect: idx === correctIndex }));
  for (let i = tagged.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [tagged[i], tagged[j]] = [tagged[j], tagged[i]];
  }
  return {
    options: tagged.map((t) => t.text),
    correctIndex: Math.max(0, tagged.findIndex((t) => t.isCorrect)),
  };
}

function normalizeTable(rawTable) {
  if (!rawTable || typeof rawTable !== 'object') return null;
  const headers = Array.isArray(rawTable.headers)
    ? rawTable.headers.map((h) => String(h || '').trim()).filter(Boolean)
    : [];
  const rows = Array.isArray(rawTable.rows)
    ? rawTable.rows
        .filter((r) => Array.isArray(r) && r.length > 0)
        .map((r) => r.map((cell) => String(cell ?? '').trim()))
    : [];
  if (headers.length < 2 || rows.length === 0) return null;
  return {
    caption: rawTable.caption ? String(rawTable.caption).trim() : '',
    headers,
    rows,
  };
}

const VALID_ICONS = new Set([
  'database',
  'filter',
  'brain',
  'trending',
  'shield',
  'lock',
  'key',
  'check',
  'alert',
  'users',
  'server',
  'file',
  'zap',
  'target',
  'layers',
  'globe',
]);

function normalizeVisualExample(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const steps = Array.isArray(raw.steps)
    ? raw.steps
        .filter((s) => s && (s.label || s.detail))
        .slice(0, 6)
        .map((s, i) => {
          const palette = ['#38bdf8', '#a78bfa', '#f59e0b', '#10b981', '#fb7185', '#6366f1'];
          const icon = String(s.icon || 'zap').toLowerCase();
          return {
            icon: VALID_ICONS.has(icon) ? icon : 'zap',
            label: String(s.label || `Etapa ${i + 1}`).trim(),
            detail: String(s.detail || '').trim(),
            color: typeof s.color === 'string' && s.color.startsWith('#') ? s.color : palette[i % palette.length],
          };
        })
    : [];
  if (steps.length < 2) return null;
  return {
    title: String(raw.title || 'Acontecimento em etapas').trim(),
    style: raw.style === 'timeline' ? 'timeline' : 'flow',
    steps,
  };
}

function normalizeQuestion(q, fallbackDifficulty = 'mediana', fallbackPageRef = 'PDF') {
  if (!q || !q.prompt) return null;
  const questionType = q.questionType === 'dissertativa' ? 'dissertativa' : 'multipla';
  const difficulty =
    q.difficulty === 'basica' || q.difficulty === 'mediana' || q.difficulty === 'dificil'
      ? q.difficulty
      : fallbackDifficulty;

  const base = {
    id: `q-${crypto.randomBytes(4).toString('hex')}`,
    questionType,
    difficulty,
    timerSeconds: timerForQuestion(difficulty, questionType),
    prompt: String(q.prompt).trim(),
    explanation: String(q.explanation || 'Revise os conceitos da lição para consolidar este ponto.').trim(),
    pageRef: q.pageRef ? String(q.pageRef).trim() : fallbackPageRef,
    professorQuipCorrect: String(
      q.professorQuipCorrect || 'Muito bem! Raciocínio limpo e direto.',
    ).trim(),
    professorQuipHard: String(
      q.professorQuipHard || 'Espetacular! Essa era nível prova pesada e você cravou!',
    ).trim(),
    professorQuipWrong: String(
      q.professorQuipWrong || 'Quase lá! Esse detalhe costuma derrubar em prova — vale revisar.',
    ).trim(),
    professorQuipSilly: String(
      q.professorQuipSilly || 'Ôpa! Desci os óculos aqui... essa era básica, hein! Lê com calma.',
    ).trim(),
  };

  if (questionType === 'dissertativa') {
    const expectedPoints = Array.isArray(q.expectedPoints)
      ? q.expectedPoints.map((p) => String(p).trim()).filter(Boolean).slice(0, 6)
      : [];
    const effDiff = difficulty === 'basica' ? 'mediana' : difficulty;
    return {
      ...base,
      difficulty: effDiff,
      timerSeconds: timerForQuestion(effDiff, 'dissertativa'),
      options: [],
      correctIndex: 0,
      expectedPoints: expectedPoints.length > 0 ? expectedPoints : [base.explanation],
      modelAnswer: String(q.modelAnswer || base.explanation).trim(),
    };
  }

  const rawOptions = Array.isArray(q.options)
    ? q.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 4)
    : [];
  if (rawOptions.length < 2) return null;

  let rawCorrectIdx = Number.isInteger(q.correctIndex) ? q.correctIndex : 0;
  if (rawCorrectIdx < 0 || rawCorrectIdx >= rawOptions.length) rawCorrectIdx = 0;

  const shuffled = shuffleOptionsWithAnswer(rawOptions, rawCorrectIdx);
  return {
    ...base,
    options: shuffled.options,
    correctIndex: shuffled.correctIndex,
  };
}

function normalizeLesson(lesson, { unitNumber, lIdx, isLast, pageStart, pageEnd, isDetour = false, detourAfterId = null }) {
  const type = isDetour
    ? 'reinforcement'
    : lesson.type === 'boss' || isLast
      ? 'boss'
      : lesson.type === 'review'
        ? 'review'
        : 'lesson';

  const pageRef = String(lesson.pageRef || `Págs. ${pageStart}-${pageEnd}`).trim();

  const teachings = Array.isArray(lesson.teachings)
    ? lesson.teachings.slice(0, 3).map((t) => ({
        title: String(t.title || 'Conceito-Chave').trim(),
        content: String(t.content || '').trim(),
        example: t.example ? String(t.example).trim() : '',
        table: normalizeTable(t.table),
        visualExample: normalizeVisualExample(t.visualExample),
        keyTakeaway: String(t.keyTakeaway || '').trim(),
      }))
    : [];

  const questions = (Array.isArray(lesson.questions) ? lesson.questions : [])
    .map((q) => normalizeQuestion(q, lIdx === 0 ? 'basica' : isLast ? 'dificil' : 'mediana', pageRef))
    .filter(Boolean);

  return {
    id: `${isDetour ? 'detour' : 'les'}-${unitNumber}-${lIdx + 1}-${crypto.randomBytes(3).toString('hex')}`,
    order: lIdx + 1,
    type,
    isDetour,
    detourAfterId,
    title: String(lesson.title || (isDetour ? `Reforço ${lIdx + 1}` : `Lição ${lIdx + 1}`)).trim(),
    description: String(
      lesson.description ||
        (isDetour
          ? 'Aula de reforço focada nos pontos que precisam de aprofundamento.'
          : 'Aprenda em profundidade e teste seu domínio.'),
    ).trim(),
    pageRef,
    xpReward: type === 'boss' ? 160 : isDetour ? 95 : 65 + Math.min(60, lIdx * 8),
    teachings,
    questions,
    completed: false,
    bestScore: 0,
    stars: 0,
    attempts: 0,
  };
}

function normalizeUnit(rawUnit, { unitNumber, pageStart, pageEnd, fallbackTitle }) {
  const palette = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];
  const color = palette[(unitNumber - 1) % palette.length];

  const lessons = Array.isArray(rawUnit?.lessons) ? rawUnit.lessons : [];
  if (lessons.length === 0) {
    throw new Error('A IA não retornou lições válidas para esta unidade.');
  }

  // Allow up to 12 lessons (e.g. 9+ regular + 1 boss challenge!)
  const capped = lessons.slice(0, 12);
  const normalizedLessons = capped
    .map((lesson, lIdx) =>
      normalizeLesson(lesson, {
        unitNumber,
        lIdx,
        isLast: lIdx === capped.length - 1,
        pageStart,
        pageEnd,
      }),
    )
    .filter((l) => l.questions.length > 0);

  return {
    id: `unit-${unitNumber}-${crypto.randomBytes(3).toString('hex')}`,
    number: unitNumber,
    title: String(rawUnit.title || fallbackTitle || `Unidade ${unitNumber}`).trim(),
    subtitle: String(rawUnit.subtitle || `Páginas ${pageStart} a ${pageEnd}`).trim(),
    pageStart,
    pageEnd,
    color,
    lessons: normalizedLessons,
  };
}

function buildPrompt({
  courseTitle,
  unitNumber,
  pageStart,
  pageEnd,
  text,
  focusHint,
  multimodal = false,
  target,
}) {
  const regularCount = target?.regularCount ?? 5;
  const totalCount = target?.totalCount ?? regularCount + 1;
  const isLarge = regularCount >= 8;

  const sourceSection = multimodal
    ? `Analise VISUALMENTE e com máxima profundidade as **páginas ${pageStart} a ${pageEnd}** do PDF anexado ("${courseTitle}"). Leia todo texto nas imagens, títulos, subtítulos, listas, **TABELAS**, diagramas e fórmulas desse intervalo de páginas. Cite os números reais das páginas em \`pageRef\` (ex: "Pág. ${pageStart}").`
    : `Crie a unidade baseada EXCLUSIVAMENTE no trecho abaixo do PDF "${courseTitle}" (páginas ${pageStart} a ${pageEnd}).`;

  return `Você é um professor universitário brasileiro exigente, brilhante, didático e bem-humorado, elaborando uma trilha avançada estilo Duolingo no app "Daigaku no Benkyō" (Estudo da Faculdade).

Crie a **Unidade ${unitNumber}** da apostila "${courseTitle}" (páginas ${pageStart} a ${pageEnd}).
${sourceSection}
${focusHint ? `Dica de foco/capítulo: ${focusHint}` : ''}

QUANTIDADE OBRIGATÓRIA DE PASSOS NA TRILHA:
- Gere EXATAMENTE **${totalCount} lições progressivas**: **${regularCount} lições de conteúdo/revisão** + **1 Desafio Final do Professor (\`type: "boss"\`)** na última posição!
- Mínimo absoluto: 2 lições + 1 desafio (3 passos). Quando há muitos temas, gere ${totalCount} passos cobrindo cada subtema em granularidade fina (sem pular conceitos importantes!).
- Misture \`type: "lesson"\` e \`type: "review"\` ao longo das ${regularCount} lições e encerre com \`type: "boss"\`.

REGRAS CRÍTICAS DE QUALIDADE:
1. Idioma: **Português do Brasil** acadêmico, claro, fluido e aprofundado.
2. **Ensinamentos (\`teachings\`) — ${isLarge ? '1 a 2 cards densos e focados por lição' : '2 cards densos e focados por lição'}:**
   - \`content\`: explicação aprofundada (4 a 7 linhas) com definições formais, autores/termos reais do PDF e nuances.
   - \`example\`: **OBRIGATÓRIO** — um exemplo prático e concreto (caso real, cenário de empresa ou cálculo passo a passo).
   - \`table\`: **SE** citar qualquer tabela, quadro, classificação ou comparação, é **OBRIGATÓRIO** preencher \`table\` (\`caption\`, \`headers\`, \`rows\`). **NUNCA** mencione uma tabela sem mostrá-la! Caso não se aplique, use \`null\`.
   - \`visualExample\`: **OBRIGATÓRIO** em pelo menos 1 card por lição — um **diagrama visual representando um acontecimento/processo passo a passo** (3 a 4 etapas curtas e impactantes)! Ícones permitidos: \`database\`, \`filter\`, \`brain\`, \`trending\`, \`shield\`, \`lock\`, \`key\`, \`check\`, \`alert\`, \`users\`, \`server\`, \`file\`, \`zap\`, \`target\`, \`layers\`, \`globe\`.
   - \`keyTakeaway\`: dica de ouro objetiva para prova (1–2 frases).
3. **Questões (\`questions\`) — ${isLarge ? '3 questões por lição (2 múltipla + 1 dissertativa em lições-chave/review/boss)' : '4 questões por lição (3 múltipla + 1 dissertativa)'}:**
   - **Múltipla escolha (\`questionType: "multipla"\`)**: TODAS as 4 alternativas devem ter **tamanho semelhante**, vocabulário técnico equivalente e **plausibilidade real** (PROIBIDO pegadinha descarada, opção absurda ou "todas as anteriores"). Distribua \`correctIndex\` equilibradamente entre 0, 1, 2 e 3.
   - **Dissertativa (\`questionType: "dissertativa"\`)**: peça explicação/comparação/aplicação e forneça \`expectedPoints\` (3–4 critérios) + \`modelAnswer\` exemplar.
4. Falas curtas do Professor (máx 18 palavras): \`professorQuipCorrect\`, \`professorQuipHard\`, \`professorQuipWrong\`, \`professorQuipSilly\`.

Responda SOMENTE em JSON válido:
{
  "title": "Título atraente da Unidade",
  "subtitle": "Resumo em 1 frase do que será dominado",
  "lessons": [
    {
      "type": "lesson",
      "title": "Título curto da lição",
      "description": "O que o aluno vai dominar",
      "pageRef": "Págs. X-Y",
      "teachings": [
        {
          "title": "Título do conceito",
          "content": "Explicação aprofundada...",
          "example": "Exemplo prático concreto...",
          "table": {
            "caption": "Título da tabela (ou null)",
            "headers": ["Col 1", "Col 2"],
            "rows": [["Dado A", "Dado B"]]
          },
          "visualExample": {
            "title": "Como acontece na prática",
            "style": "flow",
            "steps": [
              { "icon": "database", "label": "Coleta", "detail": "Descrição curta do evento", "color": "#38bdf8" },
              { "icon": "shield", "label": "Proteção", "detail": "Descrição curta", "color": "#a78bfa" },
              { "icon": "trending", "label": "Resultado", "detail": "Impacto final", "color": "#10b981" }
            ]
          },
          "keyTakeaway": "Dica de ouro para prova."
        }
      ],
      "questions": [
        {
          "questionType": "multipla",
          "difficulty": "mediana",
          "prompt": "Enunciado rigoroso?",
          "options": ["Alt 1 técnica plausível", "Alt 2 técnica plausível", "Alt 3 técnica plausível", "Alt 4 técnica plausível"],
          "correctIndex": 2,
          "explanation": "Explicação completa.",
          "pageRef": "Pág. X",
          "professorQuipCorrect": "Excelente análise!",
          "professorQuipHard": "Nível prova final e você cravou!",
          "professorQuipWrong": "Distratora fina — vale revisar.",
          "professorQuipSilly": "Opa! Essa era básica, hein!"
        },
        {
          "questionType": "dissertativa",
          "difficulty": "dificil",
          "prompt": "Explique e aplique...",
          "expectedPoints": ["Critério 1", "Critério 2", "Critério 3"],
          "modelAnswer": "Resposta modelo nota 10...",
          "explanation": "Critérios esperados.",
          "pageRef": "Pág. X",
          "professorQuipCorrect": "Ótima dissertação!",
          "professorQuipHard": "Digno de monitoria!",
          "professorQuipWrong": "Faltaram pontos-chave.",
          "professorQuipSilly": "Muito rasa — desenvolva mais!"
        }
      ]
    }
  ]
}
${
  multimodal
    ? ''
    : `
TRECHO DO PDF:
"""
${text}
"""`
}`;
}

function buildRefreshQuestionsPrompt({
  courseTitle,
  lessonTitle,
  pageRef,
  teachingsSummary,
  previousPrompts,
  includeDissertative,
  multimodal,
}) {
  const prevList = previousPrompts.length
    ? previousPrompts.map((p, i) => `${i + 1}. ${p}`).join('\n')
    : 'Nenhuma';

  return `Você é um professor universitário brasileiro rigoroso criando um **NOVO CONJUNTO INÉDITO** de questões para o aluno refazer a lição "${lessonTitle}" (${pageRef}) da apostila "${courseTitle}".
${multimodal ? `Consulte visualmente as páginas referenciadas (${pageRef}) do PDF anexado.` : ''}

Resumo dos ensinamentos da lição:
${teachingsSummary}

**PROIBIDO REPETIR** ou apenas parafrasear estas questões já usadas:
${prevList}

Gere exatamente **5 questões INÉDITAS** e MAIS DESAFIADORAS:
- ${includeDissertative ? '3 ou 4 questões de múltipla escolha (`questionType: "multipla"`) + **1 ou 2 dissertativas** (`questionType: "dissertativa"`).' : '5 questões de múltipla escolha (`questionType: "multipla"`).'}
- Todas as 4 alternativas devem ter **tamanho semelhante**, tom acadêmico equivalente e distratoras plausíveis de verdade (zero pegadinhas óbvias!).
- Distribua \`correctIndex\` equilibradamente entre 0, 1, 2 e 3.
- Para dissertativas, forneça \`expectedPoints\` (3–4 pontos) e \`modelAnswer\` exemplar.

Responda SOMENTE em JSON válido:
{
  "questions": [ ... ]
}`;
}

function extractJsonFromText(raw) {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) return JSON.parse(trimmed);
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) return JSON.parse(fenceMatch[1].trim());
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
  }
  throw new Error('Resposta da IA não continha JSON válido.');
}

export async function uploadPdfToGeminiFiles(filePath, displayName) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error('GEMINI_API_KEY não configurada em server/.env.');

  const stat = fs.statSync(filePath);
  const name = displayName || path.basename(filePath);
  console.log(`[Gemini Files] Iniciando upload de "${name}" (${(stat.size / (1024 * 1024)).toFixed(1)} MB)...`);

  const startResp = await fetch('https://generativelanguage.googleapis.com/upload/v1beta/files', {
    method: 'POST',
    headers: {
      'x-goog-api-key': apiKey,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(stat.size),
      'X-Goog-Upload-Header-Content-Type': 'application/pdf',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: name } }),
  });

  if (!startResp.ok) {
    const t = await startResp.text().catch(() => '');
    throw new Error(`Falha ao iniciar upload na Gemini Files API (${startResp.status}): ${t.slice(0, 300)}`);
  }

  const uploadUrl = startResp.headers.get('x-goog-upload-url');
  if (!uploadUrl) throw new Error('Gemini Files API não retornou URL de upload.');

  const fileBuffer = fs.readFileSync(filePath);
  const uploadResp = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Length': String(stat.size),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: fileBuffer,
  });

  if (!uploadResp.ok) {
    const t = await uploadResp.text().catch(() => '');
    throw new Error(`Falha no envio do PDF para Gemini (${uploadResp.status}): ${t.slice(0, 300)}`);
  }

  const uploadJson = await uploadResp.json();
  let fileInfo = uploadJson.file || uploadJson;

  const fileName = fileInfo.name;
  for (let i = 0; i < 30 && fileInfo.state === 'PROCESSING'; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const check = await fetch(`https://generativelanguage.googleapis.com/v1beta/${fileName}`, {
      headers: { 'x-goog-api-key': apiKey },
    });
    if (check.ok) fileInfo = await check.json();
  }

  if (fileInfo.state === 'FAILED') {
    throw new Error('O Google Gemini não conseguiu processar este PDF.');
  }

  console.log(`[Gemini Files] Upload pronto: ${fileInfo.uri} (${fileInfo.state || 'ACTIVE'})`);
  return {
    uri: fileInfo.uri,
    name: fileInfo.name,
    mimeType: fileInfo.mimeType || 'application/pdf',
    uploadedAt: new Date().toISOString(),
  };
}

async function callGemini(model, parts, apiKey, temperature = 0.45) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        temperature,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Gemini ${model} falhou (${resp.status}): ${errText.slice(0, 300)}`);
  }

  const data = await resp.json();
  const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!candidateText) throw new Error(`Gemini ${model} retornou resposta vazia.`);
  return extractJsonFromText(candidateText);
}

async function runWithFallback(parts, label, temperature = 0.45) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error('GEMINI_API_KEY não configurada em server/.env.');
  const models = getModelChain();
  let lastError = null;
  for (const model of models) {
    try {
      console.log(`[Gemini] ${label} via ${model}...`);
      const parsed = await callGemini(model, parts, apiKey, temperature);
      return { parsed, model };
    } catch (err) {
      console.warn(`[Gemini] Falha com ${model}:`, err.message);
      lastError = err;
    }
  }
  throw lastError || new Error('Todos os modelos Gemini falharam.');
}

export async function generateUnitFromText({
  courseTitle,
  unitNumber,
  pageStart,
  pageEnd,
  text,
  focusHint = '',
  density = 'auto',
}) {
  if (!text || text.trim().length < 150) {
    throw new Error('Pouco texto selecionável encontrado nessas páginas.');
  }
  const target = computeLessonTarget({ pageStart, pageEnd, charCount: text.length, density });
  const prompt = buildPrompt({
    courseTitle,
    unitNumber,
    pageStart,
    pageEnd,
    text,
    focusHint,
    multimodal: false,
    target,
  });
  const { parsed, model } = await runWithFallback(
    [{ text: prompt }],
    `Unidade ${unitNumber} ("${courseTitle}", ${target.totalCount} passos)`,
    0.5,
  );
  const unit = normalizeUnit(parsed, { unitNumber, pageStart, pageEnd, fallbackTitle: `Unidade ${unitNumber}` });
  return { unit, modelUsed: model, target };
}

export async function generateUnitFromPdfFile({
  courseTitle,
  unitNumber,
  pageStart,
  pageEnd,
  fileUri,
  mimeType = 'application/pdf',
  focusHint = '',
  density = 'auto',
}) {
  const target = computeLessonTarget({ pageStart, pageEnd, charCount: 0, density });
  const prompt = buildPrompt({
    courseTitle,
    unitNumber,
    pageStart,
    pageEnd,
    text: '',
    focusHint,
    multimodal: true,
    target,
  });
  const parts = [{ fileData: { mimeType, fileUri } }, { text: prompt }];
  const { parsed, model } = await runWithFallback(
    parts,
    `Visão PDF Unidade ${unitNumber} ("${courseTitle}", págs. ${pageStart}-${pageEnd}, ${target.totalCount} passos)`,
    0.5,
  );
  const unit = normalizeUnit(parsed, { unitNumber, pageStart, pageEnd, fallbackTitle: `Unidade ${unitNumber}` });
  return { unit, modelUsed: `${model} (visão PDF)`, target };
}

export async function generateReinforcementLessons({
  courseTitle,
  unitNumber,
  pageStart,
  pageEnd,
  detourAfterId,
  focusPoints,
  fileUri = null,
  mimeType = 'application/pdf',
}) {
  const bullets = focusPoints.map((p, i) => `${i + 1}. ${p}`).join('\n');
  const count = focusPoints.length >= 3 ? 2 : 1;

  const prompt = `Você é um professor universitário brasileiro criando **${count} AULA(S) DE REFORÇO (DESVIO OBRIGATÓRIO NA TRILHA)** para um aluno da apostila "${courseTitle}" (págs. ${pageStart}-${pageEnd}).
${fileUri ? `Consulte visualmente as páginas ${pageStart}-${pageEnd} do PDF anexado.` : ''}

O aluno teve dificuldade e precisa aprofundar ESPECIFICAMENTE estes pontos do relatório:
${bullets}

Crie exatamente **${count} lição(ões) de reforço**, super didáticas, profundas, com:
- **2 ensinamentos ricos** com **exemplo prático**, **tabela comparativa** (se pertinente) e **` + '`visualExample`' + `** (diagrama visual em etapas representando um acontecimento real!).
- **3 questões** de fixação rigorosas: 2 de múltipla escolha (\`questionType: "multipla"\`, alternativas de mesmo tamanho e sem pegadinha óbvia) + **1 dissertativa curta de consolidação** (\`questionType: "dissertativa"\`).

Responda SOMENTE em JSON válido:
{
  "lessons": [
    {
      "type": "reinforcement",
      "title": "Reforço: [tema direto]",
      "description": "Aula focada em corrigir a lacuna identificada no relatório.",
      "pageRef": "Págs. ${pageStart}-${pageEnd}",
      "teachings": [
        {
          "title": "Dominando o ponto fraco",
          "content": "Explicação passo a passo com rigor...",
          "example": "Exemplo prático concreto...",
          "table": null,
          "visualExample": {
            "title": "Sequência visual do conceito",
            "style": "flow",
            "steps": [
              { "icon": "alert", "label": "Problema", "detail": "O que causa a confusão", "color": "#fb7185" },
              { "icon": "brain", "label": "Conceito-chave", "detail": "A lógica exata", "color": "#f59e0b" },
              { "icon": "check", "label": "Aplicação", "detail": "Como acertar na prova", "color": "#10b981" }
            ]
          },
          "keyTakeaway": "Regra de ouro para nunca mais errar esse ponto."
        }
      ],
      "questions": [ ... ]
    }
  ]
}`;

  const parts = fileUri
    ? [{ fileData: { mimeType, fileUri } }, { text: prompt }]
    : [{ text: prompt }];

  const { parsed, model } = await runWithFallback(parts, `Aulas de reforço ("${courseTitle}")`, 0.45);
  const rawList = Array.isArray(parsed?.lessons) ? parsed.lessons : [];
  if (rawList.length === 0) throw new Error('A IA não retornou aulas de reforço válidas.');

  const lessons = rawList.slice(0, 2).map((l, i) =>
    normalizeLesson(l, {
      unitNumber,
      lIdx: i,
      isLast: false,
      pageStart,
      pageEnd,
      isDetour: true,
      detourAfterId,
    }),
  );

  return { lessons, modelUsed: model };
}

export async function generateFreshQuestionsForLesson({
  courseTitle,
  lesson,
  includeDissertative = true,
  fileUri = null,
  mimeType = 'application/pdf',
}) {
  const teachingsSummary = (lesson.teachings || [])
    .map((t) => `- ${t.title}: ${t.content.slice(0, 350)}${t.example ? ` (Ex.: ${t.example.slice(0, 180)})` : ''}`)
    .join('\n');

  const previousPrompts = (lesson.questions || []).map((q) => q.prompt);
  const prompt = buildRefreshQuestionsPrompt({
    courseTitle,
    lessonTitle: lesson.title,
    pageRef: lesson.pageRef,
    teachingsSummary,
    previousPrompts,
    includeDissertative,
    multimodal: Boolean(fileUri),
  });

  const parts = fileUri
    ? [{ fileData: { mimeType, fileUri } }, { text: prompt }]
    : [{ text: prompt }];

  const { parsed, model } = await runWithFallback(parts, `Questões inéditas "${lesson.title}"`, 0.72);
  const questions = (Array.isArray(parsed?.questions) ? parsed.questions : [])
    .map((q) => normalizeQuestion(q, 'mediana', lesson.pageRef))
    .filter(Boolean);

  if (questions.length === 0) {
    throw new Error('A IA não retornou questões inéditas válidas.');
  }
  return { questions, modelUsed: model };
}

export async function convertQuestionsToDissertative({
  courseTitle,
  unitTitle,
  lesson,
  fileUri = null,
  mimeType = 'application/pdf',
}) {
  const existingTopics = (lesson.questions || []).map((q, i) => `${i + 1}. ${q.prompt}`).join('\n');
  const teachingText = (lesson.teachings || [])
    .map((t) => `- ${t.title}: ${t.content.slice(0, 300)}`)
    .join('\n');

  const prompt = `Você é um professor universitário brasileiro RIGOROSO. O aluno **PULOU etapas anteriores** e decidiu enfrentar diretamente o **Desafio Final ("${lesson.title}")** da unidade "${unitTitle}" (${courseTitle}).

Por regra do curso, como ele pulou etapas, o Desafio agora é **100% DISSERTATIVO**!
Transforme e aprofunde o desafio em exatamente **4 questões 100% DISSERTATIVAS** (\`questionType: "dissertativa"\`, dificuldade \`"dificil"\`, 120s cada), cobrindo TODOS os conceitos da unidade:

Referência de tópicos:
${teachingText}
${existingTopics}

Responda SOMENTE em JSON válido:
{
  "questions": [
    {
      "questionType": "dissertativa",
      "difficulty": "dificil",
      "prompt": "Questão dissertativa rigorosa exigindo análise, comparação e exemplo prático...",
      "expectedPoints": ["Critério técnico 1", "Critério técnico 2", "Critério técnico 3"],
      "modelAnswer": "Resposta exemplar completa de nota 10...",
      "explanation": "Critérios exigidos na correção.",
      "pageRef": "${lesson.pageRef}",
      "professorQuipCorrect": "Pulou etapas e mesmo assim argumentou bem!",
      "professorQuipHard": "Respeito total! Pulou tudo e gabaritou dissertativa!",
      "professorQuipWrong": "Viu só? Pular etapas cobra seu preço — revise!",
      "professorQuipSilly": "Pulou a base e veio com resposta rasa? Volta pra lousa!"
    }
  ]
}`;

  const parts = fileUri
    ? [{ fileData: { mimeType, fileUri } }, { text: prompt }]
    : [{ text: prompt }];

  const { parsed, model } = await runWithFallback(parts, `Desafio 100% Dissertativo "${lesson.title}"`, 0.45);
  const questions = (Array.isArray(parsed?.questions) ? parsed.questions : [])
    .map((q) => normalizeQuestion({ ...q, questionType: 'dissertativa', difficulty: 'dificil' }, 'dificil', lesson.pageRef))
    .filter(Boolean);

  if (questions.length === 0) {
    throw new Error('A IA não retornou questões dissertativas para o Desafio.');
  }
  return { questions, modelUsed: model };
}

export async function gradeDissertativeAnswer({
  question,
  studentAnswer,
  courseTitle,
}) {
  const trimmed = String(studentAnswer || '').trim();
  if (trimmed.length < 6) {
    return {
      score: 0,
      correct: false,
      coveredPoints: [],
      missingPoints: question.expectedPoints || ['Resposta desenvolvida com termos do conteúdo'],
      feedback: 'Resposta curta demais ou em branco! Desenvolva melhor os conceitos estudados.',
      professorMessage: 'Eita! Me entrega um parágrafo de verdade, não só duas palavras!',
      isSilly: true,
    };
  }

  const prompt = `Você é um professor universitário brasileiro corrigindo uma questão DISSERTATIVA da disciplina "${courseTitle}".

ENUNCIADO:
${question.prompt}

CRITÉRIOS ESPERADOS (RUBRICA):
${(question.expectedPoints || []).map((p, i) => `${i + 1}. ${p}`).join('\n')}

RESPOSTA MODELO DE REFERÊNCIA:
${question.modelAnswer || question.explanation}

RESPOSTA DO ALUNO:
"""
${trimmed}
"""

Corrija com justiça, rigor acadêmico e incentivo pedagógico (considere sinônimos e explicações corretas mesmo que o aluno não use exatamente as mesmas palavras).
Dê uma nota \`score\` de **0 a 10** (pode usar meia nota, ex.: 7.5). Considere aprovado (\`correct: true\`) se \`score >= 6\`.

Responda SOMENTE em JSON válido:
{
  "score": 8.0,
  "coveredPoints": ["Ponto que o aluno acertou bem"],
  "missingPoints": ["Ponto que faltou ou ficou impreciso (vazio se perfeito)"],
  "feedback": "Comentário claro e construtivo de 2 a 4 linhas explicando a nota.",
  "professorMessage": "Fala curta e espontânea do Professor (máx 18 palavras) reagindo à resposta."
}`;

  const { parsed } = await runWithFallback([{ text: prompt }], 'Correção dissertativa', 0.25);
  const rawScore = Number(parsed?.score);
  const score = Number.isFinite(rawScore) ? Math.max(0, Math.min(10, Math.round(rawScore * 2) / 2)) : 5;
  const isSilly = score <= 3 && trimmed.length < 60;

  return {
    score,
    correct: score >= 6,
    coveredPoints: Array.isArray(parsed?.coveredPoints) ? parsed.coveredPoints.map(String) : [],
    missingPoints: Array.isArray(parsed?.missingPoints) ? parsed.missingPoints.map(String) : [],
    feedback: String(parsed?.feedback || question.explanation).trim(),
    professorMessage: String(
      parsed?.professorMessage ||
        (score >= 8.5
          ? 'Brilhante dissertação! Você domina o assunto de verdade!'
          : score >= 6
            ? 'Boa resposta! Só ajustar alguns detalhes para gabaritar.'
            : 'Faltaram conceitos-chave — compare com a resposta modelo.'),
    ).trim(),
    isSilly,
  };
}
