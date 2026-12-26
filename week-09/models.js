// models.js — 대원·괴물·총 모델. 관절(뼈대)을 겹겹이 이어 붙여 리깅하고,
// 걷기·공격 동작은 관절 각도를 매 프레임 부드럽게 바꿔서 만든다.
import * as THREE from "three";

export const MODE_COLORS = [0x3fa9ff, 0xff4a3a, 0x5dff5a];
export const MODE_NAMES = ["파랑", "빨강", "초록"];
export const MODE_CSS = ["#3fa9ff", "#ff4a3a", "#5dff5a"];
const SKIN = [0x2c63c9, 0x8c2b1c, 0x2e7d2a];
const SKIN_DARK = [0x10285a, 0x4a140c, 0x123a10];

export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export function dampAngle(a, b, k, dt) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-k * dt));
}

function std(color, o = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.7, metalness: 0.05, ...o });
}
function add(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}
function joint(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
const UP = new THREE.Vector3(0, 1, 0);
// a 에서 b 로 이어지는 원기둥 (관절 사이 뼈)
function limb(parent, a, b, r1, r2, mat, seg = 6) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const m = add(parent, new THREE.CylinderGeometry(r2, r1, A.distanceTo(B), seg), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, B.clone().sub(A).normalize());
  return m;
}

/* ---------------- 대원 (우주복) ---------------- */

export function makeAstronaut() {
  const root = new THREE.Group();
  const white = std(0xe9ebef, { roughness: 0.55 });
  const grey = std(0x8a9099);
  const dark = std(0x2b3038, { metalness: 0.4, roughness: 0.5 });
  const orange = std(0xff8a2a, { emissive: 0x401800 });
  const visor = new THREE.MeshStandardMaterial({ color: 0x0d1626, metalness: 0.9, roughness: 0.12, emissive: 0x0a2a40, emissiveIntensity: 0.8 });
  const modeMat = new THREE.MeshStandardMaterial({ color: MODE_COLORS[0], emissive: MODE_COLORS[0], emissiveIntensity: 2 });

  const hips = joint(root, 0, 0.95, 0);
  add(hips, new THREE.BoxGeometry(0.38, 0.22, 0.26), white);
  add(hips, new THREE.BoxGeometry(0.41, 0.06, 0.29), grey, 0, 0.1, 0);
  const torso = joint(hips, 0, 0.1, 0);
  add(torso, new THREE.BoxGeometry(0.5, 0.52, 0.32), white, 0, 0.3, 0);
  add(torso, new THREE.BoxGeometry(0.52, 0.08, 0.34), orange, 0, 0.16, 0);
  add(torso, new THREE.BoxGeometry(0.22, 0.14, 0.04), dark, 0, 0.36, 0.17);
  add(torso, new THREE.BoxGeometry(0.42, 0.52, 0.2), grey, 0, 0.32, -0.25);
  add(torso, new THREE.BoxGeometry(0.3, 0.08, 0.05), orange, 0, 0.47, -0.36);
  const head = joint(torso, 0, 0.74, 0);
  add(head, new THREE.IcosahedronGeometry(0.21, 1), white);
  const vis = add(head, new THREE.SphereGeometry(0.15, 14, 10), visor, 0, 0.01, 0.09);
  vis.scale.set(1.15, 0.85, 0.7);

  // 총 (몸통에 붙음)
  const gun = joint(torso, -0.12, 0.3, 0.32);
  add(gun, new THREE.BoxGeometry(0.08, 0.12, 0.55), grey);
  add(gun, new THREE.BoxGeometry(0.06, 0.09, 0.3), dark, 0, 0.01, 0.38);
  add(gun, new THREE.BoxGeometry(0.05, 0.14, 0.07), dark, 0, -0.11, -0.02);
  add(gun, new THREE.BoxGeometry(0.085, 0.025, 0.25), modeMat, 0, 0.07, 0.05);
  const muzzle = joint(gun, 0, 0.01, 0.56);

  const arm = (side, sx, ex, sz) => {
    const sh = joint(torso, side * 0.31, 0.48, 0);
    add(sh, new THREE.IcosahedronGeometry(0.1, 0), white);
    add(sh, new THREE.CapsuleGeometry(0.07, 0.2, 3, 6), white, 0, -0.16, 0);
    const el = joint(sh, 0, -0.32, 0);
    add(el, new THREE.CapsuleGeometry(0.065, 0.18, 3, 6), white, 0, -0.13, 0);
    add(el, new THREE.CylinderGeometry(0.078, 0.078, 0.06, 8), orange, 0, -0.22, 0);
    add(el, new THREE.BoxGeometry(0.1, 0.11, 0.1), grey, 0, -0.3, 0);
    sh.rotation.set(sx, 0, sz); el.rotation.x = ex;
    return { sh, el, sx, ex };
  };
  // 오른팔(-x)은 손잡이, 왼팔(+x)은 총열을 받친다
  const armR = arm(-1, -0.95, -0.85, 0.35);
  const armL = arm(1, -1.25, -0.5, -0.75);

  const leg = (side) => {
    const hp = joint(hips, side * 0.12, -0.06, 0);
    add(hp, new THREE.CapsuleGeometry(0.085, 0.26, 3, 6), white, 0, -0.2, 0);
    const kn = joint(hp, 0, -0.42, 0);
    add(kn, new THREE.CapsuleGeometry(0.08, 0.24, 3, 6), white, 0, -0.18, 0);
    add(kn, new THREE.CylinderGeometry(0.095, 0.095, 0.05, 8), orange, 0, -0.32, 0);
    add(kn, new THREE.BoxGeometry(0.16, 0.12, 0.27), grey, 0, -0.42, 0.04);
    return { hp, kn };
  };
  const legR = leg(-1), legL = leg(1);

  let ph = 0, w = 0, kick = 0, t = 0;
  return {
    root, muzzle,
    setMode(m) { modeMat.color.setHex(MODE_COLORS[m] ?? MODE_COLORS[0]); modeMat.emissive.setHex(MODE_COLORS[m] ?? MODE_COLORS[0]); },
    recoil() { kick = 1; },
    update(dt, { speed = 0, pitch = 0 }) {
      t += dt;
      w = damp(w, Math.min(1, speed / 4), 8, dt);
      ph += dt * (2.2 + speed * 1.3);
      kick = Math.max(0, kick - dt * 8);
      const s = Math.sin(ph), c = Math.cos(ph);
      legL.hp.rotation.x = -s * 0.65 * w;
      legR.hp.rotation.x = s * 0.65 * w;
      legL.kn.rotation.x = Math.max(0, c) * 0.9 * w;
      legR.kn.rotation.x = Math.max(0, -c) * 0.9 * w;
      hips.position.y = 0.95 + Math.abs(c) * 0.05 * w - 0.03 * w + Math.sin(t * 2) * 0.006;
      hips.rotation.y = s * 0.08 * w;
      torso.rotation.y = -s * 0.1 * w;
      torso.rotation.x = -pitch * 0.55 + 0.05 * w - kick * 0.08;
      head.rotation.x = -pitch * 0.35;
      armR.sh.rotation.x = armR.sx + Math.sin(ph * 2) * 0.04 * w;
      armL.sh.rotation.x = armL.sx + Math.sin(ph * 2 + 1) * 0.04 * w;
    },
  };
}

/* ---------------- 괴물 3종 ---------------- */
// 0 골렘(파랑) · 1 하운드(빨강) · 2 거미(초록) — 처음 색은 종류 색, 중간에 바뀔 수 있다.

function spider(root, skin, glow, dark) {
  const body = joint(root, 0, 0.85, 0);
  const thorax = add(body, new THREE.IcosahedronGeometry(0.5, 1), skin);
  thorax.scale.set(1, 0.7, 1.1);
  const abdomen = joint(body, 0, 0.15, -0.5);
  const ab = add(abdomen, new THREE.IcosahedronGeometry(0.75, 1), skin, 0, 0.05, -0.55);
  ab.scale.set(1, 0.8, 1.2);
  for (let i = 0; i < 6; i++) {
    const sp = add(abdomen, new THREE.ConeGeometry(0.09, 0.42, 4), glow, (i % 2 ? 1 : -1) * 0.28, 0.6, -0.2 - i * 0.16);
    sp.rotation.set(-0.5, 0, (i % 2 ? -1 : 1) * 0.35);
  }
  add(abdomen, new THREE.IcosahedronGeometry(0.22, 0), glow, 0, 0.42, -0.7);
  const head = joint(body, 0, 0.05, 0.55);
  add(head, new THREE.IcosahedronGeometry(0.28, 0), skin);
  for (const [x, y] of [[-0.1, 0.1], [0.1, 0.1], [-0.18, 0.02], [0.18, 0.02]]) add(head, new THREE.IcosahedronGeometry(0.05, 0), glow, x, y, 0.24);
  for (const s of [-1, 1]) { const f = add(head, new THREE.ConeGeometry(0.05, 0.3, 4), dark, s * 0.1, -0.15, 0.22); f.rotation.x = 2.4; }

  const legs = [];
  for (let i = 0; i < 4; i++) {
    for (const s of [1, -1]) {
      const phi = 0.9 - i * 0.55;
      const hip = joint(body, s * 0.32, 0, 0.3 - i * 0.2);
      hip.rotation.y = s > 0 ? -phi : Math.PI + phi;
      const swing = joint(hip);
      const lift = joint(swing);
      limb(lift, [0, 0, 0], [0.7, 0.55, 0], 0.08, 0.06, skin);
      add(lift, new THREE.IcosahedronGeometry(0.08, 0), glow, 0.7, 0.55, 0);
      limb(lift, [0.7, 0.55, 0], [1.25, -0.85, 0], 0.06, 0.02, dark);
      legs.push({ swing, lift, off: (i % 2 ? Math.PI : 0) + (s > 0 ? 0 : Math.PI), front: i === 0 });
    }
  }
  return {
    rate: 7,
    pose(ph, w, att, t) {
      body.position.y = 0.85 + Math.sin(ph * 2) * 0.04 * w + Math.sin(t * 2) * 0.02;
      body.rotation.x = -att * 0.25;
      abdomen.rotation.x = Math.sin(t * 1.5) * 0.06;
      abdomen.rotation.y = Math.sin(ph) * 0.08 * w;
      legs.forEach((L, i) => {
        const s = Math.sin(ph + L.off), c = Math.cos(ph + L.off);
        L.swing.rotation.y = c * 0.32 * w;
        L.lift.rotation.z = Math.max(0, s) * 0.35 * w + 0.03 * Math.sin(t * 3 + i);
        if (L.front) L.lift.rotation.z += att * (0.7 + Math.sin(t * 9) * 0.45);
      });
    },
  };
}

function hound(root, skin, glow, dark) {
  const body = joint(root, 0, 1.05, 0);
  const torso = add(body, new THREE.IcosahedronGeometry(0.6, 1), skin);
  torso.scale.set(0.8, 0.72, 1.45);
  const chest = add(body, new THREE.IcosahedronGeometry(0.56, 1), skin, 0, 0.08, 0.55);
  chest.scale.set(0.95, 0.95, 0.85);
  for (let i = 0; i < 9; i++) {   // 등가시
    const z = 0.85 - i * 0.22;
    const sp = add(body, new THREE.ConeGeometry(0.1, 0.35 + (i % 3) * 0.12, 4), i % 2 ? glow : skin, 0, 0.5 - Math.abs(z - 0.2) * 0.15, z);
    sp.rotation.x = -0.45;
    for (const s of [-1, 1]) {
      const side = add(body, new THREE.ConeGeometry(0.07, 0.28, 4), skin, s * 0.32, 0.32, z);
      side.rotation.set(-0.4, 0, -s * 0.7);
    }
  }
  for (const s of [-1, 1]) { const c = add(body, new THREE.BoxGeometry(0.03, 0.06, 0.8), glow, s * 0.46, 0, 0.1); c.rotation.x = 0.2; }
  const neck = joint(body, 0, 0.25, 1.0);
  const head = joint(neck, 0, 0.05, 0.25);
  const hd = add(head, new THREE.IcosahedronGeometry(0.34, 0), skin);
  hd.scale.set(0.85, 0.7, 1.15);
  for (const s of [-1, 1]) {
    add(head, new THREE.IcosahedronGeometry(0.06, 0), glow, s * 0.15, 0.08, 0.27);
    const horn = add(head, new THREE.ConeGeometry(0.07, 0.4, 4), dark, s * 0.18, 0.28, -0.05);
    horn.rotation.set(-0.7, 0, -s * 0.4);
  }
  const jaw = joint(head, 0, -0.12, 0.05);
  const jw = add(jaw, new THREE.BoxGeometry(0.34, 0.08, 0.45), dark, 0, -0.03, 0.15);
  jw.rotation.x = 0.1;
  for (const s of [-1, 1]) add(jaw, new THREE.ConeGeometry(0.03, 0.1, 3), glow, s * 0.1, 0.04, 0.33);

  const legs = [];
  for (const [x, z, front, off] of [[0.33, 0.6, true, 0], [-0.33, 0.6, true, Math.PI], [0.33, -0.65, false, Math.PI], [-0.33, -0.65, false, 0]]) {
    const th = joint(body, x, -0.1, z);
    limb(th, [0, 0, 0], [0, -0.5, front ? 0.05 : -0.1], 0.13, 0.09, skin);
    const kn = joint(th, 0, -0.5, front ? 0.05 : -0.1);
    limb(kn, [0, 0, 0], [0, -0.45, front ? -0.08 : 0.08], 0.08, 0.06, dark);
    add(kn, new THREE.BoxGeometry(0.16, 0.08, 0.22), dark, 0, -0.47, front ? -0.02 : 0.12);
    legs.push({ th, kn, front, off });
  }
  const tail = [];
  let parent = joint(body, 0, 0.1, -0.95);
  for (let i = 0; i < 4; i++) {
    limb(parent, [0, 0, 0], [0, -0.05, -0.32], 0.09 - i * 0.018, 0.07 - i * 0.016, i === 3 ? glow : skin);
    tail.push(parent);
    parent = joint(parent, 0, -0.05, -0.32);
  }
  return {
    rate: 6,
    pose(ph, w, att, t) {
      legs.forEach((L) => {
        const s = Math.sin(ph + L.off), c = Math.cos(ph + L.off);
        L.th.rotation.x = s * 0.6 * w;
        L.kn.rotation.x = (L.front ? 1 : -1) * Math.max(0, c) * 0.7 * w;
      });
      const bite = att * (0.5 + 0.5 * Math.sin(t * 10));
      body.position.y = 1.05 + Math.abs(Math.sin(ph)) * 0.07 * w + Math.sin(t * 2.5) * 0.015;
      body.position.z = att * Math.sin(t * 10) * 0.15;
      body.rotation.x = Math.sin(ph * 2) * 0.03 * w + att * 0.08;
      neck.rotation.x = 0.1 + bite * 0.35 - Math.sin(t * 2) * 0.04;
      jaw.rotation.x = 0.05 + bite * 0.6;
      tail.forEach((j, i) => { j.rotation.y = Math.sin(t * 4 + i * 0.8) * 0.22; j.rotation.x = 0.1; });
    },
  };
}

function golem(root, skin, glow, dark) {
  const hips = joint(root, 0, 1.5, 0);
  const pel = add(hips, new THREE.IcosahedronGeometry(0.5, 0), skin);
  pel.scale.set(1.15, 0.6, 0.8);
  const torso = joint(hips, 0, 0.3, 0);
  const chest = add(torso, new THREE.IcosahedronGeometry(0.9, 0), skin, 0, 0.75, 0);
  chest.scale.set(1.2, 1, 0.85);
  add(torso, new THREE.IcosahedronGeometry(0.28, 0), glow, 0, 0.8, 0.62);
  for (const [x, y, z, rz, s] of [[-0.9, 1.3, -0.1, 0.5, 1], [0.9, 1.3, -0.1, -0.5, 1], [-0.4, 1.4, -0.45, 0.2, 0.8], [0.45, 1.45, -0.5, -0.15, 0.9], [0, 1.35, -0.6, 0, 1.1]]) {
    const cr = add(torso, new THREE.ConeGeometry(0.17 * s, 0.75 * s, 5), glow, x, y, z);
    cr.rotation.set(-0.3, 0, rz);
  }
  const head = joint(torso, 0, 1.6, 0.2);
  add(head, new THREE.IcosahedronGeometry(0.36, 0), skin);
  add(head, new THREE.BoxGeometry(0.4, 0.07, 0.06), glow, 0, 0.02, 0.31);
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = joint(torso, s * 1.05, 1.1, 0);
    add(sh, new THREE.IcosahedronGeometry(0.42, 0), skin);
    limb(sh, [0, 0, 0], [s * 0.1, -0.85, 0], 0.28, 0.22, skin);
    const el = joint(sh, s * 0.1, -0.85, 0);
    limb(el, [0, 0, 0], [0, -0.75, 0.12], 0.24, 0.3, skin);
    add(el, new THREE.IcosahedronGeometry(0.4, 0), skin, 0, -0.9, 0.12);
    add(el, new THREE.IcosahedronGeometry(0.1, 0), glow, s * 0.22, -0.4, 0.1);
    arms.push({ sh, el, off: s > 0 ? 0 : Math.PI });
  }
  const legs = [];
  for (const s of [-1, 1]) {
    const th = joint(hips, s * 0.45, -0.1, 0);
    limb(th, [0, 0, 0], [0, -0.7, 0], 0.3, 0.25, skin);
    const kn = joint(th, 0, -0.7, 0);
    limb(kn, [0, 0, 0], [0, -0.55, 0], 0.25, 0.22, skin);
    add(kn, new THREE.BoxGeometry(0.5, 0.18, 0.7), dark, 0, -0.6, 0.1);
    legs.push({ th, kn, off: s > 0 ? 0 : Math.PI });
  }
  return {
    rate: 3.2,
    pose(ph, w, att, t) {
      legs.forEach((L) => {
        const s = Math.sin(ph + L.off);
        L.th.rotation.x = s * 0.45 * w;
        L.kn.rotation.x = Math.max(0, Math.sin(ph + L.off + 1.6)) * 0.6 * w;
      });
      hips.position.y = 1.5 - Math.abs(Math.cos(ph)) * 0.08 * w + Math.sin(t * 1.6) * 0.02;
      torso.rotation.z = Math.sin(ph) * 0.06 * w;
      torso.rotation.y = Math.sin(ph) * 0.1 * w;
      const slam = Math.sin(t * 5);
      torso.rotation.x = att * (0.15 + Math.max(0, -slam) * 0.25);
      arms.forEach((A) => {
        A.sh.rotation.x = -Math.sin(ph + A.off) * 0.35 * w - att * (1.4 + slam * 1.0);
        A.el.rotation.x = -0.25 - att * 0.4;
      });
      head.rotation.y = Math.sin(t * 0.7) * 0.15;
    },
  };
}

const HITBOX = [
  { r: 1.5, y: 1.9, sy: 1.35, sz: 1 },  // 골렘
  { r: 1.0, y: 1.0, sy: 0.9, sz: 1.6 }, // 하운드
  { r: 1.15, y: 0.8, sy: 0.65, sz: 1.3 }, // 거미
];
const hitMat = new THREE.MeshBasicMaterial({ visible: false });

// 체력 막대를 띄울 높이 (크기 1 기준)
export function barHeight(kind) { const hb = HITBOX[kind]; return hb.y + hb.r * hb.sy + 0.45; }

export function makeMonster(kind) {
  const skin = std(SKIN[kind], { emissive: SKIN_DARK[kind], emissiveIntensity: 0.35, roughness: 0.45, metalness: 0.15 });
  const glow = new THREE.MeshStandardMaterial({ color: MODE_COLORS[kind], emissive: MODE_COLORS[kind], emissiveIntensity: 1.5, flatShading: true, roughness: 0.3 });
  const dark = std(0x1d1f24);
  const root = new THREE.Group();
  const inner = joint(root);
  const rig = kind === 0 ? golem(inner, skin, glow, dark) : kind === 1 ? hound(inner, skin, glow, dark) : spider(inner, skin, glow, dark);
  const hb = HITBOX[kind];
  const hitbox = new THREE.Mesh(new THREE.SphereGeometry(hb.r, 10, 8), hitMat);
  hitbox.position.y = hb.y;
  hitbox.scale.set(1, hb.sy, hb.sz);
  inner.add(hitbox);

  let color = kind, ph = Math.random() * 6, t = 0, w = 0, att = 0;
  return {
    root, inner, hitbox, kind,
    get color() { return color; },
    setColor(c) {
      if (c === color || c == null) return;
      color = c;
      skin.color.setHex(SKIN[c]);
      glow.color.setHex(MODE_COLORS[c]);
    },
    update(dt, { moving, attacking }) {
      t += dt;
      w = damp(w, moving ? 1 : 0, 6, dt);
      att = damp(att, attacking ? 1 : 0, 6, dt);
      ph += dt * rig.rate * (0.25 + w);
      rig.pose(ph, w, att, t);
      // 맞아도 반짝이지 않는다. 피해는 머리 위 체력 막대와 숫자로 보여 준다.
    },
    dispose() {
      root.traverse((o) => o.geometry?.dispose());
      skin.dispose(); glow.dispose(); dark.dispose();
    },
  };
}

/* ---------------- 내 손에 든 총 (1인칭) ---------------- */

export function makeViewGun() {
  const root = new THREE.Group();
  const body = std(0xd9dbe0, { roughness: 0.5, metalness: 0.2 });
  const dark = std(0x2a2e35, { metalness: 0.5, roughness: 0.45 });
  const tan = std(0xc4a67c);
  const orange = std(0xe07a2a, { emissive: 0x3a1500 });
  const glove = std(0xeeeeee, { roughness: 0.8 });
  const modeMat = new THREE.MeshStandardMaterial({ color: MODE_COLORS[0], emissive: MODE_COLORS[0], emissiveIntensity: 2.2 });

  const b = (w, h, d, m, x, y, z, rx = 0) => { const o = add(root, new THREE.BoxGeometry(w, h, d), m, x, y, z); o.rotation.x = rx; o.castShadow = false; return o; };
  b(0.11, 0.13, 0.5, body, 0, 0, 0);
  b(0.06, 0.03, 0.44, dark, 0, 0.08, -0.02);
  for (let i = 0; i < 7; i++) b(0.07, 0.015, 0.025, dark, 0, 0.1, 0.16 - i * 0.055);
  b(0.085, 0.095, 0.32, dark, 0, 0.01, -0.4);
  const barrel = add(root, new THREE.CylinderGeometry(0.018, 0.018, 0.26, 8), dark, 0, 0.02, -0.68);
  barrel.rotation.x = Math.PI / 2;
  const tip = add(root, new THREE.CylinderGeometry(0.032, 0.03, 0.08, 8), dark, 0, 0.02, -0.82);
  tip.rotation.x = Math.PI / 2;
  b(0.015, 0.05, 0.015, dark, 0, 0.1, -0.52);
  b(0.05, 0.04, 0.03, dark, 0, 0.115, 0.12);
  b(0.06, 0.17, 0.09, dark, 0, -0.13, -0.06, 0.15);
  b(0.05, 0.13, 0.06, dark, 0, -0.11, 0.14, -0.3);
  b(0.08, 0.1, 0.22, tan, 0, -0.02, 0.35);
  b(0.115, 0.022, 0.2, orange, 0, 0.025, -0.05);
  b(0.006, 0.02, 0.26, modeMat, -0.058, 0.04, -0.14);
  b(0.012, 0.1, 0.14, dark, -0.06, 0, 0.07);

  // 옆 화면: 모드 표시
  const cv = document.createElement("canvas");
  cv.width = 160; cv.height = 112;
  const ctx = cv.getContext("2d");
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.125, 0.087), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  screen.position.set(-0.067, 0, 0.07);
  screen.rotation.y = -Math.PI / 2;
  root.add(screen);
  function drawScreen(mode) {
    ctx.fillStyle = "#08140f"; ctx.fillRect(0, 0, 160, 112);
    ctx.font = "bold 22px monospace"; ctx.textBaseline = "top";
    ctx.fillStyle = "#b8ffcf"; ctx.fillText("MODE:", 10, 6);
    MODE_NAMES.forEach((n, i) => {
      const on = i === mode;
      ctx.fillStyle = on ? MODE_CSS[i] : "rgba(160,170,170,.35)";
      ctx.font = `${on ? "bold " : ""}22px sans-serif`;
      ctx.fillText(`${on ? "▶" : "  "}[${n}]`, 10, 32 + i * 26);
    });
    tex.needsUpdate = true;
  }
  drawScreen(0);

  // 장갑 낀 두 손
  const gr = b(0.09, 0.11, 0.12, glove, 0, -0.14, 0.18);
  gr.rotation.x = -0.3;
  const cuff = add(root, new THREE.CylinderGeometry(0.065, 0.065, 0.06, 10), orange, 0.01, -0.17, 0.27);
  cuff.rotation.x = Math.PI / 2 - 0.3;
  const gl = b(0.11, 0.08, 0.13, glove, -0.02, -0.06, -0.44);
  gl.rotation.z = 0.2;
  root.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.renderOrder = 10; } });

  const muzzle = joint(root, 0, 0.02, -0.88);
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const flashMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 0), flashMat);
  muzzle.add(flashMesh);
  const light = new THREE.PointLight(0xffffff, 0, 4);
  muzzle.add(light);

  let mode = 0, f = 0;
  return {
    root, muzzle,
    setMode(m) {
      mode = m;
      modeMat.color.setHex(MODE_COLORS[m]); modeMat.emissive.setHex(MODE_COLORS[m]);
      flashMat.color.setHex(MODE_COLORS[m]); light.color.setHex(MODE_COLORS[m]);
      drawScreen(m);
    },
    flash() { f = 1; flashMesh.rotation.z = Math.random() * 6; },
    update(dt) {
      f = Math.max(0, f - dt * 14);
      flashMat.opacity = f;
      flashMesh.scale.setScalar(1 + f * 1.5);
      light.intensity = f * 6;
    },
  };
}

/* ---------------- 괴물 체력 막대 ---------------- */

export function makeHpBar(color) {
  const cv = document.createElement("canvas");
  cv.width = 200; cv.height = 40;
  const ctx = cv.getContext("2d");
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true, toneMapped: false }));
  sprite.scale.set(2.4, 0.48, 1);
  sprite.renderOrder = 6;
  const css = MODE_CSS[color] ?? "#fff";
  let last = "";
  sprite.setHp = (h, mx) => {
    const key = `${h}/${mx}`;
    if (key === last) return;
    last = key;
    ctx.clearRect(0, 0, 200, 40);
    ctx.fillStyle = "rgba(5,10,20,.78)";
    ctx.beginPath(); ctx.roundRect(2, 4, 196, 32, 7); ctx.fill();
    const full = Math.max(0, Math.min(h, mx)) / mx;
    ctx.fillStyle = css;
    ctx.fillRect(6, 8, 188 * full, 24);
    if (h > mx) {                       // 최대보다 많으면(틀린 모드로 회복) 보라색으로 덧칠
      ctx.fillStyle = "#b04cff";
      ctx.fillRect(6, 8, 188 * Math.min(1, (h - mx) / mx), 24);
    }
    ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(2, 4, 196, 32, 7); ctx.stroke();
    ctx.font = "bold 27px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,.8)";
    const txt = `${Math.max(0, Math.round(h))} / ${mx}`;
    ctx.strokeText(txt, 100, 21);
    ctx.fillStyle = "#fff"; ctx.fillText(txt, 100, 21);
    tex.needsUpdate = true;
  };
  sprite.dispose = () => { tex.dispose(); sprite.material.dispose(); };
  return sprite;
}

/* ---------------- 떠오르는 피해 숫자 ---------------- */

export function makeFloatText(text, css) {
  const cv = document.createElement("canvas");
  cv.width = 160; cv.height = 64;
  const ctx = cv.getContext("2d");
  ctx.font = "900 46px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.lineWidth = 7; ctx.strokeStyle = "rgba(0,0,0,.85)";
  ctx.strokeText(text, 80, 34);
  ctx.fillStyle = css; ctx.fillText(text, 80, 34);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, depthTest: false, transparent: true, toneMapped: false }));
  sprite.scale.set(1.7, 0.68, 1);
  sprite.renderOrder = 7;
  sprite.dispose = () => { tex.dispose(); sprite.material.dispose(); };
  return sprite;
}

/* ---------------- 머리 위 이름표 ---------------- */

export function makeLabel(text) {
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 64;
  const ctx = cv.getContext("2d");
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  sprite.scale.set(2.2, 0.55, 1);
  sprite.renderOrder = 5;
  let last = "";
  sprite.setText = (s) => {
    if (s === last) return;
    last = s;
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = "rgba(8,18,40,.62)";
    ctx.beginPath(); ctx.roundRect(4, 8, 248, 48, 12); ctx.fill();
    ctx.strokeStyle = "rgba(120,200,255,.7)"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#e6f4ff"; ctx.font = "bold 28px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(s, 128, 33);
    tex.needsUpdate = true;
  };
  sprite.setText(text);
  return sprite;
}
