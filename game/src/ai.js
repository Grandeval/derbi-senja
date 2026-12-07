// AI: formasi rekan, pressing lawan, kiper dive, keputusan tembak/oper.
// Setiap pemain non-kontrol mendapat target (x, y) + kecepatan tiap langkah;
// match.js yang menggerakkan mereka.
import { FIELD, FORMATION, GOAL, TUNING, goalX, ownGoalX } from './config.js';
import { clamp, dist } from './random.js';

function nearestTo(players, x, y, team) {
  let best = null;
  let bd = Infinity;
  for (const p of players) {
    if (team && p.team !== team) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

/** Jangkar formasi yang bergeser mengikuti bola (bek mundur, striker cari ruang). */
function anchorFor(p, ball, index) {
  const base = FORMATION[p.team][index];
  const shiftX = (ball.x - 640) * 0.28;
  const shiftY = (ball.y - 360) * 0.22;
  const dir = p.team === 'home' ? 1 : -1;
  let ax = base.x + shiftX * dir * 0.5;
  let ay = base.y + shiftY;
  // Striker maju saat timnya pegang bola; bek mundur saat lawan pegang.
  const myBall = ball.owner !== null && ball.ownerTeam === p.team;
  if (p.role === 'ST') ax += myBall ? 70 * dir : -20 * dir;
  if (p.role === 'DF') ax += myBall ? 30 * dir : -40 * dir;
  return {
    x: clamp(ax, FIELD.left + 30, FIELD.right - 30),
    y: clamp(ay, FIELD.top + 30, FIELD.bottom - 30),
  };
}

/**
 * Keputusan kiper: jaga garis gawang mengikuti bola; bila bola ditembak ke
 * arah gawangnya (cepat + menuju garis), dive ke titik potong setelah jeda
 * reaksi (difficulty). Mengembalikan {x, y, speed, diving}.
 */
export function keeperTarget(p, ball, difficulty, now) {
  const gx = ownGoalX(p.team);
  const lineX = gx === FIELD.left ? FIELD.left + 22 : FIELD.right - 22;
  const ballSpeed = Math.hypot(ball.vx, ball.vy);
  const towardMe = p.team === 'home' ? ball.vx < -80 : ball.vx > 80;
  const reaction = difficulty === 'santai' ? TUNING.keeperReactionSantai : TUNING.keeperReactionDerbi;
  // Tembakan jauh melambat oleh gesekan di bawah 380 sebelum sampai gawang —
  // kiper harus tetap menukik bila bola baru saja ditembak (<0,6 dtk) dan
  // masih melaju ke arahnya; tanpa ini dive berhenti di tengah jalan.
  const recentShot = now - (ball.shotAt ?? -99) < 0.6;
  const shotIncoming = ball.owner === null && towardMe
    && Math.abs(ball.x - gx) < 420
    && (ballSpeed > 380 || (recentShot && ballSpeed > 200));
  if (shotIncoming && now - (ball.shotAt ?? -99) > reaction) {
    // Titik potong garis gawang: proyeksikan lintasan bola.
    const t = Math.abs((gx - ball.x) / (ball.vx || 1));
    const iy = clamp(ball.y + ball.vy * t, GOAL.top + 6, GOAL.bottom - 6);
    return { x: lineX, y: iy, speed: TUNING.keeperDiveSpeed, diving: true };
  }
  return {
    x: lineX,
    y: clamp(ball.y, GOAL.top + 18, GOAL.bottom - 18),
    speed: TUNING.runSpeed * 0.8,
    diving: false,
  };
}

/**
 * Satu langkah AI untuk semua pemain non-kontrol. Mengembalikan perintah per
 * pemain: {moveX, moveY, sprint, wantPass, wantShoot, passTarget, shootAim}.
 * Keputusan menembak/mengoper ditulis ke perintah; match.js mengeksekusinya.
 */
export function decideAI(state, dt) {
  const { players, ball, difficulty } = state;
  const now = state.time;
  const out = new Map();
  const ballOwner = ball.owner !== null
    ? players.find((p) => p.id === ball.owner) ?? null : null;
  const homeHas = ballOwner && ballOwner.team === 'home';
  const awayHas = ballOwner && ballOwner.team === 'away';
  const presser = ballOwner ? nearestTo(players, ball.x, ball.y, ballOwner.team === 'home' ? 'away' : 'home') : null;

  players.forEach((p, index) => {
    if (p.controlled || p.stun > 0) return;
    const cmd = { mx: 0, my: 0, sprint: false, wantPass: false, wantShoot: false, shootAim: 360 };
    // Indeks lokal dalam tim (formasi hanya punya 5 jangkar per tim).
    const teamIndex = players.filter((q) => q.team === p.team).indexOf(p);
    const anchor = anchorFor(p, ball, teamIndex);
    const dir = p.team === 'home' ? 1 : -1;

    if (p.role === 'GK') {
      if (ballOwner === p) {
        // Kiper yang menguasai bola harus segera mendistribusikannya —
        // tanpa ini ia berdiri diam di garis sampai direbut.
        cmd.wantPass = true;
      } else {
        const t = keeperTarget(p, ball, difficulty, now);
        cmd.mx = t.x - p.x; cmd.my = t.y - p.y;
        cmd.speed = t.speed;
        cmd.diving = t.diving;
      }
    } else if (ballOwner === p) {
      // Pembawa bola: dribel ke gawang lawan; tembak bila di kotak + sudut terbuka.
      const gx = goalX(p.team);
      const dGoal = dist(p.x, p.y, gx, 360);
      const inBox = Math.abs(p.x - gx) < TUNING.aiShootRange;
      const foeNear = nearestTo(players, p.x, p.y, p.team === 'home' ? 'away' : 'home');
      const pressed = foeNear && dist(foeNear.x, foeNear.y, p.x, p.y) < 60;
      if (inBox && (!pressed || Math.abs(p.y - 360) < 90)) {
        cmd.wantShoot = true;
        cmd.shootAim = p.y < 360 ? GOAL.bottom - 16 : GOAL.top + 16;
        cmd.shootPower = 0.7 + Math.min(0.3, (TUNING.aiShootRange - Math.abs(p.x - gx)) / 500);
      } else if (pressed) {
        // Ditekan: oper ke rekan paling bebas (kedua tim — tanpa ini
        // pembawa bola yang ditempel bek tidak punya jalan keluar).
        cmd.wantPass = true;
      } else {
        cmd.mx = (gx - p.x) * 0.7;
        cmd.my = (360 - p.y) * 0.4 + (p.y < 360 ? 30 : -30) * 0.2;
        cmd.sprint = dGoal > 300;
      }
    } else if (ball.owner === null) {
      // Bola lepas: penerima operan yang dituju mengejar bola (tanpa ini
      // operan hampir selalu direbut lawan karena penerima diam di formasi),
      // kalau tidak ada target, yang terdekat mengejar, sisanya ke formasi.
      const chaser = nearestTo(players.filter((q) => q.role !== 'GK'), ball.x, ball.y, p.team);
      if (ball.passTargetId === p.id) {
        cmd.mx = ball.x - p.x; cmd.my = ball.y - p.y; cmd.sprint = true;
      } else if (chaser === p) {
        cmd.mx = ball.x - p.x; cmd.my = ball.y - p.y; cmd.sprint = true;
      } else {
        cmd.mx = anchor.x - p.x; cmd.my = anchor.y - p.y;
      }
    } else if (ballOwner.team === p.team) {
      // Rekan pegang bola: jaga bentuk, buka ruang (segitiga umpan).
      const support = { x: anchor.x + (ballOwner.x - anchor.x) * 0.25, y: anchor.y };
      cmd.mx = support.x - p.x; cmd.my = support.y - p.y;
    } else {
      // Lawan pegang bola: 1 pressing, 1 menutup jalur umpan, sisanya formasi.
      if (presser === p) {
        cmd.mx = ballOwner.x - p.x; cmd.my = ballOwner.y - p.y; cmd.sprint = true;
      } else if (p.role === 'MF' || p.role === 'ST') {
        // Tutup jalur umpan: di antara bola dan rekan kandang terdekat.
        const mate = nearestTo(players, ballOwner.x, ballOwner.y, 'home');
        if (mate) {
          const midX = (ballOwner.x + mate.x) / 2;
          const midY = (ballOwner.y + mate.y) / 2;
          cmd.mx = midX - p.x; cmd.my = midY - p.y;
        } else { cmd.mx = anchor.x - p.x; cmd.my = anchor.y - p.y; }
      } else {
        cmd.mx = anchor.x - p.x; cmd.my = anchor.y - p.y;
      }
    }
    // Santai: pressing lebih longgar (kecepatan & jarak kejar dikurangi).
    if (difficulty === 'santai' && p.team === 'away' && presser === p) {
      cmd.sprint = false;
    }
    out.set(p.id, cmd);
  });
  return out;
}
