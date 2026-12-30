import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(__dirname, 'data', 'tts-cache');
const TTS_MODEL = 'gemini-2.5-flash-preview-tts';
const DEFAULT_VOICE = process.env.GEMINI_TTS_VOICE || 'Orus';

function ensureCacheDir() {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
}

function pcmToWav(pcmBuffer, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

function sanitizeForSpeech(raw) {
  return String(raw || '')
    .replace(/[#*`_~]/g, '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1800);
}

export async function synthesizeProfessorSpeech(rawText, voiceName = DEFAULT_VOICE) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada para síntese de voz.');
  }

  const text = sanitizeForSpeech(rawText);
  if (!text) {
    throw new Error('Texto vazio para leitura.');
  }

  ensureCacheDir();
  const hash = crypto.createHash('sha256').update(`${TTS_MODEL}:${voiceName}:${text}`).digest('hex').slice(0, 24);
  const cachedPath = path.join(CACHE_DIR, `${hash}.wav`);

  if (fs.existsSync(cachedPath)) {
    return { wavBuffer: fs.readFileSync(cachedPath), cached: true };
  }

  const directedPrompt =
    `Fale em português do Brasil como um professor universitário carismático, didático e calmo, com entonação fluida, natural e envolvente (sem pausas robóticas ou excessivamente lentas), lendo o texto a seguir:\n\n${text}`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:generateContent`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: directedPrompt }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Gemini TTS falhou (${resp.status}): ${errText.slice(0, 250)}`);
  }

  const json = await resp.json();
  const inline = json?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!inline?.data) {
    throw new Error('Gemini TTS não retornou áudio.');
  }

  const mime = String(inline.mimeType || '');
  const rateMatch = mime.match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
  const rawBuffer = Buffer.from(inline.data, 'base64');
  const wavBuffer = mime.toLowerCase().includes('wav')
    ? rawBuffer
    : pcmToWav(rawBuffer, sampleRate, 1, 16);

  fs.writeFileSync(cachedPath, wavBuffer);
  return { wavBuffer, cached: false };
}
