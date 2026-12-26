// world.js — 시드(숫자) 하나로 행성을 만든다. 같은 시드면 두 화면의 지형이 똑같다.
//   planetData(seed) : 높이·바위·수정 자리 같은 "값"만 (호스트 계산에도 씀)
//   buildWorld(scene, data) : 그 값으로 3D 물체를 만든다
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iz, s) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, z, s) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, s), b = hash2(ix + 1, iz, s), c = hash2(ix, iz + 1, s), d = hash2(ix + 1, iz + 1, s);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const BASE_HALF = { x: 9.6, z: 4.2 }; // 기지 건물 크기(절반)
export const WORLD_R = 70;                   // 걸어 다닐 수 있는 반지름

const PALETTES = [
  { name: "보랏빛", sky: [0x120a2e, 0x5a3c8f], neb: [0x8a4fd8, 0x3fa9ff], fog: 0x3a2c5c, low: 0x5e5463, high: 0x9a8c94, dust: 0xb9a69b, rock: 0x4a4250, crystal: [0x5fe3ff, 0xd46bff], sun: 0xffe2cc, amb: 0x9a88e0 },
  { name: "청록빛", sky: [0x04141f, 0x1d6a78], neb: [0x2fd6a0, 0x3f7aff], fog: 0x18424c, low: 0x46564f, high: 0x8aa398, dust: 0xa3baa9, rock: 0x3a4744, crystal: [0x7dffb5, 0x58b8ff], sun: 0xe6fff6, amb: 0x6bb6c4 },
  { name: "붉은빛", sky: [0x22070c, 0x8a3a28], neb: [0xff7a3a, 0xc23a8a], fog: 0x58291f, low: 0x6e4234, high: 0xad7a5a, dust: 0xc9a07c, rock: 0x553328, crystal: [0xffb347, 0xff5fa2], sun: 0xffe2b4, amb: 0xc8806e },
  { name: "얼음빛", sky: [0x070d28, 0x46679e], neb: [0x7ab8ff, 0xb08aff], fog: 0x30426a, low: 0x707a8c, high: 0xc3cbda, dust: 0xdadfe9, rock: 0x555d70, crystal: [0xa8e8ff, 0xb9a2ff], sun: 0xf2f6ff, amb: 0x8ea4dc },
];
const SYL = ["케", "플", "라", "노", "바", "시", "리", "온", "타", "루", "미", "제", "로", "카", "베", "스"];

export function planetData(seed) {
  seed = (Number(seed) >>> 0) || 1;
  const rnd = mulberry32(seed);
  const pal = PALETTES[Math.floor(rnd() * PALETTES.length)];
  const name = SYL[Math.floor(rnd() * SYL.length)] + SYL[Math.floor(rnd() * SYL.length)] + SYL[Math.floor(rnd() * SYL.length)] + "-" + (1 + Math.floor(rnd() * 98));
  const s1 = seed % 100003;

  const craters = [];
  for (let i = 0; i < 8; i++) {
    const a = rnd() * Math.PI * 2, r = 26 + rnd() * 40;
    craters.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, r: 3 + rnd() * 5, d: 0.7 + rnd() * 1.3 });
  }

  function height(x, z) {
    let h = 0, amp = 1, f = 1 / 26;
    for (let o = 0; o < 4; o++) { h += (vnoise(x * f, z * f, s1 + o * 131) - 0.5) * 2 * amp; amp *= 0.5; f *= 2.1; }
    h *= 1.8;
    for (const c of craters) {
      const d = Math.hypot(x - c.x, z - c.z) / c.r;
      if (d < 1) h += c.d * (d * d - 1 + 0.45 * d * d * d * d);
      else if (d < 1.35) h += c.d * 0.45 * (1 - (d - 1) / 0.35);
    }
    const r = Math.hypot(x, z);
    h *= smooth(15, 30, r);                                  // 기지 둘레는 평평하게
    const m = smooth(64, 88, r);                             // 바깥은 산으로 막힌다
    h += m * m * 22 * (0.6 + 0.8 * vnoise(x / 10, z / 10, s1 + 77));
    return h;
  }

  const big = [];
  for (let tries = 0; big.length < 9 && tries < 300; tries++) {
    const a = rnd() * Math.PI * 2, r = 30 + rnd() * 36, s = 2.2 + rnd() * 3.2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (big.some((b) => Math.hypot(b.x - x, b.z - z) < b.s + s + 7)) continue;
    big.push({ x, z, s, rot: rnd() * Math.PI * 2, k: Math.floor(rnd() * 1e9) });
  }
  const crystals = [];
  for (let tries = 0; crystals.length < 26 && tries < 400; tries++) {
    const a = rnd() * Math.PI * 2, r = 17 + rnd() * 52, s = 0.6 + rnd() * 1.7;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (big.some((b) => Math.hypot(b.x - x, b.z - z) < b.s + 3)) continue;
    if (crystals.some((c) => Math.hypot(c.x - x, c.z - z) < 4)) continue;
    crystals.push({ x, z, s, c: rnd() < 0.55 ? 0 : 1, k: Math.floor(rnd() * 1e9) });
  }
  const rocks = [];
  for (let tries = 0; rocks.length < 90 && tries < 600; tries++) {
    const a = rnd() * Math.PI * 2, r = 12 + rnd() * 62, s = 0.25 + rnd() * rnd() * 1.4;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < 12 && Math.abs(z) < 7) continue;
    if (big.some((b) => Math.hypot(b.x - x, b.z - z) < b.s + 1)) continue;
    rocks.push({ x, z, s, rot: rnd() * 6.28, v: Math.floor(rnd() * 4) });
  }
  const colliders = [
    ...big.map((b) => ({ x: b.x, z: b.z, r: b.s * 1.05 })),
    ...crystals.filter((c) => c.s > 1.3).map((c) => ({ x: c.x, z: c.z, r: c.s * 0.55 })),
  ];
  return { seed, pal, name, height, big, crystals, rocks, colliders };
}

/* ---------------- 3D 물체 ---------------- */

function std(color, o = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0.05, ...o });
}

function rockGeo(k, detail = 0, amount = 0.5) {
  const r = mulberry32(k);
  const g = new THREE.IcosahedronGeometry(1, detail);
  const a = g.attributes.position;
  const map = new Map();
  for (let i = 0; i < a.count; i++) {
    const key = `${a.getX(i).toFixed(3)},${a.getY(i).toFixed(3)},${a.getZ(i).toFixed(3)}`;
    let j = map.get(key);
    if (j === undefined) { j = 1 - amount / 2 + r() * amount; map.set(key, j); }
    a.setXYZ(i, a.getX(i) * j, a.getY(i) * j, a.getZ(i) * j);
  }
  g.computeVertexNormals();
  return g;
}

function crystalGeo() {
  const prism = new THREE.CylinderGeometry(0.62, 1, 1, 6, 1);
  prism.translate(0, 0.5, 0);
  const tip = new THREE.ConeGeometry(0.62, 0.45, 6, 1);
  tip.translate(0, 1.225, 0);
  return mergeGeometries([prism.toNonIndexed(), tip.toNonIndexed()]);
}

function buildSky(group, P) {
  const pal = P.pal;
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(pal.sky[0]) }, bottom: { value: new THREE.Color(pal.sky[1]) },
      neb1: { value: new THREE.Color(pal.neb[0]) }, neb2: { value: new THREE.Color(pal.neb[1]) },
      seed: { value: (P.seed % 997) / 37 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 bottom; uniform vec3 neb1; uniform vec3 neb2; uniform float seed;
      varying vec3 vDir;
      float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float fbm(vec3 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
      void main(){
        float h = clamp(vDir.y, -0.2, 1.0);
        vec3 col = mix(bottom, top, smoothstep(-0.05, 0.65, h));
        float n = fbm(vDir * 2.6 + seed);
        float band = smoothstep(0.42, 0.8, n) * smoothstep(-0.05, 0.35, h);
        col += mix(neb1, neb2, fbm(vDir * 4.5 + seed * 1.7)) * band * 0.5;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  group.add(new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), mat));

  const rnd = mulberry32(P.seed ^ 0x5bd1e995);
  const pts = [];
  for (let i = 0; i < 1400; i++) {
    const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2;
    const y = Math.abs(u) * 0.95 + 0.02, rr = Math.sqrt(1 - y * y);
    pts.push(Math.cos(th) * rr * 400, y * 400, Math.sin(th) * rr * 400);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  group.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 })));

  const moon = new THREE.Mesh(new THREE.IcosahedronGeometry(26, 2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.neb[1]).lerp(new THREE.Color(0xffffff), 0.5), fog: false }));
  const ma = rnd() * Math.PI * 2;
  moon.position.set(Math.cos(ma) * 330, 120 + rnd() * 60, Math.sin(ma) * 330);
  group.add(moon);
}

function buildBase(group) {
  const base = new THREE.Group();
  group.add(base);
  const metal = std(0x8b9099, { roughness: 0.6, metalness: 0.35 });
  const metalDark = std(0x50555e, { roughness: 0.6, metalness: 0.4 });
  const trim = std(0x33373e, { roughness: 0.5, metalness: 0.5 });
  const orange = std(0xe2802f, { emissive: 0x6a2a00, emissiveIntensity: 0.6 });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0x9fe8ff, emissive: 0x5fd6ff, emissiveIntensity: 1.6 });
  const warnMat = new THREE.MeshStandardMaterial({ color: 0xff5a3a, emissive: 0xff3a1a, emissiveIntensity: 0.2 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fdcff, emissive: 0x2a6a9a, emissiveIntensity: 0.5, transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.2, depthWrite: false });
  const wire = new THREE.MeshBasicMaterial({ color: 0xbfeaff, wireframe: true, transparent: true, opacity: 0.35 });
  const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; base.add(o); return o; };

  box(19.2, 3.2, 8.4, metal, 0, 1.6, 0);            // 본체
  box(19.6, 0.35, 8.8, trim, 0, 3.3, 0);            // 지붕 테두리
  box(19.6, 0.5, 8.8, metalDark, 0, 0.25, 0);       // 바닥 테두리
  for (const x of [-9.1, -4.2, 0, 4.2, 9.1]) box(1.0, 3.7, 0.7, metalDark, x, 1.85, 4.35);
  for (const x of [-9.1, 9.1]) box(0.8, 3.7, 8.6, metalDark, x, 1.85, 0);
  for (const x of [-6.6, 6.6]) {                     // 문
    box(2.3, 2.6, 0.25, trim, x, 1.3, 4.25);
    box(0.18, 2.2, 0.06, orange, x - 0.9, 1.3, 4.42);
    box(1.4, 0.1, 0.06, lightMat, x, 2.45, 4.42);
  }
  box(6.0, 0.35, 0.08, lightMat, 0, 2.4, 4.24);      // 가운데 창 불빛
  box(6.4, 1.2, 0.18, trim, 0, 1.4, 4.2);
  box(19.21, 0.18, 0.06, orange, 0, 0.7, 4.22);

  for (const [x, z, r] of [[-5.6, -0.6, 2.6], [0, -1.0, 3.1], [5.6, -0.6, 2.6]]) {   // 유리 돔
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.25, r + 0.35, 0.45, 20), metalDark);
    ring.position.set(x, 3.5, z); base.add(ring);
    const d = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), glass);
    d.position.set(x, 3.6, z); base.add(d);
    const w = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 1.002, 2), wire);
    w.position.set(x, 3.6, z); base.add(w);
    const plant = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.35, 0), new THREE.MeshStandardMaterial({ color: 0x3aa860, emissive: 0x1a5a30, flatShading: true }));
    plant.position.set(x, 3.9, z); base.add(plant);
  }

  const turrets = [];
  for (const [x, z] of [[-8.3, 3.0], [8.3, 3.0], [-8.3, -3.0], [8.3, -3.0]]) {   // 포탑
    const t = new THREE.Group(); t.position.set(x, 3.45, z); base.add(t);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.5, 8), metalDark); foot.position.y = 0.25; t.add(foot);
    const head = new THREE.Group(); head.position.y = 0.75; t.add(head);
    const hb = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.6, 1.0), metal); hb.castShadow = true; head.add(hb);
    for (const s of [-0.22, 0.22]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.3, 6), trim);
      barrel.rotation.x = Math.PI / 2; barrel.position.set(s, 0.05, 0.95); head.add(barrel);
    }
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.05), lightMat); eye.position.set(0, 0.12, 0.52); head.add(eye);
    turrets.push({ head, x, z });
  }
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 4.2, 6), trim); ant.position.set(2.4, 5.4, -2.6); base.add(ant);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), warnMat); beacon.position.set(2.4, 7.55, -2.6); base.add(beacon);
  for (const [x, z, s] of [[11.4, 2.0, 1.1], [12.2, -1.4, 0.8], [-11.6, 1.2, 1.0], [-12.4, -2.0, 0.7]]) {
    const c = box(s, s, s, std(0x6d6a5e), x, s / 2, z); c.rotation.y = x * 0.3;
    box(s * 1.02, 0.12, s * 1.02, orange, x, s * 0.7, z).rotation.y = x * 0.3;
  }

  let damage = 0;
  return {
    group: base, turrets,
    setDamage(d) { damage = d; },
    update(t) {
      const blink = damage > 0.5 ? (Math.sin(t * (6 + damage * 8)) > 0 ? 1 : 0) : 0;
      warnMat.emissiveIntensity = 0.3 + (Math.sin(t * 3) > 0.6 ? 1.6 : 0) + blink * 2;
      lightMat.emissive.setHex(blink ? 0xff3a2a : 0x5fd6ff);
      glass.emissive.setHex(damage > 0.75 ? 0x7a2a2a : 0x2a6a9a);
    },
  };
}

export function buildWorld(scene, P) {
  const group = new THREE.Group();
  scene.add(group);
  const pal = P.pal;
  scene.fog = new THREE.Fog(pal.fog, 55, 210);
  buildSky(group, P);

  const hemi = new THREE.HemisphereLight(pal.amb, pal.low, 1.15);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(pal.sun, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 220 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  group.add(sun, sun.target);
  const sunOff = new THREE.Vector3(-45, 70, 35);

  // 지형
  let geo = new THREE.PlaneGeometry(200, 200, 150, 150);
  geo.rotateX(-Math.PI / 2);
  let pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, P.height(pos.getX(i), pos.getZ(i)));
  geo = geo.toNonIndexed();
  pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const cLow = new THREE.Color(pal.low), cHigh = new THREE.Color(pal.high), cDust = new THREE.Color(pal.dust), tmp = new THREE.Color();
  for (let f = 0; f < pos.count; f += 3) {
    const cx = (pos.getX(f) + pos.getX(f + 1) + pos.getX(f + 2)) / 3;
    const cy = (pos.getY(f) + pos.getY(f + 1) + pos.getY(f + 2)) / 3;
    const cz = (pos.getZ(f) + pos.getZ(f + 1) + pos.getZ(f + 2)) / 3;
    const n = hash2(Math.floor(cx * 2.3), Math.floor(cz * 2.3), P.seed % 1009);
    const t = THREE.MathUtils.clamp((cy + 2.5) / 10, 0, 1) * 0.8 + n * 0.2;
    tmp.copy(cLow).lerp(cHigh, t);
    const r = Math.hypot(cx, cz);
    if (r < 28) tmp.lerp(cDust, (1 - r / 28) * 0.35);
    for (let k = 0; k < 3; k++) { cols[(f + k) * 3] = tmp.r; cols[(f + k) * 3 + 1] = tmp.g; cols[(f + k) * 3 + 2] = tmp.b; }
  }
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0 }));
  ground.receiveShadow = true;
  group.add(ground);

  // 큰 바위
  const rockMat = std(pal.rock);
  const rockMat2 = std(new THREE.Color(pal.rock).lerp(new THREE.Color(pal.high), 0.35));
  const blockers = [ground];
  for (const b of P.big) {
    const r = mulberry32(b.k);
    const parts = 2 + Math.floor(r() * 3);
    for (let i = 0; i < parts; i++) {
      const m = new THREE.Mesh(rockGeo(b.k + i, 1, 0.45), i === 0 ? rockMat : rockMat2);
      const ox = i === 0 ? 0 : (r() - 0.5) * b.s * 1.4, oz = i === 0 ? 0 : (r() - 0.5) * b.s * 1.4;
      const tall = i === 0 ? 1.1 + r() * 1.3 : 0.5 + r() * 0.6;
      m.scale.set(b.s * (0.8 + r() * 0.4) * (i ? 0.55 : 1), b.s * tall, b.s * (0.8 + r() * 0.4) * (i ? 0.55 : 1));
      m.position.set(b.x + ox, P.height(b.x + ox, b.z + oz) + b.s * tall * 0.35, b.z + oz);
      m.rotation.set((r() - 0.5) * 0.3, b.rot + i, (r() - 0.5) * 0.3);
      m.castShadow = true; m.receiveShadow = true;
      group.add(m); blockers.push(m);
    }
  }

  // 작은 바위 (4가지 모양 × 여러 개)
  const small = [0, 1, 2, 3].map((v) => new THREE.InstancedMesh(rockGeo(P.seed + v * 7, 0, 0.6), v % 2 ? rockMat : rockMat2, P.rocks.length));
  const counts = [0, 0, 0, 0];
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p3 = new THREE.Vector3();
  for (const rk of P.rocks) {
    e.set(rk.rot * 0.3, rk.rot, rk.rot * 0.7); q.setFromEuler(e);
    sc.set(rk.s * 1.2, rk.s * 0.75, rk.s);
    p3.set(rk.x, P.height(rk.x, rk.z) + rk.s * 0.2, rk.z);
    mtx.compose(p3, q, sc);
    small[rk.v].setMatrixAt(counts[rk.v]++, mtx);
  }
  small.forEach((m, i) => { m.count = counts[i]; m.castShadow = true; m.receiveShadow = true; group.add(m); });

  // 수정
  const cg = crystalGeo();
  const crysMats = pal.crystal.map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.9, flatShading: true }));
  for (const c of P.crystals) {
    const r = mulberry32(c.k);
    const n = 3 + Math.floor(r() * 4);
    const gy = P.height(c.x, c.z);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(cg, crysMats[c.c]);
      const s = c.s * (i === 0 ? 1 : 0.4 + r() * 0.5);
      m.scale.set(s * 0.32, s * (1.6 + r() * 1.4), s * 0.32);
      const a = r() * 6.28, d = i === 0 ? 0 : c.s * (0.25 + r() * 0.35);
      m.position.set(c.x + Math.cos(a) * d, gy - 0.1, c.z + Math.sin(a) * d);
      m.rotation.set(i === 0 ? 0 : Math.cos(a) * (0.3 + r() * 0.4), r() * 6.28, i === 0 ? 0 : -Math.sin(a) * (0.3 + r() * 0.4));
      m.castShadow = true;
      group.add(m);
    }
  }

  const base = buildBase(group);
  base.group.traverse((o) => { if (o.isMesh) blockers.push(o); });

  return {
    group, ground, base, blockers, P,
    update(t, cam) {
      sun.target.position.set(cam.x, 0, cam.z);
      sun.position.set(cam.x + sunOff.x, sunOff.y, cam.z + sunOff.z);
      crysMats.forEach((m, i) => { m.emissiveIntensity = 0.5 + Math.sin(t * 1.3 + i * 2) * 0.15; });
      base.update(t);
    },
    dispose() {
      scene.remove(group);
      scene.fog = null;
      const mats = new Set();
      group.traverse((o) => {
        o.geometry?.dispose();
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m && mats.add(m));
      });
      mats.forEach((m) => m.dispose());
    },
  };
}
