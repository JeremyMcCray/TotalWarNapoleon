// Synthesised battle sounds (no audio files): musketry, cannon, melee, drums.
export class Sfx {
  constructor() { this.ctx = null; this.muted = false; this.budget = 0; this.last = 0; }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.55;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 8; comp.attack.value = 0.002; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(ctx.destination);
    const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.55; }

  // crude voice limiter so a big battle doesn't spawn hundreds of nodes
  allow(cost) {
    const now = performance.now();
    this.budget = Math.max(0, this.budget - (now - this.last) * 0.06); this.last = now;
    if (this.budget > 60) return false;
    this.budget += cost; return true;
  }

  burst(when, dur, freq, q, type, vol, rate) {
    const ctx = this.ctx, src = ctx.createBufferSource();
    src.buffer = this.noise; src.playbackRate.value = rate || 1;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(when, Math.random() * 1.5, dur + 0.05);
  }

  volley(shooters, vol) {
    if (!this.ctx || this.muted || vol < 0.05 || !this.allow(8)) return;
    const t = this.ctx.currentTime, n = Math.max(3, Math.min(12, Math.round(shooters / 7)));
    for (let i = 0; i < n; i++) {
      const w = t + Math.random() * 0.6;
      this.burst(w, 0.11 + Math.random() * 0.08, 900 + Math.random() * 1500, 0.8, 'bandpass', vol * (0.35 + Math.random() * 0.4), 0.7 + Math.random() * 0.7);
    }
    this.burst(t + 0.05, 0.9, 300, 0.5, 'lowpass', vol * 0.35, 0.5); // rolling body of the volley
  }

  cannon(vol) {
    if (!this.ctx || this.muted || vol < 0.05 || !this.allow(6)) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this.burst(t, 1.4, 260, 0.4, 'lowpass', vol * 1.3, 0.45);
    this.burst(t, 0.2, 1200, 0.6, 'bandpass', vol * 0.5, 1);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(32, t + 0.5);
    g.gain.setValueAtTime(vol * 0.9, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.75);
  }

  melee(vol) {
    if (!this.ctx || this.muted || vol < 0.05 || !this.allow(6)) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 7; i++) this.burst(t + Math.random() * 0.9, 0.05 + Math.random() * 0.05, 3200 + Math.random() * 2500, 6, 'bandpass', vol * 0.35, 1.2);
    this.burst(t, 1.2, 500, 0.7, 'bandpass', vol * 0.25, 0.6);
  }

  drums() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const pat = [0, 0.25, 0.5, 0.625, 0.75, 1.0, 1.25, 1.5, 1.625, 1.75, 1.875, 2.0];
    for (const p of pat) this.burst(t + p * 0.9, 0.09, 420, 1.2, 'bandpass', 0.5, 0.8);
  }
}
