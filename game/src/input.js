// Input: keyboard + mouse jadi aksi semantik. Main.js membaca aksi tiap langkah;
// edge (sekali tekan) dikonsumsi sekali supaya X/V/Tab tidak mengulang sendiri.
export const ACT_PASS = 1;
export const ACT_SHOOT_RELEASE = 2;
export const ACT_TACKLE = 4;
export const ACT_SWITCH = 8;
export const ACT_CONFIRM = 16;
export const ACT_PAUSE = 32;
export const ACT_MUTE = 64;

const MOVE_KEYS = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
};

export function createInput() {
  const held = new Set();
  let queued = 0;
  let shootHeld = false;
  let shootChargeStart = 0;
  let shootPower = 0;
  // Tahan X = umpan terobosan: power operan diukur dari lama menahan
  // (design §2). Dilepas saat keyup — operan tetap jalan pada tap singkat.
  let passHeld = false;
  let passChargeStart = 0;
  let passPower = 0;

  function onKeyDown(e) {
    if (e.repeat) return;
    if (MOVE_KEYS[e.code]) held.add(MOVE_KEYS[e.code]);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') held.add('sprint');
    if (e.code === 'KeyX' || e.code === 'Space') {
      if (!passHeld) { passHeld = true; passChargeStart = performance.now(); }
    }
    if (e.code === 'KeyC' || e.code === 'KeyK') {
      if (!shootHeld) { shootHeld = true; shootChargeStart = performance.now(); }
    }
    if (e.code === 'KeyV' || e.code === 'KeyL') queued |= ACT_TACKLE;
    if (e.code === 'Tab' || e.code === 'KeyQ') { queued |= ACT_SWITCH; e.preventDefault(); }
    if (e.code === 'Enter' || e.code === 'Space') queued |= ACT_CONFIRM;
    if (e.code === 'KeyP' || e.code === 'Escape') queued |= ACT_PAUSE;
    if (e.code === 'KeyM') queued |= ACT_MUTE;
  }
  function onKeyUp(e) {
    if (MOVE_KEYS[e.code]) held.delete(MOVE_KEYS[e.code]);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') held.delete('sprint');
    if (e.code === 'KeyX' || e.code === 'Space') {
      if (passHeld) {
        passHeld = false;
        passPower = Math.min(1, (performance.now() - passChargeStart) / 600);
        queued |= ACT_PASS;
      }
    }
    if (e.code === 'KeyC' || e.code === 'KeyK') {
      if (shootHeld) {
        shootHeld = false;
        shootPower = Math.min(1, (performance.now() - shootChargeStart) / 900);
        queued |= ACT_SHOOT_RELEASE;
      }
    }
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return {
    /** Arah gerak -1..1 dari tombol yang ditahan. */
    move() {
      const x = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
      const y = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0);
      return { x, y, sprint: held.has('sprint') };
    },
    shootHeldNow() { return shootHeld; },
    shootPowerNow() {
      if (!shootHeld) return 0;
      return Math.min(1, (performance.now() - shootChargeStart) / 900);
    },
    /** Ambil power tembakan saat dilepas, lalu nol-kan (untuk aim line). */
    takeShootPower() {
      const p = shootPower;
      shootPower = 0;
      return p;
    },
    /** Power operan saat ini (0..1 dari lama menahan X). */
    passPowerNow() {
      if (!passHeld) return 0;
      return Math.min(1, (performance.now() - passChargeStart) / 600);
    },
    /** Ambil power operan saat dilepas, lalu nol-kan. */
    takePassPower() {
      const p = passPower;
      passPower = 0;
      return p;
    },
    /** Ambil + kosongkan aksi edge yang terkumpul sejak langkah lalu. */
    takeActions() {
      const a = queued;
      queued = 0;
      return a;
    },
    /** Lihat aksi edge tanpa mengosongkan (untuk aksi UI di luar fase play). */
    peekActions() { return queued; },
    /** Untuk tes: suntik aksi edge tanpa keyboard sungguhan. */
    inject(action) { queued |= action; },
    /** Untuk tes: tahan/lepas tombol arah secara sintetis. */
    setHeld(dir, on) {
      if (on) held.add(dir); else held.delete(dir);
    },
  };
}
