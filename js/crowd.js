// Crowd + casino ambience, all synthesized with WebAudio (no downloaded files, nothing to license).
// Nothing plays until start(ctx) is called from the first user interaction.
let ctx = null, master = null, noiseBuf = null, brownBuf = null, ambGain = null, muted = false, clinkTimer = 0;
const rnd = (a, b) => a + Math.random() * (b - a);
function makeNoise(seconds, brown) {
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate); const d = b.getChannelData(0); let last = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
  return b;
}
function noiseSrc(buf = noiseBuf) { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = 0; s.loopEnd = buf.duration; return s; }
export function start(audioCtx) {
  if (ctx || !audioCtx) return; ctx = audioCtx;
  master = ctx.createGain(); master.gain.value = muted ? 0 : 1;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  noiseBuf = makeNoise(3, false); brownBuf = makeNoise(4, true);
  // low casino ambience: rumble + a murmur band that slowly breathes + distant chip clinks
  ambGain = ctx.createGain(); ambGain.gain.value = 0.05; ambGain.connect(master);
  const rum = noiseSrc(brownBuf); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; rum.connect(lp).connect(ambGain); rum.start();
  for (const f of [420, 760, 1250]) {
    const n = noiseSrc(); n.playbackRate.value = rnd(0.9, 1.1); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 2.2;
    const g = ctx.createGain(); g.gain.value = 0.18; const lfo = ctx.createOscillator(); lfo.frequency.value = rnd(0.07, 0.2); const lg = ctx.createGain(); lg.gain.value = 0.1; lfo.connect(lg).connect(g.gain); lfo.start();
    n.connect(bp).connect(g).connect(ambGain); n.start(ctx.currentTime + rnd(0, 0.5));
  }
  const clink = () => { if (!ctx) return; const t = ctx.currentTime; const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = rnd(2600, 4200);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(rnd(0.05, 0.12), t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g).connect(ambGain); o.start(t); o.stop(t + 0.1); clinkTimer = setTimeout(clink, rnd(900, 4200)); };
  clinkTimer = setTimeout(clink, 1500);
}
export function setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.05); }
export const isMuted = () => muted;
export const started = () => !!ctx;
// one "voice" in a crowd: band-limited noise with its own swell
function voice(t0, dur, f, peak, out, q = 2.5) {
  const n = noiseSrc(); n.playbackRate.value = rnd(0.8, 1.2); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
  const g = ctx.createGain(); const a = rnd(0.04, 0.25);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + a); g.gain.setValueAtTime(peak, t0 + a + dur * 0.35);
  g.gain.exponentialRampToValueAtTime(peak * 0.5, t0 + a + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + dur);
  n.connect(bp).connect(g).connect(out); n.start(t0); n.stop(t0 + a + dur + 0.05);
}
// a sung "woo"/"aww": sawtooth through a vowel-ish formant, with a pitch glide
function shout(t0, dur, f0, f1, peak, out, formant = 900) {
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  const vib = ctx.createOscillator(); vib.frequency.value = rnd(5, 7); const vg = ctx.createGain(); vg.gain.value = f0 * 0.02; vib.connect(vg).connect(o.frequency);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = formant; bp.Q.value = 3;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(bp).connect(g).connect(out); o.start(t0); vib.start(t0); o.stop(t0 + dur + 0.05); vib.stop(t0 + dur + 0.05);
}
function claps(t0, dur, rate, out, peak) {
  let t = t0; while (t < t0 + dur) { const k = (t - t0) / dur; const s = ctx.createBufferSource(); s.buffer = noiseBuf; const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = rnd(1100, 2400); hp.Q.value = 1.2;
    const g = ctx.createGain(); const p = peak * (1 - k * 0.8); g.gain.setValueAtTime(p, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    s.connect(hp).connect(g).connect(out); s.start(t, rnd(0, 2.5), 0.04); t += rnd(0.3, 1.7) / rate; }
}
function bus() { const g = ctx.createGain(); g.gain.value = 1; g.connect(master); return g; }
// size: 'big' (shooter makes the point) or 'small' (natural 7/11 on the come-out)
export function cheer(size = 'small') {
  if (!ctx || muted) return; const t = ctx.currentTime + 0.05, out = bus(); const big = size === 'big';
  const n = big ? 16 : 7, dur = big ? 2.6 : 1.4, pk = big ? 0.11 : 0.07;
  for (let i = 0; i < n; i++) voice(t + rnd(0, 0.25), dur * rnd(0.7, 1.1), rnd(600, 2600), pk * rnd(0.6, 1), out);
  for (let i = 0; i < (big ? 5 : 2); i++) { const f = rnd(260, 420); shout(t + rnd(0, 0.4), rnd(0.6, 1.2), f, f * rnd(1.3, 1.7), big ? 0.05 : 0.035, out, rnd(700, 1100)); }
  claps(t + 0.2, big ? 2.4 : 1.1, big ? 28 : 12, out, big ? 0.25 : 0.15);
}
export function groan() {
  if (!ctx || muted) return; const t = ctx.currentTime + 0.05, out = bus();
  for (let i = 0; i < 9; i++) voice(t + rnd(0, 0.2), rnd(1.1, 1.6), rnd(260, 700), 0.07, out, 3.5);
  for (let i = 0; i < 5; i++) { const f = rnd(150, 230); shout(t + rnd(0, 0.25), rnd(1.1, 1.6), f, f * 0.68, 0.06, out, rnd(500, 750)); }
}
