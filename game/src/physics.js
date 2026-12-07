// Fisika bola & pemain: gesekan rumput, pantul dinding arena + tiang, deteksi gol,
// tabrakan lingkaran, jebakan (trap) bola lepas, operan & tembakan.
import { BALL_RADIUS, FIELD, GOAL, PLAYER_RADIUS, TUNING, goalX } from './config.js';
import { clamp, dist } from './random.js';

export const EVENT_NONE = 0;
export const EVENT_GOAL_HOME = 1;
export const EVENT_GOAL_AWAY = 2;
export const EVENT_POST = 4;
export const EVENT_TRAP = 8;
export const EVENT_BLOCK = 16;

/** Bola baru di tengah, diam. */
export function createBall() {
  return { x: 640, y: 360, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: null, passTargetId: null, trail: [] };
}

function inMouth(y) {
  return y > GOAL.top + 2 && y < GOAL.bottom - 2;
}

/**
 * Majukan bola bebas satu langkah. Mengembalikan event (gol/tiang). Bola yang
 * dimiliki pemain tidak lewat sini — ia menempel di kaki pemiliknya.
 */
export function stepBall(ball, dt, onPost) {
  let events = EVENT_NONE;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  // Fisika ketinggian: gravitasi hanya berlaku saat bola di udara; sekali
  // menyentuh rumput (z <= 0) bola diam di tanah — tanpa ini vz negatif
  // yang lolos satu langkah membuat z hanyut ke bawah tanpa batas.
  if (ball.z > 0 || ball.vz > 0) {
    ball.vz -= TUNING.gravityZ * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = Math.abs(ball.vz) > 70 ? -ball.vz * 0.35 : 0;
    }
  } else {
    ball.z = 0;
    ball.vz = 0;
  }
  const damp = Math.exp(-TUNING.ballFriction * dt);
  ball.vx *= damp;
  ball.vy *= damp;
  if (Math.hypot(ball.vx, ball.vy) < 4) { ball.vx = 0; ball.vy = 0; }

  // Tiang: empat lingkaran di sudut mulut gawang.
  for (const px of [FIELD.left, FIELD.right]) {
    for (const py of [GOAL.top, GOAL.bottom]) {
      const d = dist(ball.x, ball.y, px, py);
      const min = BALL_RADIUS + GOAL.postRadius;
      if (d < min && d > 0.01) {
        const nx = (ball.x - px) / d;
        const ny = (ball.y - py) / d;
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          ball.vx -= (1 + TUNING.postRestitution) * dot * nx;
          ball.vy -= (1 + TUNING.postRestitution) * dot * ny;
          ball.x = px + nx * min;
          ball.y = py + ny * min;
          events |= EVENT_POST;
          if (onPost) onPost(px, py);
        }
      }
    }
  }

  // Dinding samping (atas/bawah): memantul lembut, arena tertutup.
  if (ball.y < FIELD.top + BALL_RADIUS) {
    ball.y = FIELD.top + BALL_RADIUS;
    ball.vy = Math.abs(ball.vy) * TUNING.wallRestitution;
  } else if (ball.y > FIELD.bottom - BALL_RADIUS) {
    ball.y = FIELD.bottom - BALL_RADIUS;
    ball.vy = -Math.abs(ball.vy) * TUNING.wallRestitution;
  }

  // Garis gawang: gol bila melewati garis di dalam mulut dan di bawah mistar.
  if (ball.x < FIELD.left - 2) {
    if (inMouth(ball.y) && ball.z < GOAL.crossbarZ) return EVENT_GOAL_AWAY;
    ball.x = FIELD.left - 2;
    ball.vx = Math.abs(ball.vx) * TUNING.wallRestitution;
  } else if (ball.x > FIELD.right + 2) {
    if (inMouth(ball.y) && ball.z < GOAL.crossbarZ) return EVENT_GOAL_HOME;
    ball.x = FIELD.right + 2;
    ball.vx = -Math.abs(ball.vx) * TUNING.wallRestitution;
  }
  return events;
}

/** Dorong dua pemain yang bertumpuk supaya tidak saling tembus. Pembawa bola
 * didorong lebih sedikit (25% vs 75%) supaya satu bek yang menempel tidak
 * bisa membekukan pembawa bola selamanya — tanpa ini laga macet di stalemate.
 */
export function separatePlayers(players, ballOwnerId = null) {
  for (let i = 0; i < players.length; i += 1) {
    for (let j = i + 1; j < players.length; j += 1) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER_RADIUS * 2;
      if (d < min && d > 0.01) {
        const push = min - d;
        const nx = dx / d;
        const ny = dy / d;
        // Bobot dorong: pembawa bola 0,25, lawannya 0,75.
        const aShare = a.id === ballOwnerId ? 0.25 : b.id === ballOwnerId ? 0.75 : 0.5;
        const bShare = 1 - aShare;
        a.x -= nx * push * aShare; a.y -= ny * push * aShare;
        b.x += nx * push * bShare; b.y += ny * push * bShare;
      }
    }
  }
  for (const p of players) {
    p.x = clamp(p.x, FIELD.left + PLAYER_RADIUS, FIELD.right - PLAYER_RADIUS);
    p.y = clamp(p.y, FIELD.top + PLAYER_RADIUS, FIELD.bottom - PLAYER_RADIUS);
  }
}

/**
 * Bola lepas yang pelan dan dekat pemain -> dijebak (dimiliki). Bola tembakan
 * keras yang mengenai pemain -> diblok (pantul + pelan). Mengembalikan event.
 */
export function resolveBallContacts(ball, players, now) {
  if (ball.owner !== null) return EVENT_NONE;
  const speed = Math.hypot(ball.vx, ball.vy);
  for (const p of players) {
    if (p.stun > 0) continue;
    // Kiper yang sedang menukik menjangkau lebih jauh dari badannya.
    const reach = PLAYER_RADIUS + BALL_RADIUS + 4 + (p.role === 'GK' && p.diving ? 22 : 0);
    const d = dist(ball.x, ball.y, p.x, p.y);
    if (d > reach) continue;
    // Penerima operan yang dituju boleh menjebak operan cepat (sampai 720 —
    // umpan terobosan penuh bisa 700); tanpa ini operan jarak menengah selalu
    // memantul dari kakinya sendiri karena passSpeed (430+) di atas
    // trapMaxSpeed (320).
    const isPassTarget = ball.passTargetId === p.id;
    const trapLimit = isPassTarget ? 720 : TUNING.trapMaxSpeed;
    if (speed < trapLimit && now - (p.kickAt ?? -99) > 0.3) {
      ball.owner = p.id;
      ball.lastTouch = p.id;
      ball.passTargetId = null;
      ball.vx = 0; ball.vy = 0; ball.vz = 0; ball.z = 0;
      return EVENT_TRAP;
    }
    if (speed >= TUNING.trapMaxSpeed) {
      const nx = (ball.x - p.x) / (d || 1);
      const ny = (ball.y - p.y) / (d || 1);
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) {
        ball.vx -= (1 + TUNING.blockRestitution) * dot * nx;
        ball.vy -= (1 + TUNING.blockRestitution) * dot * ny;
        if (p.role === 'GK') {
          // Tepisan kiper tidak boleh memantul ke gawangnya sendiri:
          // paksa komponen-x menjauhi garis gawangnya.
          const out = p.team === 'home' ? 1 : -1;
          if (Math.sign(ball.vx) !== out) ball.vx = Math.abs(ball.vx) * out;
        }
        ball.x = p.x + nx * (PLAYER_RADIUS + BALL_RADIUS + 1);
        ball.y = p.y + ny * (PLAYER_RADIUS + BALL_RADIUS + 1);
        ball.lastTouch = p.id;
        return EVENT_BLOCK;
      }
    }
  }
  return EVENT_NONE;
}

/** Tempelkan bola di kaki pemiliknya (dribel), searah gerak pemilik. */
export function dribbleBall(ball, owner) {
  const ang = Math.atan2(owner.vy, owner.vx);
  const moving = Math.hypot(owner.vx, owner.vy) > 12;
  const a = moving ? ang : (owner.facing ?? 0);
  ball.x = owner.x + Math.cos(a) * (PLAYER_RADIUS + BALL_RADIUS - 2);
  ball.y = owner.y + Math.sin(a) * (PLAYER_RADIUS + BALL_RADIUS - 2);
  ball.z = 0; ball.vx = 0; ball.vy = 0; ball.vz = 0;
}

/** Operan: bola melayang ke rekan target (dengan sedikit lead searah geraknya).
 * `power` 0..1 (tahan X): makin besar makin keras + lead makin jauh —
 * umpan terobosan (design §2). power 0,2 = operan normal (AI + tap). */
export function passBall(ball, from, target, power = 0.2) {
  const lead = 0.35 + 0.55 * power;
  const tx = target.x + target.vx * lead;
  const ty = target.y + target.vy * lead;
  const d = Math.max(1, dist(from.x, from.y, tx, ty));
  const speed = Math.min(TUNING.passSpeed * (0.85 + 0.75 * power) + d * 0.35, 700);
  ball.owner = null;
  ball.vx = ((tx - from.x) / d) * speed;
  ball.vy = ((ty - from.y) / d) * speed;
  ball.vz = 0;
  ball.lastTouch = from.id;
  from.kickAt = from.now ?? 0;
}

/** Tembakan: ke gawang lawan, aim digeser input vertikal (tiang dekat/jauh). */
export function shootBall(ball, from, aimY, power, rng) {
  const gx = goalX(from.team);
  const gy = aimY;
  const d = Math.max(1, dist(from.x, from.y, gx, gy));
  const speed = TUNING.shootBaseSpeed + TUNING.shootChargeSpeed * power;
  const spread = rng.range(-8, 8);
  ball.owner = null;
  ball.passTargetId = null;
  ball.vx = ((gx - from.x) / d) * speed;
  ball.vy = ((gy + spread - from.y) / d) * speed;
  ball.vz = TUNING.shootLoft * (0.5 + power);
  ball.lastTouch = from.id;
  // Penembak tidak boleh langsung merebut bola pantulnya sendiri (1,0 dtk):
  // tanpa ini satu tembakan bisa jadi 3-4 tembakan beruntun di depan gawang.
  from.kickAt = (from.now ?? 0) + 0.7;
}
