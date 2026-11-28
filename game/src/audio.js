// Tiny WebAudio bleeps — no audio files. Everything is guarded so the game
// runs fine with sound off or before any user gesture.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (!this.ctx) {
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      } catch (e) {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  beep(freq, dur, type = 'sine', vol = 0.08) {
    if (this.muted || !this.ctx) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + dur);
    } catch (e) { /* ignore */ }
  }

  click() { this.beep(660, 0.06, 'square', 0.04); }
  plant() { this.beep(520, 0.09, 'sine', 0.07); this.beep(780, 0.12, 'sine', 0.05); }
  grow() { this.beep(440, 0.1, 'sine', 0.07); setTimeout(() => this.beep(660, 0.12, 'sine', 0.07), 90); setTimeout(() => this.beep(880, 0.16, 'sine', 0.06), 180); }
  breakBlock() { this.beep(180, 0.08, 'triangle', 0.09); }
  deny() { this.beep(140, 0.14, 'sawtooth', 0.05); }
  hiss() { this.beep(1200, 0.1, 'sine', 0.03); }
  win() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.beep(f, 0.22, 'sine', 0.08), i * 140)); }
  lose() { [392, 330, 262, 196].forEach((f, i) => setTimeout(() => this.beep(f, 0.25, 'triangle', 0.07), i * 170)); }
}
