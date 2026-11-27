// 3D view: terrain, forests, instanced soldiers, banners, markers, effects.
import * as THREE from '../vendor/three.module.min.js';
import { MAP, FACTIONS, angDiff, clamp } from './data.js';
import { ST, FL, ARC, ART_ARC, effFiles, slotLocal, aboutFaceSlot, gunCount } from './formation.js';
import { infantryGeo, cavalryGeo, cannonGeo, corpseGeo, horseCorpseGeo, treeGeos, soldierMaterial } from './models.js';
import { Effects } from './effects.js';
import { drawFlag, drawUnitIcon } from './icons.js';

const FOG = 0xbccddb;
const _o = { a: 0, b: 0, h: 0 };
const _v = new THREE.Vector3();
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const AIM_PTS = 128, AIM_STEP = 6;   // samples per aim ribbon, metres between samples
const _a = { x: 0, z: 0, nx: 0, nz: 0 };

export class View {
  constructor(canvas, world, terrain, mySide, sfx) {
    this.canvas = canvas; this.world = world; this.terrain = terrain; this.mySide = mySide; this.sfx = sfx;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(FOG, 450, 2500);
    this.camera = new THREE.PerspectiveCamera(48, 1, 1, 7000);
    this.cam = { tx: 0, tz: mySide === 0 ? -300 : 300, ty: 0, yaw: mySide === 0 ? 0 : Math.PI, pitch: 0.62, dist: 240 };

    this.scene.add(new THREE.HemisphereLight(0xd8e8ff, 0x6a6448, 1.25));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.3);
    sun.position.set(-0.55, 1, -0.4);
    this.scene.add(sun);

    this.time = 0;
    this.selection = new Set();
    this.hoverId = -1;
    this.preview = [];
    this.buildSky();
    this.buildTerrain();
    this.buildTrees();
    this.buildLines();
    this.effects = new Effects(this.scene, terrain, FOG);
    this.buildSoldiers();
    this.buildMarkers();
    this.buildAim();
    this.resize();
  }

  // ---------------------------------------------------------------- scenery
  buildSky() {
    const geo = new THREE.SphereGeometry(5500, 24, 12);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x4f86c6) }, hor: { value: new THREE.Color(FOG) } },
      vertexShader: 'varying float vy; void main(){ vy = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 hor; varying float vy; void main(){ float t = pow(clamp(vy*1.6,0.0,1.0),0.6); gl_FragColor = vec4(mix(hor, top, t),1.0); }',
    });
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  buildTerrain() {
    const T = this.terrain, N = T.N, n1 = N + 1;
    const geo = new THREE.PlaneGeometry(T.half * 2, T.half * 2, N, N);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const grassA = new THREE.Color(0x587a34), grassB = new THREE.Color(0x7d9244), dry = new THREE.Color(0xa39a58);
    const wood = new THREE.Color(0x3d5a2a), rock = new THREE.Color(0x7b7458), c = new THREE.Color();
    let seed = 1234567;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let j = 0; j < n1; j++) {
      for (let i = 0; i < n1; i++) {
        const k = j * n1 + i, h = T.h[k];
        pos.setY(k, h);
        const hx = T.h[j * n1 + Math.min(N, i + 1)] - T.h[j * n1 + Math.max(0, i - 1)];
        const hz = T.h[Math.min(N, j + 1) * n1 + i] - T.h[Math.max(0, j - 1) * n1 + i];
        const slope = Math.hypot(hx, hz) / (2 * T.cell);
        const x = -T.half + i * T.cell, z = -T.half + j * T.cell;
        const patch = 0.5 + 0.5 * Math.sin(x * 0.011 + Math.sin(z * 0.013) * 2.1) * Math.cos(z * 0.009 + Math.sin(x * 0.007) * 1.7);
        c.copy(grassA).lerp(grassB, patch);
        c.lerp(dry, clamp((h - 6) / 26, 0, 0.75));
        const f = clamp((T.forest[k] - T.forestThreshold + 0.03) / 0.05, 0, 1);
        c.lerp(wood, f * 0.8);
        c.lerp(rock, clamp((slope - 0.22) * 3, 0, 0.8));
        const j2 = 0.93 + rnd() * 0.14;
        col[k * 3] = c.r * j2; col[k * 3 + 1] = c.g * j2; col[k * 3 + 2] = c.b * j2;
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    // subtle tiling detail so the ground is not flat-coloured up close
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const cx = cv.getContext('2d');
    cx.fillStyle = '#e6e6e6'; cx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5200; i++) {
      const v = 190 + Math.floor(rnd() * 65);
      cx.fillStyle = `rgba(${v},${v},${v - 8},0.55)`;
      const s = 1 + rnd() * 4;
      cx.fillRect(rnd() * 256, rnd() * 256, s, s * (0.6 + rnd()));
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(110, 110);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: tex });
    this.ground = new THREE.Mesh(geo, mat);
    this.scene.add(this.ground);
  }

  buildTrees() {
    const T = this.terrain, trees = T.trees;
    const geos = treeGeos();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const lists = [[], []];
    trees.forEach((t, i) => lists[(i * 7 + ((t[0] * 3.1) | 0)) % 3 === 0 ? 0 : 1].push(t));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    lists.forEach((list, gi) => {
      const mesh = new THREE.InstancedMesh(geos[gi], mat, Math.max(1, list.length));
      list.forEach((t, i) => {
        p.set(t[0], T.height(t[0], t[1]) - 0.2, t[1]);
        q.setFromAxisAngle(up, (t[0] * 12.9898 + t[1] * 78.233) % 6.283);
        s.set(t[2], t[2] * (0.9 + ((i * 37) % 10) / 40), t[2]);
        m.compose(p, q, s); mesh.setMatrixAt(i, m);
        const b = 0.8 + ((i * 53) % 17) / 40;
        c.setRGB(b, b, b * 0.95); mesh.setColorAt(i, c);
      });
      mesh.count = list.length;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    });
  }

  drapedLine(pts, color, opacity) {
    const T = this.terrain, arr = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 10));
      for (let k = 0; k < n; k++) { const t = k / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; arr.push(x, T.height(x, z) + 0.5, z); }
    }
    const l = pts[pts.length - 1]; arr.push(l[0], T.height(l[0], l[1]) + 0.5, l[1]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    line.frustumCulled = false;
    this.scene.add(line);
    return line;
  }

  buildLines() {
    const h = MAP.half;
    this.drapedLine([[-h, -h], [h, -h], [h, h], [-h, h], [-h, -h]], 0xffffff, 0.35);
    const s = this.mySide === 0 ? -1 : 1, x = MAP.deployX, a = s * MAP.deployNear, b = s * MAP.deployFar;
    this.deployLine = this.drapedLine([[-x, a], [x, a], [x, b], [-x, b], [-x, a]], 0xffd24a, 0.9);
  }

  // ---------------------------------------------------------------- soldiers
  buildSoldiers() {
    const world = this.world;
    const mat = soldierMaterial();
    this.meshes = new Map();
    this.meshList = [];
    const cap = new Map();
    for (const u of world.units) { const k = u.side + ':' + u.key; cap.set(k, (cap.get(k) || 0) + u.maxMen); }
    const mk = (key, geo, n, material) => {
      const mesh = new THREE.InstancedMesh(geo, material, n);
      const arr = mesh.instanceMatrix.array;
      for (let i = 0; i < n; i++) arr.set(IDENT, i * 16);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const anim = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      anim.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aAnim', anim);
      mesh.frustumCulled = false; mesh.count = 0;
      this.scene.add(mesh);
      const M = { mesh, mat: arr, anim: anim.array, animAttr: anim, cursor: 0 };
      this.meshes.set(key, M); this.meshList.push(M);
      return M;
    };
    for (const [key, n] of cap) {
      const [side, ukey] = key.split(':');
      const def = FACTIONS[world.cfg.factions[+side]].units[ukey];
      const geo = def.cls === 'cav' ? cavalryGeo(def.style) : infantryGeo(def.style, def.cls === 'art');
      mk(key, geo, n, mat);
      if (def.cls === 'art') mk(side + ':gun', cannonGeo(def.style), 32, mat);
    }
    // corpses
    this.corpses = [];
    for (let side = 0; side < 2; side++) {
      const F = FACTIONS[world.cfg.factions[side]], st = F.units.line.style;
      const mesh = new THREE.InstancedMesh(corpseGeo(st.coat, st.legs), new THREE.MeshLambertMaterial({ vertexColors: true }), 2600);
      mesh.count = 0; mesh.frustumCulled = false; this.scene.add(mesh);
      this.corpses.push({ mesh, next: 0, total: 0 });
    }
    {
      const mesh = new THREE.InstancedMesh(horseCorpseGeo(), new THREE.MeshLambertMaterial({ vertexColors: true }), 500);
      mesh.count = 0; mesh.frustumCulled = false; this.scene.add(mesh);
      this.horseCorpses = { mesh, next: 0, total: 0 };
    }
    this._m4 = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(1, 1, 1); this._p = new THREE.Vector3(); this._c = new THREE.Color();
    const most = world.units.reduce((m, u) => Math.max(m, u.maxMen), 1);
    this._perm = new Int32Array(most); this._tmp = new Float32Array(most);

    // per-unit view state
    this.views = [];
    for (const u of world.units) {
      const n = u.maxMen;
      const v = {
        u, n: u.men, mesh: this.meshes.get(u.side + ':' + u.key), gun: u.def.cls === 'art' ? this.meshes.get(u.side + ':gun') : null,
        px: new Float32Array(n), pz: new Float32Array(n), hd: new Float32Array(n), ph: new Float32Array(n), amp: new Float32Array(n),
        jx: new Float32Array(n), jz: new Float32Array(n), spv: new Float32Array(n),
        snap: true, aim: 0, fireUntil: -1, recoil: new Float32Array(8), bannerKey: '',
        f: u.f, ux: u.x, uz: u.z, mh: u.f, mt: 0, gh: u.f,   // last facing and position seen, march heading and its hold time, gun heading
      };
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, r = Math.sqrt(Math.random());
        v.jx[i] = Math.cos(a) * r; v.jz[i] = Math.sin(a) * r; v.ph[i] = Math.random() * 6.283; v.spv[i] = 0.9 + Math.random() * 0.25; v.hd[i] = u.f;
      }
      // banner sprite
      const cv = document.createElement('canvas'); cv.width = 96; cv.height = 72;
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true, fog: false }));
      sp.center.set(0.5, 0); sp.renderOrder = 10;
      this.scene.add(sp);
      v.banner = sp; v.bcv = cv; v.btex = tex;
      this.views.push(v);
    }
  }

  drawBanner(v, sel, hover) {
    const u = v.u, cv = v.bcv, c = cv.getContext('2d');
    c.clearRect(0, 0, 96, 72);
    const routing = u.st === ST.ROUTING;
    c.fillStyle = sel ? '#ffe27a' : hover ? '#ffffff' : 'rgba(20,18,14,0.9)';
    c.fillRect(8, 0, 80, 56);
    drawFlag(c, routing ? 'white' : u.faction, 12, 4, 72, 48);
    drawUnitIcon(c, u.def.icon, 32, 15, 32, 24);
    const k = clamp(u.men / u.maxMen, 0, 1);
    c.fillStyle = 'rgba(15,15,15,0.85)'; c.fillRect(8, 59, 80, 11);
    c.fillStyle = routing ? '#e8e8e8' : k > 0.6 ? '#57c14a' : k > 0.3 ? '#e2b93b' : '#d8483a';
    c.fillRect(10, 61, 76 * k, 7);
    v.btex.needsUpdate = true;
  }

  addCorpse(side, x, z, horse) {
    const C = horse ? this.horseCorpses : this.corpses[side];
    const cap = C.mesh.instanceMatrix.count;
    const i = C.next; C.next = (C.next + 1) % cap; C.total = Math.min(cap, C.total + 1);
    this._p.set(x, this.terrain.height(x, z) + 0.02, z);
    this._q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.random() * 6.283);
    this._m4.compose(this._p, this._q, this._s);
    C.mesh.setMatrixAt(i, this._m4);
    if (horse) { const b = 0.06 + Math.random() * 0.2; this._c.setRGB(b, b * 0.62, b * 0.4); C.mesh.setColorAt(i, this._c); if (C.mesh.instanceColor) C.mesh.instanceColor.needsUpdate = true; }
    C.mesh.count = C.total; C.mesh.instanceMatrix.needsUpdate = true;
  }

  killSoldier(v) {
    const n = v.n; if (n <= 0) return;
    const i = Math.min(n - 1, Math.floor(Math.pow(Math.random(), 1.5) * n)), l = n - 1;
    const u = v.u;
    if (!v.snap) {
      this.addCorpse(u.side, v.px[i], v.pz[i], false);
      if (u.def.cls === 'cav') this.addCorpse(u.side, v.px[i] + 0.8, v.pz[i] + 0.5, true);
    }
    v.px[i] = v.px[l]; v.pz[i] = v.pz[l]; v.hd[i] = v.hd[l]; v.ph[i] = v.ph[l]; v.amp[i] = v.amp[l];
    v.n = l;
  }

  // The unit has about-faced: every man keeps the ground he stands on and takes the slot that now lies there.
  aboutFace(v) {
    const u = v.u, n = v.n, perm = this._perm, tmp = this._tmp;
    for (let j = 0; j < n; j++) perm[j] = aboutFaceSlot(u, j);
    for (const arr of [v.px, v.pz, v.hd, v.ph, v.amp]) {
      tmp.set(arr.subarray(0, n));
      for (let j = 0; j < n; j++) arr[j] = tmp[perm[j]];
    }
  }

  updateSoldiers(dt) {
    const world = this.world, T = this.terrain, time = this.time, fx_ = this.effects;
    for (const M of this.meshList) M.cursor = 0;
    const hideEnemy = world.phase === 'deploy';
    const camPos = this.camera.position;
    for (const v of this.views) {
      const u = v.u, def = u.def;
      let deaths = 0;
      while (v.n > u.men && deaths < 400) { this.killSoldier(v); deaths++; }
      const hidden = u.st === ST.GONE || (hideEnemy && u.side !== this.mySide);
      v.banner.visible = !hidden;
      if (u.st === ST.GONE) { v.n = 0; continue; }
      if (hidden) { v.snap = true; continue; }

      const n = v.n;
      const routing = u.st === ST.ROUTING, melee = u.st === ST.MELEE, cav = def.cls === 'cav';
      if (!v.snap && !routing && n === u.men && Math.abs(angDiff(u.f, v.f)) > Math.PI / 2) this.aboutFace(v);
      v.f = u.f;
      // On the march the men face the way the unit is going, which need not be the way its line faces.
      // (The simulation moves in steps, so one step's heading is held across the frames until the next.)
      const mvx = u.x - v.ux, mvz = u.z - v.uz;
      v.ux = u.x; v.uz = u.z;
      if (dt > 0 && !v.snap && mvx * mvx + mvz * mvz > 0.16 * dt * dt) { v.mh = Math.atan2(mvx, mvz); v.mt = 0.25; }
      else if (v.mt > 0) v.mt -= dt;
      const march = u.st === ST.MOVING && v.mt > 0 && !(u.flags & FL.SQUARE);
      const fx = Math.sin(u.f), fz = Math.cos(u.f), rx = -fz, rz = fx;
      const maxSp = (u.st === ST.MOVING || routing) ? def.run * 1.35 : def.walk * 1.9;
      const hurry = Math.max(maxSp, def.run * 1.6);
      const blobR = 3 + Math.sqrt(n) * (cav ? 2.3 : 1.25);
      const aimT = time < v.fireUntil ? 1 : melee ? 0.85 : 0;
      v.aim += (aimT - v.aim) * Math.min(1, dt * 9);
      const aimRows = cav ? n : effFiles(u) * Math.max(1, def.shootRanks);
      const M = v.mesh, mat = M.mat, an = M.anim;
      const snap = v.snap, turnK = Math.min(1, dt * 7), ampK = Math.min(1, dt * 10);
      const px = v.px, pz = v.pz, hd = v.hd, ph = v.ph, amp = v.amp;
      const cad = cav ? 1.25 : 1;
      for (let i = 0; i < n; i++) {
        let tx, tz, th;
        if (routing) { tx = u.x + v.jx[i] * blobR; tz = u.z + v.jz[i] * blobR; th = u.f; }
        else {
          slotLocal(u, i, _o);
          let a = _o.a, b = _o.b;
          if (melee) { a += Math.sin(time * 2.1 + i * 1.7) * 0.45; b += Math.cos(time * 1.7 + i * 2.9) * 0.45 + 0.5; }
          tx = u.x + a * rx + b * fx; tz = u.z + a * rz + b * fz; th = march ? v.mh : u.f + _o.h;
        }
        let x = px[i], z = pz[i], sp = 0;
        const dx = tx - x, dz = tz - z, d = Math.sqrt(dx * dx + dz * dz);
        if (snap || d > 45) { x = tx; z = tz; hd[i] = th; }
        else if (d > 0.04) {
          sp = Math.min((d > 2.5 ? hurry : maxSp) * v.spv[i], d * 3.5 + 0.3);
          const st = Math.min(d, sp * dt);
          x += dx / d * st; z += dz / d * st;
          if (d > 0.7) th = Math.atan2(dx, dz);
        }
        px[i] = x; pz[i] = z;
        const h = (hd[i] += angDiff(th, hd[i]) * turnK);
        const am = (amp[i] += (Math.min(1.3, sp / def.walk) - amp[i]) * ampK);
        const p = (ph[i] += dt * (3.4 + sp * 1.5) * cad);
        const y = T.height(x, z) + Math.abs(Math.sin(p)) * 0.05 * am;
        const c = Math.cos(h), s = Math.sin(h);
        const k = M.cursor++, o = k * 16;
        mat[o] = c; mat[o + 2] = -s; mat[o + 8] = s; mat[o + 10] = c; mat[o + 12] = x; mat[o + 13] = y; mat[o + 14] = z;
        an[k * 3] = p; an[k * 3 + 1] = am;
        an[k * 3 + 2] = i < aimRows ? v.aim * (melee ? 0.55 + 0.45 * Math.sin(time * (cav ? 7 : 5) + i * 1.3) : 1) : 0;
      }
      v.snap = false;

      if (v.gun) {
        const G = gunCount(u), GM = v.gun, gm = GM.mat;
        // each gun is swung round on its own ground: toward the road when moving, toward the front when halted
        const gt = march ? v.mh : u.f;
        if (snap) v.gh = gt; else v.gh += clamp(angDiff(gt, v.gh), -1.6 * dt, 1.6 * dt);
        const c = Math.cos(v.gh), s = Math.sin(v.gh);
        for (let g = 0; g < G; g++) {
          const lat = (g - (G - 1) / 2) * def.sx, rc = v.recoil[g];
          if (rc > 0) v.recoil[g] = Math.max(0, rc - dt * 1.2);
          const x = u.x + lat * rx - s * rc * 1.2, z = u.z + lat * rz - c * rc * 1.2;
          const k = GM.cursor++, o = k * 16;
          gm[o] = c; gm[o + 2] = -s; gm[o + 8] = s; gm[o + 10] = c; gm[o + 12] = x; gm[o + 13] = T.height(x, z); gm[o + 14] = z;
        }
      }

      // dust
      if (n > 0 && ((cav && u.st === ST.MOVING) || melee || routing) && Math.random() < dt * (melee ? 5 : 7)) {
        const i = (Math.random() * n) | 0;
        fx_.dust(px[i], T.height(px[i], pz[i]), pz[i]);
      }

      // banner
      const by = T.height(u.x, u.z) + (cav ? 4.4 : 3.4);
      const dist = Math.hypot(camPos.x - u.x, camPos.y - by, camPos.z - u.z);
      const sel = this.selection.has(u.id), hov = this.hoverId === u.id;
      const sc = clamp(dist * 0.038, 2.2, 70) * (hov ? 1.15 : 1);
      v.banner.position.set(u.x, by, u.z);
      v.banner.scale.set(sc * 1.33, sc, 1);
      const key = Math.ceil(u.men / u.maxMen * 25) + (routing ? 'r' : '') + (sel ? 's' : '') + (hov ? 'h' : '');
      if (key !== v.bannerKey) { v.bannerKey = key; this.drawBanner(v, sel, hov); }
    }
    for (const M of this.meshList) {
      M.mesh.count = M.cursor;
      M.mesh.instanceMatrix.needsUpdate = true;
      M.animAttr.needsUpdate = true;
    }
  }

  // ---------------------------------------------------------------- markers
  buildMarkers() {
    this.markers = [];
    this.markerCursor = 0;
    this.markerMats = {
      sel: new THREE.MeshBasicMaterial({ color: 0x66e05a, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide }),
      enemy: new THREE.MeshBasicMaterial({ color: 0xe84a3a, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide }),
      ghost: new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }),
      preview: new THREE.MeshBasicMaterial({ color: 0xffe680, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }),
    };
  }
  marker(kind, x, z, f, hw, dp) {
    let m = this.markers[this.markerCursor++];
    if (!m) {
      m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 12, 3), this.markerMats[kind]);
      m.frustumCulled = false; m.renderOrder = 2;
      this.scene.add(m); this.markers.push(m);
    }
    m.material = this.markerMats[kind]; m.visible = true;
    const T = this.terrain, pos = m.geometry.attributes.position;
    const fx = Math.sin(f), fz = Math.cos(f), rx = -fz, rz = fx;
    const W = (hw + 1.2) * 2, D = dp + 2.4;
    let k = 0;
    for (let j = 0; j <= 3; j++) for (let i = 0; i <= 12; i++) {
      const a = (i / 12 - 0.5) * W, b = (0.5 - j / 3) * D;
      const wx = x + a * rx + b * fx, wz = z + a * rz + b * fz;
      pos.setXYZ(k++, wx, T.height(wx, wz) + 0.3, wz);
    }
    pos.needsUpdate = true;
  }

  updateMarkers() {
    this.markerCursor = 0;
    const W = this.world;
    for (const id of this.selection) {
      const u = W.units[id];
      if (!u || u.st === ST.GONE) continue;
      this.marker('sel', u.x, u.z, u.f, u.hw, u.dp);
      if (u.ord && u.ord.k === 'move' && W.phase === 'battle' && Math.hypot(u.ord.x - u.x, u.ord.z - u.z) > 3) this.marker('ghost', u.ord.x, u.ord.z, u.ord.f, u.hw, u.dp);
      const tid = u.ord && u.ord.k === 'attack' ? u.ord.target : -1;
      if (tid >= 0) { const t = W.units[tid]; if (t && t.st !== ST.GONE) this.marker('enemy', t.x, t.z, t.f, t.hw, t.dp); }
    }
    if (this.hoverId >= 0) {
      const u = W.units[this.hoverId];
      if (u && u.st !== ST.GONE && u.side !== this.mySide && !(W.phase === 'deploy')) this.marker('enemy', u.x, u.z, u.f, u.hw, u.dp);
    }
    for (const p of this.preview) this.marker('preview', p.x, p.z, p.f, p.hw, p.dp);
    for (let i = this.markerCursor; i < this.markers.length; i++) this.markers[i].visible = false;
  }

  // ---------------------------------------------------------------- aim lines
  // Selected shooters show their firing arc (the same range and arc the simulation uses) and a line to their target.
  buildAim() {
    this.aims = [];
    this.aimCursor = 0;
    const mk = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
    this.aimMats = { arc: mk(0xffffff, 0.7), can: mk(0xffb347, 0.7), tgt: mk(0xff4a32, 0.9) };
    const idx = new Uint16Array((AIM_PTS - 1) * 6);
    for (let i = 0; i < AIM_PTS - 1; i++) idx.set([2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2], i * 6);
    this.aimIndex = new THREE.BufferAttribute(idx, 1);
  }

  // A ribbon draped over the ground through n samples of at(t, out) -> {x, z, nx, nz} (n = sideways unit vector).
  // Its width follows the distance to the camera so it stays a few pixels wide at any zoom.
  ribbon(kind, n, at) {
    let m = this.aims[this.aimCursor++];
    if (!m) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(AIM_PTS * 6), 3).setUsage(THREE.DynamicDrawUsage));
      g.setIndex(this.aimIndex);
      m = new THREE.Mesh(g, this.aimMats[kind]);
      m.frustumCulled = false; m.renderOrder = 3;
      this.scene.add(m); this.aims.push(m);
    }
    m.material = this.aimMats[kind]; m.visible = true;
    n = clamp(n, 2, AIM_PTS);
    const T = this.terrain, c = this.camera.position, pos = m.geometry.attributes.position, arr = pos.array;
    for (let i = 0; i < n; i++) {
      at(i / (n - 1), _a);
      const w = clamp(Math.hypot(c.x - _a.x, c.y - T.height(_a.x, _a.z), c.z - _a.z) * 0.0016, 0.12, 4);
      const ax = _a.x - _a.nx * w, az = _a.z - _a.nz * w, bx = _a.x + _a.nx * w, bz = _a.z + _a.nz * w, o = i * 6;
      arr[o] = ax; arr[o + 1] = T.height(ax, az) + 0.45; arr[o + 2] = az;
      arr[o + 3] = bx; arr[o + 4] = T.height(bx, bz) + 0.45; arr[o + 5] = bz;
    }
    pos.needsUpdate = true;
    m.geometry.setDrawRange(0, (n - 1) * 6);
  }
  aimSeg(kind, x0, z0, x1, z1) {
    const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
    this.ribbon(kind, Math.ceil(l / AIM_STEP) + 1, (t, o) => { o.x = x0 + dx * t; o.z = z0 + dz * t; o.nx = nx; o.nz = nz; });
  }
  aimArc(kind, cx, cz, r, a0, a1) {
    this.ribbon(kind, Math.ceil((a1 - a0) * r / AIM_STEP) + 1, (t, o) => {
      const a = a0 + (a1 - a0) * t;
      o.nx = Math.sin(a); o.nz = Math.cos(a); o.x = cx + o.nx * r; o.z = cz + o.nz * r;
    });
  }

  updateAim() {
    this.aimCursor = 0;
    const W = this.world;
    // fade the arcs as the selection grows so a whole army's worth does not bury the field
    this.aimMats.arc.opacity = this.aimMats.can.opacity = clamp(0.95 - 0.07 * this.selection.size, 0.3, 0.8);
    for (const id of this.selection) {
      const u = W.units[id];
      if (!u || u.def.range <= 0 || u.st === ST.GONE || u.st === ST.ROUTING) continue;
      const def = u.def, R = def.range, x = u.x, z = u.z;
      if (u.sq) this.aimArc('arc', x, z, R, 0, Math.PI * 2);   // a square shoots all round
      else {
        const arc = def.cls === 'art' ? ART_ARC : ARC, a0 = u.f - arc, a1 = u.f + arc;
        this.aimSeg('arc', x, z, x + Math.sin(a0) * R, z + Math.cos(a0) * R);
        this.aimSeg('arc', x, z, x + Math.sin(a1) * R, z + Math.cos(a1) * R);
        this.aimArc('arc', x, z, R, a0, a1);
        if (def.canister) this.aimArc('can', x, z, def.canister, a0, a1);
      }
      const t = u.tgt >= 0 ? W.units[u.tgt] : null;
      if (t && t.st !== ST.GONE) this.aimSeg('tgt', x, z, t.x, t.z);
    }
    for (let i = this.aimCursor; i < this.aims.length; i++) this.aims[i].visible = false;
  }

  // ---------------------------------------------------------------- events -> effects
  handleEvents(events) {
    const T = this.terrain, fx_ = this.effects, sfx = this.sfx, W = this.world;
    for (const e of events) {
      if (e[0] === 'v') {
        const v = this.views[e[1]]; if (!v) continue;
        const u = v.u;
        v.fireUntil = this.time + 1.5;
        const puffs = Math.min(e[3], 34);
        for (let k = 0; k < puffs; k++) {
          fx_.later(Math.random() * 0.6, () => {
            if (u.st === ST.GONE) return;
            let f = u.f, a = (Math.random() - 0.5) * 2 * u.hw, b = u.dp / 2 + 0.6;
            if (u.sq) { f += ((Math.random() * 4) | 0) * Math.PI / 2; b = u.hw + 0.6; a *= 0.8; }
            const fx = Math.sin(f), fz = Math.cos(f);
            const x = u.x + a * -fz + b * fx, z = u.z + a * fx + b * fz;
            fx_.musket(x, T.height(x, z) + 1.5, z, fx, fz);
          });
        }
        if (sfx) sfx.volley(e[3], this.audibility(u.x, u.z));
      } else if (e[0] === 'c') {
        const v = this.views[e[1]]; if (!v) continue;
        const u = v.u, g = e[2], ix = e[4], iz = e[5], flight = e[6], can = e[7];
        fx_.later(e[3], () => {
          if (u.st === ST.GONE) return;
          const G = gunCount(u), lat = (Math.min(g, G - 1) - (G - 1) / 2) * u.def.sx;
          const fx = Math.sin(u.f), fz = Math.cos(u.f);
          const gx = u.x + lat * -fz + fx * 1.4, gz = u.z + lat * fx + fz * 1.4, gy = T.height(gx, gz) + 1.05;
          fx_.cannon(gx, gy, gz, fx, fz);
          v.recoil[Math.min(g, 7)] = 1;
          if (sfx) sfx.cannon(this.audibility(gx, gz));
          if (can) {
            for (let k = 0; k < 7; k++) fx_.later(0.15 + Math.random() * 0.1, () => { const x = ix + (Math.random() - 0.5) * 22, z = iz + (Math.random() - 0.5) * 22; fx_.dirt(x, T.height(x, z), z, 3, false); });
          } else {
            const iy = T.height(ix, iz);
            fx_.ball(gx, gy, gz, ix, iy, iz, flight, () => {
              fx_.dirt(ix, iy, iz, 14, true);
              const dx = ix - gx, dz = iz - gz, l = Math.hypot(dx, dz) || 1;
              const bx = ix + dx / l * 14, bz = iz + dz / l * 14;
              fx_.ball(ix, iy + 0.2, iz, bx, T.height(bx, bz) + 0.2, bz, 0.25, () => fx_.dirt(bx, T.height(bx, bz), bz, 6, false));
            });
          }
        });
      } else if (e[0] === 'm') {
        const a = W.units[e[1]]; if (a && sfx) sfx.melee(this.audibility(a.x, a.z));
      }
    }
  }

  audibility(x, z) {
    const c = this.camera.position;
    const d = Math.hypot(c.x - x, c.y - this.terrain.height(x, z), c.z - z);
    return clamp(1.25 - d / 620, 0.04, 1);
  }

  // ---------------------------------------------------------------- camera & picking
  applyCamera() {
    const c = this.cam, T = this.terrain;
    const lim = MAP.half + 120;
    c.tx = clamp(c.tx, -lim, lim); c.tz = clamp(c.tz, -lim, lim);
    c.pitch = clamp(c.pitch, 0.14, 1.5); c.dist = clamp(c.dist, 14, 1100);
    const gy = T.height(c.tx, c.tz);
    c.ty += (gy - c.ty) * 0.2;
    const ch = Math.cos(c.pitch) * c.dist, cy = Math.sin(c.pitch) * c.dist;
    let x = c.tx - Math.sin(c.yaw) * ch, z = c.tz - Math.cos(c.yaw) * ch, y = c.ty + cy;
    const floor = T.height(x, z) + 3;
    if (y < floor) y = floor;
    this.camera.position.set(x, y, z);
    this.camera.lookAt(c.tx, c.ty + 1.5, c.tz);
    this.sky.position.copy(this.camera.position);
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.effects.setViewport(h * this.renderer.getPixelRatio(), this.camera.fov);
    this.w = w; this.h = h;
  }

  // ground point under a screen position (ray-march the heightfield)
  groundAt(sx, sy, out) {
    const T = this.terrain, cam = this.camera;
    _v.set((sx / this.w) * 2 - 1, -(sy / this.h) * 2 + 1, 0.5).unproject(cam).sub(cam.position).normalize();
    const ox = cam.position.x, oy = cam.position.y, oz = cam.position.z;
    let t = 0, prev = 0;
    for (let i = 0; i < 400; i++) {
      const x = ox + _v.x * t, y = oy + _v.y * t, z = oz + _v.z * t;
      if (y < T.height(x, z)) {
        let lo = prev, hi = t;
        for (let k = 0; k < 10; k++) { const m = (lo + hi) / 2; if (oy + _v.y * m < T.height(ox + _v.x * m, oz + _v.z * m)) hi = m; else lo = m; }
        out.x = ox + _v.x * hi; out.z = oz + _v.z * hi; out.y = oy + _v.y * hi;
        return Math.abs(out.x) < T.half && Math.abs(out.z) < T.half;
      }
      prev = t; t += Math.max(1.5, t * 0.02);
      if (t > 5000) break;
    }
    return false;
  }

  toScreen(x, y, z, out) {
    _v.set(x, y, z).project(this.camera);
    out.x = (_v.x + 1) / 2 * this.w; out.y = (1 - _v.y) / 2 * this.h; out.vis = _v.z < 1 && _v.z > -1;
    return out;
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    this.time += dt;
    this.deployLine.visible = this.world.phase === 'deploy';
    this.applyCamera();
    this.camera.updateMatrixWorld();
    this.updateSoldiers(dt);
    this.updateMarkers();
    this.updateAim();
    this.effects.update(dt);
    this.renderer.render(this.scene, this.camera);
  }
}
