type Listener = (speaking: boolean, activeId: string | null) => void;

let currentId: string | null = null;
const listeners = new Set<Listener>();

function notify(speaking: boolean, id: string | null) {
  currentId = speaking ? id : null;
  listeners.forEach((fn) => fn(speaking, currentId));
}

function pickBestPortugueseVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const ptBR = voices.filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('pt-br'));
  const ptAny = voices.filter((v) => v.lang.toLowerCase().startsWith('pt'));
  const pool = ptBR.length > 0 ? ptBR : ptAny;
  if (!pool.length) return null;

  // Prefer natural / male professor-like voices when available
  const preferred =
    pool.find((v) => /antonio|daniel|felipe|ricardo|google português|natural|neural|microsoft/i.test(v.name)) ||
    pool[0];
  return preferred;
}

export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/[#*`_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export const speech = {
  isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  },

  subscribe(fn: Listener): () => void {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },

  stop() {
    if (!this.isSupported()) return;
    window.speechSynthesis.cancel();
    notify(false, null);
  },

  speak(text: string, id = 'default', rate = 1.02) {
    if (!this.isSupported()) return;
    const cleaned = cleanTextForSpeech(text);
    if (!cleaned) return;

    // Toggle off if same button clicked while speaking
    if (currentId === id && window.speechSynthesis.speaking) {
      this.stop();
      return;
    }

    window.speechSynthesis.cancel();

    const startUtterance = () => {
      const utter = new SpeechSynthesisUtterance(cleaned);
      utter.lang = 'pt-BR';
      utter.rate = rate;
      utter.pitch = 0.94; // Slightly warmer professor pitch
      const voice = pickBestPortugueseVoice();
      if (voice) utter.voice = voice;

      utter.onstart = () => notify(true, id);
      utter.onend = () => {
        if (currentId === id) notify(false, null);
      };
      utter.onerror = () => {
        if (currentId === id) notify(false, null);
      };

      window.speechSynthesis.speak(utter);
    };

    // Some Chromium versions populate voices asynchronously
    if (window.speechSynthesis.getVoices().length === 0) {
      window.speechSynthesis.onvoiceschanged = () => {
        window.speechSynthesis.onvoiceschanged = null;
        startUtterance();
      };
      // Fallback if event doesn't fire quickly
      window.setTimeout(() => {
        if (!window.speechSynthesis.speaking) startUtterance();
      }, 250);
    } else {
      startUtterance();
    }
  },
};
