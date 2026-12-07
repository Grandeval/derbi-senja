// Feel: trauma shake, hit-stop, partikel (pool tetap, tanpa alokasi di loop),
// banner gol, gelombang penonton. Tier mengikuti §4.12 #5.
import { CANVAS_W, CANVAS_H } from './config.js';

const MAX_PARTICLES = 220;

export function createFeel() {
  const pool = [];
  for (let i = 0; i < MAX_PARTICLES; i += 1) {
    pool.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: '#FFFFFF', gravity: 0 });
  }
  return {
    trauma: 0,
    hitStop: 0,
    timeScale: 1,
    banner: null,
    crowdWave: 0,
    flash: 0,
    pool,
    poolIndex: 0,
    reduceShake: false,
    reduceFlash: false,
  };
}

export function addTrauma(feel, amount) {
  const cap = feel.reduceShake ? 0.2 : 1;
  feel.trauma = Math.min(1, feel.trauma + amount * cap);
}
export function addHitStop(feel, seconds) {
  feel.hitStop = Math.max(feel.hitStop, seconds);
}
export function showBanner(feel, text, sub, seconds = 1.8) {
  feel.banner = { text, sub: sub ?? '', t: seconds, max: seconds };
}
export function crowdCheer(feel, seconds = 2.2) {
  feel.crowdWave = Math.max(feel.crowdWave, seconds);
}
export function whiteFlash(feel) {
  if (!feel.reduceFlash) feel.flash = 0.25;
}

/** Semburan partikel dari pool (tidak pernah `new` di tengah frame). */
export function burst(feel, x, y, count, colors, speed = 260, gravity = 500) {
  for (let n = 0; n < count; n += 1) {
    const p = feel.pool[feel.poolIndex];
    feel.poolIndex = (feel.poolIndex + 1) % MAX_PARTICLES;
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.4 + Math.random() * 0.8);
    p.active = true;
    p.x = x; p.y = y;
    p.vx = Math.cos(a) * s; p.vy = Math.sin(a) * s - 120;
    p.maxLife = 0.5 + Math.random() * 0.7;
    p.life = p.maxLife;
    p.size = 2 + Math.random() * 3.5;
    p.color = colors[Math.floor(Math.random() * colors.length)];
    p.gravity = gravity;
  }
}

export function updateFeel(feel, dt) {
  if (feel.hitStop > 0) {
    feel.hitStop -= dt;
    feel.timeScale = 0;
    if (feel.hitStop <= 0) feel.timeScale = 1;
  }
  feel.trauma = Math.max(0, feel.trauma - dt * 1.6);
  if (feel.banner) {
    feel.banner.t -= dt;
    if (feel.banner.t <= 0) feel.banner = null;
  }
  if (feel.crowdWave > 0) feel.crowdWave -= dt;
  if (feel.flash > 0) feel.flash -= dt;
  for (const p of feel.pool) {
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) { p.active = false; continue; }
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}

/** Offset kamera dari trauma (trauma^2, summed sines — bukan random per frame). */
export function shakeOffset(feel, time) {
  const s = feel.trauma * feel.trauma * 14;
  if (s < 0.1) return { x: 0, y: 0 };
  return {
    x: s * (Math.sin(time * 91.7) * 0.6 + Math.sin(time * 47.3) * 0.4),
    y: s * (Math.cos(time * 83.1) * 0.6 + Math.cos(time * 59.7) * 0.4),
  };
}

export function drawParticles(ctx, feel) {
  for (const p of feel.pool) {
    if (!p.active) continue;
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

export function drawBanner(ctx, feel) {
  if (!feel.banner) return;
  const b = feel.banner;
  const progress = 1 - b.t / b.max;
  const scale = progress < 0.15 ? 0.6 + (progress / 0.15) * 0.4 : 1;
  const alpha = b.t < 0.4 ? b.t / 0.4 : 1;
  ctx.save();
  ctx.translate(CANVAS_W / 2, 300);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.font = '900 84px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#171A21';
  ctx.strokeText(b.text, 0, 0);
  ctx.fillStyle = '#FF5A3C';
  ctx.fillText(b.text, 0, 0);
  if (b.sub) {
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillStyle = '#F5F1E6';
    ctx.strokeText(b.sub, 0, 62);
    ctx.fillText(b.sub, 0, 62);
  }
  ctx.restore();
}
