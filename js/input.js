// Camera controls, unit selection and order input (Total War style).
import { MAP, angDiff, clamp } from './data.js';
import { ST, FL, defaultWidth, clampFiles, unitGeom } from './formation.js';

const _g = { x: 0, y: 0, z: 0 }, _g2 = { x: 0, y: 0, z: 0 }, _s = { x: 0, y: 0, vis: false };

export class Input {
  constructor(game) {
    this.game = game;
    this.keys = new Set();
    this.lmb = null; this.rmb = null; this.mmb = null;
    this.lastRmbUp = { t: 0, x: 0, y: 0 };
    this.mouse = { x: 0, y: 0 };
    this.groups = {};
    this.box = document.getElementById('selbox');
    const cv = game.view.canvas;
    this._on = [];
    const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); this._on.push([t, ev, fn, opt]); };
    on(cv, 'mousedown', e => this.down(e));
    on(window, 'mousemove', e => this.move(e));
    on(window, 'mouseup', e => this.up(e));
    on(cv, 'dblclick', e => this.dbl(e));
    on(cv, 'contextmenu', e => e.preventDefault());
    on(cv, 'wheel', e => { e.preventDefault(); const c = game.view.cam; c.dist = clamp(c.dist * Math.exp(e.deltaY * 0.0011), 14, 1100); }, { passive: false });
    on(window, 'keydown', e => this.keydown(e));
    on(window, 'keyup', e => this.keys.delete(e.code));
    on(window, 'blur', () => { this.keys.clear(); this.lmb = this.rmb = this.mmb = null; this.box.style.display = 'none'; game.view.preview = []; });
  }
  dispose() { for (const [t, ev, fn, opt] of this._on) t.removeEventListener(ev, fn, opt); }

  pos(e) { const r = this.game.view.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  selectable(u) {
    const g = this.game;
    return u.st !== ST.GONE && !(g.world.phase === 'deploy' && u.side !== g.mySide);
  }

  unitAt(sx, sy) {
    const g = this.game, view = g.view, T = view.terrain;
    let best = null, bd = 1e9;
    if (view.groundAt(sx, sy, _g)) {
      for (const u of g.world.units) {
        if (!this.selectable(u)) continue;
        const dx = _g.x - u.x, dz = _g.z - u.z;
        const fx = Math.sin(u.f), fz = Math.cos(u.f);
        const a = dx * -fz + dz * fx, b = dx * fx + dz * fz;
        const pad = u.st === ST.ROUTING ? 8 : 2.5;
        if (Math.abs(a) < u.hw + pad && Math.abs(b) < u.dp / 2 + pad) { const d = dx * dx + dz * dz; if (d < bd) { bd = d; best = u; } }
      }
    }
    if (best) return best;
    for (const v of view.views) {           // banners
      const u = v.u;
      if (!this.selectable(u) || !v.banner.visible) continue;
      const p = v.banner.position, sc = v.banner.scale.y;
      view.toScreen(p.x, p.y + sc * 0.5, p.z, _s);
      if (!_s.vis) continue;
      view.toScreen(p.x, p.y, p.z, _g2);
      const hh = Math.abs(_g2.y - _s.y) + 4;
      if (Math.abs(sx - _s.x) < hh * 1.4 && Math.abs(sy - _s.y) < hh) { const d = (sx - _s.x) ** 2 + (sy - _s.y) ** 2; if (d < bd) { bd = d; best = u; } }
    }
    return best;
  }

  selectedUnits() {
    const g = this.game, out = [];
    for (const id of g.sel) { const u = g.world.units[id]; if (u && u.st !== ST.GONE && u.side === g.mySide) out.push(u); }
    return out;
  }

  // -------------------------------------------------------------- mouse
  down(e) {
    const p = this.pos(e);
    this.game.sfx.unlock();
    if (e.button === 0) this.lmb = { x: p.x, y: p.y, drag: false };
    else if (e.button === 2) {
      const has = this.game.view.groundAt(p.x, p.y, _g);
      this.rmb = { x: p.x, y: p.y, drag: false, gx: _g.x, gz: _g.z, ground: has, alt: e.altKey };
    } else if (e.button === 1) { e.preventDefault(); this.mmb = { x: p.x, y: p.y }; }
  }

  move(e) {
    const p = this.pos(e), g = this.game, view = g.view;
    this.mouse = p;
    if (this.mmb) {
      view.cam.yaw -= (p.x - this.mmb.x) * 0.005;
      view.cam.pitch += (p.y - this.mmb.y) * 0.004;
      this.mmb = p; return;
    }
    if (this.lmb || this.rmb) g.ui.setHover(null);
    if (this.lmb) {
      if (!this.lmb.drag && Math.hypot(p.x - this.lmb.x, p.y - this.lmb.y) > 6) this.lmb.drag = true;
      if (this.lmb.drag) {
        const b = this.box.style;
        b.display = 'block';
        b.left = Math.min(p.x, this.lmb.x) + 'px'; b.top = Math.min(p.y, this.lmb.y) + 'px';
        b.width = Math.abs(p.x - this.lmb.x) + 'px'; b.height = Math.abs(p.y - this.lmb.y) + 'px';
      }
      return;
    }
    if (this.rmb) {
      if (!this.rmb.drag && Math.hypot(p.x - this.rmb.x, p.y - this.rmb.y) > 12) this.rmb.drag = true;
      if (this.rmb.drag && this.rmb.ground && view.groundAt(p.x, p.y, _g)) {
        const us = this.selectedUnits().filter(u => u.st !== ST.ROUTING);
        const dest = this.lineFormation(us, this.rmb.gx, this.rmb.gz, _g.x, _g.z);
        view.preview = dest.map((d, i) => this.ghost(us[i], d));
        this.rmb.dest = dest; this.rmb.us = us;
      }
      return;
    }
    if (e.target === view.canvas) {
      const u = this.unitAt(p.x, p.y);
      view.hoverId = u ? u.id : -1;
      g.ui.setHover(u, e.clientX, e.clientY);
    } else { view.hoverId = -1; g.ui.setHover(null); }
  }

  ghost(u, d) {
    const t = { def: u.def, men: u.men, files: d[3] || u.files, flags: u.flags & ~FL.SQUARE };
    unitGeom(t, t);
    return { x: d[0], z: d[1], f: d[2], hw: t.hw, dp: t.dp };
  }

  up(e) {
    const p = this.pos(e), g = this.game, view = g.view;
    if (e.button === 1) { this.mmb = null; return; }
    if (e.button === 0 && this.lmb) {
      const l = this.lmb; this.lmb = null; this.box.style.display = 'none';
      if (l.drag) {
        const x0 = Math.min(l.x, p.x), x1 = Math.max(l.x, p.x), y0 = Math.min(l.y, p.y), y1 = Math.max(l.y, p.y);
        if (!e.shiftKey) g.sel.clear();
        for (const u of g.world.units) {
          if (u.side !== g.mySide || u.st === ST.GONE) continue;
          view.toScreen(u.x, view.terrain.height(u.x, u.z) + 1, u.z, _s);
          if (_s.vis && _s.x >= x0 && _s.x <= x1 && _s.y >= y0 && _s.y <= y1) g.sel.add(u.id);
        }
      } else if (e.target === view.canvas) {
        const u = this.unitAt(p.x, p.y);
        if (u && u.side === g.mySide) {
          if (e.shiftKey || e.ctrlKey) { if (g.sel.has(u.id)) g.sel.delete(u.id); else g.sel.add(u.id); }
          else { g.sel.clear(); g.sel.add(u.id); }
        } else if (!e.shiftKey) g.sel.clear();
      }
      g.selectionChanged();
      return;
    }
    if (e.button === 2 && this.rmb) {
      const r = this.rmb; this.rmb = null; view.preview = [];
      const us = this.selectedUnits().filter(u => u.st !== ST.ROUTING);
      if (!us.length) return;
      const now = performance.now();
      const dbl = now - this.lastRmbUp.t < 380 && Math.hypot(p.x - this.lastRmbUp.x, p.y - this.lastRmbUp.y) < 14;
      this.lastRmbUp = { t: now, x: p.x, y: p.y };
      const run = dbl || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      if (r.drag && r.dest && r.us && r.us.length) {
        g.sendOrder({ k: 'move', ids: r.us.map(u => u.id), dest: r.dest, run });
        g.ui.ping(r.dest);
        return;
      }
      const t = this.unitAt(p.x, p.y);
      if (t && t.side !== g.mySide && g.world.phase === 'battle') {
        g.sendOrder({ k: 'attack', ids: us.map(u => u.id), target: t.id, melee: e.altKey || r.alt, run });
        g.ui.flash(t.id);
        return;
      }
      if (r.ground) {
        const dest = this.groupMove(us, r.gx, r.gz);
        g.sendOrder({ k: 'move', ids: us.map(u => u.id), dest, run });
        g.ui.ping(dest);
      }
    }
  }

  dbl(e) {
    const p = this.pos(e), g = this.game;
    const u = this.unitAt(p.x, p.y);
    if (u && u.side === g.mySide) {
      g.sel.clear();
      for (const o of g.world.units) if (o.side === g.mySide && o.st !== ST.GONE && o.def.cls === u.def.cls && o.def.base === u.def.base) g.sel.add(o.id);
      g.selectionChanged();
    }
  }

  // Units spread along the dragged line A->B (A is the left flank), facing perpendicular to it.
  lineFormation(us, ax, az, bx, bz) {
    const n = us.length; if (!n) return [];
    let L = Math.hypot(bx - ax, bz - az);
    let rx = (bx - ax) / (L || 1), rz = (bz - az) / (L || 1);
    const f = Math.atan2(rz, -rx);
    const gap = 5;
    const order = us.map((u, i) => ({ u, i, k: (u.x - ax) * rx + (u.z - az) * rz })).sort((p, q) => p.k - q.k);
    const base = order.map(o => defaultWidth(o.u.def));
    const sumW = base.reduce((s, w) => s + w, 0);
    const scale = (L - gap * (n - 1)) / sumW;
    const dest = new Array(n);
    let widths = order.map((o, j) => {
      const d = o.u.def;
      if (d.cls === 'art') return base[j];
      return clampFiles(d, base[j] * scale / d.sx) * d.sx;
    });
    const total = widths.reduce((s, w) => s + w, 0) + gap * (n - 1);
    // centre the group on the dragged segment if clamping changed its length
    let cur = (L - total) / 2;
    order.forEach((o, j) => {
      const c = cur + widths[j] / 2; cur += widths[j] + gap;
      dest[o.i] = [ax + rx * c, az + rz * c, f, o.u.def.cls === 'art' ? 0 : Math.round(widths[j] / o.u.def.sx)];
    });
    return dest;
  }

  // Move a group keeping its relative arrangement; on long moves it ends up facing the direction of travel.
  // Sent back the way it came, the group about-faces where it stands rather than wheeling right round, so the
  // units keep their ground relative to each other and only what is left of the turn is wheeled.
  groupMove(us, gx, gz) {
    let cx = 0, cz = 0, sx = 0, sz = 0;
    for (const u of us) { cx += u.x; cz += u.z; sx += Math.sin(u.f); sz += Math.cos(u.f); }
    cx /= us.length; cz /= us.length;
    const avgF = Math.atan2(sx, sz);
    const dist = Math.hypot(gx - cx, gz - cz);
    const deploy = this.game.world.phase === 'deploy';
    const delta = dist > 45 && !deploy ? angDiff(Math.atan2(gx - cx, gz - cz), avgF) : 0;
    const wheel = Math.abs(delta) > 2.1 ? delta - Math.sign(delta) * Math.PI : delta;
    const c = Math.cos(wheel), s = Math.sin(wheel);
    return us.map(u => {
      const ox = u.x - cx, oz = u.z - cz;
      // rotate offset by delta in the (sin, cos) heading convention
      const nx = ox * c + oz * s, nz = -ox * s + oz * c;
      return [gx + nx, gz + nz, u.f + delta, 0];
    });
  }

  // -------------------------------------------------------------- keyboard
  keydown(e) {
    const g = this.game;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (!e.ctrlKey && !e.metaKey) this.keys.add(e.code);
    const us = this.selectedUnits(), ids = us.map(u => u.id);
    const toggle = (prop, bit) => { if (!ids.length) return; const on = us.some(u => !(u.flags & bit)); g.sendOrder({ k: 'set', ids, prop, v: on }); };
    if (e.ctrlKey && e.code === 'KeyA') { e.preventDefault(); g.sel.clear(); for (const u of g.world.units) if (u.side === g.mySide && u.st !== ST.GONE) g.sel.add(u.id); g.selectionChanged(); return; }
    const dm = /^Digit([1-9])$/.exec(e.code);
    if (dm) {
      e.preventDefault();
      if (e.ctrlKey) this.groups[dm[1]] = [...g.sel];
      else if (this.groups[dm[1]]) { g.sel.clear(); for (const id of this.groups[dm[1]]) { const u = g.world.units[id]; if (u && u.st !== ST.GONE) g.sel.add(id); } g.selectionChanged(); }
      return;
    }
    switch (e.code) {
      case 'KeyR': toggle('run', FL.RUN); break;
      case 'KeyF': toggle('faw', FL.FAW); break;
      case 'KeyM': toggle('melee', FL.MELEE_MODE); break;
      case 'KeyG': toggle('square', FL.SQUARE); break;
      case 'KeyH': case 'Backspace': if (ids.length) g.sendOrder({ k: 'halt', ids }); break;
      case 'Escape': g.sel.clear(); g.selectionChanged(); break;
      case 'KeyP': g.togglePause(); break;
      case 'Space': e.preventDefault(); g.focusArmy(); break;
    }
  }

  update(dt) {
    const c = this.game.view.cam, k = this.keys;
    const sp = (40 + c.dist * 0.9) * dt * (k.has('ShiftLeft') ? 2 : 1);
    let f = 0, r = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) r += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) r -= 1;
    if (f || r) {
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
      c.tx += (fx * f + -fz * r) * sp; c.tz += (fz * f + fx * r) * sp;
    }
    if (k.has('KeyQ')) c.yaw += 1.3 * dt;
    if (k.has('KeyE')) c.yaw -= 1.3 * dt;
    if (k.has('KeyZ')) c.pitch -= 0.8 * dt;
    if (k.has('KeyX')) c.pitch += 0.8 * dt;
  }
}
