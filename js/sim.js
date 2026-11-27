// Authoritative battle simulation. Pure JS: runs on the host (or solo) and in Node tests.
import { FACTIONS, MAP, makeRng, angDiff, clamp } from './data.js';
import { FL, ST, ARC, ART_ARC, defaultFiles, clampFiles, effFiles, defaultWidth, unitGeom, ptSegClosest, segSegDist } from './formation.js';

export { FL, ST };

const _p = { x: 0, z: 0 };
const ABOUT_FACE = Math.PI / 2 + 0.15;   // a change of front wider than this starts with an about-face

// ---------------------------------------------------------------------------
// Army construction (deterministic: host and guest call this with the same config)
// ---------------------------------------------------------------------------
export function buildArmies(config) {
  const units = [];
  for (let side = 0; side < 2; side++) {
    const fkey = config.factions[side], F = FACTIONS[fkey];
    const roster = F.armies[config.size] || F.armies.medium;
    const count = {};
    const mine = [];
    for (const key of roster) {
      const def = F.units[key];
      const n = count[key] = (count[key] || 0) + 1;
      const base = def.names[(n - 1) % def.names.length];
      const u = {
        id: units.length, side, faction: fkey, key, def,
        name: n > def.names.length ? base + ' (' + n + ')' : base,
        maxMen: def.men,
        x: 0, z: 0, f: side === 0 ? 0 : Math.PI,
        men: def.men, mor: def.morale, st: ST.IDLE, files: defaultFiles(def),
        flags: def.range > 0 ? FL.FAW : 0, fat: 0, tgt: -1, kills: 0, load: 0, ord: null,
        settle: 0, recent: 0, contacts: [], diseng: false, speed: 0, moving: false, routs: 0,
        firedAt: -99, hw: 0, dp: 0, sq: false, rx: 0, rz: 0, fx: 0, fz: 0,
      };
      units.push(u); mine.push(u);
    }
    layoutArmy(mine, side);
  }
  return units;
}

function layoutArmy(us, side) {
  const W = u => defaultWidth(u.def);
  const sel = (...keys) => us.filter(u => keys.includes(u.key));
  const line = sel('line', 'highland'), guard = sel('guard'), light = sel('light', 'rifles');
  const art = sel('art'), cav = sel('hcav', 'lcav'), gen = sel('gen');
  const row = (list, d, gap) => {
    const total = list.reduce((s, u) => s + W(u), 0) + gap * Math.max(0, list.length - 1);
    let x = -total / 2;
    for (const u of list) { u._lx = x + W(u) / 2; u._ld = d; x += W(u) + gap; }
    return total / 2;
  };
  const lineHalf = row(line, 300, 7);
  art.forEach((u, i) => { const s = i % 2 ? 1 : -1, n = (i / 2) | 0; u._lx = s * (lineHalf + 28 + n * 46); u._ld = 292; });
  const artSpan = lineHalf + 28 + Math.ceil(art.length / 2) * 46;
  cav.forEach((u, i) => { const s = i % 2 ? 1 : -1, n = (i / 2) | 0; u._lx = s * (artSpan + 36 + n * 56); u._ld = 322; });
  light.forEach((u, i) => { u._lx = -lineHalf + (i + 0.5) * (2 * lineHalf / light.length); u._ld = 266; });
  row(guard, 346, 10);
  gen.forEach(u => { u._lx = 0; u._ld = 388; });
  for (const u of us) {
    u.x = side === 0 ? -u._lx : u._lx;
    u.z = side === 0 ? -u._ld : u._ld;
    delete u._lx; delete u._ld;
  }
}

// ---------------------------------------------------------------------------
export class Sim {
  constructor(config, terrain) {
    this.cfg = config;
    this.terrain = terrain;
    this.units = buildArmies(config);
    this.rng = makeRng((config.seed ^ 0x9e3779b9) >>> 0);
    this.phase = 'deploy';
    this.time = 0;
    this.ready = [false, false];
    this.winner = -1;
    this.events = [];
    this.pending = [];
    this.pairs = new Map();
    this.moraleAcc = 0;
    this.endTimer = 0;
    this.stats = [{ lost: 0, kills: 0, start: 0 }, { lost: 0, kills: 0, start: 0 }];
    for (const u of this.units) { this.stats[u.side].start += u.men; this.geom(u); }
  }

  drainEvents() { const e = this.events; this.events = []; return e; }

  gauss() { const r = this.rng; return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.2831853 * r()); }
  binom(n, p) { let k = 0; const r = this.rng; for (let i = 0; i < n; i++) if (r() < p) k++; return k; }

  geom(u) {
    unitGeom(u, u);
    const s = Math.sin(u.f), c = Math.cos(u.f);
    u.fx = s; u.fz = c; u.rx = -c; u.rz = s;
  }

  // -------------------------------------------------------------------------
  // Orders
  // -------------------------------------------------------------------------
  order(side, o) {
    if (!o || this.phase === 'ended') return;
    if (o.k === 'ready') {
      if (this.phase !== 'deploy') return;
      this.ready[side] = !!o.v;
      if (this.ready[0] && this.ready[1]) this.startBattle();
      return;
    }
    if (!Array.isArray(o.ids)) return;
    const us = [];
    const idx = [];
    o.ids.forEach((id, i) => { const u = this.units[id]; if (u && u.side === side && u.st !== ST.GONE) { us.push(u); idx.push(i); } });
    const deploy = this.phase === 'deploy';
    switch (o.k) {
      case 'move': {
        if (!Array.isArray(o.dest)) return;
        us.forEach((u, n) => {
          const d = o.dest[idx[n]];
          if (!d || !isFinite(d[0]) || !isFinite(d[1])) return;
          let x = d[0], z = d[1];
          const f = isFinite(d[2]) ? d[2] : u.f;
          if (d[3]) u.files = clampFiles(u.def, d[3]);
          if (deploy) {
            x = clamp(x, -MAP.deployX, MAP.deployX);
            z = side === 0 ? clamp(z, -MAP.deployFar, -MAP.deployNear) : clamp(z, MAP.deployNear, MAP.deployFar);
            u.x = x; u.z = z; u.f = f; this.geom(u);
            return;
          }
          if (u.st === ST.ROUTING) return;
          const lim = MAP.half - 12;
          u.ord = { k: 'move', x: clamp(x, -lim, lim), z: clamp(z, -lim, lim), f };
          if (o.run) u.flags |= FL.RUN; else u.flags &= ~FL.RUN;
          u.flags &= ~FL.SQUARE;
          if (u.st === ST.MELEE || u.contacts.length) u.diseng = true;
        });
        break;
      }
      case 'attack': {
        if (deploy) return;
        const t = this.units[o.target];
        if (!t || t.side === side || t.st === ST.GONE) return;
        for (const u of us) {
          if (u.st === ST.ROUTING) continue;
          const melee = !!o.melee || u.def.range <= 0 || !!(u.flags & FL.MELEE_MODE);
          if (u.def.cls === 'art' && melee) continue;
          u.ord = { k: 'attack', target: t.id, melee };
          if (o.run || melee) u.flags |= FL.RUN; else u.flags &= ~FL.RUN;
          if (melee) u.flags &= ~FL.SQUARE;
          if (u.contacts.length && !u.contacts.includes(t)) u.diseng = true;
        }
        break;
      }
      case 'halt':
        for (const u of us) { if (u.st !== ST.ROUTING) { u.ord = null; u.diseng = false; } }
        break;
      case 'set': {
        const bit = { run: FL.RUN, faw: FL.FAW, square: FL.SQUARE, melee: FL.MELEE_MODE }[o.prop];
        if (!bit) return;
        for (const u of us) {
          if (u.st === ST.ROUTING) continue;
          if (bit === FL.SQUARE) {
            if (!u.def.canSquare || deploy) continue;
            if (o.v && !(u.flags & FL.SQUARE)) { u.flags |= FL.SQUARE; u.ord = null; u.settle = 4; }
            else if (!o.v && (u.flags & FL.SQUARE)) { u.flags &= ~FL.SQUARE; u.settle = 3; }
          } else if (bit === FL.FAW || bit === FL.MELEE_MODE) {
            if (u.def.range <= 0) continue;
            if (o.v) u.flags |= bit; else u.flags &= ~bit;
          } else if (o.v) u.flags |= bit; else u.flags &= ~bit;
          this.geom(u);
        }
        break;
      }
    }
  }

  startBattle() {
    if (this.phase !== 'deploy') return;
    this.phase = 'battle';
    this.events.push(['s']);
  }

  // -------------------------------------------------------------------------
  // Main step
  // -------------------------------------------------------------------------
  step(dt) {
    if (this.phase !== 'battle') return;
    this.time += dt;
    const U = this.units;
    for (const u of U) if (u.st !== ST.GONE) this.geom(u);
    this.updateContacts();
    for (const u of U) if (u.st !== ST.GONE) this.updateUnit(u, dt);
    this.separate(dt);
    this.resolveMelee(dt);
    this.resolvePending();
    this.moraleAcc += dt;
    if (this.moraleAcc >= 0.5) { this.updateMorale(this.moraleAcc); this.moraleAcc = 0; this.checkVictory(0.5); }
  }

  shapeDist(a, b) {
    const ar = a.sq ? a.hw : a.dp / 2, br = b.sq ? b.hw : b.dp / 2;
    const ah = a.sq ? 0 : a.hw, bh = b.sq ? 0 : b.hw;
    return segSegDist(
      a.x - a.rx * ah, a.z - a.rz * ah, a.x + a.rx * ah, a.z + a.rz * ah,
      b.x - b.rx * bh, b.z - b.rz * bh, b.x + b.rx * bh, b.z + b.rz * bh) - ar - br;
  }

  // Stationary friendly units that overlap shuffle sideways until they stand clear.
  separate(dt) {
    const U = this.units;
    for (const a of U) {
      if (a.st !== ST.IDLE) continue;
      for (const b of U) {
        if (b === a || b.side !== a.side || (b.st !== ST.IDLE && b.st !== ST.MELEE)) continue;
        if (Math.hypot(a.x - b.x, a.z - b.z) > a.hw + b.hw + 6) continue;
        if (this.shapeDist(a, b) > 1.5) continue;
        let s = (a.x - b.x) * a.rx + (a.z - b.z) * a.rz;
        if (Math.abs(s) < 0.5) s = a.id < b.id ? -1 : 1;
        const k = Math.sign(s) * 1.3 * dt;
        a.x += a.rx * k; a.z += a.rz * k;
      }
    }
  }

  // 0 front, 1 flank, 2 rear: where attacker `a` stands relative to defender `d`
  flankOf(d, a) {
    if (d.sq || d.st === ST.ROUTING) return 0;
    const ang = Math.abs(angDiff(Math.atan2(a.x - d.x, a.z - d.z), d.f));
    return ang < 1.15 ? 0 : ang < 2.2 ? 1 : 2;
  }

  updateContacts() {
    const U = this.units, np = new Map();
    for (const u of U) u.contacts.length = 0;
    for (const a of U) {
      if (a.side !== 0 || a.st === ST.GONE) continue;
      for (const b of U) {
        if (b.side !== 1 || b.st === ST.GONE) continue;
        if (a.st === ST.ROUTING && b.st === ST.ROUTING) continue;
        const cd = Math.hypot(a.x - b.x, a.z - b.z);
        if (cd > a.hw + b.hw + a.dp + b.dp + 4) continue;
        const key = a.id * 1000 + b.id;
        let p = this.pairs.get(key);
        if (this.shapeDist(a, b) > (p ? 3.0 : 1.0)) continue;   // hysteresis: a fight does not flicker on and off
        if (!p) {
          p = { a, b, t0: this.time, ch: [this.chargeOf(a, b), this.chargeOf(b, a)], acc: [0, 0] };
          this.onContact(a, b, p.ch[0]); this.onContact(b, a, p.ch[1]);
          this.events.push(['m', a.id, b.id]);
        }
        np.set(key, p);
        a.contacts.push(b); b.contacts.push(a);
      }
    }
    this.pairs = np;
  }

  chargeOf(a, b) {
    if (a.st === ST.ROUTING || !a.moving) return 0;
    let c = a.def.charge * (a.speed > a.def.walk * 1.2 ? 1 : 0.35);
    if (a.def.cls === 'cav' && b.sq) c *= 0.15;
    return c;
  }
  onContact(att, def, ch) {
    if (ch <= 0 || def.st === ST.ROUTING) return;
    if (att.def.cls === 'cav' && def.sq) return;
    const fl = this.flankOf(def, att);
    def.mor -= ch * 0.28 * (fl === 0 ? 1 : fl === 1 ? 1.7 : 2.4);
  }

  // -------------------------------------------------------------------------
  updateUnit(u, dt) {
    const def = u.def;
    u.moving = false;
    if (u.settle > 0) u.settle -= dt;
    if (u.st === ST.ROUTING) { this.routMove(u, dt); return; }

    let foe = null;
    for (const c of u.contacts) { if (c.st !== ST.GONE && (!foe || (foe.st === ST.ROUTING && c.st !== ST.ROUTING))) foe = c; }
    if (!foe) u.diseng = false;

    if (foe && !u.diseng && foe.st !== ST.ROUTING) {
      // pinned in melee (routing foes are cut down in passing but never pin us)
      u.st = ST.MELEE;
      if (u.ord && (u.ord.k === 'move' || !u.contacts.some(c => c.id === u.ord.target))) u.ord = null;
      if (!u.sq) this.turnToward(u, Math.atan2(foe.x - u.x, foe.z - u.z), def.turn * 0.6 * dt);
      u.fat = Math.min(100, u.fat + 1.1 * dt);
      u.speed = 0; u.tgt = -1;
      return;
    }

    let moved = false;
    if (u.ord) moved = this.followOrder(u, dt);
    u.moving = moved;
    if (moved) {
      u.st = ST.MOVING;
      u.settle = def.cls === 'art' ? 5 : def.cls === 'inf' ? 1.2 : 0;
      u.fat = Math.min(100, u.fat + (u.speed > def.walk * 1.2 ? (def.cls === 'cav' ? 0.75 : 0.95) : 0.04) * dt);
      u.tgt = -1;
    } else {
      u.st = ST.IDLE; u.speed = 0;
      u.fat = Math.max(0, u.fat - 0.9 * dt);
      this.ranged(u, dt);
    }
  }

  turnToward(u, want, maxStep) {
    const d = angDiff(want, u.f);
    if (Math.abs(d) <= maxStep) { u.f = want; return 0; }
    u.f += Math.sign(d) * maxStep;
    return Math.abs(d) - maxStep;
  }

  speedMods(u, dx, dz, d) {
    const def = u.def, T = this.terrain;
    let m = 1 - 0.3 * u.fat / 100;
    if (T.isForest(u.x, u.z)) m *= def.cls === 'inf' ? 0.85 : 0.6;
    if (d > 1) {
      const grade = (T.height(u.x + dx / d * 5, u.z + dz / d * 5) - T.height(u.x, u.z)) / 5;
      m *= clamp(1 - grade * 1.6, 0.6, 1.1);
    }
    if (u.flags & FL.SQUARE) m *= 0.3;
    return m;
  }

  // Change front toward `want`. Past a quarter turn the unit about-faces first: every man turns on the spot and
  // the rear rank becomes the front, so the line never swings through more than a quarter circle.
  face(u, want, maxStep) {
    if (!u.sq && Math.abs(angDiff(want, u.f)) > ABOUT_FACE) {
      u.f += u.f > 0 ? -Math.PI : Math.PI;
      u.settle = Math.max(u.settle, u.def.cls === 'art' ? 3 : 1.2);
    }
    return this.turnToward(u, want, maxStep);
  }

  // returns true while the unit is still moving or wheeling
  moveToward(u, x, z, finalF, dt, run) {
    const def = u.def;
    const dx = x - u.x, dz = z - u.z, d = Math.hypot(dx, dz);
    if (d > 0.4) {
      let sp = (run ? def.run : def.walk) * this.speedMods(u, dx, dz, d);
      if (finalF === null) {
        // closing on a target: bring the front round to the line of advance, slowing while it wheels
        sp *= clamp(1.25 - this.face(u, Math.atan2(dx, dz), def.turn * dt) / 0.9, 0.12, 1);
      } else {
        // marching to a spot: the formation takes up its final facing on the way and the men simply step off
        // toward the destination (by the flank or to the rear if need be) instead of the block wheeling to lead
        sp *= clamp(1.25 - this.face(u, finalF, def.turn * dt) / 0.9, 0.5, 1);
      }
      const step = Math.min(d, sp * dt);
      u.x += dx / d * step; u.z += dz / d * step; u.speed = sp;
      return true;
    }
    if (finalF !== null) { u.speed = 0; return this.face(u, finalF, def.turn * dt) > 0.02; }
    return false;
  }

  followOrder(u, dt) {
    const o = u.ord, def = u.def, run = !!(u.flags & FL.RUN);
    if (o.k === 'move') {
      if (this.moveToward(u, o.x, o.z, o.f, dt, run)) return true;
      u.ord = null; return false;
    }
    const t = this.units[o.target];
    if (!t || t.st === ST.GONE) { u.ord = null; return false; }
    if (o.melee) {
      const d = Math.hypot(t.x - u.x, t.z - u.z);
      return this.moveToward(u, t.x, t.z, null, dt, run || d < 80);
    }
    if (t.st === ST.ROUTING) { u.ord = null; return false; }
    ptSegClosest(u.x, u.z, t.x - t.rx * t.hw, t.z - t.rz * t.hw, t.x + t.rx * t.hw, t.z + t.rz * t.hw, _p);
    const dc = Math.hypot(t.x - u.x, t.z - u.z), dn = Math.hypot(_p.x - u.x, _p.z - u.z);
    if (dn <= def.range * 0.94 && this.los(u, t)) {
      const px = dc <= def.range ? t.x : _p.x, pz = dc <= def.range ? t.z : _p.z;
      if (!u.sq) this.face(u, Math.atan2(px - u.x, pz - u.z), def.turn * dt);
      return false; // stationary: ranged() does the shooting
    }
    return this.moveToward(u, t.x, t.z, null, dt, run);
  }

  los(u, t) {
    const e = u.def.cls === 'art' ? 2.2 : 1.6;
    return !this.terrain.blocked(u.x, u.z, e, t.x, t.z, 1.4);
  }

  // Returns aim point {x,z,d} if `t` can be shot at right now (range + arc), else null
  aim(u, t, out) {
    const def = u.def, arc = def.cls === 'art' ? ART_ARC : ARC;
    const any = u.sq;
    let d = Math.hypot(t.x - u.x, t.z - u.z);
    if (d <= def.range && (any || Math.abs(angDiff(Math.atan2(t.x - u.x, t.z - u.z), u.f)) <= arc)) {
      out.x = t.x; out.z = t.z; out.d = d; return out;
    }
    d = ptSegClosest(u.x, u.z, t.x - t.rx * t.hw, t.z - t.rz * t.hw, t.x + t.rx * t.hw, t.z + t.rz * t.hw, _p);
    if (d <= def.range && (any || Math.abs(angDiff(Math.atan2(_p.x - u.x, _p.z - u.z), u.f)) <= arc)) {
      out.x = _p.x; out.z = _p.z; out.d = d; return out;
    }
    return null;
  }

  ranged(u, dt) {
    const def = u.def;
    if (def.range <= 0 || u.settle > 0) { u.tgt = -1; return; }
    if (u.load > 0) u.load -= dt * (1 - 0.25 * u.fat / 100);
    let tgt = null; const a = { x: 0, z: 0, d: 0 }, best = { x: 0, z: 0, d: 0 };
    if (u.ord && u.ord.k === 'attack' && !u.ord.melee) {
      const t = this.units[u.ord.target];
      if (t && t.st !== ST.GONE && this.aim(u, t, a) && this.los(u, t)) { tgt = t; Object.assign(best, a); }
    }
    if (!tgt && (u.flags & FL.FAW)) {
      let bs = 1e9, nearOut = null, nd = 1e9;
      for (const t of this.units) {
        if (t.side === u.side || t.st === ST.GONE) continue;
        const cd = Math.hypot(t.x - u.x, t.z - u.z);
        if (cd > def.range + t.hw + 5) continue;
        if (this.aim(u, t, a)) {
          const sc = a.d + (t.st === ST.ROUTING ? 300 : 0) + (t.id === u.tgt ? -15 : 0);
          if (sc < bs && this.los(u, t)) { bs = sc; tgt = t; Object.assign(best, a); }
        } else if (t.st !== ST.ROUTING && cd < nd && cd <= def.range) { nd = cd; nearOut = t; }
      }
      // nothing in our arc but an enemy within range: pivot to face it
      if (!tgt && nearOut && !u.ord && !u.sq && this.los(u, nearOut)) {
        this.face(u, Math.atan2(nearOut.x - u.x, nearOut.z - u.z), def.turn * 0.6 * dt);
      }
    }
    u.tgt = tgt ? tgt.id : -1;
    if (tgt && u.load <= 0) this.fire(u, tgt, best);
  }

  targetMult(t) {
    let m = 1;
    const d = t.def;
    if (d.loose) m *= 0.6;
    if (d.cls === 'cav') m *= 1.15;
    if (d.cls === 'art') m *= 0.5;
    if (t.sq) m *= 1.5;
    if (t.st === ST.ROUTING) m *= 0.7;
    if (this.terrain.isForest(t.x, t.z)) m *= 0.6;
    return m;
  }

  fire(u, t, a) {
    const def = u.def, r = this.rng, T = this.terrain;
    u.firedAt = this.time;
    if (def.cls === 'art') {
      const guns = Math.max(1, Math.ceil(u.men / def.crewPerGun));
      for (let g = 0; g < guns; g++) {
        const delay = g * 0.5 + r() * 0.35;
        const lat = (g - (guns - 1) / 2) * def.sx;
        const gx = u.x + u.rx * lat, gz = u.z + u.rz * lat;
        if (a.d < def.canister) {
          const kills = this.binom(18, 0.17 * (1 - 0.5 * a.d / def.canister) * this.targetMult(t));
          this.pending.push({ at: this.time + delay + 0.2, kind: 'can', from: u.id, to: t.id, kills });
          this.events.push(['c', u.id, g, +delay.toFixed(2), Math.round(a.x), Math.round(a.z), 0.2, 1]);
        } else {
          const off = (r() * 2 - 1) * t.hw * 0.7;
          const err = 6 + a.d * 0.05;
          const ix = t.x + t.rx * off + this.gauss() * err, iz = t.z + t.rz * off + this.gauss() * err;
          const flight = Math.hypot(ix - gx, iz - gz) / 190;
          this.pending.push({ at: this.time + delay + flight, kind: 'shot', from: u.id, gx, gz, ix, iz });
          this.events.push(['c', u.id, g, +delay.toFixed(2), Math.round(ix), Math.round(iz), +flight.toFixed(2), 0]);
        }
      }
      u.load = def.reload * (0.9 + r() * 0.25);
      return;
    }
    let shooters = def.loose ? u.men : Math.min(u.men, effFiles(u) * def.shootRanks);
    if (u.sq) shooters = Math.ceil(shooters * 0.3);
    let p = def.acc * (1 - 0.78 * Math.pow(Math.min(1, a.d / def.range), 1.1)) * this.targetMult(t);
    if (u.mor < 25) p *= 0.8;
    if (T.height(u.x, u.z) > T.height(t.x, t.z) + 4) p *= 1.12;
    const kills = this.binom(shooters, p);
    this.events.push(['v', u.id, t.id, shooters]);
    this.pending.push({ at: this.time + 0.3 + a.d / 400, kind: 'vol', from: u.id, to: t.id, kills });
    u.load = def.reload * (0.9 + r() * 0.25);
  }

  resolvePending() {
    if (!this.pending.length) return;
    const keep = [];
    for (const p of this.pending) {
      if (p.at > this.time) { keep.push(p); continue; }
      const from = this.units[p.from];
      if (p.kind === 'shot') {
        let dx = p.ix - p.gx, dz = p.iz - p.gz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        const ax = p.ix - dx * 3, az = p.iz - dz * 3, bx = p.ix + dx * 15, bz = p.iz + dz * 15;
        for (const t of this.units) {
          if (t.side === from.side || t.st === ST.GONE) continue;
          const th = t.sq ? 0 : t.hw, tr = t.sq ? t.hw : t.dp / 2;
          const d = segSegDist(ax, az, bx, bz, t.x - t.rx * th, t.z - t.rz * th, t.x + t.rx * th, t.z + t.rz * th) - tr;
          if (d > 1.2) continue;
          const enf = t.sq ? 0.6 : Math.abs(dx * t.rx + dz * t.rz);
          let k = 1 + Math.floor(this.rng() * (1.3 + enf * 4.5));
          k = Math.round(k * (from.def.shotKill || 1));
          if (t.def.cls === 'art') k = Math.min(k, 2);
          this.casualties(t, k, from, 90);
          break;
        }
      } else {
        const t = this.units[p.to];
        if (t && t.st !== ST.GONE && p.kills > 0) this.casualties(t, p.kills, from, p.kind === 'can' ? 80 : 60);
      }
    }
    this.pending = keep;
  }

  casualties(u, n, from, shock) {
    n = Math.min(n, u.men);
    if (n <= 0) return;
    const before = u.men;
    u.men -= n; u.recent += n;
    u.mor -= (n / before) * shock;
    this.stats[u.side].lost += n;
    if (from) { from.kills += n; this.stats[from.side].kills += n; }
    if (u.men <= 0) {
      u.st = ST.GONE; u.ord = null; u.tgt = -1;
      this.events.push(['x', u.id, 0]);
      if (u.def.general) this.generalDown(u.side);
    }
  }

  generalDown(side) {
    this.events.push(['g', side]);
    for (const u of this.units) if (u.side === side && u.st !== ST.GONE) u.mor -= 14;
  }

  resolveMelee(dt) {
    for (const p of this.pairs.values()) {
      for (let i = 0; i < 2; i++) {
        const X = i ? p.b : p.a, Y = i ? p.a : p.b;
        if (X.st === ST.GONE || Y.st === ST.GONE) continue;
        if (X.st === ST.ROUTING || X.diseng) continue;
        const xd = X.def, yd = Y.def;
        let eng = Math.min(X.men, Y.men * 1.5, xd.cls === 'cav' ? 40 : 45) / Math.max(1, X.contacts.length);
        let atk = xd.atk + p.ch[i] * Math.max(0, 1 - (this.time - p.t0) / 6);
        let mult = 1;
        if (xd.cls === 'cav' && yd.cls === 'inf') mult *= Y.sq ? 0.22 : 1.4;
        if (xd.cls === 'inf' && yd.cls === 'cav' && X.sq) mult *= 2.3;
        if (yd.cls === 'art') mult *= 2;
        if (Y.st === ST.ROUTING) mult *= 2.5;
        else { const fl = this.flankOf(Y, X); if (fl === 1) mult *= 1.4; else if (fl === 2) mult *= 1.8; }
        if (Y.diseng) mult *= 1.3;
        mult *= 1 - 0.3 * X.fat / 100;
        p.acc[i] += 0.03 * eng * atk * mult / yd.def * dt;
        if (p.acc[i] >= 1) {
          const k = Math.floor(p.acc[i]); p.acc[i] -= k;
          this.casualties(Y, k, X, 32);
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  startRout(u, shattered) {
    u.st = ST.ROUTING; u.ord = null; u.tgt = -1; u.diseng = false;
    u.flags &= ~FL.SQUARE;
    if (shattered) u.flags |= FL.SHATTERED;
    u.routs++;
    this.events.push(['r', u.id]);
    for (const o of this.units) {
      if (o !== u && o.side === u.side && o.st !== ST.GONE && o.st !== ST.ROUTING && Math.hypot(o.x - u.x, o.z - u.z) < 110) o.mor -= 4;
    }
    if (u.def.general) this.generalDown(u.side);
  }

  routMove(u, dt) {
    const def = u.def;
    let vx = 0, vz = u.side === 0 ? -1 : 1;
    let near = null, nd = 160;
    for (const e of this.units) {
      if (e.side === u.side || e.st === ST.GONE || e.st === ST.ROUTING) continue;
      const d = Math.hypot(e.x - u.x, e.z - u.z);
      if (d < nd) { nd = d; near = e; }
    }
    if (near && nd > 0.1) { vx += (u.x - near.x) / nd * 1.3; vz += (u.z - near.z) / nd * 1.3; }
    const l = Math.hypot(vx, vz) || 1;
    this.turnToward(u, Math.atan2(vx, vz), 2.5 * dt);
    const sp = def.run * 1.05 * (1 - 0.25 * u.fat / 100);
    u.x += vx / l * sp * dt; u.z += vz / l * sp * dt;
    u.speed = sp; u.moving = true; u.tgt = -1;
    if (Math.abs(u.x) > MAP.half + 8 || Math.abs(u.z) > MAP.half + 8) {
      u.st = ST.GONE;
      this.events.push(['x', u.id, 1]);
    }
  }

  updateMorale(dtm) {
    const U = this.units;
    const gens = [null, null], frac = [0, 0], tot = [0, 0];
    for (const u of U) {
      tot[u.side]++;
      if (u.st === ST.GONE || u.st === ST.ROUTING) frac[u.side]++;
      if (u.def.general) gens[u.side] = u;
    }
    const k = 1 - Math.exp(-dtm / 4);
    const decay = Math.pow(0.5, dtm / 12);
    for (const u of U) {
      if (u.st === ST.GONE) continue;
      const def = u.def;
      let m = def.morale;
      m -= (1 - u.men / u.maxMen) * 80;
      m -= (u.recent / u.maxMen) * 160;
      u.recent *= decay;
      m -= u.fat * 0.1;
      if (u.sq) m += 6;
      for (const c of u.contacts) {
        if (c.st === ST.ROUTING || c.st === ST.GONE) continue;
        const fl = this.flankOf(u, c);
        if (fl === 1) m -= 12; else if (fl === 2) m -= 22;
        if (c.def.cls === 'cav' && def.cls === 'inf' && !u.sq) m -= 6;
      }
      let fr = 0, en = 0, routers = 0, enemyNear = 1e9;
      for (const o of U) {
        if (o.st === ST.GONE) continue;
        const d = Math.hypot(o.x - u.x, o.z - u.z);
        if (o.side === u.side) {
          if (o.st === ST.ROUTING) { if (o !== u && d < 110) routers++; }
          else if (d < 160) fr += o.men * (o.def.cls === 'cav' ? 2 : 1);
        } else if (o.st !== ST.ROUTING) {
          if (d < 160) en += o.men * (o.def.cls === 'cav' ? 2 : 1);
          if (d < enemyNear) enemyNear = d;
        }
      }
      m -= Math.min(3, routers) * 5;
      if (u.st === ST.ROUTING) fr += u.men;
      if (en > fr * 2) m -= 10; else if (fr > en * 2 && en > 0) m += 5;
      const g = gens[u.side];
      if (g && g !== u) {
        if (g.st === ST.GONE || g.st === ST.ROUTING) m -= 8;
        else if (Math.hypot(g.x - u.x, g.z - u.z) < 170) m += 10;
      }
      m -= 22 * frac[u.side] / Math.max(1, tot[u.side]);
      m += 14 * frac[1 - u.side] / Math.max(1, tot[1 - u.side]);

      u.mor += (m - u.mor) * k;
      u.mor = clamp(u.mor, -40, 100);

      if (u.st !== ST.ROUTING) {
        if (u.men <= Math.max(3, u.maxMen * 0.15)) this.startRout(u, true);
        else if (u.mor <= 0) this.startRout(u, false);
      } else if (!(u.flags & FL.SHATTERED) && u.mor > 26 && enemyNear > 140 && u.routs < 3 && u.contacts.length === 0) {
        u.st = ST.IDLE; u.settle = 6; u.recent = 0;
        u.f = u.side === 0 ? 0 : Math.PI;
        this.events.push(['y', u.id]);
      }
    }
  }

  checkVictory(dt) {
    const active = [0, 0], men = [0, 0];
    for (const u of this.units) if (u.st !== ST.GONE && u.st !== ST.ROUTING) { active[u.side]++; men[u.side] += u.men; }
    // an army reduced to a remnant quits the field
    for (let s = 0; s < 2; s++) if (active[s] && men[s] < this.stats[s].start * 0.08 && men[1 - s] > men[s] * 3) {
      for (const u of this.units) if (u.side === s && u.st !== ST.GONE && u.st !== ST.ROUTING) this.startRout(u, true);
      active[s] = 0;
    }
    if (active[0] === 0 || active[1] === 0) {
      this.endTimer += dt;
      if (this.endTimer >= 3) {
        this.phase = 'ended';
        this.winner = active[0] === active[1] ? 2 : active[0] > 0 ? 0 : 1;
        this.events.push(['e', this.winner]);
      }
    } else this.endTimer = 0;
  }

  concede(side) {
    if (this.phase === 'ended') return;
    this.phase = 'ended'; this.winner = 1 - side;
    this.events.push(['e', this.winner]);
  }

  // -------------------------------------------------------------------------
  // Network snapshot (compact arrays)
  // -------------------------------------------------------------------------
  snapshot() {
    const us = [];
    for (const u of this.units) {
      const o = u.ord;
      us.push([
        Math.round(u.x * 10) / 10, Math.round(u.z * 10) / 10, Math.round(u.f * 100) / 100,
        u.men, Math.round(u.mor), u.st, u.files, u.flags, Math.round(u.fat), u.tgt, u.kills,
        u.def.reload ? Math.round(clamp(1 - u.load / u.def.reload, 0, 1) * 9) : 9,
        o ? (o.k === 'move' ? 1 : 2) : 0,
        o ? (o.k === 'move' ? Math.round(o.x) : o.target) : 0,
        o && o.k === 'move' ? Math.round(o.z) : 0,
        o && o.k === 'move' ? Math.round(o.f * 100) / 100 : 0,
      ]);
    }
    return { t: Math.round(this.time * 100) / 100, ph: this.phase, rd: this.ready, w: this.winner, st: this.stats, u: us };
  }
}

// ---------------------------------------------------------------------------
// Guest-side mirror of the simulation state, fed by snapshots.
// ---------------------------------------------------------------------------
export class Replica {
  constructor(config, terrain) {
    this.cfg = config; this.terrain = terrain;
    this.units = buildArmies(config);
    this.phase = 'deploy'; this.time = 0; this.ready = [false, false]; this.winner = -1;
    this.stats = [{ lost: 0, kills: 0, start: 0 }, { lost: 0, kills: 0, start: 0 }];
    for (const u of this.units) { this.stats[u.side].start += u.men; u.nx = u.x; u.nz = u.z; u.nf = u.f; unitGeom(u, u); }
    this.first = true;
  }
  apply(s) {
    this.time = s.t; this.phase = s.ph; this.ready = s.rd; this.winner = s.w;
    if (s.st) this.stats = s.st;
    const snap = this.first || s.ph === 'deploy';
    for (let i = 0; i < this.units.length && i < s.u.length; i++) {
      const u = this.units[i], a = s.u[i];
      u.nx = a[0]; u.nz = a[1]; u.nf = a[2];
      if (snap || Math.hypot(u.nx - u.x, u.nz - u.z) > 60) { u.x = u.nx; u.z = u.nz; u.f = u.nf; }
      u.men = a[3]; u.mor = a[4]; u.st = a[5]; u.files = a[6]; u.flags = a[7]; u.fat = a[8]; u.tgt = a[9]; u.kills = a[10];
      u.load = u.def.reload ? (1 - a[11] / 9) * u.def.reload : 0;
      u.ord = a[12] === 1 ? { k: 'move', x: a[13], z: a[14], f: a[15] } : a[12] === 2 ? { k: 'attack', target: a[13] } : null;
      unitGeom(u, u);
    }
    this.first = false;
  }
  // smooth displayed positions toward the latest snapshot
  update(dt) {
    const k = 1 - Math.exp(-dt * 10);
    for (const u of this.units) {
      u.x += (u.nx - u.x) * k; u.z += (u.nz - u.z) * k;
      if (Math.abs(angDiff(u.nf, u.f)) > Math.PI / 2) u.f += Math.PI;   // an about-face is a jump, not a spin
      u.f += angDiff(u.nf, u.f) * k;
      const s = Math.sin(u.f), c = Math.cos(u.f);
      u.fx = s; u.fz = c; u.rx = -c; u.rz = s;
    }
  }
}
