// Powder smoke, muzzle flashes, cannonballs and dirt.
import * as THREE from '../vendor/three.module.min.js';

const MAXP = 12000;

export class Effects {
  constructor(scene, terrain, fogColor) {
    this.terrain = terrain;
    this.n = 0;
    this.pos = new Float32Array(MAXP * 3);
    this.vel = new Float32Array(MAXP * 3);
    this.col = new Float32Array(MAXP * 4);
    this.size = new Float32Array(MAXP);
    this.meta = new Float32Array(MAXP * 8); // age, life, size0, size1, alpha0, gravity, drag, _
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.uniforms = { uScale: { value: 600 }, uFog: { value: new THREE.Color(fogColor) }, uFogNear: { value: 500 }, uFogFar: { value: 2400 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: `
        attribute vec4 aColor; attribute float aSize;
        uniform float uScale; uniform float uFogNear; uniform float uFogFar;
        varying vec4 vColor; varying float vFog;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 2.5, 420.0);
          vColor = aColor;
          vFog = smoothstep(uFogNear, uFogFar, -mv.z);
        }`,
      fragmentShader: `
        uniform vec3 uFog; varying vec4 vColor; varying float vFog;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.12, d) * vColor.a;
          if (a < 0.004) discard;
          gl_FragColor = vec4(mix(vColor.rgb, uFog, vFog), a);
        }`,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    this.geo = g;

    // cannonballs
    this.balls = [];
    this.ballMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0x1a1a1a }), 64);
    this.ballMesh.count = 0; this.ballMesh.frustumCulled = false;
    scene.add(this.ballMesh);
    this.queue = [];   // delayed emissions: {t, fn}
    this.time = 0;
    this.wind = [1.1, 0, 0.45];
    this._m = new THREE.Matrix4();
  }

  setViewport(h, fovDeg) { this.uniforms.uScale.value = h / (2 * Math.tan((fovDeg * Math.PI / 180) / 2)); }

  spawn(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav, drag) {
    if (this.n >= MAXP) return;
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = a;
    const m = i * 8;
    this.meta[m] = 0; this.meta[m + 1] = life; this.meta[m + 2] = s0; this.meta[m + 3] = s1;
    this.meta[m + 4] = a; this.meta[m + 5] = grav || 0; this.meta[m + 6] = drag === undefined ? 1.2 : drag;
    this.size[i] = s0;
  }

  later(delay, fn) { this.queue.push({ t: this.time + delay, fn }); }

  // one musket: flash + smoke puff drifting forward
  musket(x, y, z, fx, fz) {
    const R = Math.random;
    const sp = 3 + R() * 4, g = 0.8 + R() * 0.14;
    this.spawn(x + fx * 1.2, y, z + fz * 1.2, fx * sp + (R() - 0.5), 0.3 + R() * 0.5, fz * sp + (R() - 0.5), 6 + R() * 5, 1.3, 5 + R() * 3, g, g, g, 0.4, -0.02, 1.4);
    this.spawn(x + fx * 1.3, y, z + fz * 1.3, fx * 2, 0, fz * 2, 0.07 + R() * 0.05, 1.6, 0.6, 1, 0.85, 0.45, 1, 0, 0);
  }

  cannon(x, y, z, fx, fz) {
    const R = Math.random;
    for (let i = 0; i < 12; i++) {
      const sp = 3 + R() * 11, g = 0.82 + R() * 0.14;
      this.spawn(x + fx * 2, y, z + fz * 2, fx * sp + (R() - 0.5) * 3, 0.4 + R() * 1.4, fz * sp + (R() - 0.5) * 3, 8 + R() * 6, 2, 8 + R() * 5, g, g, g, 0.27, -0.03, 1.1);
    }
    this.spawn(x + fx * 2.6, y, z + fz * 2.6, fx * 4, 0, fz * 4, 0.12, 5, 2, 1, 0.8, 0.4, 1, 0, 0);
  }

  dirt(x, y, z, n, big) {
    const R = Math.random;
    for (let i = 0; i < n; i++) {
      const a = R() * 6.283, sp = 1 + R() * (big ? 5 : 2.5);
      this.spawn(x, y + 0.2, z, Math.cos(a) * sp, 3 + R() * (big ? 8 : 3), Math.sin(a) * sp, 0.9 + R() * 0.9, 0.5 + R() * 0.6, 1.6 + R() * 1.5, 0.33, 0.25, 0.15, 0.9, 12, 0.3);
    }
    if (big) for (let i = 0; i < 4; i++) this.spawn(x, y + 0.5, z, (R() - 0.5) * 2, 0.8 + R(), (R() - 0.5) * 2, 3 + R() * 2, 1.5, 5, 0.55, 0.47, 0.36, 0.4, 0, 1);
  }

  dust(x, y, z) {
    const R = Math.random;
    this.spawn(x, y + 0.3, z, (R() - 0.5), 0.3 + R() * 0.4, (R() - 0.5), 2.5 + R() * 2, 1, 3.5 + R() * 2, 0.62, 0.55, 0.42, 0.22, 0, 1);
  }

  ball(x0, y0, z0, x1, y1, z1, flight, onLand) {
    if (this.balls.length >= 64) return;
    this.balls.push({ x0, y0, z0, x1, y1, z1, px: x0, py: y0, pz: z0, t: 0, flight: Math.max(0.1, flight), apex: Math.hypot(x1 - x0, z1 - z0) * 0.035, onLand });
  }

  // pale smoke streak left behind a ball between two positions, so the shot can be followed by eye
  trail(x0, y0, z0, x1, y1, z1) {
    const R = Math.random;
    const d = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
    const n = Math.min(40, Math.ceil(d / 1.5));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      this.spawn(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t,
        (R() - 0.5) * 0.5, (R() - 0.5) * 0.3, (R() - 0.5) * 0.5, 1 + R() * 0.4, 1.9, 3.2, 0.97, 0.95, 0.9, 0.85, 0, 0.6);
    }
  }

  update(dt) {
    this.time += dt;
    if (this.queue.length) {
      const keep = [];
      for (const q of this.queue) { if (q.t <= this.time) q.fn(); else keep.push(q); }
      this.queue = keep;
    }
    const pos = this.pos, vel = this.vel, col = this.col, meta = this.meta, size = this.size, w = this.wind;
    let i = 0;
    while (i < this.n) {
      const m = i * 8;
      const age = (meta[m] += dt), life = meta[m + 1];
      if (age >= life) {           // swap-remove
        const l = --this.n;
        if (l !== i) {
          pos.copyWithin(i * 3, l * 3, l * 3 + 3); vel.copyWithin(i * 3, l * 3, l * 3 + 3);
          col.copyWithin(i * 4, l * 4, l * 4 + 4); meta.copyWithin(m, l * 8, l * 8 + 8); size[i] = size[l];
        }
        continue;
      }
      const k = age / life, grav = meta[m + 5], drag = meta[m + 6];
      const dmp = Math.max(0, 1 - drag * dt);
      const p = i * 3;
      if (grav <= 0) { // smoke: slows, then drifts with the wind
        vel[p] = vel[p] * dmp + w[0] * drag * dt; vel[p + 2] = vel[p + 2] * dmp + w[2] * drag * dt;
        vel[p + 1] = vel[p + 1] * dmp - grav * 20 * dt * 0.5;
      } else { vel[p] *= dmp; vel[p + 2] *= dmp; vel[p + 1] -= grav * dt; }
      pos[p] += vel[p] * dt; pos[p + 1] += vel[p + 1] * dt; pos[p + 2] += vel[p + 2] * dt;
      size[i] = meta[m + 2] + (meta[m + 3] - meta[m + 2]) * Math.sqrt(k);
      const fadeIn = life > 1 ? Math.min(1, age / 0.25) : 1;
      col[i * 4 + 3] = meta[m + 4] * (1 - k) * (1 - k * 0.3) * fadeIn;
      i++;
    }
    // cannonballs (each leaves a smoke trail; landing callbacks may launch a bounce, so swap the list first)
    let bi = 0;
    const flying = this.balls, keepB = this.balls = [];
    for (const b of flying) {
      b.t += dt;
      const k = b.t / b.flight;
      if (k >= 1) { this.trail(b.px, b.py, b.pz, b.x1, b.y1, b.z1); if (b.onLand) b.onLand(); continue; }
      const x = b.x0 + (b.x1 - b.x0) * k, z = b.z0 + (b.z1 - b.z0) * k;
      const y = b.y0 + (b.y1 - b.y0) * k + 4 * b.apex * k * (1 - k);
      this.trail(b.px, b.py, b.pz, x, y, z);
      b.px = x; b.py = y; b.pz = z;
      this._m.makeTranslation(x, y, z);
      this.ballMesh.setMatrixAt(bi++, this._m);
      keepB.push(b);
    }
    this.ballMesh.count = bi;
    this.ballMesh.instanceMatrix.needsUpdate = true;

    const g = this.geo;
    g.setDrawRange(0, this.n);
    g.attributes.position.needsUpdate = true; g.attributes.aColor.needsUpdate = true; g.attributes.aSize.needsUpdate = true;
  }
}
