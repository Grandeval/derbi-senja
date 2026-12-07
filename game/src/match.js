// Match: state machine title/kickoff/play/goal/fulltime + jam, skor, statistik,
// stamina, tekel, operan, tembakan, ganti pemain. Satu langkah = 1/60 dtk.
import {
  FIELD, FORMATION, MATCH_SECONDS, PLAYER_RADIUS, STEP, TEAMS, TUNING, formatClock,
} from './config.js';
import { clamp, dist } from './random.js';
import { decideAI } from './ai.js';
import {
  EVENT_BLOCK, EVENT_GOAL_AWAY, EVENT_GOAL_HOME, EVENT_POST, EVENT_TRAP,
  createBall, dribbleBall, passBall, resolveBallContacts, separatePlayers,
  shootBall, stepBall,
} from './physics.js';
import { ACT_PASS, ACT_SHOOT_RELEASE, ACT_SWITCH, ACT_TACKLE } from './input.js';

export const PHASE_TITLE = 'title';
export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_FULLTIME = 'fulltime';
export const PHASE_PAUSED = 'paused';

let nextId = 1;

function makePlayers() {
  const players = [];
  for (const teamKey of ['home', 'away']) {
    TEAMS[teamKey].players.forEach((def, i) => {
      players.push({
        id: nextId++, team: teamKey, role: def.role, name: def.name, number: def.number,
        x: FORMATION[teamKey][i].x, y: FORMATION[teamKey][i].y,
        vx: 0, vy: 0, facing: teamKey === 'home' ? 0 : Math.PI,
        stamina: TUNING.staminaMax, controlled: false,
        stun: 0, slide: 0, slideX: 0, slideY: 0, cooldown: 0,
        kickAt: -99, exhausted: 0, now: 0,
      });
    });
  }
  return players;
}

export function createMatch(rng, difficulty = 'derbi') {
  // ID pemain deterministik per laga (1-10): staging membuat laga kedua,
  // jadi counter global harus di-reset — kalau tidak, find(id) gagal.
  nextId = 1;
  const state = {
    rng, difficulty,
    phase: PHASE_TITLE,
    prevPhase: PHASE_TITLE,
    time: 0,
    clock: MATCH_SECONDS,
    score: { home: 0, away: 0 },
    scorers: [],
    stats: {
      shotsHome: 0, shotsAway: 0,
      passesHome: 0, passesAway: 0, passAttHome: 0, passAttAway: 0,
      tacklesHome: 0, tacklesAway: 0,
      possessionHome: 0, possessionAway: 0,
    },
    players: makePlayers(),
    ball: createBall(),
    goalTimer: 0,
    kickoffTimer: 0,
    goalScorer: null,
    ui: { buttons: [] },
    muted: false,
    reduceShake: false,
    reduceFlash: false,
    events: [],
  };
  state.ball.ownerTeam = null;
  resetPositions(state, 'home');
  return state;
}

export function playerById(state, id) {
  return state.players.find((p) => p.id === id) ?? null;
}
export function controlledPlayer(state) {
  return state.players.find((p) => p.controlled) ?? null;
}
export function teamOf(state, id) {
  const p = playerById(state, id);
  return p ? p.team : null;
}

function resetPositions(state, kickingTeam) {
  state.players.forEach((p, i) => {
    const idx = p.team === 'home' ? i : i - 5;
    const f = FORMATION[p.team][idx];
    p.x = f.x; p.y = f.y; p.vx = 0; p.vy = 0;
    p.stun = 0; p.slide = 0; p.cooldown = 0; p.exhausted = 0;
    p.stamina = TUNING.staminaMax;
    p.facing = p.team === 'home' ? 0 : Math.PI;
  });
  const mf = state.players.find((p) => p.team === kickingTeam && p.role === 'MF');
  state.ball = createBall();
  state.ball.x = 640; state.ball.y = 360;
  state.ball.owner = mf.id;
  state.ball.ownerTeam = kickingTeam;
  state.ball.lastTouch = mf.id;
  // Kontrol awal: gelandang tim kandang.
  state.players.forEach((p) => { p.controlled = false; });
  const homeMf = state.players.find((p) => p.team === 'home' && p.role === 'MF');
  homeMf.controlled = true;
}

export function startMatch(state) {
  state.score = { home: 0, away: 0 };
  state.scorers = [];
  state.stats = {
    shotsHome: 0, shotsAway: 0,
    passesHome: 0, passesAway: 0, passAttHome: 0, passAttAway: 0,
    tacklesHome: 0, tacklesAway: 0, possessionHome: 0, possessionAway: 0,
  };
  state.clock = MATCH_SECONDS;
  state.time = 0;
  resetPositions(state, 'home');
  state.phase = PHASE_KICKOFF;
  state.kickoffTimer = TUNING.kickoffSeconds;
}

export function scoreGoal(state, team, scorerName, ownGoal = false) {
  state.score[team] += 1;
  const minute = Math.floor(state.time / 60) + 1;
  const scorer = scorerName ?? TEAMS[team].players.find((d) => d.role === 'ST').name;
  state.scorers.push({ team, name: scorer, minute, ownGoal });
  state.goalScorer = { team, name: scorer, minute, ownGoal };
  state.phase = PHASE_GOAL;
  state.goalTimer = TUNING.goalCelebrateSeconds;
  state.events.push({ type: 'goal', team });
}

function endKickoff(state) {
  state.phase = PHASE_PLAY;
}

function toFulltime(state) {
  state.phase = PHASE_FULLTIME;
  state.ball.vx = 0; state.ball.vy = 0;
  state.events.push({ type: 'fulltime' });
}

function switchControl(state, toPlayer) {
  state.players.forEach((p) => { p.controlled = false; });
  toPlayer.controlled = true;
}

function nearestHomeToBall(state) {
  let best = null;
  let bd = Infinity;
  for (const p of state.players) {
    if (p.team !== 'home') continue;
    const d = dist(p.x, p.y, state.ball.x, state.ball.y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function movePlayer(p, mx, my, speed, dt) {
  const len = Math.hypot(mx, my);
  let tx = 0;
  let ty = 0;
  if (len > 0.01) { tx = (mx / len) * speed; ty = (my / len) * speed; }
  const k = Math.min(1, TUNING.accel * dt / Math.max(1, speed));
  p.vx += (tx - p.vx) * k;
  p.vy += (ty - p.vy) * k;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  if (Math.hypot(p.vx, p.vy) > 12) p.facing = Math.atan2(p.vy, p.vx);
}

function updateStamina(p, sprinting, dt) {
  if (sprinting && p.stamina > 0) {
    p.stamina -= TUNING.sprintDrain * dt;
    if (p.stamina <= 0) { p.stamina = 0; p.exhausted = TUNING.exhaustedSeconds; }
  } else if (p.exhausted <= 0) {
    p.stamina = Math.min(TUNING.staminaMax, p.stamina + TUNING.staminaRegen * dt);
  }
  if (p.exhausted > 0) p.exhausted -= dt;
}

function playerSpeed(p, hasBall, sprinting) {
  let speed = hasBall ? TUNING.dribbleSpeed : TUNING.runSpeed;
  if (sprinting && p.stamina > 0 && p.exhausted <= 0) speed = TUNING.sprintSpeed;
  if (p.stamina < TUNING.lowStaminaAt || p.exhausted > 0) speed *= TUNING.lowStaminaSpeed;
  return speed;
}

function doTackle(state, p) {
  if (p.cooldown > 0 || p.stamina < TUNING.tackleCost) return false;
  p.cooldown = TUNING.tackleCooldown;
  p.stamina -= TUNING.tackleCost;
  // Slide ke arah lawan terdekat yang pegang bola (atau ke arah hadap).
  const carrier = state.ball.owner !== null ? playerById(state, state.ball.owner) : null;
  let dx;
  let dy;
  if (carrier && carrier.team !== p.team && dist(carrier.x, carrier.y, p.x, p.y) < 90) {
    dx = carrier.x - p.x; dy = carrier.y - p.y;
  } else {
    dx = Math.cos(p.facing); dy = Math.sin(p.facing);
  }
  const len = Math.hypot(dx, dy) || 1;
  p.slide = 0.45;
  p.slideX = dx / len;
  p.slideY = dy / len;
  state.events.push({ type: 'tackle', x: p.x, y: p.y });
  return true;
}

/** Rekan terbaik untuk dioper: searah input + maju ke gawang lawan.
 * Dipakai doPass dan aim line operan di render (satu logika, dua tempat). */
export function choosePassTarget(state, p, move) {
  const mates = state.players.filter((q) => q.team === p.team && q.id !== p.id);
  let target = null;
  let bestScore = -Infinity;
  const dirX = move.x;
  const dirY = move.y;
  const hasDir = Math.hypot(dirX, dirY) > 0.1;
  for (const m of mates) {
    const dx = m.x - p.x;
    const dy = m.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    let score = -d * 0.5;
    if (hasDir) score += ((dx * dirX + dy * dirY) / d) * 120;
    // Utamakan rekan yang maju ke gawang lawan.
    score += (p.team === 'home' ? m.x : -m.x) * 0.15;
    if (score > bestScore) { bestScore = score; target = m; }
  }
  return target;
}

function doPass(state, p, move, power = 0.2) {
  if (state.ball.owner !== p.id) return false;
  const target = choosePassTarget(state, p, move);
  if (!target) return false;
  passBall(state.ball, p, target, power);
  state.ball.ownerTeam = null;
  state.ball.passTargetId = target.id;
  state.stats[p.team === 'home' ? 'passAttHome' : 'passAttAway'] += 1;
  state.events.push({ type: 'pass', x: p.x, y: p.y });
  return true;
}

function doShoot(state, p, move, power) {
  if (state.ball.owner !== p.id) return false;
  const gx = p.team === 'home' ? FIELD.right : FIELD.left;
  let aimY = 360;
  if (move.y < -0.3) aimY = p.y < 360 ? 300 + 16 : 420 - 16;
  else if (move.y > 0.3) aimY = p.y < 360 ? 420 - 16 : 300 + 16;
  else aimY = 360 + (p.y < 360 ? -40 : 40);
  shootBall(state.ball, p, aimY, power, state.rng);
  state.ball.ownerTeam = null;
  state.ball.shotAt = state.time;
  state.stats[p.team === 'home' ? 'shotsHome' : 'shotsAway'] += 1;
  state.events.push({ type: 'shoot', x: p.x, y: p.y, power });
  return true;
}

/** Satu langkah simulasi. `input` = {move:{x,y,sprint}, actions, shootPower}. */
export function stepMatch(state, input, dt) {
  state.events = [];
  const ball = state.ball;

  if (state.phase === PHASE_KICKOFF) {
    state.kickoffTimer -= dt;
    if (state.kickoffTimer <= 0) endKickoff(state);
    return state.events;
  }
  if (state.phase === PHASE_GOAL) {
    state.goalTimer -= dt;
    // Bola di dalam gawang melambat.
    ball.vx *= 0.9; ball.vy *= 0.9;
    if (state.goalTimer <= 0) {
      const conceding = state.goalScorer.team === 'home' ? 'away' : 'home';
      resetPositions(state, conceding);
      state.phase = PHASE_KICKOFF;
      state.kickoffTimer = TUNING.kickoffSeconds;
    }
    return state.events;
  }
  if (state.phase !== PHASE_PLAY) return state.events;

  state.time += dt;
  state.clock -= dt;
  if (state.clock <= 0) {
    state.clock = 0;
    toFulltime(state);
    return state.events;
  }

  for (const p of state.players) {
    p.now = state.time;
    if (p.cooldown > 0) p.cooldown -= dt;
    if (p.stun > 0) p.stun -= dt;
  }

  // --- Input pemain kontrol ---
  const me = controlledPlayer(state);
  const actions = input.actions ?? 0;
  if (me && me.stun <= 0) {
    if (me.slide > 0) {
      me.slide -= dt;
      me.x += me.slideX * 300 * dt;
      me.y += me.slideY * 300 * dt;
      me.x = clamp(me.x, FIELD.left + PLAYER_RADIUS, FIELD.right - PLAYER_RADIUS);
      me.y = clamp(me.y, FIELD.top + PLAYER_RADIUS, FIELD.bottom - PLAYER_RADIUS);
    } else {
      const hasBall = ball.owner === me.id;
      const sprinting = input.move.sprint && input.move.x !== 0 || input.move.sprint && input.move.y !== 0;
      const speed = playerSpeed(me, hasBall, sprinting);
      movePlayer(me, input.move.x, input.move.y, speed, dt);
      updateStamina(me, sprinting, dt);
    }
    if (actions & ACT_TACKLE) doTackle(state, me);
    if (actions & ACT_PASS) doPass(state, me, input.move, input.passPower ?? 0.2);
    if (actions & ACT_SHOOT_RELEASE) doShoot(state, me, input.move, input.shootPower ?? 0.5);
    if (actions & ACT_SWITCH) {
      const next = nearestHomeToBall(state);
      if (next && next !== me) switchControl(state, next);
    }
  }

  // --- AI ---
  const aiCmds = decideAI(state, dt);
  for (const p of state.players) {
    if (p.controlled || p.stun > 0) continue;
    if (p.slide > 0) {
      p.slide -= dt;
      p.x += p.slideX * 300 * dt;
      p.y += p.slideY * 300 * dt;
      p.x = clamp(p.x, FIELD.left + PLAYER_RADIUS, FIELD.right - PLAYER_RADIUS);
      p.y = clamp(p.y, FIELD.top + PLAYER_RADIUS, FIELD.bottom - PLAYER_RADIUS);
      continue;
    }
    const cmd = aiCmds.get(p.id);
    if (!cmd) continue;
    p.diving = !!cmd.diving;
    // AI bertahan: tekel bila menempel pembawa bola lawan (tanpa ini bek
    // hanya menempel badan dan laga macet di stalemate).
    const carrier = ball.owner !== null ? playerById(state, ball.owner) : null;
    if (carrier && carrier.team !== p.team && p.role !== 'GK'
      && dist(p.x, p.y, carrier.x, carrier.y) < 55
      && p.cooldown <= 0 && p.stamina > TUNING.tackleCost) {
      doTackle(state, p);
    }
    const hasBall = ball.owner === p.id;
    const speed = cmd.speed ?? playerSpeed(p, hasBall, cmd.sprint);
    movePlayer(p, cmd.mx, cmd.my, speed, dt);
    updateStamina(p, !!cmd.sprint, dt);
    if (cmd.wantPass && hasBall) doPass(state, p, { x: 0, y: 0 });
    if (cmd.wantShoot && hasBall) {
      doShoot(state, p, { x: 0, y: cmd.shootAim < 360 ? -1 : 1 }, cmd.shootPower ?? 0.7);
    }
  }

  // --- Slide tackle: rebut bola bila menyentuh pembawa ---
  for (const p of state.players) {
    if (p.slide <= 0) continue;
    const carrier = ball.owner !== null ? playerById(state, ball.owner) : null;
    if (carrier && carrier.team !== p.team && dist(p.x, p.y, carrier.x, carrier.y) < 42) {
      ball.owner = p.id;
      ball.ownerTeam = p.team;
      ball.lastTouch = p.id;
      carrier.stun = TUNING.tackleStun;
      state.stats[p.team === 'home' ? 'tacklesHome' : 'tacklesAway'] += 1;
      state.events.push({ type: 'tackle-win', x: p.x, y: p.y });
      p.slide = 0;
      p.slideStole = true;
      // Auto-switch: kontrol pindah ke perebut bila ia tim kandang.
      if (p.team === 'home') switchControl(state, p);
    }
  }
  // Slide yang berakhir tanpa merebut: jatuh sebentar.
  for (const p of state.players) {
    if (p.wasSliding && p.slide <= 0) {
      if (!p.slideStole) p.stun = Math.max(p.stun, TUNING.tackleMissFall);
      p.wasSliding = false;
      p.slideStole = false;
    } else if (p.slide > 0) {
      p.wasSliding = true;
    }
  }

  // --- Bola ---
  const prevOwner = ball.owner;
  const prevTouch = ball.lastTouch;
  const prevOwnerTeam = ball.ownerTeam;
  if (ball.owner !== null) {
    const owner = playerById(state, ball.owner);
    if (owner) dribbleBall(ball, owner);
    else { ball.owner = null; ball.ownerTeam = null; }
  } else {
    // Aftertouch: arah bisa membelokkan bola yang sedang melambung.
    if (ball.z > 0 && me && ball.lastTouch === me.id) {
      ball.vy += input.move.y * TUNING.aftertouch * dt;
      ball.vx += input.move.x * TUNING.aftertouch * 0.4 * dt;
    }
    const ev = stepBall(ball, dt, (px, py) => {
      state.events.push({ type: 'post', x: px, y: py });
    });
    if (ev === EVENT_GOAL_HOME || ev === EVENT_GOAL_AWAY) {
      const scoringTeam = ev === EVENT_GOAL_HOME ? 'home' : 'away';
      const scorer = prevTouch ? playerById(state, prevTouch) : null;
      // Sentuhan terakhir dari tim yang kebobolan = gol bunuh diri.
      const isOwn = !!scorer && scorer.team !== scoringTeam;
      scoreGoal(state, scoringTeam, scorer ? scorer.name : undefined, isOwn);
      return state.events;
    }
    if (ev & EVENT_POST) state.events.push({ type: 'post' });
    const contact = resolveBallContacts(ball, state.players, state.time);
    if (contact & EVENT_TRAP) {
      const trapper = playerById(state, ball.owner);
      ball.ownerTeam = trapper.team;
      if (prevTouch && prevTouch !== trapper.id) {
        const passer = playerById(state, prevTouch);
        if (passer && passer.team === trapper.team) {
          state.stats[trapper.team === 'home' ? 'passesHome' : 'passesAway'] += 1;
        }
      }
      // Bola direbut lawan -> auto-switch kontrol ke rekan terdekat bola.
      if (prevOwnerTeam === 'home' && trapper.team === 'away') {
        const next = nearestHomeToBall(state);
        if (next) switchControl(state, next);
      }
      state.events.push({ type: 'trap', x: ball.x, y: ball.y });
    }
    if (contact & EVENT_BLOCK) state.events.push({ type: 'block', x: ball.x, y: ball.y });
  }
  // Trail bola untuk render.
  ball.trail.push({ x: ball.x, y: ball.y });
  if (ball.trail.length > 14) ball.trail.shift();

  // Penguasaan bola.
  const possTeam = ball.ownerTeam ?? (prevTouch ? teamOf(state, prevTouch) : null);
  if (possTeam === 'home') state.stats.possessionHome += dt;
  else if (possTeam === 'away') state.stats.possessionAway += dt;

  separatePlayers(state.players, ball.owner);
  return state.events;
}

/** Statistik akhir untuk layar full-time. */
export function finalStats(state) {
  const s = state.stats;
  const possTotal = s.possessionHome + s.possessionAway;
  // Akurasi tanpa percobaan = tidak terukur (bukan 100%): tampil '–'.
  const passAcc = (made, att) => (att > 0 ? Math.round((made / att) * 100) : null);
  // Penguasaan nyaris nol hanya terjadi di staging (laga asli selalu ~180 dtk):
  // tampil netral 50/50, bukan 0/0.
  const possession = possTotal < 1 ? [50, 50] : [
    Math.round((s.possessionHome / possTotal) * 100),
    Math.round((s.possessionAway / possTotal) * 100),
  ];
  return {
    score: { ...state.score },
    scorers: [...state.scorers],
    shots: [s.shotsHome, s.shotsAway],
    passes: [s.passesHome, s.passesAway],
    passAcc: [passAcc(s.passesHome, s.passAttHome), passAcc(s.passesAway, s.passAttAway)],
    tackles: [s.tacklesHome, s.tacklesAway],
    possession,
    clock: formatClock(state.clock),
  };
}

export function matchResultText(state) {
  if (state.score.home > state.score.away) return 'MENANG — Elang Jawa bawa pulang derbi!';
  if (state.score.home < state.score.away) return 'KALAH — Komodo menang tipis di Senja.';
  return 'IMBANG — Derbi berlanjut lain kali.';
}
