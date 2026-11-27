// Low-poly procedural models (merged boxes with vertex colours).
// All models face +Z, feet at y = 0. The aRig attribute drives the vertex-shader
// animation: (legSwingSign, legPivotY, weaponFlag, weaponPivotY).
import * as THREE from '../vendor/three.module.min.js';

const SKIN = 0xd8a886, PACK = 0x4a3626, WOOD = 0x3b2a1c, STEEL = 0xc4c7cf, BLACK = 0x17171c;

class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.rig = []; }
  add(geo, color, rig) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    const c = new THREE.Color(color);
    rig = rig || [0, 0, 0, 0];
    for (let i = 0; i < p.length; i += 3) {
      this.pos.push(p[i], p[i + 1], p[i + 2]);
      this.nor.push(n[i], n[i + 1], n[i + 2]);
      this.col.push(c.r, c.g, c.b);
      this.rig.push(rig[0], rig[1], rig[2], rig[3]);
    }
    return this;
  }
  box(w, h, d, x, y, z, color, rig) {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z);
    return this.add(g, color, rig);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aRig', new THREE.Float32BufferAttribute(this.rig, 4));
    return g;
  }
}

function hat(b, st, y, z) {
  const hc = st.hatCol, pl = st.plume;
  switch (st.hat) {
    case 'bearskin':
      b.box(0.27, 0.42, 0.27, 0, y + 0.2, z, hc);
      b.box(0.06, 0.2, 0.06, 0.13, y + 0.28, z, pl);
      break;
    case 'bicorne':
      b.box(0.56, 0.15, 0.16, 0, y + 0.08, z, hc);
      b.box(0.2, 0.1, 0.18, 0, y + 0.18, z, hc);
      b.box(0.07, 0.1, 0.07, 0, y + 0.25, z, pl);
      break;
    case 'helmet':
      b.box(0.23, 0.2, 0.25, 0, y + 0.09, z, hc);
      b.box(0.06, 0.16, 0.42, 0, y + 0.24, z - 0.06, pl);
      break;
    case 'busby':
      b.box(0.25, 0.3, 0.25, 0, y + 0.14, z, hc);
      b.box(0.06, 0.2, 0.06, 0, y + 0.38, z + 0.08, pl);
      break;
    default: // shako
      b.box(0.23, 0.25, 0.23, 0, y + 0.12, z, hc);
      b.box(0.07, 0.17, 0.07, 0, y + 0.33, z + 0.08, pl);
  }
}

export function infantryGeo(st, noMusket) {
  const b = new Builder();
  const legCol = st.kilt ? 0xe6e0d0 : st.legs;
  b.box(0.17, 0.82, 0.19, 0.11, 0.41, 0, legCol, [1, 0.82, 0, 0]);
  b.box(0.17, 0.82, 0.19, -0.11, 0.41, 0, legCol, [-1, 0.82, 0, 0]);
  b.box(0.19, 0.2, 0.22, 0.11, 0.1, 0.015, BLACK, [1, 0.82, 0, 0]);
  b.box(0.19, 0.2, 0.22, -0.11, 0.1, 0.015, BLACK, [-1, 0.82, 0, 0]);
  if (st.kilt) b.box(0.46, 0.4, 0.3, 0, 0.72, 0, st.legs);
  b.box(0.46, 0.62, 0.26, 0, 1.12, 0, st.coat);                    // torso
  if (st.belts !== undefined) {                                     // cross-belts / lapels
    b.box(0.07, 0.56, 0.02, 0.1, 1.13, 0.135, st.belts);
    b.box(0.07, 0.56, 0.02, -0.1, 1.13, 0.135, st.belts);
  }
  if (st.facing !== undefined) b.box(0.3, 0.07, 0.27, 0, 1.4, 0, st.facing); // collar
  b.box(0.13, 0.56, 0.15, 0.295, 1.13, 0, st.arms || st.coat);
  b.box(0.13, 0.56, 0.15, -0.295, 1.13, 0.03, st.arms || st.coat);
  b.box(0.21, 0.23, 0.21, 0, 1.56, 0, SKIN);                      // head
  hat(b, st, 1.67, 0);
  b.box(0.32, 0.3, 0.15, 0, 1.2, -0.2, PACK);
  if (!noMusket) {
    const r = [0, 0, 1, 1.3];
    b.box(0.055, 1.25, 0.055, -0.3, 1.45, 0.12, WOOD, r);
    b.box(0.03, 0.42, 0.03, -0.3, 2.28, 0.12, STEEL, r);
  }
  return b.build();
}

export function cavalryGeo(st) {
  const b = new Builder();
  const hc = st.horse, dark = new THREE.Color(hc).multiplyScalar(0.55).getHex();
  b.box(0.52, 0.58, 1.55, 0, 1.12, 0, hc);                         // body
  b.box(0.26, 0.62, 0.34, 0, 1.6, 0.78, hc);                       // neck
  b.box(0.22, 0.26, 0.5, 0, 1.86, 1.08, hc);                       // head
  b.box(0.1, 0.5, 0.1, 0, 1.15, -0.82, dark);                      // tail
  b.box(0.08, 0.4, 0.3, 0, 1.78, 0.6, dark);                       // mane
  const lp = 0.9;
  b.box(0.14, 0.9, 0.15, 0.18, 0.45, 0.58, hc, [1, lp, 0, 0]);
  b.box(0.14, 0.9, 0.15, -0.18, 0.45, 0.58, hc, [-1, lp, 0, 0]);
  b.box(0.14, 0.9, 0.15, 0.18, 0.45, -0.6, hc, [-1, lp, 0, 0]);
  b.box(0.14, 0.9, 0.15, -0.18, 0.45, -0.6, hc, [1, lp, 0, 0]);
  b.box(0.56, 0.1, 0.6, 0, 1.44, -0.05, st.coat);                  // saddle cloth
  // rider
  b.box(0.15, 0.6, 0.22, 0.32, 1.25, 0.02, st.legs);
  b.box(0.15, 0.6, 0.22, -0.32, 1.25, 0.02, st.legs);
  b.box(0.44, 0.6, 0.26, 0, 1.78, -0.02, st.coat);
  b.box(0.13, 0.5, 0.15, 0.285, 1.8, 0.02, st.arms || st.coat);
  b.box(0.13, 0.5, 0.15, -0.285, 1.8, 0.05, st.arms || st.coat);
  b.box(0.21, 0.23, 0.21, 0, 2.2, 0, SKIN);
  hat(b, st, 2.31, 0);
  b.box(0.04, 0.95, 0.06, -0.33, 2.25, 0.12, STEEL, [0, 0, 1, 1.85]); // sabre
  return b.build();
}

export function cannonGeo(st) {
  const b = new Builder();
  const barrel = new THREE.CylinderGeometry(0.11, 0.15, 2.0, 10);
  barrel.rotateX(Math.PI / 2); barrel.translate(0, 1.0, 0.45);
  b.add(barrel, 0xa8873a);
  for (const s of [-1, 1]) {
    const w = new THREE.CylinderGeometry(0.72, 0.72, 0.1, 14);
    w.rotateZ(Math.PI / 2); w.translate(s * 0.78, 0.72, 0);
    b.add(w, st.carriage);
    const hub = new THREE.CylinderGeometry(0.14, 0.14, 0.2, 8);
    hub.rotateZ(Math.PI / 2); hub.translate(s * 0.8, 0.72, 0);
    b.add(hub, 0x2a2a2a);
  }
  b.box(1.6, 0.14, 0.16, 0, 0.72, 0, st.carriage);                 // axle
  const trail = new THREE.BoxGeometry(0.3, 0.2, 2.5);
  trail.rotateX(-0.27); trail.translate(0, 0.45, -1.15);
  b.add(trail, st.carriage);
  b.box(0.5, 0.26, 0.9, 0, 0.84, 0.1, st.carriage);
  return b.build();
}

export function corpseGeo(coat, legs) {
  const b = new Builder();
  b.box(0.46, 0.2, 0.62, 0, 0.12, 0.3, coat);
  b.box(0.38, 0.16, 0.8, 0, 0.1, -0.4, legs);
  b.box(0.2, 0.18, 0.2, 0, 0.12, 0.72, SKIN);
  b.box(0.12, 0.14, 0.5, 0.33, 0.1, 0.35, coat);
  return b.build();
}
export function horseCorpseGeo() {
  const b = new Builder();
  b.box(1.5, 0.5, 0.6, 0, 0.26, 0, 0xffffff);
  b.box(0.6, 0.24, 0.26, 0.95, 0.14, 0.2, 0xffffff);
  b.box(0.8, 0.14, 0.14, -0.3, 0.1, -0.5, 0xffffff);
  b.box(0.8, 0.14, 0.14, 0.4, 0.1, -0.5, 0xffffff);
  return b.build();
}

export function treeGeos() {
  const conifer = new Builder();
  const t1 = new THREE.CylinderGeometry(0.22, 0.32, 2.4, 5, 1, true); t1.translate(0, 1.2, 0);
  conifer.add(t1, 0x4d3a26);
  for (let i = 0; i < 3; i++) {
    const c = new THREE.ConeGeometry(2.3 - i * 0.55, 3.4, 6, 1, true); c.translate(0, 3.2 + i * 2.0, 0);
    conifer.add(c, i === 0 ? 0x27482a : i === 1 ? 0x2d5230 : 0x345c36);
  }
  const broad = new Builder();
  const t2 = new THREE.CylinderGeometry(0.28, 0.42, 3.4, 5, 1, true); t2.translate(0, 1.7, 0);
  broad.add(t2, 0x4f3d2a);
  const blobs = [[0, 5.6, 0, 2.9], [1.5, 4.7, 0.6, 2.0], [-1.3, 4.9, -0.7, 2.1], [0.2, 4.6, -1.5, 1.8]];
  blobs.forEach(([x, y, z, r], i) => {
    const s = new THREE.IcosahedronGeometry(r, 0); s.scale(1, 0.8, 1); s.translate(x, y, z);
    broad.add(s, i === 0 ? 0x4a7a35 : i === 1 ? 0x427030 : 0x3a652c);
  });
  return [conifer.build(), broad.build()];
}

// Shared soldier material: Lambert + vertex-shader leg swing / weapon lowering.
export function soldierMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aRig;\nattribute vec3 aAnim;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (aRig.x != 0.0) {
          float th = aRig.x * sin(aAnim.x) * aAnim.y * 0.62;
          float c = cos(th), s = sin(th);
          vec3 q = transformed - vec3(0.0, aRig.y, 0.0);
          transformed = vec3(q.x, q.y * c - q.z * s, q.y * s + q.z * c) + vec3(0.0, aRig.y, 0.0);
        }
        if (aRig.z > 0.5) {
          float th = aAnim.z * 1.38;
          float c = cos(th), s = sin(th);
          vec3 q = transformed - vec3(0.0, aRig.w, 0.1);
          transformed = vec3(q.x, q.y * c - q.z * s, q.y * s + q.z * c) + vec3(0.0, aRig.w, 0.1);
        }`);
  };
  m.customProgramCacheKey = () => 'soldier-rig-v1';
  return m;
}
