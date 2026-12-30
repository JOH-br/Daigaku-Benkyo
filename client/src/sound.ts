let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtor) audioCtx = new AudioCtor();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  volume = 0.08,
  delay = 0,
) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export const sound = {
  correct(enabled: boolean) {
    if (!enabled) return;
    tone(523.25, 0.14, 'triangle', 0.08, 0);
    tone(659.25, 0.18, 'triangle', 0.09, 0.09);
  },
  correctHard(enabled: boolean) {
    if (!enabled) return;
    tone(523.25, 0.12, 'triangle', 0.09, 0);
    tone(659.25, 0.12, 'triangle', 0.09, 0.08);
    tone(783.99, 0.14, 'triangle', 0.1, 0.16);
    tone(1046.5, 0.34, 'sine', 0.11, 0.25);
  },
  wrong(enabled: boolean) {
    if (!enabled) return;
    tone(260, 0.18, 'sawtooth', 0.045, 0);
    tone(195, 0.26, 'sawtooth', 0.045, 0.13);
  },
  silly(enabled: boolean) {
    if (!enabled) return;
    // Playful "wah-wah" trombone-like drop for silly errors
    tone(330, 0.14, 'square', 0.032, 0);
    tone(311, 0.14, 'square', 0.032, 0.12);
    tone(293, 0.14, 'square', 0.032, 0.24);
    tone(220, 0.32, 'sawtooth', 0.035, 0.36);
  },
  timeout(enabled: boolean) {
    if (!enabled) return;
    tone(880, 0.12, 'square', 0.04, 0);
    tone(622, 0.25, 'square', 0.04, 0.15);
  },
  tick(enabled: boolean) {
    if (!enabled) return;
    tone(980, 0.035, 'sine', 0.025, 0);
  },
  celebrate(enabled: boolean) {
    if (!enabled) return;
    [523.25, 659.25, 783.99, 987.77, 1046.5].forEach((f, i) => {
      tone(f, 0.26, 'triangle', 0.09, i * 0.085);
    });
  },
  click(enabled: boolean) {
    if (!enabled) return;
    tone(600, 0.04, 'sine', 0.03, 0);
  },
};
