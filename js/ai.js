// Skirmish AI: issues the same orders a player would, through sim.order().
import { ST, FL } from './formation.js';

export class AI {
  constructor(sim, side) { this.sim = sim; this.side = side; this.acc = 0; this.engaged = -1; this.mem = new Map(); }

  update(dt) {
    const sim = this.sim;
    if (sim.phase === 'deploy') { if (!sim.ready[this.side]) sim.order(this.side, { k: 'ready', v: true }); return; }
    if (sim.phase !== 'battle') return;
    this.acc += dt;
    if (this.acc < 1.5) return;
    this.acc = 0;
    this.think();
  }

  m(u) { let m = this.mem.get(u.id); if (!m) { m = { last: -99, tgt: -1 }; this.mem.set(u.id, m); } return m; }

  think() {
    const sim = this.sim, side = this.side, now = sim.time;
    const mine = sim.units.filter(u => u.side === side && u.st !== ST.GONE && u.st !== ST.ROUTING);
    const foes = sim.units.filter(u => u.side !== side && u.st !== ST.GONE);
    const act = foes.filter(u => u.st !== ST.ROUTING);
    if (!mine.length || !foes.length) return;
    const tg = act.length ? act : foes;
    let ex = 0, ez = 0, ew = 0, mx = 0, mz = 0, mw = 0;
    for (const e of tg) { ex += e.x * e.men; ez += e.z * e.men; ew += e.men; }
    for (const u of mine) { mx += u.x * u.men; mz += u.z * u.men; mw += u.men; }
    ex /= ew; ez /= ew; mx /= mw; mz /= mw;
    const D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    let minD = 1e9;
    for (const u of mine) { if (u.def.general) continue; for (const e of tg) { const d = D(u, e); if (d < minD) minD = d; } }
    const dl = Math.hypot(ex - mx, ez - mz) || 1, dx = (ex - mx) / dl, dz = (ez - mz) / dl;
    const head = Math.atan2(dx, dz);

    // opening bombardment: hold a little while if our guns already reach
    const gunsReach = mine.some(u => u.def.cls === 'art' && u.tgt >= 0);
    const hold = now < 35 && gunsReach && minD > 300;

    if (minD > 250) {
      if (hold) return;
      const step = Math.min(140, minD - 190);
      for (const u of mine) {
        const m = this.m(u);
        if (u.st === ST.MELEE) continue;
        if (u.def.general) { this.general(u, mx, mz, dx, dz); continue; }
        if (u.def.cls === 'art') {
          if (u.tgt >= 0 || now - u.firedAt < 14) continue;
          let nd = 1e9, ne = null; for (const e of tg) { const d = D(u, e); if (d < nd) { nd = d; ne = e; } }
          if (ne && nd < u.def.range * 0.85 && sim.los(u, ne)) { if (u.ord) sim.order(side, { k: 'halt', ids: [u.id] }); continue; }
        }
        if (now - m.last < 5.5 && u.ord) continue;
        m.last = now;
        const lead = u.def.loose ? 25 : 0;
        sim.order(side, { k: 'move', ids: [u.id], dest: [[u.x + dx * (step + lead), u.z + dz * (step + lead), head]], run: false });
      }
      return;
    }
    if (this.engaged < 0) this.engaged = now;

    const assigned = new Map();
    for (const u of mine) if (u.def.cls === 'inf' && u.ord && u.ord.k === 'attack') assigned.set(u.ord.target, (assigned.get(u.ord.target) || 0) + 1);
    for (const u of mine) {
      const def = u.def, m = this.m(u);
      if (def.general) { this.general(u, mx, mz, dx, dz); continue; }
      let near = null, nd = 1e9, nearCav = 1e9, nearInf = 1e9;
      for (const e of tg) {
        const d = D(u, e);
        if (d < nd) { nd = d; near = e; }
        if (e.st !== ST.ROUTING) { if (e.def.cls === 'cav') nearCav = Math.min(nearCav, d); else if (e.def.cls === 'inf') nearInf = Math.min(nearInf, d); }
      }
      if (!near) continue;

      if (def.cls === 'art') {
        if (u.tgt < 0 && now - u.firedAt > 20 && nd > def.range * 0.85 && now - m.last > 8) {
          m.last = now;
          const k = (nd - def.range * 0.75) / nd;
          sim.order(side, { k: 'move', ids: [u.id], dest: [[u.x + (near.x - u.x) * k, u.z + (near.z - u.z) * k, Math.atan2(near.x - u.x, near.z - u.z)]] });
        }
        continue;
      }

      if (def.cls === 'cav') {
        if (u.st === ST.MELEE) {
          const sq = u.contacts.find(c => c.sq);
          if (sq) { m.last = now; sim.order(side, { k: 'move', ids: [u.id], dest: [[u.x - dx * 120, u.z - dz * 120, head]], run: true }); }
          continue;
        }
        if (now - this.engaged < 12 && nearCav > 160) continue;   // let the infantry open the fight
        let best = null, bs = 1e9;
        for (const e of tg) {
          let f = 1;
          const ed = e.def;
          if (e.sq) f = 12;
          else if (e.st === ST.ROUTING) f = 0.7;
          else if (ed.cls === 'art') f = 0.45;
          else if (ed.loose) f = 0.6;
          else if (ed.cls === 'cav') f = ed.general ? 0.7 : (ed.atk > def.atk ? 1.5 : 0.9);
          else if (e.st === ST.MELEE) f = 0.55;
          else if (e.men < e.maxMen * 0.6 || e.mor < 35) f = 0.8;
          else f = 2.2;
          const s = D(u, e) * f;
          if (s < bs) { bs = s; best = e; }
        }
        if (best && bs < 420 && (m.tgt !== best.id || !u.ord) ) {
          m.tgt = best.id; m.last = now;
          sim.order(side, { k: 'attack', ids: [u.id], target: best.id, melee: true });
        }
        continue;
      }

      // --- infantry ---
      if (u.st === ST.MELEE) continue;
      if (def.canSquare) {
        if (!(u.flags & FL.SQUARE) && nearCav < 80 && nearInf > 75) { sim.order(side, { k: 'set', ids: [u.id], prop: 'square', v: true }); continue; }
        if ((u.flags & FL.SQUARE)) { if (nearCav > 150) sim.order(side, { k: 'set', ids: [u.id], prop: 'square', v: false }); else continue; }
      }
      if (def.loose && nd < 42 && near.st !== ST.ROUTING && now - m.last > 6) {
        // skirmishers give ground
        m.last = now; m.tgt = -1;
        const l = nd || 1;
        sim.order(side, { k: 'move', ids: [u.id], dest: [[u.x - (near.x - u.x) / l * 70, u.z - (near.z - u.z) / l * 70, Math.atan2(near.x - u.x, near.z - u.z)]], run: true });
        continue;
      }
      if (def.loose && u.ord && u.ord.k === 'move' && now - m.last < 6) continue;
      if (!act.length) continue;
      // spread fire along the enemy line instead of everyone piling on one target
      const cur = u.ord && u.ord.k === 'attack' ? u.ord : null;
      const curT = cur ? sim.units[cur.target] : null;
      const curOk = curT && curT.st !== ST.GONE && curT.st !== ST.ROUTING;
      let best = null, bs = 1e9, cs = 1e9;
      for (const e of act) {
        let n = assigned.get(e.id) || 0;
        if (curOk && e === curT) n--;
        const s = D(u, e) + n * 45 + (e.def.cls === 'cav' ? 25 : 0);
        if (s < bs) { bs = s; best = e; }
        if (e === curT) cs = s;
      }
      if (!best) continue;
      const tgt = curOk && cs < bs + 30 ? curT : best;
      const td = D(u, tgt);
      const weak = tgt.def.cls === 'art' || tgt.mor < 22 || tgt.men < u.men * 0.4 || (def.atk >= 9 && tgt.def.cls === 'inf' && tgt.def.atk < def.atk && u.mor > 50);
      const charge = !def.loose && weak && td < 70 && tgt.def.cls !== 'cav' && !tgt.sq;
      if (!cur || cur.target !== tgt.id || (charge && !cur.melee)) {
        if (cur) assigned.set(cur.target, (assigned.get(cur.target) || 1) - 1);
        assigned.set(tgt.id, (assigned.get(tgt.id) || 0) + 1);
        m.last = now; m.tgt = tgt.id;
        sim.order(side, { k: 'attack', ids: [u.id], target: tgt.id, melee: charge });
      }
    }
  }

  general(u, mx, mz, dx, dz) {
    const m = this.m(u), now = this.sim.time;
    if (now - m.last < 6) return;
    const tx = mx - dx * 95, tz = mz - dz * 95;
    if (Math.hypot(tx - u.x, tz - u.z) > 45) {
      m.last = now;
      this.sim.order(this.side, { k: 'move', ids: [u.id], dest: [[tx, tz, Math.atan2(dx, dz)]], run: Math.hypot(tx - u.x, tz - u.z) > 150 });
    }
  }
}
