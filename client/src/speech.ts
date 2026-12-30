import { isStandaloneMode } from './api';
import { synthesizeLocalSpeech } from './localEngine';

type Listener = (speaking: boolean, activeId: string | null, loading: boolean) => void;

let currentId: string | null = null;
let currentAudio: HTMLAudioElement | null = null;
let currentObjectUrl: string | null = null;
const memoryCache = new Map<string, string>();
const listeners = new Set<Listener>();

function notify(speaking: boolean, id: string | null, loading = false) {
  currentId = speaking || loading ? id : null;
  listeners.forEach((fn) => fn(speaking, currentId, loading));
}

function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/[#*`_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickBestPortugueseVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const ptBR = voices.filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('pt-br'));
  const pool = ptBR.length > 0 ? ptBR : voices.filter((v) => v.lang.toLowerCase().startsWith('pt'));
  return (
    pool.find((v) => /antonio|daniel|felipe|google português|natural|neural/i.test(v.name)) ||
    pool[0] ||
    null
  );
}

function speakFallbackBrowser(text: string, id: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    notify(false, null, false);
    return;
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = 'pt-BR';
  utter.rate = 1.06;
  utter.pitch = 0.96;
  const voice = pickBestPortugueseVoice();
  if (voice) utter.voice = voice;
  utter.onstart = () => notify(true, id, false);
  utter.onend = () => {
    if (currentId === id) notify(false, null, false);
  };
  utter.onerror = () => {
    if (currentId === id) notify(false, null, false);
  };
  window.speechSynthesis.speak(utter);
}

export const speech = {
  isSupported(): boolean {
    return typeof window !== 'undefined';
  },

  subscribe(fn: Listener): () => void {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },

  stop() {
    if (currentAudio) {
      currentAudio.pause();
      currentAudio.currentTime = 0;
      currentAudio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (currentObjectUrl) {
      currentObjectUrl = null;
    }
    notify(false, null, false);
  },

  async speak(text: string, id = 'default') {
    const cleaned = cleanTextForSpeech(text);
    if (!cleaned) return;

    // Toggle off if clicking the currently active/loading audio button
    if (currentId === id) {
      this.stop();
      return;
    }

    this.stop();
    notify(false, id, true);

    try {
      let audioUrl = memoryCache.get(cleaned);
      if (!audioUrl) {
        let blob: Blob;
        if (isStandaloneMode()) {
          blob = await synthesizeLocalSpeech(cleaned);
        } else {
          const resp = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: cleaned }),
          });
          if (!resp.ok) throw new Error('TTS neural indisponível');
          blob = await resp.blob();
        }
        audioUrl = URL.createObjectURL(blob);
        memoryCache.set(cleaned, audioUrl);
      }

      // If user stopped/switched while waiting for synthesis
      if (currentId !== id) return;

      const audio = new Audio(audioUrl);
      currentAudio = audio;
      currentObjectUrl = audioUrl;

      audio.onplay = () => {
        if (currentId === id) notify(true, id, false);
      };
      audio.onended = () => {
        if (currentId === id) {
          currentAudio = null;
          notify(false, null, false);
        }
      };
      audio.onerror = () => {
        if (currentId === id) {
          currentAudio = null;
          speakFallbackBrowser(cleaned, id);
        }
      };

      await audio.play();
    } catch {
      if (currentId === id) {
        speakFallbackBrowser(cleaned, id);
      }
    }
  },
};
