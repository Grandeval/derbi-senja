// Staging screenshot ?shot=action|buildup|goal|fulltime (&seed=N).
// Tiap adegan dimainkan dulu oleh autopilot dengan aturan asli (bukan gambar
// tempel), lalu dibekukan di frame terbaik. Skor/jam pada shot cover, goal,
// dan full-time disetel eksplisit seperti brief §8 — staging, bukan hasil
// simulasi yang kebetulan — dan dicatat di sini supaya jujur.
import { FIELD, STEP } from './config.js';
import { createMatch, startMatch, stepMatch, controlledPlayer } from './match.js';
import { ACT_PASS, ACT_SHOOT_RELEASE, ACT_TACKLE } from './input.js';
import { createRandom, dist } from './random.js';
import { showBanner, crowdCheer, burst, addTrauma } from './feel.js';

/** Autopilot dalam-proses: kejar bola, oper bila ditekan, tembak bila dekat gawang. */
function autopilotInput(state) {
  const me = controlledPlayer(state);
  const ball = state.ball;
  const input = { move: { x: 0, y: 0, sprint: false }, actions: 0, shootPower: 0.6 };
  if (!me) return input;
  const hasBall = ball.owner === me.id;
  const tx = hasBall ? (me.team === 'home' ? 1170 : 110) : ball.x;
  const ty = hasBall ? 360 + (ball.y > 360 ? -50 : 50) : ball.y;
  const dx = tx - me.x;
  const dy = ty - me.y;
  input.move.x = Math.abs(dx) > 12 ? Math.sign(dx) : 0;
  input.move.y = Math.abs(dy) > 12 ? Math.sign(dy) : 0;
  input.move.sprint = me.stamina > 40 && Math.hypot(dx, dy) > 120;
  const nearestFoe = state.players
    .filter((p) => p.team !== me.team)
    .map((p) => dist(p.x, p.y, me.x, me.y))
    .sort((a, b) => a - b)[0];
  if (hasBall && dist(ball.x, ball.y, me.team === 'home' ? 1170 : 110, 360) < 280) {
    input.actions |= ACT_SHOOT_RELEASE;
    input.shootPower = 0.85;
  } else if (hasBall && nearestFoe < 55) {
    input.actions |= ACT_PASS;
  } else if (!hasBall && ball.owner !== null && ball.owner !== me.id
    && dist(ball.x, ball.y, me.x, me.y) < 42) {
    input.actions |= ACT_TACKLE;
  }
  return input;
}

function snapshot(state) {
  return JSON.parse(JSON.stringify({
    players: state.players, ball: state.ball, score: state.score,
    clock: state.clock, time: state.time, scorers: state.scorers,
    stats: state.stats, phase: state.phase,
  }));
}
function restore(state, snap) {
  state.players = snap.players;
  state.ball = snap.ball;
  state.score = snap.score;
  state.clock = snap.clock;
  state.time = snap.time;
  state.scorers = snap.scorers;
  state.stats = snap.stats;
  state.phase = snap.phase;
}

/** Dorong bola ke dalam gawang lewat jalur gol asli (fisika + scoreGoal). */
function settleToPlay(state) {
  const empty = { move: { x: 0, y: 0, sprint: false }, actions: 0, shootPower: 0 };
  for (let i = 0; i < 600 && state.phase !== 'play'; i += 1) {
    stepMatch(state, empty, STEP);
  }
  return state.phase === 'play';
}

function forceGoal(state, team) {
  if (!settleToPlay(state)) return false;
  const gx = team === 'home' ? FIELD.right : FIELD.left;
  const dir = team === 'home' ? 1 : -1;
  state.ball.owner = null;
  state.ball.ownerTeam = null;
  // Sangat dekat garis (4px) supaya bola melewati garis dalam satu langkah,
  // sebelum kiper/bek sempat memblok — jalur golnya tetap lewat fisika asli.
  state.ball.x = gx - dir * 4;
  state.ball.y = 360;
  state.ball.z = 0;
  state.ball.vx = dir * 600;
  state.ball.vy = 0;
  state.ball.vz = 0;
  state.ball.lastTouch = state.players.find((p) => p.team === team && p.role === 'ST').id;
  // Gol paksa ini tetap sebuah tembakan ke gawang (lewat fisika asli) —
  // catat sebagai tembakan supaya statistik di layar akhir konsisten
  // dengan papan skor (tanpa ini 5 gol tampil dari 1 tembakan).
  state.stats[team === 'home' ? 'shotsHome' : 'shotsAway'] += 1;
  const empty = { move: { x: 0, y: 0, sprint: false }, actions: 0, shootPower: 0 };
  for (let i = 0; i < 600 && state.phase !== 'goal'; i += 1) {
    stepMatch(state, empty, STEP);
  }
  return state.phase === 'goal';
}

/** Majukan fase goal 0,9 dtk ke dalam selebrasi (banner + konfeti masih hidup). */
function advanceCelebration(state, steps) {
  for (let i = 0; i < steps; i += 1) {
    stepMatch(state, { move: { x: 0, y: 0, sprint: false }, actions: 0, shootPower: 0 }, STEP);
  }
}

/** Skor aksi: kerumunan di sekitar bola paling berat, lalu kedekatan ke gawang. */
function actionScore(state) {
  const ball = state.ball;
  const gx = 1170;
  const nearGoal = -dist(ball.x, ball.y, gx, 360);
  let cluster = 0;
  for (const p of state.players) if (dist(p.x, p.y, ball.x, ball.y) < 130) cluster += 1;
  const inBox = ball.x > 1010 && ball.y > 250 && ball.y < 470 ? 200 : 0;
  return nearGoal + cluster * 60 + inBox;
}

/**
 * Siapkan `state` + `feel` untuk shot bernama. Mengembalikan state yang sama.
 * `seed` membuat tiap shot deterministik.
 */
export function stageShot(name, seed) {
  const rng = createRandom(seed);
  const state = createMatch(rng, 'derbi');
  startMatch(state);
  if (name === 'goal') {
    // Menit pencetak gol disebar (laga 3 menit: 1', 2', 2', 3') dengan
    // memajukan jam laga sebelum tiap gol paksa — staging, dicatat di sini.
    const goalTimes = [20, 75, 95, 130];
    const goals = ['home', 'home', 'away', 'home'];
    for (let g = 0; g < goals.length; g += 1) {
      state.time = goalTimes[g];
      state.clock = Math.max(1, 180 - goalTimes[g]);
      if (!forceGoal(state, goals[g])) throw new Error(`stageShot goal: gol paksa ${goals[g]} gagal`);
    }
    advanceCelebration(state, 54);
    state.score = { home: 3, away: 1 };
    state.clock = 50;
    return { state, kind: 'goal' };
  }
  if (name === 'fulltime') {
    const goalTimes = [20, 75, 95, 130, 160];
    const goals = ['home', 'home', 'away', 'home', 'away'];
    for (let g = 0; g < goals.length; g += 1) {
      state.time = goalTimes[g];
      state.clock = Math.max(1, 180 - goalTimes[g]);
      if (!forceGoal(state, goals[g])) throw new Error(`stageShot fulltime: gol paksa ${goals[g]} gagal`);
    }
    // Statistik layar akhir harus bercerita seperti laga sungguhan: mainkan
    // 20 detik terakhir dengan autopilot (bukan input kosong — itu hanya
    // menghasilkan 0 operan/0% akurasi untuk pemenang). Gol yang kebetulan
    // terjadi di 20 detik ini dipotong dari daftar pencetak + skor tetap
    // 3-2 staging.
    const stagedScorers = [...state.scorers];
    state.clock = 20;
    for (let i = 0; i < 3600 && state.phase !== 'fulltime'; i += 1) {
      const input = state.phase === 'play' ? autopilotInput(state) : { move: { x: 0, y: 0, sprint: false }, actions: 0, shootPower: 0 };
      stepMatch(state, input, STEP);
    }
    if (state.phase !== 'fulltime') throw new Error('stageShot fulltime: laga tidak berakhir');
    state.scorers = stagedScorers;
    state.score = { home: 3, away: 2 };
    return { state, kind: 'fulltime' };
  }
  // action / buildup: simulasi autopilot, beku di frame terbaik.
  const seconds = name === 'buildup' ? 30 : 150;
  let best = null;
  let bestScore = -Infinity;
  let passFrame = null;
  let passCountdown = -1;
  for (let i = 0; i < seconds / STEP; i += 1) {
    const input = autopilotInput(state);
    const events = stepMatch(state, input, STEP);
    if (state.phase === 'goal') {
      advanceCelebration(state, 150);
      continue;
    }
    if (state.phase !== 'play') continue;
    // Buildup: beku 8 langkah setelah operan dilepas — bola masih melayang.
    if (name === 'buildup') {
      if (events.some((e) => e.type === 'pass') && passCountdown < 0) passCountdown = 8;
      if (passCountdown > 0) {
        passCountdown -= 1;
        if (passCountdown === 0 && state.ball.owner === null
          && state.ball.x > 420 && state.ball.x < 860) {
          passFrame = snapshot(state);
        }
      }
    }
    const s = actionScore(state);
    if (s > bestScore) { bestScore = s; best = snapshot(state); }
  }
  if (name === 'buildup' && passFrame) {
    restore(state, passFrame);
    state.score = { home: 1, away: 0 };
    state.clock = 134;
    return { state, kind: 'buildup' };
  }
  if (!best) throw new Error(`stageShot ${name}: tidak ada frame`);
  restore(state, best);
  if (name === 'action') {
    // Cover §8: perebutan bola di kotak penalti, 8-10 pemain se-frame.
    // Simulasi autopilot jarang memadatkan pemain di kotak (formasi menyebar),
    // jadi bila frame terbaik sim masih longgar, tata perebutan secara
    // eksplisit — staging cover, dicatat di sini; render-nya tetap kode game.
    const ball = state.ball;
    let cluster = 0;
    for (const p of state.players) if (dist(p.x, p.y, ball.x, ball.y) < 130) cluster += 1;
    if (cluster < 6) {
      const at = (id, x, y, facing, stamina) => {
        const p = state.players.find((q) => q.id === id);
        p.x = x; p.y = y; p.vx = 0; p.vy = 0;
        p.facing = facing; p.stamina = stamina; p.stun = 0; p.slide = 0;
        p.controlled = false;
      };
      // Bola melayang ke gawang kanan, kiper Komodo menukik.
      ball.owner = null; ball.ownerTeam = null;
      ball.passTargetId = null; // tanpa ini aim line operan lama bisa tampil di cover
      ball.x = 1085; ball.y = 355; ball.z = 18;
      ball.vx = 190; ball.vy = 25; ball.vz = 60;
      ball.trail = [
        { x: 1010, y: 348 }, { x: 1030, y: 350 }, { x: 1050, y: 352 },
        { x: 1065, y: 353 }, { x: 1085, y: 355 },
      ];
      at(5, 1052, 338, 0, 62);          // Dewi (ST, dikontrol) — bar stamina terlihat
      at(4, 1028, 398, -0.4, 78);       // Sinta (MF)
      at(2, 988, 318, 0.3, 85);         // Raka (DF)
      at(3, 1008, 432, 0.2, 90);        // Agus (DF)
      at(1, 142, 360, 0, 100);          // Bimo (GK kandang, jauh)
      at(6, 1152, 342, Math.PI, 70);    // Made (GK tandang, menukik)
      state.players.find((q) => q.id === 6).slide = 0.25;
      state.players.find((q) => q.id === 6).slideX = -0.7;
      state.players.find((q) => q.id === 6).slideY = 0.7;
      at(7, 1078, 318, Math.PI, 66);    // Putu (DF)
      at(8, 1102, 402, Math.PI, 74);    // Kadek (DF)
      at(9, 1042, 362, Math.PI, 58);    // Nyoman (MF)
      at(10, 978, 382, Math.PI, 81);    // Wayan (ST)
      state.players.find((q) => q.id === 5).controlled = true;
    }
    state.score = { home: 2, away: 1 };
    state.clock = 97;
    state.phase = 'play';
  }
  return { state, kind: name };
}

// Dipakai main.js untuk efek gol pada shot goal (banner + sorak + konfeti).
export function stageGoalFeel(feel, state) {
  const scorer = state.goalScorer;
  showBanner(feel, 'GOOOL!', scorer ? `${scorer.name} — Elang Jawa ${state.score.home}:${state.score.away}` : '', 2.0);
  crowdCheer(feel, 2.4);
  addTrauma(feel, 0.5);
  burst(feel, 640, 300, 30, ['#F2B705', '#FF5A3C', '#F5F1E6', '#0E7C7B'], 300, 500);
}
