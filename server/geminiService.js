import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_MODELS = ['gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-3.1-flash-lite-preview', 'gemini-2.5-flash'];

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

function timerForDifficulty(difficulty) {
  if (difficulty === 'basica') return 30;
  if (difficulty === 'dificil') return 90;
  return 60;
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
    subtitle: String(
      rawUnit.subtitle || `Páginas ${pageStart} a ${pageEnd}`,
    ).trim(),
    pageStart,
    pageEnd,
    color,
    lessons: lessons.slice(0, 5).map((lesson, lIdx) => {
      const isLast = lIdx === lessons.length - 1;
      const type =
        lesson.type === 'boss' || isLast
          ? 'boss'
          : lesson.type === 'review'
            ? 'review'
            : 'lesson';

      const teachings = Array.isArray(lesson.teachings)
        ? lesson.teachings.slice(0, 3).map((t) => ({
            title: String(t.title || 'Conceito-Chave').trim(),
            content: String(t.content || '').trim(),
            keyTakeaway: String(t.keyTakeaway || '').trim(),
          }))
        : [];

      const questions = (Array.isArray(lesson.questions) ? lesson.questions : [])
        .map((q) => {
          const difficulty =
            q.difficulty === 'basica' || q.difficulty === 'mediana' || q.difficulty === 'dificil'
              ? q.difficulty
              : lIdx === 0
                ? 'basica'
                : isLast
                  ? 'dificil'
                  : 'mediana';

          const options = Array.isArray(q.options)
            ? q.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 4)
            : [];
          if (options.length < 2 || !q.prompt) return null;

          let correctIndex = Number.isInteger(q.correctIndex) ? q.correctIndex : 0;
          if (correctIndex < 0 || correctIndex >= options.length) correctIndex = 0;

          return {
            id: `q-${crypto.randomBytes(4).toString('hex')}`,
            difficulty,
            timerSeconds: timerForDifficulty(difficulty),
            prompt: String(q.prompt).trim(),
            options,
            correctIndex,
            explanation: String(q.explanation || 'Revise o resumo da lição para fixar esse ponto.').trim(),
            pageRef: q.pageRef ? String(q.pageRef).trim() : `Págs. ${pageStart}-${pageEnd}`,
            professorQuipCorrect: String(
              q.professorQuipCorrect || 'Muito bem! Você entendeu a lógica.',
            ).trim(),
            professorQuipHard: String(
              q.professorQuipHard || 'Espetacular! Questão nível prova difícil e você cravou!',
            ).trim(),
            professorQuipWrong: String(
              q.professorQuipWrong || 'Quase lá! Essa exige atenção ao detalhe — vamos revisar.',
            ).trim(),
            professorQuipSilly: String(
              q.professorQuipSilly || 'Ôpa! Essa era dada, hein? Lê com calma na próxima!',
            ).trim(),
          };
        })
        .filter(Boolean);

      return {
        id: `les-${unitNumber}-${lIdx + 1}-${crypto.randomBytes(3).toString('hex')}`,
        order: lIdx + 1,
        type,
        title: String(lesson.title || `Lição ${lIdx + 1}`).trim(),
        description: String(lesson.description || 'Aprenda os conceitos e teste seu domínio.').trim(),
        pageRef: String(lesson.pageRef || `Págs. ${pageStart}-${pageEnd}`).trim(),
        xpReward: type === 'boss' ? 120 : 60 + lIdx * 10,
        teachings,
        questions,
        completed: false,
        bestScore: 0,
        stars: 0,
        attempts: 0,
      };
    }).filter((l) => l.questions.length > 0),
  };
}

function buildPrompt({ courseTitle, unitNumber, pageStart, pageEnd, text, focusHint, multimodal = false }) {
  const sourceSection = multimodal
    ? `Analise VISUALMENTE e com atenção máxima as **páginas ${pageStart} a ${pageEnd}** do PDF anexado ("${courseTitle}"). Leia todo texto nas imagens, títulos, subtítulos, listas, tabelas, diagramas e fórmulas desse intervalo de páginas. Cite os números reais das páginas em \`pageRef\` (ex: "Pág. ${pageStart}").`
    : `Crie a unidade baseada EXCLUSIVAMENTE no trecho abaixo do PDF "${courseTitle}" (páginas ${pageStart} a ${pageEnd}).`;

  return `Você é um professor universitário brasileiro carismático, exigente na medida certa, bem-humorado e didático, criando uma unidade de estudo estilo Duolingo no app "Daigaku no Benkyō" (Estudo da Faculdade).

Crie a **Unidade ${unitNumber}** da apostila "${courseTitle}" (páginas ${pageStart} a ${pageEnd}).
${sourceSection}
${focusHint ? `Dica de foco/capítulo: ${focusHint}` : ''}

REGRAS PEDAGÓGICAS OBRIGATÓRIAS:
1. Idioma: **Português do Brasil** natural, acadêmico mas acessível.
2. Gere exatamente **4 lições progressivas**:
   - Lição 1 (type: "lesson"): Fundamentos básicos (maioria de questões \`basica\`, algumas \`mediana\`).
   - Lição 2 (type: "lesson"): Conceitos intermediários e conexões (\`basica\`, \`mediana\`).
   - Lição 3 (type: "review"): Aplicação prática / análise (\`mediana\`, \`dificil\`).
   - Lição 4 (type: "boss"): Desafio do Professor — revisão forte da unidade (\`mediana\` e \`dificil\`).
3. Cada lição deve ter:
   - **2 a 3 ensinamentos curtos** (\`teachings\`) que realmente explicam o conteúdo do PDF antes das perguntas (nada genérico! Use definições, exemplos e termos reais do trecho).
   - **4 questões** (\`questions\`) objetivas de múltipla escolha com exatamente 4 alternativas plausíveis cada (\`options\`), sem "todas as anteriores" preguiçoso.
4. Dificuldades permitidas em \`difficulty\`:
   - \`"basica"\` (cronômetro de 30s — conceitos diretos, definições claras)
   - \`"mediana"\` (cronômetro de 60s — interpretação ou relação entre conceitos)
   - \`"dificil"\` (cronômetro de 90s — análise profunda, exceções, aplicação complexa)
5. Para cada questão, escreva falas curtas (máx 18 palavras) e divertidas do Professor:
   - \`professorQuipCorrect\`: elogio breve ao acertar básica/mediana
   - \`professorQuipHard\`: comemoração empolgada ao acertar questão difícil
   - \`professorQuipWrong\`: incentivo calmo ao errar mediana/difícil
   - \`professorQuipSilly\`: brincadeira respeitosa de professor quando o aluno erra uma básica ("erro bobo")
6. Sempre informe \`pageRef\` realista (ex: "Pág. ${pageStart}").
7. Garanta que \`correctIndex\` (0, 1, 2 ou 3) aponta exatamente para a alternativa correta.

Responda SOMENTE em JSON válido seguindo exatamente este formato:
{
  "title": "Título atraente da Unidade baseado no conteúdo real",
  "subtitle": "Resumo em 1 frase do que será dominado",
  "lessons": [
    {
      "type": "lesson",
      "title": "Título curto da lição",
      "description": "O que o aluno vai aprender (1 frase)",
      "pageRef": "Págs. X-Y",
      "teachings": [
        {
          "title": "Título do conceito",
          "content": "Explicação clara e rica (3 a 5 linhas) baseada no PDF.",
          "keyTakeaway": "Dica de ouro em 1 frase para memorizar."
        }
      ],
      "questions": [
        {
          "difficulty": "basica",
          "prompt": "Enunciado claro e objetivo?",
          "options": ["Alternativa A", "Alternativa B", "Alternativa C", "Alternativa D"],
          "correctIndex": 0,
          "explanation": "Por que a alternativa correta está certa (baseado no PDF).",
          "pageRef": "Pág. X",
          "professorQuipCorrect": "Muito bem, direto ao ponto!",
          "professorQuipHard": "Caramba, essa até eu respeito! Gabaritou!",
          "professorQuipWrong": "Boa tentativa, mas atenção ao detalhe do texto.",
          "professorQuipSilly": "Opa! Essa estava no rodapé da lousa, hein!"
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

function extractJsonFromText(raw) {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed);
  }
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    return JSON.parse(fenceMatch[1].trim());
  }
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

  // Step 1: Start resumable upload session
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
  if (!uploadUrl) {
    throw new Error('Gemini Files API não retornou URL de upload.');
  }

  // Step 2: Upload raw PDF bytes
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

  // Step 3: Poll until file state is ACTIVE (if processing)
  const fileName = fileInfo.name;
  for (let i = 0; i < 30 && fileInfo.state === 'PROCESSING'; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const check = await fetch(`https://generativelanguage.googleapis.com/v1beta/${fileName}`, {
      headers: { 'x-goog-api-key': apiKey },
    });
    if (check.ok) {
      fileInfo = await check.json();
    }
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

async function callGemini(model, parts, apiKey) {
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
        temperature: 0.4,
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
  if (!candidateText) {
    throw new Error(`Gemini ${model} retornou resposta vazia.`);
  }
  return extractJsonFromText(candidateText);
}

export async function generateUnitFromText({
  courseTitle,
  unitNumber,
  pageStart,
  pageEnd,
  text,
  focusHint = '',
}) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada em server/.env.');
  }
  if (!text || text.trim().length < 150) {
    throw new Error(
      'Pouco texto selecionável encontrado nessas páginas.',
    );
  }

  const prompt = buildPrompt({ courseTitle, unitNumber, pageStart, pageEnd, text, focusHint, multimodal: false });
  const models = getModelChain();
  let lastError = null;

  for (const model of models) {
    try {
      console.log(`[Gemini] Gerando Unidade ${unitNumber} ("${courseTitle}", págs. ${pageStart}-${pageEnd}) via ${model}...`);
      const parsed = await callGemini(model, [{ text: prompt }], apiKey);
      const unit = normalizeUnit(parsed, {
        unitNumber,
        pageStart,
        pageEnd,
        fallbackTitle: `Unidade ${unitNumber}`,
      });
      console.log(`[Gemini] Sucesso via ${model}: "${unit.title}" (${unit.lessons.length} lições).`);
      return { unit, modelUsed: model };
    } catch (err) {
      console.warn(`[Gemini] Falha com ${model}:`, err.message);
      lastError = err;
    }
  }

  throw lastError || new Error('Todos os modelos Gemini falharam.');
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
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada em server/.env.');
  }

  const prompt = buildPrompt({
    courseTitle,
    unitNumber,
    pageStart,
    pageEnd,
    text: '',
    focusHint,
    multimodal: true,
  });

  const parts = [
    { fileData: { mimeType, fileUri } },
    { text: prompt },
  ];

  const models = getModelChain();
  let lastError = null;

  for (const model of models) {
    try {
      console.log(`[Gemini Vision] Gerando Unidade ${unitNumber} ("${courseTitle}", págs. ${pageStart}-${pageEnd}) via ${model}...`);
      const parsed = await callGemini(model, parts, apiKey);
      const unit = normalizeUnit(parsed, {
        unitNumber,
        pageStart,
        pageEnd,
        fallbackTitle: `Unidade ${unitNumber}`,
      });
      console.log(`[Gemini Vision] Sucesso via ${model}: "${unit.title}" (${unit.lessons.length} lições).`);
      return { unit, modelUsed: `${model} (visão PDF)` };
    } catch (err) {
      console.warn(`[Gemini Vision] Falha com ${model}:`, err.message);
      lastError = err;
    }
  }

  throw lastError || new Error('Todos os modelos Gemini falharam ao ler o PDF em imagem.');
}
