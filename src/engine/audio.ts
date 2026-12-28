// Synthesized Web Audio API Chess Sound Effects (zero external files)

export type SoundKind =
  | 'move'
  | 'capture'
  | 'castle'
  | 'check'
  | 'promote'
  | 'start'
  | 'gameover'
  | 'blunder'
  | 'correct'
  | 'wrong'
  | 'tick'
  | 'notify';

class ChessAudio {
  private ctx: AudioContext | null = null;
  private enabled = true;

  constructor() {
    try {
      const saved = localStorage.getItem('chess_sound_enabled');
      if (saved === '0') this.enabled = false;
    } catch {
      // ignore storage errors
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public toggle(): boolean {
    this.enabled = !this.enabled;
    try {
      localStorage.setItem('chess_sound_enabled', this.enabled ? '1' : '0');
    } catch {
      // ignore
    }
    if (this.enabled) this.play('move');
    return this.enabled;
  }

  private ensureCtx(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    gainVal: number,
    type: OscillatorType = 'triangle',
    delay = 0
  ) {
    const ac = this.ensureCtx();
    if (!ac) return;
    const now = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.015);
  }

  public play(kind: SoundKind): void {
    if (!this.enabled) return;
    switch (kind) {
      case 'move':
        this.tone(290, 125, 0.07, 0.16, 'triangle', 0);
        break;
      case 'capture':
        this.tone(210, 72, 0.095, 0.24, 'sawtooth', 0);
        this.tone(520, 180, 0.045, 0.11, 'triangle', 0.005);
        break;
      case 'castle':
        this.tone(270, 130, 0.065, 0.15, 'triangle', 0);
        this.tone(310, 145, 0.07, 0.16, 'triangle', 0.09);
        break;
      case 'check':
        this.tone(580, 520, 0.11, 0.16, 'sine', 0);
        this.tone(460, 420, 0.13, 0.12, 'sine', 0.08);
        break;
      case 'promote':
        this.tone(440, 554, 0.09, 0.14, 'triangle', 0);
        this.tone(554, 660, 0.11, 0.16, 'triangle', 0.07);
        this.tone(660, 880, 0.16, 0.15, 'sine', 0.14);
        break;
      case 'start':
        this.tone(330, 440, 0.09, 0.14, 'triangle', 0);
        this.tone(494, 587, 0.14, 0.15, 'sine', 0.08);
        break;
      case 'gameover':
        this.tone(392, 392, 0.18, 0.15, 'triangle', 0);
        this.tone(494, 494, 0.2, 0.14, 'triangle', 0.12);
        this.tone(587, 587, 0.36, 0.16, 'sine', 0.24);
        break;
      case 'blunder':
        this.tone(220, 145, 0.22, 0.15, 'sawtooth', 0);
        this.tone(175, 118, 0.28, 0.12, 'triangle', 0.1);
        break;
      case 'correct':
        this.tone(523, 659, 0.1, 0.15, 'sine', 0);
        this.tone(659, 784, 0.18, 0.16, 'sine', 0.09);
        break;
      case 'wrong':
        this.tone(220, 165, 0.16, 0.15, 'sawtooth', 0);
        break;
      case 'tick':
        this.tone(760, 700, 0.04, 0.07, 'sine', 0);
        break;
      case 'notify':
        this.tone(660, 880, 0.11, 0.14, 'sine', 0);
        this.tone(880, 1046, 0.12, 0.12, 'sine', 0.1);
        break;
    }
  }
}

export const audioFX = new ChessAudio();
