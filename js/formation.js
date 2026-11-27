// Formation geometry shared by the simulation, renderer and input code.
// A unit faces angle f: forward = (sin f, cos f), right = (-cos f, sin f).
import { clamp } from './data.js';

export const FL = { RUN: 1, FAW: 2, SQUARE: 4, MELEE_MODE: 8, SHATTERED: 32 };
export const ST = { IDLE: 0, MOVING: 1, MELEE: 2, ROUTING: 3, GONE: 4 };

export const ARC = 0.62;      // musket firing arc (radians either side of facing)
export const ART_ARC = 0.5;   // artillery firing arc

const SQ_RANKS = 3;
const CREW = [[-1.3, -1.6], [1.3, -1.6], [-1.5, -3.1], [1.5, -3.1], [0, -4.4], [0, -5.8]];

export function defaultFiles(def) {
  if (def.cls === 'art') return def.guns;
  return Math.ceil(def.men / def.ranks);
}
export function clampFiles(def, files) {
  if (def.cls === 'art') return def.guns;
  const lo = Math.ceil(def.men / (def.cls === 'cav' ? 4 : 6));
  const hi = Math.ceil(def.men / (def.loose ? 1 : 2));
  return clamp(Math.round(files), lo, hi);
}
export function effFiles(u) { return Math.max(1, Math.min(u.files, u.men)); }
export function defaultWidth(def) { return defaultFiles(def) * def.sx; }

// half-width and depth of the unit's footprint
export function unitGeom(u, out) {
  const def = u.def;
  out = out || {};
  if (def.cls === 'art') {
    const guns = Math.max(1, Math.ceil(u.men / def.crewPerGun));
    out.hw = guns * def.sx / 2; out.dp = 7; out.sq = false;
  } else if (u.flags & FL.SQUARE) {
    const ff = Math.max(2, Math.ceil(u.men / (4 * SQ_RANKS)));
    out.hw = ff * def.sx / 2 + 1.5; out.dp = out.hw * 2; out.sq = true;
  } else {
    const F = effFiles(u), ranks = Math.ceil(u.men / F);
    out.hw = F * def.sx / 2; out.dp = Math.max(1, ranks) * def.sz; out.sq = false;
  }
  return out;
}

// Local slot of soldier i: out.a = lateral (to the right), out.b = forward, out.h = heading offset
export function slotLocal(u, i, out) {
  const def = u.def, men = u.men;
  out.h = 0;
  if (def.cls === 'art') {
    const guns = Math.max(1, Math.ceil(men / def.crewPerGun));
    const g = Math.min(guns - 1, (i / def.crewPerGun) | 0), j = i % def.crewPerGun;
    out.a = (g - (guns - 1) / 2) * def.sx + CREW[j % CREW.length][0];
    out.b = CREW[j % CREW.length][1];
    return out;
  }
  if (u.flags & FL.SQUARE) {
    const ff = Math.max(2, Math.ceil(men / (4 * SQ_RANKS)));
    const face = i & 3, k = i >> 2, file = k % ff, rank = (k / ff) | 0;
    const lat = (file - (ff - 1) / 2) * def.sx;
    const R = ff * def.sx / 2 + 1 - rank * def.sz * 0.75;
    if (face === 0) { out.a = lat; out.b = R; out.h = 0; }
    else if (face === 1) { out.a = R; out.b = -lat; out.h = -Math.PI / 2; }
    else if (face === 2) { out.a = -lat; out.b = -R; out.h = Math.PI; }
    else { out.a = -R; out.b = lat; out.h = Math.PI / 2; }
    return out;
  }
  const F = effFiles(u), ranks = Math.ceil(men / F);
  const rank = (i / F) | 0, file = i % F;
  const inRank = rank === ranks - 1 ? men - rank * F : F;
  out.a = (file - (inRank - 1) / 2) * def.sx;
  out.b = ((ranks - 1) / 2 - rank) * def.sz;
  return out;
}

// About-face: the unit's facing has turned half a circle and nobody should have to move for it. Returns, for
// new slot j, the old slot whose man is already standing there. Ranks swap ends and files mirror. When the last
// rank was short, its men become the middle of the new front rank and the spare men of the old front rank file
// round to fill the wings. Gun crews stay with their own gun.
export function aboutFaceSlot(u, j) {
  const def = u.def, n = u.men;
  if (u.flags & FL.SQUARE) return (j ^ 2) < n ? j ^ 2 : j;   // opposite face of the square
  const art = def.cls === 'art';
  const P = art ? def.crewPerGun : effFiles(u), R = Math.ceil(n / P), last = (R - 1) * P, m = n - last;
  const q = (j / P) | 0, c = j % P;
  if (art) return q === 0 ? (c < m ? last + c : c) : q === R - 1 ? c : (R - 1 - q) * P + c;
  const off = (P - m) >> 1;
  if (q === 0) return c >= off && c < off + m ? last + off + m - 1 - c : P - 1 - c;
  if (q === R - 1) return P - 1 - off - c;
  return (R - 1 - q) * P + P - 1 - c;
}

export function gunCount(u) { return Math.max(1, Math.ceil(u.men / u.def.crewPerGun)); }

// --- 2D geometry helpers -------------------------------------------------
export function ptSegClosest(px, pz, ax, az, bx, bz, out) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 > 1e-9 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  out.x = ax + dx * t; out.z = az + dz * t;
  return Math.hypot(px - out.x, pz - out.z);
}
const _t = { x: 0, z: 0 };
function cross(ax, az, bx, bz) { return ax * bz - az * bx; }
export function segSegDist(a0x, a0z, a1x, a1z, b0x, b0z, b1x, b1z) {
  const d1 = cross(a1x - a0x, a1z - a0z, b0x - a0x, b0z - a0z);
  const d2 = cross(a1x - a0x, a1z - a0z, b1x - a0x, b1z - a0z);
  const d3 = cross(b1x - b0x, b1z - b0z, a0x - b0x, a0z - b0z);
  const d4 = cross(b1x - b0x, b1z - b0z, a1x - b0x, a1z - b0z);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(
    ptSegClosest(a0x, a0z, b0x, b0z, b1x, b1z, _t), ptSegClosest(a1x, a1z, b0x, b0z, b1x, b1z, _t),
    ptSegClosest(b0x, b0z, a0x, a0z, a1x, a1z, _t), ptSegClosest(b1x, b1z, a0x, a0z, a1x, a1z, _t));
}
