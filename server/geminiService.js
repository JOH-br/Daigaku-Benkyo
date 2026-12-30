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

function timerForQuestion(difficulty, questionType) {
  if (questionType === 'dissertativa') {
    return difficulty === 'dificil' ? 120 : 90;
  }
  if (difficulty === 'basica') return 30;
  if (difficulty === 'dificil') return 90;
  return 60;
}

// Fisher-Yates shuffle that tracks the new position of correctIndex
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

  // Mathematically shuffle options so there is ZERO bias toward letter B (or any letter)!
  const shuffled = shuffleOptionsWithAnswer(rawOptions, rawCorrectIdx);
  return {
    ...base,
    options: shuffled.options,
    correctIndex: shuffled.correctIndex,
  };
}

function normalizeUnit(rawUnit, { unitNumber, pageStart, pageEnd, fallbackTitle }) {
  const palette = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];
  const color = palette[(unitNumber - 1) % palette.length];

  const lessons = Array.isArray(rawUnit?.lessons) ? rawUnit.lessons : [];
  if (lessons.length === 0) {
    throw new Error('A IA não retornou lições válidas para esta unidade.');
  }

  return {
    id: `unit-${unitNumber}-${crypto.randomBytes(3).toString('hex')}`,
    number: unitNumber,
    title: String(rawUnit.title || fallbackTitle || `Unidade ${unitNumber}`).trim(),
    subtitle: String(rawUnit.subtitle || `Páginas ${pageStart} a ${pageEnd}`).trim(),
    pageStart,
    pageEnd,
    color,
    lessons: lessons
      .slice(0, 5)
      .map((lesson, lIdx) => {
        const isLast = lIdx === lessons.length - 1;
        const type =
          lesson.type === 'boss' || isLast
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
              keyTakeaway: String(t.keyTakeaway || '').trim(),
            }))
          : [];

        const questions = (Array.isArray(lesson.questions) ? lesson.questions : [])
          .map((q) => normalizeQuestion(q, lIdx === 0 ? 'basica' : isLast ? 'dificil' : 'mediana', pageRef))
          .filter(Boolean);

        return {
          id: `les-${unitNumber}-${lIdx + 1}-${crypto.randomBytes(3).toString('hex')}`,
          order: lIdx + 1,
          type,
          title: String(lesson.title || `Lição ${lIdx + 1}`).trim(),
          description: String(lesson.description || 'Aprenda em profundidade e teste seu domínio.').trim(),
          pageRef,
          xpReward: type === 'boss' ? 140 : 70 + lIdx * 12,
          teachings,
          questions,
          completed: false,
          bestScore: 0,
          stars: 0,
          attempts: 0,
        };
      })
      .filter((l) => l.questions.length > 0),
  };
}

function buildPrompt({ courseTitle, unitNumber, pageStart, pageEnd, text, focusHint, multimodal = false }) {
  const sourceSection = multimodal
    ? `Analise VISUALMENTE e com máxima profundidade as **páginas ${pageStart} a ${pageEnd}** do PDF anexado ("${courseTitle}"). Leia todo texto nas imagens, títulos, subtítulos, listas, **TABELAS**, diagramas e fórmulas desse intervalo de páginas. Cite os números reais das páginas em \`pageRef\` (ex: "Pág. ${pageStart}").`
    : `Crie a unidade baseada EXCLUSIVAMENTE no trecho abaixo do PDF "${courseTitle}" (páginas ${pageStart} a ${pageEnd}).`;

  return `Você é um professor universitário brasileiro exigente, brilhante, didático e bem-humorado, elaborando uma aula avançada estilo Duolingo no app "Daigaku no Benkyō" (Estudo da Faculdade).

Crie a **Unidade ${unitNumber}** da apostila "${courseTitle}" (páginas ${pageStart} a ${pageEnd}).
${sourceSection}
${focusHint ? `Dica de foco/capítulo: ${focusHint}` : ''}

REGRAS CRÍTICAS DE QUALIDADE (SIGA TODAS À RISCA):
1. Idioma: **Português do Brasil** acadêmico, claro e aprofundado.
2. Gere exatamente **4 lições progressivas**:
   - Lição 1 (\`type: "lesson"\`): Fundamentos em profundidade (questões: 2 \`basica\`, 2 \`mediana\`, 1 \`dissertativa\` mediana).
   - Lição 2 (\`type: "lesson"\`): Conceitos intermediários e comparações (1 \`basica\`, 2 \`mediana\`, 1 \`dificil\`, 1 \`dissertativa\` mediana).
   - Lição 3 (\`type: "review"\`): Aplicação prática e análise crítica (2 \`mediana\`, 2 \`dificil\`, 1 \`dissertativa\` difícil).
   - Lição 4 (\`type: "boss"\`): Desafio do Professor — nível prova final (2 \`mediana\`, 2 \`dificil\`, 1 \`dissertativa\` difícil).
3. **Ensinamentos (\`teachings\`) — 2 a 3 cards RICOS e PROFUNDOS por lição:**
   - \`content\`: explicação aprofundada (5 a 8 linhas) com definições formais, nuances e o "porquê" do conceito — nada superficial!
   - \`example\`: **OBRIGATÓRIO** — um exemplo prático e concreto (caso real de empresa, cálculo passo a passo, analogia técnica ou aplicação direta do PDF).
   - \`table\`: **SE** o conteúdo ou sua explicação mencionar qualquer tabela, quadro, classificação, tipos ou comparação entre conceitos (ex.: "conforme a tabela", "tipos de dados", "estruturado vs não estruturado", "5 Vs"), você é **OBRIGADO** a incluir o objeto \`table\` preenchido com \`caption\`, \`headers\` e \`rows\` reais extraídos do PDF! **NUNCA** cite uma tabela sem mostrá-la em \`table\`! Se não houver tabela pertinente naquele card, use \`null\`.
   - \`keyTakeaway\`: dica de ouro objetiva para prova (1–2 frases).
4. **Questões de Múltipla Escolha (\`questionType: "multipla"\`) — RIGOR DE PROVA UNIVERSITÁRIA:**
   - **PROIBIDO** alternativas caricatas, exageradas, obviamente falsas ou "pegadinha descarada".
   - Todas as 4 alternativas DEVEM ter **tamanho semelhante**, **vocabulário técnico equivalente** e **plausibilidade real** (como em questões de ENADE, concursos ou provas rigorosas).
   - **NÃO** use "todas as anteriores" nem "nenhuma das anteriores".
   - **DISTRIBUA** \`correctIndex\` igualmente entre \`0\`, \`1\`, \`2\` e \`3\` (não coloque sempre na opção B / índice 1!).
   - Nas questões \`dificil\`, cobre aplicação, análise de cenário, trade-offs, exceções e comparação entre conceitos próximos.
5. **Questões Dissertativas (\`questionType: "dissertativa"\`):**
   - Inclua **1 questão dissertativa** por lição (\`mediana\` ou \`dificil\`).
   - Peça que o aluno explique, compare, justifique ou aplique um conceito do PDF em um cenário concreto.
   - Preencha \`expectedPoints\` (3 a 4 critérios objetivos que a resposta ideal deve conter) e \`modelAnswer\` (resposta exemplar de nota 10 escrita pelo Professor).
6. Falas curtas e autênticas do Professor em cada questão (máx 18 palavras): \`professorQuipCorrect\`, \`professorQuipHard\`, \`professorQuipWrong\`, \`professorQuipSilly\`.

Responda SOMENTE em JSON válido seguindo exatamente este formato:
{
  "title": "Título atraente da Unidade baseado no conteúdo real",
  "subtitle": "Resumo em 1 frase do que será dominado",
  "lessons": [
    {
      "type": "lesson",
      "title": "Título curto da lição",
      "description": "O que o aluno vai dominar (1 frase)",
      "pageRef": "Págs. X-Y",
      "teachings": [
        {
          "title": "Título do conceito",
          "content": "Explicação aprofundada baseada no PDF...",
          "example": "Exemplo prático concreto (caso real, cenário ou cálculo)...",
          "table": {
            "caption": "Quadro comparativo (ou null se não aplicável)",
            "headers": ["Critério", "Tipo A", "Tipo B"],
            "rows": [["Linha 1", "Valor A1", "Valor B1"]]
          },
          "keyTakeaway": "Dica de ouro para memorizar e não errar na prova."
        }
      ],
      "questions": [
        {
          "questionType": "multipla",
          "difficulty": "mediana",
          "prompt": "Enunciado rigoroso de prova universitária?",
          "options": ["Alt 1 técnica plausível", "Alt 2 técnica plausível", "Alt 3 técnica plausível", "Alt 4 técnica plausível"],
          "correctIndex": 2,
          "explanation": "Explicação detalhada do porquê a correta está certa e o erro conceitual das distratoras.",
          "pageRef": "Pág. X",
          "professorQuipCorrect": "Muito bem, analisou com rigor!",
          "professorQuipHard": "Caramba, essa era nível prova final e você cravou!",
          "professorQuipWrong": "Distratora fina — vale revisar essa distinção.",
          "professorQuipSilly": "Opa! Essa estava básica na apostila, hein!"
        },
        {
          "questionType": "dissertativa",
          "difficulty": "dificil",
          "prompt": "Explique e compare... Justifique com um exemplo prático baseado no material.",
          "expectedPoints": ["Critério técnico 1", "Critério técnico 2", "Exemplo coerente"],
          "modelAnswer": "Resposta exemplar completa de nota 10...",
          "explanation": "Critérios esperados pelo professor na correção.",
          "pageRef": "Pág. X",
          "professorQuipCorrect": "Boa dissertação! Argumentos sólidos.",
          "professorQuipHard": "Texto digno de monitoria! Gabaritou a dissertativa!",
          "professorQuipWrong": "Faltaram conceitos-chave — compare com a resposta modelo.",
          "professorQuipSilly": "Resposta muito rasa! Desenvolva os termos do texto."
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
}) {
  if (!text || text.trim().length < 150) {
    throw new Error('Pouco texto selecionável encontrado nessas páginas.');
  }
  const prompt = buildPrompt({ courseTitle, unitNumber, pageStart, pageEnd, text, focusHint, multimodal: false });
  const { parsed, model } = await runWithFallback([{ text: prompt }], `Unidade ${unitNumber} ("${courseTitle}")`, 0.5);
  const unit = normalizeUnit(parsed, { unitNumber, pageStart, pageEnd, fallbackTitle: `Unidade ${unitNumber}` });
  return { unit, modelUsed: model };
}

export async function generateUnitFromPdfFile({
  courseTitle,
  unitNumber,
  pageStart,
  pageEnd,
  fileUri,
  mimeType = 'application/pdf',
  focusHint = '',
}) {
  const prompt = buildPrompt({ courseTitle, unitNumber, pageStart, pageEnd, text: '', focusHint, multimodal: true });
  const parts = [{ fileData: { mimeType, fileUri } }, { text: prompt }];
  const { parsed, model } = await runWithFallback(
    parts,
    `Visão PDF Unidade ${unitNumber} ("${courseTitle}", págs. ${pageStart}-${pageEnd})`,
    0.5,
  );
  const unit = normalizeUnit(parsed, { unitNumber, pageStart, pageEnd, fallbackTitle: `Unidade ${unitNumber}` });
  return { unit, modelUsed: `${model} (visão PDF)` };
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
