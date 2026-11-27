// Entry point: menu, lobby, and the game loop.
import { Terrain } from './terrain.js';
import { Sim, Replica } from './sim.js';
import { AI } from './ai.js';
import { View } from './render.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { Sfx } from './audio.js';
import { Net, randomCode } from './net.js';
import { FACTIONS } from './data.js';
import { ST } from './formation.js';
import { drawFlag } from './icons.js';

const $ = (id) => document.getElementById(id);
const sfx = new Sfx();
let game = null, net = null;
const other = (f) => (f === 'france' ? 'britain' : 'france');
const newSeed = () => (Math.random() * 0x7fffffff) | 0;

class Game {
  constructor(o) {
    this.mode = o.mode;            // 'solo' | 'host' | 'guest' | 'demo'
    this.demo = o.mode === 'demo';
    this.mySide = o.side;
    this.net = o.net || null;
    this.sfx = sfx;
    this.cfg = o.cfg;
    this.terrain = new Terrain(o.cfg.seed);
    if (o.mode === 'guest') { this.world = new Replica(o.cfg, this.terrain); this.sim = null; }
    else this.sim = this.world = new Sim(o.cfg, this.terrain);
    this.ais = [];
    if (o.mode === 'solo') this.ais.push(new AI(this.sim, 1));
    if (this.demo) this.ais.push(new AI(this.sim, 0), new AI(this.sim, 1));
    this.sel = new Set();
    this.view = new View($('c'), this.world, this.terrain, this.mySide, this.demo ? null : sfx);
    this.view.selection = this.sel;
    if (!this.demo) { this.input = new Input(this); this.ui = new UI(this); }
    else { const c = this.view.cam; c.tx = 0; c.tz = 0; c.dist = 430; c.pitch = 0.42; c.yaw = 0.6; }
    this.paused = false; this.linkLost = false; this.takeover = null;
    this.lastRecv = performance.now(); this.hbAcc = 0;
    this.simAcc = 0; this.netAcc = 0; this.evBuf = [];
    this.lastLogic = this.lastFrame = performance.now();
    this.running = true;
    this._raf = () => this.frame();
    this._rs = () => this.view.resize();
    window.addEventListener('resize', this._rs);
    // keep the simulation alive (slowly) when the host's tab is in the background
    this._bg = setInterval(() => { if (document.hidden && this.running) this.logic(); }, 250);
    requestAnimationFrame(this._raf);
  }

  destroy() {
    this.running = false;
    clearInterval(this._bg);
    window.removeEventListener('resize', this._rs);
    if (this.input) this.input.dispose();
    try { this.view.renderer.dispose(); this.view.renderer.forceContextLoss(); } catch (e) { /* ignore */ }
  }

  sendOrder(o) {
    if (this.demo) return;
    if (this.sim) this.sim.order(this.mySide, o);
    else if (this.net) this.net.send({ t: 'o', o });
  }
  concede() {
    if (this.sim) this.sim.concede(this.mySide);
    else if (this.net) this.net.send({ t: 'concede' });
  }
  selectionChanged() { }
  togglePause() {
    if (this.mode !== 'solo' || this.world.phase !== 'battle') return;
    this.paused = !this.paused;
  }
  focusArmy() {
    let x = 0, z = 0, n = 0;
    const us = this.input.selectedUnits();
    const list = us.length ? us : this.world.units.filter(u => u.side === this.mySide && u.st !== ST.GONE);
    for (const u of list) { x += u.x; z += u.z; n++; }
    if (n) { this.view.cam.tx = x / n; this.view.cam.tz = z / n; }
  }
  netStatus() {
    if (this.mode === 'solo') return 'Solo · versus AI';
    if (this.mode === 'host') return this.linkLost ? 'Opponent left · AI in command' : 'Hosting · opponent connected';
    if (this.mode === 'guest') return this.linkLost ? 'Connection to host lost' : 'Connected to host';
    return '';
  }

  // messages from the other player
  onNet(m) {
    if (!m || typeof m !== 'object') return;
    this.lastRecv = performance.now();
    if (this.linkLost && this.net && this.net.connected) this.onLinkBack();
    if (this.mode === 'host') {
      if (m.t === 'o') this.sim.order(1 - this.mySide, m.o);
      else if (m.t === 'concede') this.sim.concede(1 - this.mySide);
    } else if (this.mode === 'guest') {
      if (m.t === 's') { this.world.apply(m.s); if (m.e && m.e.length) this.onEvents(m.e); }
    }
  }
  onLinkLost() {
    if (this.linkLost) return;
    this.linkLost = true;
    if (this.mode === 'host' && this.world.phase !== 'ended') {
      this.takeover = new AI(this.sim, 1 - this.mySide);
      this.ais.push(this.takeover);
      this.ui.say('Your opponent disconnected. The AI has taken command of their army.', 'info', 10);
    } else if (this.mode === 'guest' && this.world.phase !== 'ended') {
      this.ui.say('Connection to the host was lost. The battle cannot continue.', 'bad', 30);
    }
  }

  onLinkBack() {
    this.linkLost = false;
    if (this.takeover) { this.ais = this.ais.filter(a => a !== this.takeover); this.takeover = null; }
    this.ui.say(this.mode === 'host' ? 'Your opponent is back in command.' : 'Connection to the host restored.', 'info', 8);
  }

  onEvents(ev) {
    if (!document.hidden) this.view.handleEvents(ev);
    if (this.ui) this.ui.onEvents(ev);
  }

  logic() {
    const now = performance.now();
    const dt = Math.min(1.5, (now - this.lastLogic) / 1000);
    this.lastLogic = now;
    if (this.sim) {
      if (!this.paused) {
        this.simAcc += dt;
        let n = 0;
        while (this.simAcc >= 0.05 && n < 40) {
          for (const ai of this.ais) ai.update(0.05);
          this.sim.step(0.05);
          this.simAcc -= 0.05; n++;
        }
        if (n >= 40) this.simAcc = 0;
      }
      const ev = this.sim.drainEvents();
      if (ev.length) this.onEvents(ev);
      if (this.mode === 'host') {
        for (const e of ev) this.evBuf.push(e);
        this.netAcc += dt;
        if (this.netAcc >= 0.1) {
          this.netAcc = 0;
          if (this.net && this.net.connected) { this.net.send({ t: 's', s: this.sim.snapshot(), e: this.evBuf }); this.evBuf = []; }
          else if (this.evBuf.length > 400) this.evBuf = [];
        }
      }
    } else this.world.update(dt);
    // heartbeat: notice a dropped link even when the browser never reports the close
    if (this.net && (this.mode === 'host' || this.mode === 'guest')) {
      this.hbAcc += dt;
      if (this.mode === 'guest' && this.hbAcc >= 1.5) { this.hbAcc = 0; this.net.send({ t: 'hb' }); }
      if (!this.linkLost && now - this.lastRecv > 9000 && this.world.phase !== 'ended') this.onLinkLost();
    }
  }

  frame() {
    if (!this.running) return;
    requestAnimationFrame(this._raf);
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.logic();
    if (this.input) this.input.update(dt);
    if (this.demo) this.view.cam.yaw += dt * 0.035;
    this.view.update(this.paused ? 0 : dt);
    if (this.ui) this.ui.update(dt);
  }
}

// ---------------------------------------------------------------------------
function fatal(msg) { const f = $('fatal'); f.textContent = msg; f.classList.remove('hidden'); }

function startGame(o) {
  if (game) {
    game.destroy();
    const old = $('c'), fresh = old.cloneNode(false);
    old.replaceWith(fresh);
  }
  try {
    game = new Game(o);
  } catch (e) {
    console.error(e);
    if (o.mode !== 'demo') fatal('Could not start the 3D view. This game needs WebGL — try a recent desktop version of Chrome, Edge or Firefox.');
    game = null; return;
  }
  window.__game = game;
  if (o.mode !== 'demo') { $('menu').classList.add('hidden'); sfx.unlock(); }
}

function startDemo() {
  startGame({ mode: 'demo', side: 0, cfg: { seed: newSeed(), size: 'medium', factions: ['france', 'britain'] } });
}

// ---------------------------------------------------------------------------
// Menu
// ---------------------------------------------------------------------------
const choice = { faction: 'france', size: 'medium' };

function bindChoice(id, key) {
  const box = $(id);
  box.querySelectorAll('.opt').forEach(b => b.addEventListener('click', () => {
    box.querySelectorAll('.opt').forEach(x => x.classList.remove('on'));
    b.classList.add('on'); choice[key] = b.dataset.v;
  }));
}
function show(panel) {
  for (const p of ['menuMain', 'menuHost', 'menuJoin']) $(p).classList.toggle('hidden', p !== panel);
}
function setStatus(id, text, err) { const e = $(id); e.textContent = text; e.classList.toggle('err', !!err); }
function dropNet() { if (net) { net.close(); net = null; } }

function initMenu() {
  $('factionChoice').querySelectorAll('.opt').forEach(b => { const c = b.querySelector('canvas'); drawFlag(c.getContext('2d'), b.dataset.v, 0, 0, 60, 40); });
  bindChoice('factionChoice', 'faction'); bindChoice('sizeChoice', 'size');
  document.querySelectorAll('#menu .back').forEach(b => b.addEventListener('click', () => { dropNet(); show('menuMain'); }));

  $('btnSolo').onclick = () => {
    sfx.unlock();
    startGame({ mode: 'solo', side: 0, cfg: { seed: newSeed(), size: choice.size, factions: [choice.faction, other(choice.faction)] } });
  };

  // ---- host ----
  $('btnHost').onclick = () => {
    sfx.unlock(); dropNet(); show('menuHost');
    $('hostCodeBox').classList.add('hidden'); $('hostStart').disabled = true;
    setStatus('hostStatus', 'Opening a room…');
    const cfg = { seed: newSeed(), size: choice.size, factions: [choice.faction, other(choice.faction)] };
    net = new Net({
      open: (code) => {
        $('hostCode').textContent = code;
        $('hostLink').value = location.origin + location.pathname + '?join=' + code;
        $('hostCodeBox').classList.remove('hidden');
        setStatus('hostStatus', `Waiting for an opponent. You command ${FACTIONS[cfg.factions[0]].name}; they will command ${FACTIONS[cfg.factions[1]].name}.`);
      },
      connect: () => {
        if (game && game.mode === 'host') return;
        setStatus('hostStatus', 'Opponent connected. Begin when ready.');
        $('hostStart').disabled = false;
      },
      data: (m) => { if (game && game.mode === 'host') game.onNet(m); },
      close: () => {
        if (game && game.mode === 'host') game.onLinkLost();
        else { setStatus('hostStatus', 'Opponent left. Waiting for another…'); $('hostStart').disabled = true; }
      },
      error: (t) => { if (!(game && game.mode === 'host')) setStatus('hostStatus', t, true); },
    });
    net.host(randomCode());
    $('hostStart').onclick = () => {
      if (!net || !net.connected) return;
      net.send({ t: 'init', cfg });
      startGame({ mode: 'host', side: 0, cfg, net });
    };
  };
  $('copyLink').onclick = async () => {
    const v = $('hostLink').value;
    try { await navigator.clipboard.writeText(v); $('copyLink').textContent = 'Copied'; }
    catch (e) { $('hostLink').select(); document.execCommand && document.execCommand('copy'); $('copyLink').textContent = 'Copied'; }
    setTimeout(() => { $('copyLink').textContent = 'Copy invite link'; }, 1600);
  };

  // ---- join ----
  const doJoin = () => {
    const code = $('joinCode').value.trim().toUpperCase();
    if (code.length !== 5) { setStatus('joinStatus', 'Room codes are five characters long.', true); return; }
    sfx.unlock(); dropNet();
    setStatus('joinStatus', 'Connecting…');
    $('joinGo').disabled = true;
    net = new Net({
      connect: () => setStatus('joinStatus', 'Connected. Waiting for the host to begin…'),
      data: (m) => {
        if (m && m.t === 'init' && !(game && game.mode === 'guest')) startGame({ mode: 'guest', side: 1, cfg: m.cfg, net });
        else if (game && game.mode === 'guest') game.onNet(m);
      },
      close: () => {
        if (game && game.mode === 'guest') game.onLinkLost();
        else { setStatus('joinStatus', 'The host closed the room.', true); $('joinGo').disabled = false; }
      },
      error: (t) => { if (!(game && game.mode === 'guest')) { setStatus('joinStatus', t, true); $('joinGo').disabled = false; } },
    });
    net.join(code);
  };
  $('btnJoin').onclick = () => { show('menuJoin'); setStatus('joinStatus', ''); $('joinGo').disabled = false; $('joinCode').focus(); };
  $('joinGo').onclick = doJoin;
  $('joinCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') doJoin(); });

  const q = new URLSearchParams(location.search);
  if (q.get('join')) { show('menuJoin'); $('joinCode').value = q.get('join').toUpperCase().slice(0, 5); doJoin(); }
  window.addEventListener('beforeunload', () => dropNet());
  return q;
}

const q = initMenu();
if (q.get('auto') === 'solo') {
  startGame({ mode: 'solo', side: 0, cfg: { seed: +(q.get('seed') || 4242), size: q.get('size') || 'medium', factions: [q.get('faction') || 'france', other(q.get('faction') || 'france')] } });
} else {
  startDemo();
}
