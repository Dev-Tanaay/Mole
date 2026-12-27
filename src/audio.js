// All sound is synthesised, so there are no audio files to load.
export class Sound {
  constructor() { this.on = true; this.l = { x: 0, z: 0, yaw: 0 }; }
  start() { if (this.ctx) return this.ctx.resume(); try { const c = this.ctx = new AudioContext(); this.out = c.createGain(); this.out.gain.value = .7; this.out.connect(c.destination); const n = this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = n; s.loop = true; f.type = 'lowpass'; f.frequency.value = 160; g.gain.value = .05; s.connect(f).connect(g).connect(this.out); s.start(); } catch { this.ctx = null; } }
  mute() { this.on = !this.on; if (this.out) this.out.gain.value = this.on ? .7 : 0; return this.on; }
  place(x, z, reach) { // volume and left/right position for a sound in the world
    const g = this.ctx.createGain(), p = this.ctx.createStereoPanner(); let v = 1, pan = 0;
    if (x !== undefined) { const dx = x - this.l.x, dz = z - this.l.z, d = Math.hypot(dx, dz); v = 1 / (1 + (d / reach) ** 2); pan = d < .5 ? 0 : (dx * -Math.cos(this.l.yaw) + dz * Math.sin(this.l.yaw)) / d * .85; }
    g.gain.value = v; p.pan.value = pan; g.connect(p).connect(this.out); return g;
  }
  tone(to, f0, f1, at, len, vol, type = 'sine') { const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(.02, len / 3)); g.gain.exponentialRampToValueAtTime(.0005, t + len); o.connect(g).connect(to); o.start(t); o.stop(t + len + .02); }
  hiss(to, freq, at, len, vol, type = 'lowpass') { const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = type; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0005, t + len); s.connect(f).connect(g).connect(to); s.start(t, Math.random() * .5); s.stop(t + len); }
  // Quiet spaghetti-western bass that speeds up as the area closes in
  music(dt, heat) {
    if (!this.ctx || !this.on) return; this.mt = (this.mt || 0) - dt; if (this.mt > 0) return; this.mt = .46 - heat * .2; const i = this.mi = ((this.mi ?? -1) + 1) % 32, b = [98, 0, 147, 98, 0, 98, 131, 147][i % 8] * (i >= 24 ? .89 : i >= 16 ? 1.19 : 1);
    if (b) this.tone(this.out, b, b * .995, 0, .4, .085 + heat * .05, 'triangle'); if (i % 4 === 2) this.hiss(this.out, 5200, 0, .05, .02 + heat * .03, 'highpass'); if (heat > .45 && i % 16 === 0) this.tone(this.out, 587, 392, 0, .9, .03, 'sawtooth');
  }
  play(k, x, z) {
    if (!this.ctx || !this.on) return; const p = this.place(x, z, k === 'shot' ? 22 : k === 'whistle' ? 15 : k === 'step' ? 2.5 : k === 'spur' ? 5 : k === 'talk' ? 3 : k === 'dance' ? 4 : 7);
    if (k === 'whistle') { this.tone(p, 1500, 2350, 0, .28, .5); this.tone(p, 2350, 1450, .3, .5, .5); this.hiss(p, 3500, 0, .7, .03, 'bandpass'); }
    else if (k === 'shot') { this.hiss(p, 2600, 0, .22, 1.1); this.hiss(p, 500, 0, .5, .8); this.tone(p, 170, 40, 0, .2, .9); }
    else if (k === 'stab') { this.tone(p, 2600, 5200, 0, .22, .16); this.hiss(p, 6000, 0, .2, .3, 'highpass'); }
    else if (k === 'draw') { this.hiss(p, 3000, 0, .05, .5, 'bandpass'); this.hiss(p, 4200, .1, .05, .6, 'bandpass'); }
    else if (k === 'slip') { this.tone(p, 420, 1500, 0, .28, .4, 'triangle'); this.tone(p, 1500, 260, .28, .35, .35, 'triangle'); this.tone(p, 110, 40, .6, .25, .9); }
    else if (k === 'plop') { this.tone(p, 300, 120, 0, .12, .35); this.hiss(p, 900, 0, .06, .3); }
    else if (k === 'lasso') { for (const i of [0, .12, .24]) this.hiss(p, 1400 + i * 3000, i, .12, .5, 'bandpass'); this.hiss(p, 5000, .38, .07, .9, 'highpass'); }
    else if (k === 'dark') { this.tone(p, 420, 32, 0, 1.1, .5, 'sawtooth'); this.hiss(p, 300, .1, .6, .5); }
    else if (k === 'pick') for (let i = 0; i < 9; i++) this.tone(p, 2400 + (i % 3) * 500, 2300, i * .3 + Math.random() * .1, .05, .16, 'square');
    else if (k === 'dance') for (let i = 0; i < 8; i++) { this.tone(p, [98, 98, 147, 131][i % 4] * (i % 2 ? 2 : 1), 90, i * .2, .16, .22, 'sawtooth'); if (i % 2) this.hiss(p, 6000, i * .2, .05, .18, 'highpass'); else this.tone(p, 140, 45, i * .2, .12, .5); }
    else if (k === 'step') this.hiss(p, 420, 0, .09, .35);
    else if (k === 'talk') { const b = 130 + Math.random() * 130; for (let i = 0; i < 6; i++) this.tone(p, b * (1 + Math.random() * .4), b * (.9 + Math.random() * .3), i * .13, .11, .16, 'triangle'); }
    else if (k === 'alarm') for (const i of [0, .35]) this.tone(p, 620, 460, i, .3, .2, 'triangle');
    else if (k === 'tick') this.tone(p, 900, 880, 0, .06, .12, 'square');
    else if (k === 'beat') { this.tone(p, 70, 42, 0, .16, .8); this.tone(p, 62, 38, .2, .18, .55); }
    else if (k === 'wrong') { this.tone(p, 220, 150, 0, .35, .3, 'sawtooth'); }
    else if (k === 'spur') { this.hiss(p, 420, 0, .09, .5); this.tone(p, 4200, 4000, .03, .09, .06); this.tone(p, 5300, 5100, .07, .08, .045); }
    else if (k === 'ding') { this.tone(p, 1320, 1320, 0, .1, .14, 'square'); this.tone(p, 1980, 1980, .08, .3, .14, 'square'); }
    else if (k === 'bell') for (const [f, v] of [[196, .5], [392, .25], [523, .16], [831, .1]]) this.tone(p, f, f * .995, 0, 2.6, v);
    else if (k === 'thud') { this.tone(p, 110, 40, 0, .22, .9); this.hiss(p, 300, 0, .15, .5); }
    else if (k === 'cell') { this.tone(p, 480, 470, 0, .5, .3, 'square'); this.hiss(p, 1600, 0, .3, .8, 'bandpass'); }
    else if (k === 'win') [392, 494, 587, 784].forEach((f, i) => this.tone(p, f, f, i * .13, .5, .25, 'triangle')); else if (k === 'lose') [392, 349, 294, 220].forEach((f, i) => this.tone(p, f, f * .98, i * .19, .55, .25, 'triangle'));
  }
}
