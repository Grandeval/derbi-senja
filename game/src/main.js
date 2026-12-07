// Boot + loop Derbi Senja: fixed-timestep 1/60, accumulator, cap spiral-of-death
// 250 ms. ?seed=N menetapkan RNG; ?shot=action|buildup|goal|fulltime (&seed=N)
// membekukan satu adegan lalu menandai window.__shotReady untuk screenshot.
import { MAX_FRAME, STEP } from './config.js';
import { createRandom, clamp } from './random.js';
import {
  PHASE_FULLTIME, PHASE_GOAL, PHASE_KICKOFF, PHASE_PAUSED, PHASE_PLAY,
  PHASE_TITLE, createMatch, scoreGoal, startMatch, stepMatch, controlledPlayer,
} from './match.js';
import { ACT_CONFIRM, ACT_MUTE, ACT_PASS, ACT_PAUSE, ACT_SHOOT_RELEASE, ACT_SWITCH, ACT_TACKLE, createInput } from './input.js';
import { createRenderer, draw } from './render.js';
import {
  addHitStop, addTrauma, burst, createFeel, crowdCheer, showBanner,
  updateFeel, whiteFlash,
} from './feel.js';
import {
  createAudio, ensureAudio, playCheer, playClang, playGoalJingle,
  playKick, playSave, playThock, playWhistle,
} from './audio.js';
import { stageGoalFeel, stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : (Math.random() * 4294967296) >>> 0;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const input = createInput();
const audio = createAudio();
const feel = createFeel();
// Aksi gameplay yang ditekan di luar fase play (kickoff/selebrasi) ditahan
// di sini, bukan dibuang — ia jalan pada langkah play pertama.
let pendingGame = 0;

let state = createMatch(createRandom(seed), 'derbi');
let stagedKind = null;
if (shot) {
  const staged = stageShot(shot, seed);
  state = staged.state;
  stagedKind = staged.kind;
}

function announce(message) {
  status.textContent = message;
}

/** Terjemahkan event match jadi feel + suara (tier §4.12 #5). */
function handleEvents(events) {
  for (const e of events) {
    if (e.type === 'goal') {
      const scorer = state.goalScorer;
      const teamName = scorer.team === 'home' ? 'Elang Jawa' : 'Komodo';
      const sub = scorer.ownGoal
        ? `Gol bunuh diri ${scorer.name} — ${teamName} ${state.score.home}:${state.score.away}`
        : `${scorer.name} — ${teamName} ${state.score.home}:${state.score.away}`;
      showBanner(feel, 'GOOOL!', sub, 2.0);
      crowdCheer(feel, 2.4);
      addTrauma(feel, 0.8);
      addHitStop(feel, 0.12);
      whiteFlash(feel);
      burst(feel, 640, 300, 30, ['#F2B705', '#FF5A3C', '#F5F1E6', '#0E7C7B'], 300, 500);
      playCheer(audio);
      playGoalJingle(audio);
      announce(`Gol! ${scorer ? scorer.name : ''}. Skor ${state.score.home} lawan ${state.score.away}.`);
    } else if (e.type === 'shoot') {
      addTrauma(feel, 0.12);
      playKick(audio, e.power ?? 0.5);
    } else if (e.type === 'pass') {
      playThock(audio);
    } else if (e.type === 'post') {
      addTrauma(feel, 0.4);
      addHitStop(feel, 0.05);
      playClang(audio);
      announce('Kena tiang!');
    } else if (e.type === 'block') {
      addTrauma(feel, 0.4);
      addHitStop(feel, 0.05);
      burst(feel, e.x, e.y, 10, ['#F5F1E6', '#F2B705'], 200, 400);
      playSave(audio);
      announce('Save!');
    } else if (e.type === 'tackle-win') {
      addTrauma(feel, 0.3);
      burst(feel, e.x, e.y, 8, ['#2E7D46', '#F5F1E6'], 160, 400);
    } else if (e.type === 'tackle') {
      addTrauma(feel, 0.1);
    } else if (e.type === 'fulltime') {
      playWhistle(audio, true);
      announce(`Full time. Skor akhir ${state.score.home} lawan ${state.score.away}.`);
    }
  }
}

function buttonAt(x, y) {
  return (state.ui.buttons || []).find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) ?? null;
}

function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * 1280,
    y: ((e.clientY - rect.top) / rect.height) * 720,
  };
}

function clickButton(id) {
  ensureAudio(audio);
  if (id === 'start') {
    pendingGame = 0;
    startMatch(state);
    playWhistle(audio, false);
    announce('Derbi dimulai. Elang Jawa lawan Komodo, 3 menit.');
  } else if (id === 'again') {
    pendingGame = 0;
    startMatch(state);
    playWhistle(audio, false);
    announce('Derbi baru dimulai.');
  } else if (id === 'menu') {
    state.phase = PHASE_TITLE;
    state.ball.trail = [];
  } else if (id === 'pause') {
    // Jeda juga boleh saat kickoff/selebrasi gol (sebelumnya hanya di play).
    if (state.phase === PHASE_PLAY || state.phase === PHASE_KICKOFF || state.phase === PHASE_GOAL) {
      state.prevPhase = state.phase; state.phase = PHASE_PAUSED;
    } else if (state.phase === PHASE_PAUSED) { state.phase = state.prevPhase || PHASE_PLAY; }
  } else if (id === 'resume') {
    state.phase = state.prevPhase || PHASE_PLAY;
  } else if (id === 'mute') {
    state.muted = !state.muted;
    audio.muted = state.muted;
  } else if (id === 'shake') {
    state.reduceShake = !state.reduceShake;
    feel.reduceShake = state.reduceShake;
  } else if (id === 'flash') {
    state.reduceFlash = !state.reduceFlash;
    feel.reduceFlash = state.reduceFlash;
  } else if (id === 'diff-santai' || id === 'diff-derbi') {
    state.difficulty = id === 'diff-santai' ? 'santai' : 'derbi';
  }
}

canvas.addEventListener('pointerdown', (e) => {
  const p = canvasPoint(e);
  const b = buttonAt(p.x, p.y);
  if (b) clickButton(b.id);
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && (state.phase === PHASE_PLAY || state.phase === PHASE_KICKOFF || state.phase === PHASE_GOAL)) {
    state.prevPhase = state.phase;
    state.phase = PHASE_PAUSED;
  }
});

// ---- Debug handle untuk tes (check-local + playthrough) ----
window.__game = {
  get phase() { return state.phase; },
  get state() { return state; },
  get buttons() { return state.ui.buttons || []; },
  debugGoal(team) {
    const scorer = team === 'home' ? 'Dewi' : 'Wayan';
    // Lewat jalur gol asli supaya banner/statistik ikut jalan.
    scoreGoal(state, team, scorer);
    handleEvents([{ type: 'goal', team }]);
    // Bola dibekukan di gawang selama selebrasi; kickoff ulang diurus stepMatch.
    state.ball.owner = null;
    state.ball.ownerTeam = null;
    state.ball.vx = 0; state.ball.vy = 0;
  },
  debugSetClock(seconds) { state.clock = seconds; },
  debugGiveBall() {
    const me = controlledPlayer(state);
    if (!me) return;
    state.ball.owner = me.id;
    state.ball.ownerTeam = me.team;
    state.ball.lastTouch = me.id;
    state.ball.x = me.x + 20;
    state.ball.y = me.y;
  },
  debugSetupTackle() {
    const me = controlledPlayer(state);
    if (!me) return;
    const foe = state.players.find((p) => p.team !== me.team && p.role !== 'GK');
    if (!foe) return;
    me.stun = 0; me.cooldown = 0; me.slide = 0;
    foe.x = me.x + 30;
    foe.y = me.y;
    foe.vx = 0; foe.vy = 0; foe.stun = 0;
    state.ball.owner = foe.id;
    state.ball.ownerTeam = foe.team;
    state.ball.lastTouch = foe.id;
    state.ball.x = foe.x;
    state.ball.y = foe.y;
  },
};

function frame(now) {
  requestAnimationFrame(frame);
  const actions = input.takeActions();
  if (actions & ACT_MUTE) {
    state.muted = !state.muted;
    audio.muted = state.muted;
  }
  if (actions & ACT_PAUSE) {
    if (state.phase === PHASE_PLAY || state.phase === PHASE_KICKOFF || state.phase === PHASE_GOAL) {
      state.prevPhase = state.phase; state.phase = PHASE_PAUSED;
    } else if (state.phase === PHASE_PAUSED) { state.phase = state.prevPhase || PHASE_PLAY; }
  }
  // Confirm (Spasi/Enter) yang memulai laga juga menekan PASS (Spasi) —
  // tanpa masking ini gelandang langsung mengoper sendiri di langkah play
  // pertama. Aksi gameplay dari keypress yang sama dibuang bila confirm
  // dikonsumsi di luar fase play.
  let confirmConsumed = false;
  if (actions & ACT_CONFIRM) {
    ensureAudio(audio);
    if (state.phase === PHASE_TITLE) { clickButton('start'); confirmConsumed = true; }
    else if (state.phase === PHASE_FULLTIME) { clickButton('again'); confirmConsumed = true; }
    else if (state.phase === PHASE_PAUSED) { clickButton('resume'); confirmConsumed = true; }
  }
  // Aksi gameplay ditahan sampai ada langkah play yang memakainya.
  pendingGame |= confirmConsumed ? 0 : (actions & (ACT_PASS | ACT_SHOOT_RELEASE | ACT_TACKLE | ACT_SWITCH));
  state.shootPower = input.shootPowerNow();
  feel.reduceShake = state.reduceShake;
  feel.reduceFlash = state.reduceFlash;

  const dt = Math.min((now - frame.last) / 1000 || 0, MAX_FRAME);
  frame.last = now;
  updateFeel(feel, dt);
  if (state.phase === PHASE_PLAY || state.phase === PHASE_KICKOFF || state.phase === PHASE_GOAL) {
    if (feel.timeScale > 0) {
      frame.acc += dt * feel.timeScale;
      let guard = 0;
      while (frame.acc >= STEP && guard < 8) {
        let stepActions = 0;
        if (state.phase === PHASE_PLAY) {
          stepActions = pendingGame;
          pendingGame = 0;
        }
        const events = stepMatch(state, {
          move: input.move(),
          actions: stepActions,
          shootPower: (stepActions & ACT_SHOOT_RELEASE) ? input.takeShootPower() : input.shootPowerNow(),
          passPower: (stepActions & ACT_PASS) ? input.takePassPower() : input.passPowerNow(),
        }, STEP);
        handleEvents(events);
        frame.acc -= STEP;
        guard += 1;
      }
      if (guard >= 8) frame.acc = 0;
    }
  } else if (state.phase === PHASE_TITLE) {
    // Bola berdenyut pelan di tengah saat menu.
    state.ball.x = 640 + Math.sin(now / 900) * 6;
    state.ball.y = 360 + Math.cos(now / 1100) * 4;
  }
  draw(renderer, state, feel, now / 1000);
}
frame.last = performance.now();
frame.acc = 0;

if (shot) {
  // Mode screenshot: gambar adegan dua kali, lalu tandai siap.
  if (stagedKind === 'goal') stageGoalFeel(feel, state);
  let painted = 0;
  (function paint() {
    draw(renderer, state, feel, 1.2);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }());
  announce('Derbi Senja — adegan screenshot siap.');
} else {
  announce('Derbi Senja. Tekan Spasi atau klik Mulai untuk bermain.');
  requestAnimationFrame(frame);
}
