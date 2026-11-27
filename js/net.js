// Peer-to-peer link (WebRTC data channel via PeerJS). One player hosts and runs
// the simulation; the other joins with a short room code. No game server needed,
// which is what lets this run from static hosting such as GitHub Pages.
const PREFIX = 'lineofbattle-v1-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomCode() {
  let s = '';
  const a = new Uint32Array(5); crypto.getRandomValues(a);
  for (let i = 0; i < 5; i++) s += ALPHABET[a[i] % ALPHABET.length];
  return s;
}

export class Net {
  constructor(handlers) {
    this.h = handlers || {};       // open(code), connect(), data(msg), close(), error(text)
    this.peer = null; this.conn = null; this.isHost = false; this.closed = false;
  }

  _peer(id) {
    if (typeof window.Peer !== 'function') { this._err('Networking library failed to load.'); return null; }
    const p = id ? new window.Peer(id, { debug: 1 }) : new window.Peer({ debug: 1 });
    p.on('disconnected', () => { if (!this.closed && !p.destroyed) { try { p.reconnect(); } catch (e) { /* ignore */ } } });
    return p;
  }
  _err(t) { if (this.h.error) this.h.error(t); }

  host(code) {
    this.isHost = true; this.code = code;
    const p = this.peer = this._peer(PREFIX + code);
    if (!p) return;
    p.on('open', () => this.h.open && this.h.open(code));
    p.on('connection', (c) => {
      if (this.conn && this.conn.open) { c.on('open', () => { c.send({ t: 'full' }); setTimeout(() => c.close(), 300); }); return; }
      this._bind(c);
    });
    p.on('error', (e) => {
      if (e.type === 'unavailable-id') this._err('That room code is already in use. Try hosting again.');
      else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') this._err('Could not reach the matchmaking server. Check your connection.');
      else this._err('Network error: ' + (e.type || e.message));
    });
  }

  join(code) {
    this.isHost = false; this.code = code;
    const p = this.peer = this._peer(null);
    if (!p) return;
    p.on('open', () => {
      const c = p.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      this._bind(c);
      this._joinTimer = setTimeout(() => { if (!c.open) this._err('Could not connect. Check the code, or the host may be behind a strict firewall.'); }, 15000);
    });
    p.on('error', (e) => {
      if (e.type === 'peer-unavailable') this._err('No game found with that code.');
      else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') this._err('Could not reach the matchmaking server. Check your connection.');
      else this._err('Network error: ' + (e.type || e.message));
    });
  }

  _bind(c) {
    this.conn = c;
    c.on('open', () => { clearTimeout(this._joinTimer); this.h.connect && this.h.connect(); });
    c.on('data', (d) => { if (d && d.t === 'full') { this._err('That game already has two players.'); return; } this.h.data && this.h.data(d); });
    c.on('close', () => { if (this.conn === c) { this.conn = null; if (!this.closed && this.h.close) this.h.close(); } });
    c.on('error', (e) => this._err('Connection error: ' + (e.type || e.message || e)));
  }

  get connected() { return !!(this.conn && this.conn.open); }
  send(msg) { if (this.conn && this.conn.open) { try { this.conn.send(msg); } catch (e) { /* dropped */ } } }
  close() { this.closed = true; try { this.conn && this.conn.close(); } catch (e) { } try { this.peer && this.peer.destroy(); } catch (e) { } }
}
