// RNG seeded (mulberry32) + util kecil. Semua keacakan game lewat sini supaya
// ?seed=N selalu memberi laga yang sama.
export function createRandom(seed) {
  let a = seed >>> 0;
  return {
    next() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(min, max) {
      return min + this.next() * (max - min);
    },
    pick(arr) {
      return arr[Math.floor(this.next() * arr.length)];
    },
  };
}

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}
export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}
export function angleTo(ax, ay, bx, by) {
  return Math.atan2(by - ay, bx - ax);
}
