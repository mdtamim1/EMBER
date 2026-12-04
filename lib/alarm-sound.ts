'use client';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => undefined);
  }
  return sharedAudioCtx;
}

/**
 * Plays a distinct 3-burst urgent duty alarm ring via Web Audio API.
 */
export function playEmberAlarmRing(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const start = ctx.currentTime + 0.02;
    const bursts = [0, 0.3, 0.6];

    for (const offset of bursts) {
      for (const [freq, amp] of [
        [880, 0.22],
        [1108.73, 0.16],
        [1318.51, 0.09],
      ] as const) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start + offset);
        gain.gain.setValueAtTime(0.0001, start + offset);
        gain.gain.exponentialRampToValueAtTime(amp, start + offset + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + offset + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start + offset);
        osc.stop(start + offset + 0.26);
      }
    }
  } catch {
    // Ignore Web Audio autoplay blocks until first user gesture
  }
}

/**
 * Speaks a Bangla/English duty voice reminder cleanly.
 */
export function speakEmberReminder(textToSpeak: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    const voices = window.speechSynthesis.getVoices();
    const preferredVoice =
      voices.find((v) => v.lang.toLowerCase().startsWith('bn')) ??
      voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (preferredVoice) utterance.voice = preferredVoice;
    utterance.rate = 0.94;
    utterance.pitch = 1.02;
    utterance.onerror = () => playEmberAlarmRing();
    window.speechSynthesis.speak(utterance);
  } catch {
    // Fallback ring already played by caller
  }
}
