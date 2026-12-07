// Derbi Senja — konstanta, tim, formasi, tuning. Satu-satunya tempat angka-angka
// keseimbangan tinggal, supaya tuning tidak tersebar di logika.
export const CANVAS_W = 1280;
export const CANVAS_H = 720;

// Lapangan (arena tertutup ala futsal: bola memantul di garis samping, tanpa throw-in).
export const FIELD = { left: 100, right: 1180, top: 170, bottom: 550 };
export const GOAL = { top: 300, bottom: 420, depth: 26, postRadius: 6, crossbarZ: 46 };
export const CENTER = { x: 640, y: 360 };

// Palet bernama (design doc §3) — jangan pakai warna di luar daftar ini.
export const PALETTE = {
  grass: '#2E7D46',
  grassDark: '#256B3A',
  chalk: '#F5F1E6',
  eagleYellow: '#F2B705',
  komodoTeal: '#0E7C7B',
  nightCharcoal: '#171A21',
  goalRed: '#FF5A3C',
  ballWhite: '#FDFDF8',
  ballOrange: '#E8722A',
  // Varian terang untuk keterbacaan di latar gelap (tetap bernama di sini,
  // bukan hex anonim di render): teks KOMODO + bar stamina.
  komodoLight: '#7ED3D1',
  staminaGreen: '#7ED491',
};

export const MATCH_SECONDS = 180;
export const STEP = 1 / 60;
export const MAX_FRAME = 0.25;

export const PLAYER_RADIUS = 13;
export const BALL_RADIUS = 8;

export const TUNING = {
  runSpeed: 168,
  sprintSpeed: 242,
  dribbleSpeed: 152,
  accel: 1500,
  staminaMax: 100,
  sprintDrain: 18,
  tackleCost: 12,
  staminaRegen: 10,
  lowStaminaAt: 25,
  lowStaminaSpeed: 0.6,
  exhaustedSeconds: 2,
  tackleRange: 48,
  tackleStun: 0.6,
  tackleMissFall: 0.8,
  tackleCooldown: 1.5,
  passSpeed: 430,
  trapRadius: 26,
  trapMaxSpeed: 320,
  shootBaseSpeed: 520,
  shootChargeSpeed: 380,
  shootChargeSeconds: 0.9,
  shootLoft: 150,
  ballFriction: 0.55,
  wallRestitution: 0.5,
  postRestitution: 0.55,
  blockRestitution: 0.6,
  gravityZ: 900,
  goalCelebrateSeconds: 2.4,
  kickoffSeconds: 1.0,
  keeperReactionDerbi: 0.25,
  keeperReactionSantai: 0.45,
  keeperDiveSpeed: 460,
  aiPressSpeed: 178,
  aiShootRange: 280,
  aftertouch: 170,
};

export const TEAMS = {
  home: {
    key: 'home',
    name: 'ELANG JAWA',
    short: 'ELJ',
    color: PALETTE.eagleYellow,
    trim: PALETTE.nightCharcoal,
    attacksRight: true,
    players: [
      { role: 'GK', name: 'Bimo', number: 1 },
      { role: 'DF', name: 'Raka', number: 4 },
      { role: 'DF', name: 'Agus', number: 5 },
      { role: 'MF', name: 'Sinta', number: 8 },
      { role: 'ST', name: 'Dewi', number: 9 },
    ],
  },
  away: {
    key: 'away',
    name: 'KOMODO',
    short: 'KMD',
    color: PALETTE.komodoTeal,
    trim: '#F5F1E6',
    attacksRight: false,
    players: [
      { role: 'GK', name: 'Made', number: 1 },
      { role: 'DF', name: 'Putu', number: 3 },
      { role: 'DF', name: 'Kadek', number: 4 },
      { role: 'MF', name: 'Nyoman', number: 7 },
      { role: 'ST', name: 'Wayan', number: 10 },
    ],
  },
};

// Jangkar formasi 2-1-1 (x, y) — kandang menyerang ke kanan, tandang cerminannya.
export const FORMATION = {
  home: [
    { x: 142, y: 360 },
    { x: 350, y: 258 },
    { x: 350, y: 462 },
    { x: 580, y: 360 },
    { x: 780, y: 360 },
  ],
  away: [
    { x: 1138, y: 360 },
    { x: 930, y: 258 },
    { x: 930, y: 462 },
    { x: 700, y: 360 },
    { x: 500, y: 360 },
  ],
};

export function goalX(team) {
  // Garis gawang yang diserang tim ini (tempat ia mencetak gol).
  return TEAMS[team].attacksRight ? FIELD.right : FIELD.left;
}
export function ownGoalX(team) {
  return TEAMS[team].attacksRight ? FIELD.left : FIELD.right;
}
export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
