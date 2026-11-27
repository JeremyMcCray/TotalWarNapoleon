// HUD: top bar, unit cards, command buttons, minimap, tooltips, message feed, end screen.
import { MAP, FACTIONS, moraleLabel, fatigueLabel, clamp } from './data.js';
import { ST, FL } from './formation.js';
import { drawFlag, drawUnitIcon } from './icons.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const fmtTime = (t) => { const m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ':' + (s < 10 ? '0' : '') + s; };
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class UI {
  constructor(game) {
    this.g = game;
    const W = game.world, me = game.mySide;
    this.fac = [FACTIONS[W.cfg.factions[0]], FACTIONS[W.cfg.factions[1]]];
    $('hud').classList.remove('hidden');
    $('endscreen').classList.add('hidden');
    // top bar: my army on the left
    this.order = [me, 1 - me];
    this.order.forEach((s, i) => {
      const box = $('army' + i);
      box.innerHTML = '';
      const cv = el('canvas'); cv.width = 42; cv.height = 28; drawFlag(cv.getContext('2d'), W.cfg.factions[s], 0, 0, 42, 28);
      const txt = el('div', 'armytxt', `<div class="armyname">${esc(this.fac[s].name)}${s === me ? ' <span class="you">(you)</span>' : ''}</div><div class="bar"><i></i></div><div class="armymen"></div>`);
      if (i === 0) { box.append(cv, txt); } else { box.append(txt, cv); }
      box._bar = txt.querySelector('i'); box._men = txt.querySelector('.armymen');
      box._bar.style.background = this.fac[s].color;
    });
    // cards
    const cards = $('cards'); cards.innerHTML = '';
    this.cards = [];
    for (const u of W.units) {
      if (u.side !== me) continue;
      const c = el('div', 'card');
      const cv = el('canvas'); cv.width = 46; cv.height = 34;
      const x = cv.getContext('2d');
      drawFlag(x, u.faction, 0, 0, 46, 34); drawUnitIcon(x, u.def.icon, 11, 8, 24, 18);
      const men = el('div', 'men', u.men), bar = el('div', 'cbar', '<i></i>'), mor = el('div', 'mor'), stt = el('div', 'stt');
      c.append(cv, stt, men, bar, mor);
      c.title = `${u.name} — ${u.def.label}`;
      c.addEventListener('mousedown', (e) => {
        e.preventDefault();
        if (e.shiftKey || e.ctrlKey) { if (game.sel.has(u.id)) game.sel.delete(u.id); else game.sel.add(u.id); }
        else { game.sel.clear(); game.sel.add(u.id); }
        game.selectionChanged();
      });
      c.addEventListener('dblclick', () => { game.view.cam.tx = u.x; game.view.cam.tz = u.z; });
      cards.append(c);
      this.cards.push({ u, c, men, bar: bar.firstChild, mor, stt, key: '' });
    }
    // command buttons
    const cmds = [
      ['halt', 'Halt', 'H', null], ['run', 'Run', 'R', FL.RUN], ['faw', 'Fire at will', 'F', FL.FAW],
      ['melee', 'Melee mode', 'M', FL.MELEE_MODE], ['square', 'Form square', 'G', FL.SQUARE],
    ];
    const cb = $('cmds'); cb.innerHTML = '';
    this.btns = cmds.map(([prop, label, key, bit]) => {
      const b = el('button', 'cmd', `${label}<kbd>${key}</kbd>`);
      b.addEventListener('click', () => {
        const us = game.input.selectedUnits(), ids = us.map(u => u.id);
        if (!ids.length) return;
        if (prop === 'halt') game.sendOrder({ k: 'halt', ids });
        else game.sendOrder({ k: 'set', ids, prop, v: us.some(u => !(u.flags & bit)) });
        b.blur();
      });
      cb.append(b);
      return { b, bit, prop };
    });
    $('readyBtn').onclick = () => { game.sfx.unlock(); game.sendOrder({ k: 'ready', v: true }); };
    $('concedeBtn').onclick = () => { if (W.phase === 'ended') location.href = location.pathname; else if (confirm('Concede the battle?')) game.concede(); };
    $('muteBtn').onclick = () => { game.sfx.unlock(); game.sfx.setMuted(!game.sfx.muted); $('muteBtn').textContent = game.sfx.muted ? 'Sound: off' : 'Sound: on'; };
    $('helpBtn').onclick = () => $('help').classList.toggle('hidden');
    this.buildMinimap();
    this.feedEl = $('feed'); this.feedEl.innerHTML = '';
    this.tip = $('tooltip');
    this.acc = 0; this.lastPhase = '';
    this.say('Deployment: arrange your army inside the yellow zone, then press <b>Start battle</b>.', 'info', 14);
  }

  // ---------------------------------------------------------------- minimap
  buildMinimap() {
    const cv = this.mm = $('minimap'), S = cv.width, T = this.g.view.terrain;
    this.mmR = MAP.half + 30;
    const base = document.createElement('canvas'); base.width = base.height = S;
    const x = base.getContext('2d'), img = x.createImageData(S, S);
    const s = this.g.mySide === 0 ? 1 : -1;
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      const wx = -s * ((px + 0.5) / S * 2 - 1) * this.mmR, wz = -s * ((py + 0.5) / S * 2 - 1) * this.mmR;
      const h = T.height(wx, wz), hl = T.height(wx - 12, wz - 12);
      let r = 96, g = 128, b = 62;
      const k = clamp((h + 30) / 70, 0, 1);
      r += k * 60; g += k * 34; b += k * 20;
      if (T.isForest(wx, wz)) { r = 46; g = 82; b = 40; }
      const sh = clamp(1 + (h - hl) * 0.045, 0.7, 1.3);
      const out = Math.abs(wx) > MAP.half || Math.abs(wz) > MAP.half ? 0.55 : 1;
      const i = (py * S + px) * 4;
      img.data[i] = r * sh * out; img.data[i + 1] = g * sh * out; img.data[i + 2] = b * sh * out; img.data[i + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    this.mmBase = base;
    const go = (e) => {
      const r = cv.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width * 2 - 1, py = (e.clientY - r.top) / r.height * 2 - 1;
      this.g.view.cam.tx = -s * px * this.mmR; this.g.view.cam.tz = -s * py * this.mmR;
    };
    let drag = false;
    cv.onmousedown = (e) => { if (e.button === 0) { drag = true; go(e); } e.preventDefault(); };
    window.addEventListener('mousemove', (e) => { if (drag) go(e); });
    window.addEventListener('mouseup', () => { drag = false; });
    cv.oncontextmenu = (e) => e.preventDefault();
  }

  drawMinimap() {
    const cv = this.mm, S = cv.width, x = cv.getContext('2d'), g = this.g, W = g.world;
    const s = g.mySide === 0 ? 1 : -1, R = this.mmR;
    const mx = (wx) => (-s * wx / R * 0.5 + 0.5) * S, my = (wz) => (-s * wz / R * 0.5 + 0.5) * S;
    x.drawImage(this.mmBase, 0, 0);
    const hide = W.phase === 'deploy';
    for (const u of W.units) {
      if (u.st === ST.GONE || (hide && u.side !== g.mySide)) continue;
      x.save();
      x.translate(mx(u.x), my(u.z));
      x.rotate(-(u.f) + (s === 1 ? Math.PI : 0));
      const w = Math.max(5, u.hw * 2 / (2 * R) * S), d = Math.max(3, u.dp / (2 * R) * S + 1.5);
      x.fillStyle = u.st === ST.ROUTING ? '#ffffff' : this.fac[u.side].color;
      x.fillRect(-w / 2, -d / 2, w, d);
      x.lineWidth = 1; x.strokeStyle = g.sel.has(u.id) ? '#ffe27a' : 'rgba(0,0,0,0.75)';
      x.strokeRect(-w / 2, -d / 2, w, d);
      x.restore();
    }
    // camera footprint
    const c = g.view.cam, cp = g.view.camera.position;
    x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 1.2;
    x.beginPath(); x.moveTo(mx(cp.x), my(cp.z)); x.lineTo(mx(c.tx), my(c.tz)); x.stroke();
    x.beginPath(); x.arc(mx(c.tx), my(c.tz), 3, 0, 6.3); x.stroke();
  }

  // ---------------------------------------------------------------- feed / tooltips
  say(html, cls, secs) {
    const d = el('div', 'msg ' + (cls || ''), html);
    this.feedEl.prepend(d);
    while (this.feedEl.children.length > 6) this.feedEl.lastChild.remove();
    setTimeout(() => { d.classList.add('fade'); setTimeout(() => d.remove(), 900); }, (secs || 6) * 1000);
  }

  onEvents(events) {
    const W = this.g.world, me = this.g.mySide;
    for (const e of events) {
      const u = e[0] === 'r' || e[0] === 'y' || e[0] === 'x' ? W.units[e[1]] : null;
      if (e[0] === 's') { this.say('The battle begins!', 'info', 5); this.g.sfx.drums(); }
      else if (e[0] === 'r' && u) this.say(`${esc(u.name)} ${u.side === me ? 'is routing!' : '(enemy) is routing!'}`, u.side === me ? 'bad' : 'good');
      else if (e[0] === 'y' && u) this.say(`${esc(u.name)} ${u.side === me ? 'has rallied.' : '(enemy) has rallied.'}`, u.side === me ? 'good' : 'bad');
      else if (e[0] === 'x' && u && e[2] === 0) this.say(`${esc(u.name)} ${u.side === me ? 'has been destroyed.' : '(enemy) has been destroyed.'}`, u.side === me ? 'bad' : 'good');
      else if (e[0] === 'g') this.say(e[1] === me ? 'Our general has fallen! The army wavers.' : 'The enemy general has fallen!', e[1] === me ? 'bad' : 'good', 9);
    }
  }

  setHover(u, cx, cy) {
    const t = this.tip;
    if (!u) { t.style.display = 'none'; return; }
    const me = this.g.mySide;
    t.innerHTML = `<b>${esc(u.name)}</b><br><span class="dim">${esc(u.def.label)} · ${u.side === me ? 'yours' : 'enemy'}</span><br>${u.men} / ${u.maxMen} men<br>${u.st === ST.ROUTING ? 'Routing' : moraleLabel(u.mor)}${u.side === me ? ' · ' + fatigueLabel(u.fat) : ''}`;
    t.style.display = 'block';
    t.style.left = Math.min(window.innerWidth - 220, cx + 16) + 'px'; t.style.top = (cy + 18) + 'px';
  }

  ping(dest) {
    const v = this.g.view, T = v.terrain;
    for (const d of dest) { if (d) for (let i = 0; i < 3; i++) v.effects.spawn(d[0], T.height(d[0], d[1]) + 0.5, d[1], 0, 1.5 + i, 0, 0.7, 1.2, 2.5, 1, 0.85, 0.3, 0.9, 0, 0); }
  }
  flash() { }

  statusText(u) {
    if (u.st === ST.GONE) return u.men > 0 ? 'Fled the field' : 'Destroyed';
    if (u.st === ST.ROUTING) return (u.flags & FL.SHATTERED) ? 'Shattered' : 'Routing';
    if (u.st === ST.MELEE) return 'In melee';
    if (u.flags & FL.SQUARE) return 'In square';
    if (u.st === ST.MOVING) return (u.flags & FL.RUN) ? 'Running' : 'Marching';
    if (u.tgt >= 0) return u.load > 0.3 ? 'Reloading' : 'Firing';
    return 'Standing';
  }

  // ---------------------------------------------------------------- per-frame
  update(dt) {
    const g = this.g, W = g.world, me = g.mySide;
    this.acc += dt;
    if (this.acc < 0.12) return;
    this.acc = 0;

    // top bar
    const men = [0, 0];
    for (const u of W.units) if (u.st !== ST.GONE && u.st !== ST.ROUTING) men[u.side] += u.men;
    this.order.forEach((s, i) => {
      const box = $('army' + i), start = W.stats[s].start || 1;
      box._bar.style.width = clamp(men[s] / start * 100, 0, 100) + '%';
      box._men.textContent = (W.phase === 'deploy' && s !== me) ? '—' : `${men[s]} / ${start} men`;
    });
    $('clock').textContent = W.phase === 'deploy' ? 'Deployment' : fmtTime(W.time) + (g.paused ? ' · paused' : '');
    if (W.phase !== this.lastPhase) {
      this.lastPhase = W.phase;
      $('deploybar').classList.toggle('hidden', W.phase !== 'deploy');
      $('concedeBtn').textContent = W.phase === 'ended' ? 'Main menu' : 'Concede';
      if (W.phase === 'ended') this.showEnd();
    }
    if (W.phase === 'deploy') {
      const rb = $('readyBtn');
      rb.disabled = !!W.ready[me];
      rb.textContent = W.ready[me] ? 'Waiting for opponent…' : 'Start battle';
      $('deploytxt').textContent = W.ready[1 - me] && !W.ready[me] ? 'Your opponent is ready.' : 'Left-click selects, right-click places. Drag right-click to set a line and its facing.';
    }
    $('netstat').textContent = g.netStatus();

    // cards
    for (const c of this.cards) {
      const u = c.u, sel = g.sel.has(u.id);
      const mcol = u.st === ST.GONE ? 'dead' : u.st === ST.ROUTING ? 'rout' : u.mor > 60 ? 'm4' : u.mor > 40 ? 'm3' : u.mor > 20 ? 'm2' : 'm1';
      const stt = u.st === ST.GONE ? '✕' : u.st === ST.ROUTING ? '⚑' : u.st === ST.MELEE ? '⚔' : (u.flags & FL.SQUARE) ? '▣' : u.st === ST.MOVING ? ((u.flags & FL.RUN) ? '»' : '›') : u.tgt >= 0 ? '✹' : '';
      const key = u.men + mcol + stt + (sel ? 1 : 0);
      if (key === c.key) continue;
      c.key = key;
      c.men.textContent = u.st === ST.GONE ? '' : u.men;
      c.bar.style.width = (u.men / u.maxMen * 100) + '%';
      c.mor.className = 'mor ' + mcol;
      c.stt.textContent = stt;
      c.c.className = 'card' + (sel ? ' sel' : '') + (u.st === ST.GONE ? ' gone' : u.st === ST.ROUTING ? ' routing' : '');
    }

    // info + buttons
    const us = g.input.selectedUnits();
    const info = $('info');
    if (us.length === 1) {
      const u = us[0], d = u.def;
      info.innerHTML = `<div class="iname">${esc(u.name)}</div><div class="dim">${esc(d.label)}</div>
        <div class="irow"><span>Men</span><b>${u.men} / ${u.maxMen}</b></div>
        <div class="irow"><span>Morale</span><b>${u.st === ST.ROUTING ? 'Routing' : moraleLabel(u.mor)}</b></div>
        <div class="irow"><span>Fatigue</span><b>${fatigueLabel(u.fat)}</b></div>
        <div class="irow"><span>Status</span><b>${this.statusText(u)}</b></div>
        <div class="irow"><span>Kills</span><b>${u.kills}</b></div>
        ${d.range ? `<div class="irow"><span>Range</span><b>${d.range} m</b></div>` : ''}`;
    } else if (us.length > 1) {
      info.innerHTML = `<div class="iname">${us.length} units selected</div><div class="irow"><span>Men</span><b>${us.reduce((s, u) => s + u.men, 0)}</b></div><div class="dim">Right-click: move · drag: form line<br>Right-click enemy: attack<br>Alt + right-click: charge</div>`;
    } else {
      info.innerHTML = `<div class="dim">No unit selected.<br>Click a unit or its card.<br>Ctrl+A selects the whole army.</div>`;
    }
    for (const b of this.btns) {
      let dis = !us.length, act = false;
      if (b.bit) {
        act = us.length > 0 && us.every(u => u.flags & b.bit);
        if (b.prop === 'square') dis = dis || !us.some(u => u.def.canSquare) || W.phase !== 'battle';
        if (b.prop === 'faw' || b.prop === 'melee') dis = dis || !us.some(u => u.def.range > 0);
      }
      b.b.disabled = dis; b.b.classList.toggle('active', act);
    }
    this.drawMinimap();
  }

  showEnd() {
    const g = this.g, W = g.world, me = g.mySide, es = $('endscreen');
    const res = W.winner === 2 ? 'Draw' : W.winner === me ? 'Victory' : 'Defeat';
    const sub = W.winner === 2 ? 'Both armies have quit the field.' : W.winner === me ? 'The enemy army is broken and the field is yours.' : 'Your army has been driven from the field.';
    const row = (s) => `<tr><td>${esc(this.fac[s].name)}${s === me ? ' (you)' : ''}</td><td>${W.stats[s].start}</td><td>${W.stats[s].lost}</td><td>${W.stats[s].kills}</td></tr>`;
    es.innerHTML = `<div class="panel endpanel ${res.toLowerCase()}"><h1>${res}</h1><p>${sub}</p>
      <table><tr><th>Army</th><th>Men deployed</th><th>Casualties</th><th>Enemy casualties inflicted</th></tr>${row(me)}${row(1 - me)}</table>
      <p class="dim">Battle length ${fmtTime(W.time)}</p>
      <div class="row"><button id="endMenu" class="big">Main menu</button><button id="endLook" class="ghostbtn">Survey the field</button></div></div>`;
    es.classList.remove('hidden');
    $('endMenu').onclick = () => { location.href = location.pathname; };
    $('endLook').onclick = () => es.classList.add('hidden');
  }
}
