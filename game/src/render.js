// Render: lapangan + tribun pre-render ke offscreen, pemain, bola, HUD,
// layar judul / full-time / jeda. Tombol-tombol ditulis ke state.ui.buttons
// supaya main.js bisa menangani klik + tes bisa menemukannya.
import {
  CANVAS_H, CANVAS_W, FIELD, GOAL, PALETTE, TEAMS, formatClock,
} from './config.js';
import { createRandom, clamp } from './random.js';
import { choosePassTarget, finalStats, matchResultText } from './match.js';
import { drawBanner, drawParticles, shakeOffset } from './feel.js';

const LED_TEXTS = ['KOPI SENJA', 'AKINO STORE', 'DERBI SENJA', 'ELANG JAWA FC', 'KOMODO FC'];

export function createRenderer(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = CANVAS_W * dpr;
  canvas.height = CANVAS_H * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const staticLayer = document.createElement('canvas');
  staticLayer.width = CANVAS_W;
  staticLayer.height = CANVAS_H;
  paintStatic(staticLayer.getContext('2d'));
  const rng = createRandom(20261207);
  const crowd = [];
  for (let i = 0; i < 900; i += 1) {
    crowd.push({
      x: 20 + rng.next() * (CANVAS_W - 40),
      y: rng.next() < 0.5 ? 8 + rng.next() * 128 : 578 + rng.next() * 128,
      c: ['#F2B705', '#F5F1E6', '#0E7C7B', '#FF5A3C', '#E8722A'][Math.floor(rng.next() * 5)],
      ph: rng.next() * Math.PI * 2,
    });
  }
  return { ctx, dpr, staticLayer, crowd, ledIndex: 0 };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function paintStatic(ctx) {
  // Langit senja di luar lapangan.
  const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  sky.addColorStop(0, '#2B1B3A');
  sky.addColorStop(0.22, '#57253D');
  sky.addColorStop(1, '#171A21');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  // Tribun: deretan titik penonton statis.
  const rng = createRandom(7);
  for (let i = 0; i < 2600; i += 1) {
    const top = rng.next() < 0.5;
    const x = 8 + rng.next() * (CANVAS_W - 16);
    const y = top ? 6 + rng.next() * 132 : 576 + rng.next() * 132;
    ctx.fillStyle = ['#3A3F4A', '#4A4038', '#2E3A4A', '#54423A'][Math.floor(rng.next() * 4)];
    ctx.fillRect(x, y, 3, 3);
  }
  // Papan LED.
  for (const y of [150, 552]) {
    ctx.fillStyle = '#0D0F14';
    ctx.fillRect(0, y, CANVAS_W, 18);
  }
  // Lapangan: strip rumput.
  for (let i = 0; i < 12; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? PALETTE.grass : PALETTE.grassDark;
    ctx.fillRect(FIELD.left + (i * (FIELD.right - FIELD.left)) / 12, FIELD.top, (FIELD.right - FIELD.left) / 12, FIELD.bottom - FIELD.top);
  }
  // Garis kapur.
  ctx.strokeStyle = PALETTE.chalk;
  ctx.lineWidth = 3;
  ctx.strokeRect(FIELD.left, FIELD.top, FIELD.right - FIELD.left, FIELD.bottom - FIELD.top);
  ctx.beginPath();
  ctx.moveTo(640, FIELD.top);
  ctx.lineTo(640, FIELD.bottom);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(640, 360, 70, 0, Math.PI * 2);
  ctx.stroke();
  // Kotak penalti + kotak gawang.
  for (const left of [true, false]) {
    const x0 = left ? FIELD.left : FIELD.right;
    const dir = left ? 1 : -1;
    ctx.strokeRect(left ? x0 : x0 - 170, 250, 170, 220);
    ctx.strokeRect(left ? x0 : x0 - 70, 300, 70, 120);
    ctx.fillStyle = PALETTE.chalk;
    ctx.beginPath();
    ctx.arc(x0 + dir * 120, 360, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Titik sudut.
  for (const [x, y] of [[FIELD.left, FIELD.top], [FIELD.right, FIELD.top], [FIELD.left, FIELD.bottom], [FIELD.right, FIELD.bottom]]) {
    ctx.beginPath();
    ctx.arc(x, y, 12, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawGoal(ctx, left) {
  const x0 = left ? FIELD.left - GOAL.depth : FIELD.right;
  const x1 = left ? FIELD.left : FIELD.right + GOAL.depth;
  ctx.fillStyle = 'rgba(245,241,230,0.16)';
  ctx.fillRect(Math.min(x0, x1), GOAL.top, GOAL.depth, GOAL.bottom - GOAL.top);
  ctx.strokeStyle = PALETTE.chalk;
  ctx.lineWidth = 3;
  ctx.strokeRect(Math.min(x0, x1), GOAL.top, GOAL.depth, GOAL.bottom - GOAL.top);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(245,241,230,0.5)';
  for (let y = GOAL.top + 12; y < GOAL.bottom; y += 12) {
    ctx.beginPath(); ctx.moveTo(Math.min(x0, x1), y); ctx.lineTo(Math.max(x0, x1), y); ctx.stroke();
  }
  for (let x = Math.min(x0, x1) + 8; x < Math.max(x0, x1); x += 8) {
    ctx.beginPath(); ctx.moveTo(x, GOAL.top); ctx.lineTo(x, GOAL.bottom); ctx.stroke();
  }
  // Tiang.
  ctx.fillStyle = PALETTE.chalk;
  for (const y of [GOAL.top, GOAL.bottom]) {
    ctx.beginPath();
    ctx.arc(left ? FIELD.left : FIELD.right, y, GOAL.postRadius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlayer(ctx, p, state) {
  const team = TEAMS[p.team];
  const isControlled = p.controlled && state.phase === 'play';
  // Bayangan.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(p.x + 2, p.y + 10, 12, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Badan.
  ctx.beginPath();
  ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
  ctx.fillStyle = team.color;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = team.trim;
  ctx.stroke();
  // Nomor.
  ctx.fillStyle = p.team === 'home' ? '#171A21' : '#F5F1E6';
  ctx.font = '900 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.number), p.x, p.y + 0.5);
  // Tanda arah hadap.
  ctx.strokeStyle = team.trim;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x + Math.cos(p.facing) * 17, p.y + Math.sin(p.facing) * 17);
  ctx.stroke();
  if (isControlled) {
    // Ring kontrol + nama + stamina.
    ctx.strokeStyle = PALETTE.chalk;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.chalk;
    ctx.fillText(p.name.toUpperCase(), p.x, p.y - 30);
    const w = 54;
    const x0 = p.x - w / 2;
    const y0 = p.y + 21;
    ctx.fillStyle = 'rgba(23,26,33,0.8)';
    ctx.fillRect(x0 - 1, y0 - 1, w + 2, 8);
    const frac = clamp(p.stamina / 100, 0, 1);
    ctx.fillStyle = p.stamina < 25 ? (Math.floor(state.time * 6) % 2 === 0 ? '#FF5A3C' : '#F2B705') : PALETTE.staminaGreen;
    ctx.fillRect(x0, y0, w * frac, 6);
    // Power tembakan saat menahan C.
    if (state.shootPower > 0.02) {
      ctx.fillStyle = 'rgba(23,26,33,0.8)';
      ctx.fillRect(x0 - 1, y0 + 9, w + 2, 6);
      ctx.fillStyle = '#FF5A3C';
      ctx.fillRect(x0, y0 + 10, w * clamp(state.shootPower, 0, 1), 4);
    }
  }
  if (p.stun > 0) {
    // Bintang pusing: tiga titik mengorbit.
    ctx.fillStyle = PALETTE.chalk;
    for (let i = 0; i < 3; i += 1) {
      const a = state.time * 5 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(a) * 16, p.y - 20 + Math.sin(a) * 4, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (p.slide > 0) {
    ctx.strokeStyle = 'rgba(245,241,230,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x - p.slideX * 18, p.y - p.slideY * 18);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
}

function drawBall(ctx, ball) {
  // Trail.
  const trail = ball.trail;
  for (let i = 0; i < trail.length; i += 1) {
    const t = trail[i];
    const a = (i / trail.length) * 0.35;
    ctx.fillStyle = `rgba(253,253,248,${a.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(t.x, t.y, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Bayangan di rumput.
  const shScale = clamp(1 - ball.z / 500, 0.4, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + 4, 9 * shScale, 4 * shScale, 0, 0, Math.PI * 2);
  ctx.fill();
  // Bola (naik saat z > 0). Radius dijaga >= 2 supaya satu nilai z yang
  // lolos tak pernah melempar exception dari ctx.arc.
  const by = ball.y - ball.z * 0.55;
  const r = Math.max(2, 8 * (1 + ball.z / 420));
  ctx.beginPath();
  ctx.arc(ball.x, by, r, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.ballWhite;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = PALETTE.ballOrange;
  ctx.stroke();
  ctx.fillStyle = '#171A21';
  ctx.beginPath();
  ctx.arc(ball.x - 2, by - 1, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ball.x + 4, by + 3, 1.6, 0, Math.PI * 2);
  ctx.fill();
}

function drawScoreboard(ctx, state) {
  const s = state.score;
  ctx.save();
  roundRect(ctx, 430, 10, 420, 58, 10);
  ctx.fillStyle = 'rgba(23,26,33,0.92)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = PALETTE.chalk;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.eagleYellow;
  ctx.textAlign = 'right';
  ctx.fillText('ELANG JAWA', 580, 30);
  ctx.fillStyle = PALETTE.chalk;
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${s.home} – ${s.away}`, 640, 29);
  ctx.fillStyle = PALETTE.komodoLight;
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('KOMODO', 700, 30);
  ctx.fillStyle = PALETTE.chalk;
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(formatClock(state.clock), 640, 55);
  ctx.restore();
}

function drawTopButtons(ctx, state) {
  const buttons = [];
  const defs = [
    { id: 'pause', label: state.phase === 'paused' ? '▶' : 'II', x: 1080, y: 12 },
    { id: 'mute', label: state.muted ? 'SUARA: MATI' : 'SUARA: HIDUP', x: 1120, y: 12 },
    { id: 'shake', label: state.reduceShake ? 'GOYANG: KURANG' : 'GOYANG: PENUH', x: 1080, y: 48 },
    { id: 'flash', label: state.reduceFlash ? 'FLASH: KURANG' : 'FLASH: PENUH', x: 1080, y: 84 },
  ];
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const d of defs) {
    const w = d.id === 'pause' ? 34 : 150;
    const h = 28;
    const x = d.id === 'pause' ? 1080 : d.id === 'mute' ? 1120 : 1080;
    const y = d.y;
    roundRect(ctx, x, y, w, h, 6);
    ctx.fillStyle = 'rgba(23,26,33,0.9)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.chalk;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = PALETTE.chalk;
    ctx.fillText(d.label, x + w / 2, y + h / 2 + 1);
    buttons.push({ id: d.id, x, y, w, h });
  }
  return buttons;
}

function drawHint(ctx, state) {
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(245,241,230,0.85)';
  const diff = state.difficulty === 'santai' ? 'Santai' : 'Derbi';
  ctx.fillText(
    `WASD / panah gerak  ·  X oper  ·  tahan C tembak (arah = tiang)  ·  Shift sprint  ·  V tekel  ·  Tab ganti pemain  ·  ${diff}`,
    640, 700,
  );
}

function drawCrowdWave(ctx, renderer, feel, time) {
  if (feel.crowdWave <= 0) return;
  const amp = Math.min(1, feel.crowdWave) * 7;
  ctx.fillStyle = '#F2B705';
  for (const dot of renderer.crowd) {
    const jump = Math.abs(Math.sin(time * 9 + dot.x * 0.02 + dot.ph)) * amp;
    ctx.fillRect(dot.x, dot.y - jump, 3, 3);
  }
}

function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(23,26,33,0.72)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.goalRed;
  ctx.font = '900 76px system-ui, sans-serif';
  ctx.fillText('DERBI SENJA', 640, 150);
  ctx.fillStyle = PALETTE.chalk;
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillText('5v5 Arcade Soccer — 3-Minute Matches, Stamina & Diving Keepers', 640, 205);
  ctx.fillStyle = '#F2B705';
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText('Elang Jawa FC (kuning) vs Komodo FC (teal) — arena tertutup, bola memantul di garis', 640, 240);
  // Difficulty.
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.chalk;
  ctx.fillText('KESULITAN', 640, 300);
  const buttons = [];
  for (const [id, label, x] of [['santai', 'SANTAI', 490], ['derbi', 'DERBI', 650]]) {
    const selected = state.difficulty === id;
    roundRect(ctx, x, 320, 140, 48, 10);
    ctx.fillStyle = selected ? PALETTE.eagleYellow : 'rgba(23,26,33,0.9)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = PALETTE.chalk;
    ctx.stroke();
    ctx.fillStyle = selected ? '#171A21' : PALETTE.chalk;
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillText(label, x + 70, 345);
    buttons.push({ id: `diff-${id}`, x, y: 320, w: 140, h: 48 });
  }
  ctx.fillStyle = 'rgba(245,241,230,0.85)';
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('Santai: kiper lawan lebih lambat, pressing lebih longgar. Derbi: lawan penuh.', 640, 392);
  // Tombol mulai.
  roundRect(ctx, 520, 430, 240, 62, 12);
  ctx.fillStyle = PALETTE.goalRed;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = PALETTE.chalk;
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText('▶  MULAI', 640, 462);
  buttons.push({ id: 'start', x: 520, y: 430, w: 240, h: 62 });
  // Cara main.
  ctx.fillStyle = PALETTE.chalk;
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText('WASD / panah — gerak      X — oper      tahan C — tembak (lepas = tendang, arah = tiang)', 640, 530);
  ctx.fillText('Shift — sprint (kuras stamina)      V — tekel geser      Tab — ganti pemain      P — jeda      M — suara', 640, 556);
  ctx.fillStyle = 'rgba(245,241,230,0.7)';
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText('Stamina di bawah 25 = lari melambat. Kiper menukik ke arah tembakan — bidik tiang jauh.', 640, 596);
  ctx.fillText('Aturan rumah: Derbi Senja dimainkan di arena tertutup — bola memantul di garis samping, tanpa throw-in.', 640, 622);
  // Toggle aksesibilitas (design §2: di menu + tombol di HUD).
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [id, label, x] of [
    ['mute', state.muted ? 'SUARA: MATI' : 'SUARA: HIDUP', 395],
    ['shake', state.reduceShake ? 'GOYANG: KURANG' : 'GOYANG: PENUH', 565],
    ['flash', state.reduceFlash ? 'FLASH: KURANG' : 'FLASH: PENUH', 735],
  ]) {
    roundRect(ctx, x, 650, 150, 28, 6);
    ctx.fillStyle = 'rgba(23,26,33,0.9)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.chalk;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = PALETTE.chalk;
    ctx.fillText(label, x + 75, 665);
    buttons.push({ id, x, y: 650, w: 150, h: 28 });
  }
  state.ui.buttons = buttons;
}

function drawFulltime(ctx, state) {
  const fs = finalStats(state);
  ctx.fillStyle = 'rgba(23,26,33,0.78)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  roundRect(ctx, 340, 90, 600, 540, 16);
  ctx.fillStyle = '#1E222B';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = PALETTE.chalk;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.chalk;
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText('FULL TIME', 640, 140);
  // Nama tim + skor: tiga kolom berjarak supaya tidak saling menimpa.
  ctx.font = '900 34px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.eagleYellow;
  ctx.textAlign = 'right';
  ctx.fillText('ELANG JAWA', 540, 205);
  ctx.fillStyle = PALETTE.chalk;
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${fs.score.home} – ${fs.score.away}`, 640, 205);
  ctx.fillStyle = PALETTE.komodoLight;
  ctx.font = '900 34px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('KOMODO', 740, 205);
  ctx.fillStyle = PALETTE.goalRed;
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(matchResultText(state), 640, 258);
  // Pencetak gol — dibungkus ke beberapa baris (maks 560 px) supaya tidak
  // meluber keluar panel saat ada 5 pencetak gol.
  ctx.fillStyle = PALETTE.chalk;
  ctx.font = '700 17px system-ui, sans-serif';
  let statsY = 340;
  if (fs.scorers.length === 0) {
    ctx.fillText('Tidak ada gol — pertahanan kedua tim terlalu rapat.', 640, 296);
  } else {
    const items = fs.scorers.map((g) => {
      // Gol bunuh diri: nama pemainnya + tim asalnya, bukan tim pencetak.
      const playerTeam = g.ownGoal ? (g.team === 'home' ? 'away' : 'home') : g.team;
      const short = playerTeam === 'home' ? 'ELJ' : 'KMD';
      return g.ownGoal ? `${g.name} (${short}, bd) ${g.minute}'` : `${g.name} (${short}) ${g.minute}'`;
    });
    const lines = ['Gol: '];
    for (const item of items) {
      const sep = lines[lines.length - 1] === 'Gol: ' ? '' : '  ·  ';
      if (ctx.measureText(lines[lines.length - 1] + sep + item).width > 560
        && lines[lines.length - 1] !== 'Gol: ') {
        lines.push(item);
      } else {
        lines[lines.length - 1] += sep + item;
      }
    }
    let sy = 290;
    for (const line of lines) { ctx.fillText(line, 640, sy); sy += 24; }
    statsY = sy + 22;
  }
  // Statistik.
  const acc = (v) => (v === null ? '–' : `${v}%`);
  const rows = [
    ['Tembakan', fs.shots[0], fs.shots[1]],
    ['Operan sukses', fs.passes[0], fs.passes[1]],
    ['Akurasi operan', acc(fs.passAcc[0]), acc(fs.passAcc[1])],
    ['Tekel sukses', fs.tackles[0], fs.tackles[1]],
    ['Penguasaan bola', `${fs.possession[0]}%`, `${fs.possession[1]}%`],
  ];
  ctx.font = '700 18px system-ui, sans-serif';
  let y = statsY;
  for (const [label, a, b] of rows) {
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.eagleYellow;
    ctx.fillText(String(a), 520, y);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.chalk;
    ctx.fillText(label, 640, y);
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.komodoLight;
    ctx.fillText(String(b), 760, y);
    y += 32;
  }
  // Tombol.
  const buttons = [];
  roundRect(ctx, 470, 540, 150, 52, 10);
  ctx.fillStyle = PALETTE.goalRed;
  ctx.fill();
  ctx.strokeStyle = PALETTE.chalk;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MAIN LAGI', 545, 567);
  buttons.push({ id: 'again', x: 470, y: 540, w: 150, h: 52 });
  roundRect(ctx, 660, 540, 150, 52, 10);
  ctx.fillStyle = 'rgba(245,241,230,0.15)';
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = PALETTE.chalk;
  ctx.fillText('MENU', 735, 567);
  buttons.push({ id: 'menu', x: 660, y: 540, w: 150, h: 52 });
  state.ui.buttons = buttons;
}

function drawPaused(ctx, state) {
  ctx.fillStyle = 'rgba(23,26,33,0.66)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.chalk;
  ctx.font = '900 56px system-ui, sans-serif';
  ctx.fillText('JEDA', 640, 300);
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText('Tekan P atau klik Lanjut untuk bermain lagi.', 640, 350);
  roundRect(ctx, 550, 390, 180, 52, 10);
  ctx.fillStyle = PALETTE.goalRed;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = PALETTE.chalk;
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 20px system-ui, sans-serif';
  ctx.fillText('LANJUT', 640, 417);
  state.ui.buttons = [{ id: 'resume', x: 550, y: 390, w: 180, h: 52 }];
}

/** Gambar satu frame penuh. `feel` memberi shake/banner/partikel. */
export function draw(renderer, state, feel, time) {
  const { ctx } = renderer;
  ctx.save();
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  const off = shakeOffset(feel, time);
  ctx.translate(off.x, off.y);
  ctx.drawImage(renderer.staticLayer, 0, 0);
  // LED berganti tiap gol.
  ctx.fillStyle = '#F2B705';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const led = LED_TEXTS[(state.score.home + state.score.away) % LED_TEXTS.length];
  ctx.fillText(`★ ${led} ★  DERBI SENJA  ★ ${led} ★`, 640, 159);
  ctx.fillText(`★ ${led} ★  DERBI SENJA  ★ ${led} ★`, 640, 561);
  drawCrowdWave(ctx, renderer, feel, time);
  drawGoal(ctx, true);
  drawGoal(ctx, false);
  // Urutkan gambar supaya yang di bawah (y besar) menimpa yang di atas.
  const drawables = [...state.players];
  drawables.sort((a, b) => a.y - b.y);
  for (const p of drawables) drawPlayer(ctx, p, state);
  drawBall(ctx, state.ball);
  drawParticles(ctx, feel);
  drawBanner(ctx, feel);
  if (feel.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${(feel.flash * 2).toFixed(2)})`;
    ctx.fillRect(-20, -20, CANVAS_W + 40, CANVAS_H + 40);
  }
  ctx.restore();

  // HUD + layar (tanpa shake).
  if (state.phase !== 'title') {
    drawScoreboard(ctx, state);
    const topButtons = drawTopButtons(ctx, state);
    drawHint(ctx, state);
    if (state.phase === 'fulltime') {
      drawFulltime(ctx, state);
      // Tombol atas tetap bisa diklik di layar full-time (sebelumnya
      // tertimpa daftar tombol full-time sehingga terlihat tapi mati).
      state.ui.buttons = [...state.ui.buttons, ...topButtons];
    } else if (state.phase === 'paused') {
      drawPaused(ctx, state);
      state.ui.buttons = [...state.ui.buttons, ...topButtons];
    } else {
      state.ui.buttons = topButtons;
    }
  } else {
    drawTitle(ctx, state);
  }
  // Aim line saat menahan tembakan.
  if (state.phase === 'play' && state.shootPower > 0.02) {
    const me = state.players.find((p) => p.controlled);
    if (me && state.ball.owner === me.id) {
      const gx = me.team === 'home' ? 1180 : 100;
      ctx.strokeStyle = 'rgba(255,90,60,0.85)';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(me.x, me.y);
      ctx.lineTo(gx, 360 + (me.y < 360 ? -40 : 40));
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  // Aim line operan (design §8): garis putus-putus ke rekan yang akan
  // menerima bila X ditekan — dari pembawa bola, atau dari pengoper ke
  // penerima saat operan sedang melayang.
  if (state.phase === 'play') {
    const me = state.players.find((p) => p.controlled);
    const ball = state.ball;
    let from = null;
    let to = null;
    if (me && ball.owner === me.id) {
      const target = choosePassTarget(state, me, { x: Math.cos(me.facing ?? 0), y: Math.sin(me.facing ?? 0) });
      if (target) { from = { x: ball.x, y: ball.y - ball.z * 0.55 }; to = target; }
    } else if (ball.owner === null && ball.passTargetId !== null) {
      const passer = state.players.find((p) => p.id === ball.lastTouch);
      const target = state.players.find((p) => p.id === ball.passTargetId);
      if (passer && target) { from = passer; to = target; }
    }
    if (from && to) {
      ctx.strokeStyle = 'rgba(245,241,230,0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
}
