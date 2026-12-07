// Audio: synth WebAudio saja, tanpa file audio. AudioContext hanya dibuat
// setelah interaksi pertama (autoplay block). Semua pemanggil aman bila
// audio mati — tiap bunyi dibungkus try/catch dan no-op saat muted.
export function createAudio() {
  return { ctx: null, muted: false, master: null };
}

export function ensureAudio(audio) {
  if (audio.ctx || audio.muted) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audio.ctx = new Ctx();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = 0.5;
    audio.master.connect(audio.ctx.destination);
  } catch {
    audio.ctx = null;
  }
}

function tone(audio, freq, dur, type = 'sine', vol = 0.3, slideTo = null) {
  if (!audio.ctx || audio.muted) return;
  try {
    const t = audio.ctx.currentTime;
    const osc = audio.ctx.createOscillator();
    const g = audio.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(audio.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  } catch { /* suara gagal: game tetap jalan */ }
}

function noise(audio, dur, vol, filterFreq = 1200) {
  if (!audio.ctx || audio.muted) return;
  try {
    const t = audio.ctx.currentTime;
    const len = Math.floor(audio.ctx.sampleRate * dur);
    const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = audio.ctx.createBufferSource();
    src.buffer = buf;
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const g = audio.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(audio.master);
    src.start(t);
  } catch { /* abaikan */ }
}

export function playWhistle(audio, long = false) {
  tone(audio, 2100, long ? 0.9 : 0.25, 'square', 0.12);
  if (long) {
    setTimeout(() => tone(audio, 2100, 0.5, 'square', 0.12), 250);
    setTimeout(() => tone(audio, 2100, 0.9, 'square', 0.12), 600);
  }
}
export function playKick(audio, power = 0.5) {
  tone(audio, 160, 0.09, 'sine', 0.25 + power * 0.3, 60);
  noise(audio, 0.06, 0.12, 900);
}
export function playThock(audio) {
  tone(audio, 320, 0.06, 'triangle', 0.15, 180);
}
export function playClang(audio) {
  tone(audio, 740, 0.35, 'square', 0.14, 620);
  tone(audio, 1180, 0.25, 'sine', 0.1, 900);
}
export function playCheer(audio) {
  noise(audio, 1.6, 0.3, 900);
  noise(audio, 1.2, 0.2, 1800);
}
export function playGoalJingle(audio) {
  const notes = [523, 659, 784];
  notes.forEach((f, i) => setTimeout(() => tone(audio, f, 0.22, 'triangle', 0.22), i * 130));
}
export function playSave(audio) {
  tone(audio, 440, 0.12, 'triangle', 0.18, 660);
}
