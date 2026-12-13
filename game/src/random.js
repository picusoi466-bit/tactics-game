// Seeded RNG (mulberry32) so a battle is fully reproducible from ?seed=.
// Combat rolls draw from this stream; decorative terrain variation uses a
// separate hash so painting never perturbs the battle.

export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Percent roll: true with probability pct (0..100).
export function rollPct(rng, pct) {
  return rng() * 100 < pct;
}

// Stable 0..1 hash for tile decoration; independent of the battle stream.
export function tileHash(x, y, salt = 0) {
  let h = Math.imul(x + 1, 374761393) + Math.imul(y + 1, 668265263) + Math.imul(salt + 1, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
