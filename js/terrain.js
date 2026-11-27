// Seeded terrain: heightmap + forest map. Pure JS (no three.js) so the
// simulation can use it headless. Host and guest build it from the same seed.
import { MAP, makeRng, clamp } from './data.js';

export class Terrain {
  constructor(seed) {
    this.seed = seed;
    this.N = 240;                         // cells per side
    this.half = MAP.terrainHalf;
    this.cell = (this.half * 2) / this.N;
    const n1 = this.N + 1;
    this.h = new Float32Array(n1 * n1);
    this.forest = new Float32Array(n1 * n1);

    const rng = makeRng(seed);
    const P = new Uint16Array(512);
    const perm = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = (rng() * (i + 1)) | 0; [perm[i], perm[j]] = [perm[j], perm[i]]; }
    for (let i = 0; i < 512; i++) P[i] = perm[i & 255];
    const G = new Float32Array(256); for (let i = 0; i < 256; i++) G[i] = rng();
    const vnoise = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y);
      const xf = x - xi, yf = y - yi;
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const a = G[P[(xi & 255) + P[yi & 255]]], b = G[P[((xi + 1) & 255) + P[yi & 255]]];
      const c = G[P[(xi & 255) + P[(yi + 1) & 255]]], d = G[P[((xi + 1) & 255) + P[(yi + 1) & 255]]];
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    const fbm = (x, y, oct) => {
      let s = 0, amp = 1, tot = 0;
      for (let o = 0; o < oct; o++) { s += vnoise(x, y) * amp; tot += amp; amp *= 0.5; x = x * 2 + 17.3; y = y * 2 + 9.1; }
      return s / tot;
    };

    for (let j = 0; j < n1; j++) {
      for (let i = 0; i < n1; i++) {
        const x = -this.half + i * this.cell, z = -this.half + j * this.cell;
        // rolling hills, a couple of broader ridges
        let e = (fbm(x / 420 + 31, z / 420 + 7, 4) - 0.5) * 2;      // -1..1
        const ridge = (fbm(x / 900 + 3, z / 900 + 51, 2) - 0.5) * 2;
        let y = e * 17 + ridge * 16;
        // outside the playable area the land rises gently into a rim
        const edge = Math.max(Math.abs(x), Math.abs(z)) - MAP.half;
        if (edge > 0) y += Math.pow(edge / 360, 2) * 60 * (0.5 + fbm(x / 200, z / 200, 2));
        this.h[j * n1 + i] = y;

        let f = fbm(x / 210 + 80, z / 210 + 140, 3);
        // keep the middle of the field mostly open
        const mid = Math.exp(-(x * x) / (2 * 260 * 260) - (z * z) / (2 * 150 * 150));
        f -= mid * 0.14;
        this.forest[j * n1 + i] = f;
      }
    }
    this.forestThreshold = 0.615;

    // deterministic tree list (visual + cover)
    this.trees = [];
    const step = 11;
    for (let z = -this.half + 20; z < this.half - 20; z += step) {
      for (let x = -this.half + 20; x < this.half - 20; x += step) {
        const jx = x + (rng() - 0.5) * step, jz = z + (rng() - 0.5) * step;
        const d = this.forestDensity(jx, jz);
        const r = rng(), s = 0.75 + rng() * 0.7;
        if (d > this.forestThreshold) { if (r < 0.8) this.trees.push([jx, jz, s]); }
        else if (r < 0.006) this.trees.push([jx, jz, s]); // lone trees
      }
    }
  }

  _sample(arr, x, z) {
    const n1 = this.N + 1;
    let fx = (x + this.half) / this.cell, fz = (z + this.half) / this.cell;
    fx = clamp(fx, 0, this.N - 0.0001); fz = clamp(fz, 0, this.N - 0.0001);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j;
    const a = arr[j * n1 + i], b = arr[j * n1 + i + 1], c = arr[(j + 1) * n1 + i], d = arr[(j + 1) * n1 + i + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  height(x, z) { return this._sample(this.h, x, z); }
  forestDensity(x, z) { return this._sample(this.forest, x, z); }
  isForest(x, z) { return this._sample(this.forest, x, z) > this.forestThreshold; }

  // true when terrain blocks the straight line between two points (eye heights given)
  blocked(x0, z0, e0, x1, z1, e1) {
    const y0 = this.height(x0, z0) + e0, y1 = this.height(x1, z1) + e1;
    const d = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(3, Math.min(14, (d / 30) | 0));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (this.height(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t) > y0 + (y1 - y0) * t + 0.6) return true;
    }
    return false;
  }
}
