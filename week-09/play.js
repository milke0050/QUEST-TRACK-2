// play.js — 3D 게임 화면. 서버가 준 값(방의 state 칸)을 받아 그리고,
// 내 입력(움직임 · 총 쏘기 · 지목 · 한 판 더)은 cb 로 넘긴다. 서버와 직접 이야기하지 않는다.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { planetData, buildWorld, BASE_HALF, WORLD_R } from "./world.js";
import { makeAstronaut, makeMonster, makeViewGun, makeLabel, makeHpBar, barHeight, MODE_COLORS, MODE_NAMES, MODE_CSS, damp, dampAngle } from "./models.js";
import { WAVES } from "./host.js";

const EYE = 1.62;

/* ---------- 총소리 (sounds/shot.mp3) ---------- */
// 브라우저는 사용자가 한 번 클릭해야 소리를 낼 수 있어서, 첫 클릭 때 소리 장치를 켠다.
const sound = {
  ctx: null, buf: null, loading: null,
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.loading = fetch(new URL("./sounds/shot.mp3", import.meta.url))
        .then((r) => r.arrayBuffer())
        .then((b) => this.ctx.decodeAudioData(b))
        .then((buf) => { this.buf = buf; })
        .catch((e) => console.warn("총소리를 불러오지 못했어요", e));
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
  },
  // volume 0~1. 같은 소리가 지루하지 않게 높낮이를 살짝 바꾼다.
  shot(volume = 1) {
    if (!this.ctx || !this.buf || volume <= 0.01) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buf;
    src.playbackRate.value = 0.94 + Math.random() * 0.12;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.55 * volume;
    src.connect(gain).connect(this.ctx.destination);
    src.start();
  },
};
window.addEventListener("pointerdown", () => sound.unlock(), { capture: true });
window.addEventListener("keydown", () => sound.unlock(), { capture: true });
const FIRE_GAP = 0.2;
const r2 = (n) => Math.round(n * 100) / 100;
const pad2 = (n) => String(n).padStart(2, "0");
const V = () => new THREE.Vector3();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const HUD = `
<canvas class="g-canvas"></canvas>
<div class="hud">
  <div class="panel tl">
    <div>방: <b data-h="room">-</b></div>
    <div>대원: <b data-h="players">0/2</b></div>
    <div>시드: <b data-h="seed">-</b> <span class="dim" data-h="planet"></span></div>
  </div>
  <div class="panel tc">
    <div class="row">기지 상태: <b data-h="base">100%</b></div>
    <div class="bar" data-h="bar"></div>
    <div class="row">차례 <b data-h="wave">00 / ${pad2(WAVES)}</b> <span class="sep">|</span> 남은 시간 <b data-h="timer">--:--</b></div>
  </div>
  <div class="panel tr">
    <div>👁 구경: <b data-h="spec">0</b></div>
    <div>점수: <b data-h="score">0</b></div>
    <ul class="people" data-h="people"></ul>
  </div>
  <div class="dmg-layer" data-h="dmg"></div>
  <div class="cross" data-h="cross"></div>
  <div class="panel bl" data-h="role"></div>
  <div class="panel br modes" data-h="modes"></div>
  <div class="toasts" data-h="toasts"></div>
  <div class="center-msg" data-h="center"></div>
  <div class="overlay" data-h="accuse" hidden>
    <div class="dialog">
      <h3>외계인 지목</h3>
      <p data-h="accuseText"></p>
      <p class="dim">한 판에 한 번만 할 수 있어요. 틀리면 기지가 ${30}% 부서져요.</p>
      <div class="btns"><button type="button" data-h="accuseYes" class="danger">지목하기</button><button type="button" data-h="accuseNo" class="ghost">취소</button></div>
    </div>
  </div>
  <div class="overlay" data-h="end" hidden><div class="dialog end" data-h="endBox"></div></div>
</div>`;

export class Game {
  // cb: { now(), pose(p), shoot(s), accuse() → Promise<{committed}>, again() }
  constructor(root, cb) {
    this.root = root;
    this.cb = cb;
    root.innerHTML = HUD;
    this.h = {};
    root.querySelectorAll("[data-h]").forEach((el) => { this.h[el.dataset.h] = el; });
    this.canvas = root.querySelector(".g-canvas");
    this.h.bar.innerHTML = Array.from({ length: 20 }, () => "<i></i>").join("");
    this.h.modes.innerHTML = MODE_NAMES.map((n, i) => `<span data-m="${i}" style="--c:${MODE_CSS[i]}">${i + 1} ${n}</span>`).join("");

    const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.03, 900);
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera);
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.55, 0.45, 0.82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.gun = makeViewGun();
    this.gun.root.position.set(0.2, -0.19, -0.55);
    this.gun.root.scale.setScalar(0.55);
    this.camera.add(this.gun.root);
    this.camera.add(new THREE.PointLight(0xffffff, 0.25, 2)); // 총이 너무 어둡지 않게

    this.raycaster = new THREE.Raycaster();
    this.myUid = ""; this.code = ""; this.people = []; this.seats = {}; this.g = null;
    this.scores = {}; this.again = {}; this.slot = -1; this.isHost = false;
    this.players = {};
    this.remote = new Map(); this.mons = new Map(); this.fx = [];
    this.mode = 0;
    this.me = { x: 0, z: 13, y: 0, yaw: Math.PI, pitch: 0, vx: 0, vz: 0, bob: 0 };
    this.keys = new Set();
    this.firing = false; this.fireCd = 0; this.recoil = 0; this.sway = { x: 0, y: 0 };
    this.locked = false; this.modal = false; this.active = false;
    this.poseT = 0; this.lastPose = ""; this.hudT = 0; this.orbit = 0;
    this.spawnKey = "";
    this.prevAccused = {}; this.prevWave = 0; this.prevBase = 100;
    this.world = null; this.planet = null;
    this.dmgTexts = [];
    this.clock = new THREE.Clock();
    this.fxGeo = new THREE.IcosahedronGeometry(0.09, 0);
    this.beamGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    this.beamGeo.translate(0, 0.5, 0);
    this.beamGeo.rotateX(Math.PI / 2);

    this.initInput();
    new ResizeObserver(() => this.resize()).observe(root);
    this.resize();
    this.ensureWorld(1);
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  /* ---------- 바깥에서 부르는 것 ---------- */

  start() { this.active = true; this.clock.getDelta(); }
  stop() { this.active = false; this.firing = false; this.keys.clear(); if (document.pointerLockElement === this.canvas) document.exitPointerLock(); }

  reset(code, myUid) {
    this.code = code; this.myUid = myUid;
    this.people = []; this.seats = {}; this.g = null; this.scores = {}; this.again = {}; this.players = {};
    this.slot = -1; this.spawnKey = ""; this.prevAccused = {}; this.prevWave = 0; this.prevBase = 100;
    this.clearMonsters();
    for (const r of this.remote.values()) this.scene.remove(r.rig.root, r.label);
    this.remote.clear();
    this.h.end.hidden = true; this.closeAccuse();
    this.ensureWorld(codeSeed(code));
    this.renderEnd();
  }

  setPeople(list) { this.people = list; this.renderPeople(); }
  setSeats(obj) {
    this.seats = obj || {};
    this.slot = this.seats["0"] === this.myUid ? 0 : this.seats["1"] === this.myUid ? 1 : -1;
    if (this.slot < 0 && this.locked) document.exitPointerLock();
    this.respawnIfNeeded();
    this.setPlayers(this.players);
    this.renderPeople(); this.renderEnd();
  }
  setHost(on) { this.isHost = on; }

  setGame(g) {
    const prev = this.g;
    this.g = g;
    if (!g) { this.ensureWorld(codeSeed(this.code)); this.renderEnd(); return; }
    if (!prev || prev.round !== g.round) {
      this.clearMonsters();
      this.prevAccused = { ...(g.accused || {}) };
      this.prevWave = g.wave || 0;
      this.prevBase = g.base;
    }
    this.ensureWorld(g.seed);
    this.respawnIfNeeded();
    // 지목 소식
    for (const [who, target] of Object.entries(g.accused || {})) {
      if (this.prevAccused[who]) continue;
      if (!g.result || g.result.why !== "found") {
        this.toast(`${this.nameOf(who)} 님이 ${this.nameOf(target)} 님을 외계인으로 지목했어요 — 틀렸어요! 기지 -30%`, "bad");
      }
    }
    this.prevAccused = { ...(g.accused || {}) };
    if ((g.wave || 0) > this.prevWave && !g.result) {
      this.toast(`차례 ${g.wave} — 괴물 ${1 + g.wave}마리가 몰려와요!`, "info");
    }
    this.prevWave = g.wave || 0;
    if (this.prevBase > 50 && g.base <= 50) this.toast("기지 상태 50% 아래! 경보!", "bad");
    if (this.prevBase > 25 && g.base <= 25) this.toast("기지가 곧 무너져요!", "bad");
    this.prevBase = g.base;
    this.world?.base.setDamage(1 - g.base / 100);
    if (g.result && document.pointerLockElement === this.canvas) document.exitPointerLock();
    if (g.result) this.firing = false;
    this.renderEnd();
  }

  setPlayers(obj) {
    this.players = obj || {};
    const want = new Set();
    for (const s of ["0", "1"]) {
      const uid = this.seats[s];
      if (!uid || uid === this.myUid || !this.players[uid]) continue;
      want.add(uid);
      const d = this.players[uid];
      let r = this.remote.get(uid);
      if (!r) {
        const rig = makeAstronaut();
        const label = makeLabel(this.nameOf(uid));
        this.scene.add(rig.root, label);
        r = { rig, label, x: d.x, z: d.z, ry: d.ry, p: d.p, v: 0 };
        this.remote.set(uid, r);
      }
      r.d = d;
      r.rig.setMode(d.m ?? 0);
      r.label.setText(this.nameOf(uid));
    }
    for (const [uid, r] of this.remote) {
      if (want.has(uid)) continue;
      this.scene.remove(r.rig.root, r.label);
      this.remote.delete(uid);
    }
  }

  setMonsters(obj) {
    obj = obj || {};
    const g = this.g;
    for (const [id, d] of Object.entries(obj)) {
      if (g && !id.startsWith(`r${g.round}w`)) continue;
      let m = this.mons.get(id);
      if (!m) {
        const rig = makeMonster(d.k);
        rig.root.traverse((o) => { o.userData.monId = id; });
        rig.root.position.set(d.x, this.groundY(d.x, d.z), d.z);
        rig.root.rotation.y = d.ry;
        const bar = makeHpBar(d.c);
        this.scene.add(rig.root, bar);
        m = { id, rig, bar, x: d.x, z: d.z, ry: d.ry, s: d.s, dying: 0, h: d.h, hd: d.hd || 0 };
        this.mons.set(id, m);
        this.burst(new THREE.Vector3(d.x, this.groundY(d.x, d.z) + 1, d.z), MODE_COLORS[d.c], 12, 2);
      }
      if (m.dying) continue;
      m.d = d;
      m.rig.setColor(d.c);
      // 서버 체력이 바뀌면 그 차이를 숫자로 띄운다 (두 화면이 같은 값)
      const head = (d.hd || 0) > m.hd;
      m.hd = d.hd || 0;
      if (head) this.floatText(m, "헤드샷!", "#ffd84a", -34);
      if (d.h !== m.h) {
        const diff = Math.round((d.h - m.h) * 10) / 10;
        if (diff < 0) this.floatText(m, `-${-diff}`, head ? "#ffd84a" : "#ffffff");
        else if (diff > 0) this.floatText(m, `+${diff}`, "#c98bff");
        m.h = d.h;
      }
      m.bar.setHp(d.h, d.mx);
    }
    for (const m of this.mons.values()) {
      if (obj[m.id] || m.dying) continue;
      m.dying = 0.0001;
      if (this.g && !this.g.result) this.floatText(m, `-${Math.round(m.h)}`, "#ffffff");
      this.scene.remove(m.bar); m.bar.dispose();
      const p = m.rig.hitbox.getWorldPosition(V());
      this.burst(p, MODE_COLORS[m.rig.color], 26, 5);
    }
  }

  addShot(s) {
    const g = this.g;
    if (!g || s.r !== g.round) return;
    if (s.at && this.cb.now() - s.at > 2500) return;
    let from;
    if (s.u === this.myUid) from = this.gun.muzzle.getWorldPosition(V());
    else {
      const r = this.remote.get(s.u);
      from = r ? r.rig.muzzle.getWorldPosition(V()) : new THREE.Vector3(s.ox, s.oy, s.oz);
      r?.rig.recoil();
      const dist = from.distanceTo(this.camera.position);
      sound.shot(Math.max(0, 1 - dist / 70) * 0.8);
    }
    const to = new THREE.Vector3(s.tx, s.ty, s.tz);
    const mon = s.hit ? this.mons.get(s.hit) : null;
    this.beam(from, to, MODE_COLORS[s.m]);
    if (mon && !mon.dying) {
      if (s.m !== mon.rig.color && s.u === this.myUid) this.toast(`모드가 틀렸어요! ${MODE_NAMES[mon.rig.color]} 괴물이 더 강해졌어요`, "bad");
    } else if (!mon) this.burst(to, MODE_COLORS[s.m], 5, 2);
  }

  setScores(obj) { this.scores = obj || {}; this.renderPeople(); this.renderEnd(); }
  setAgain(obj) { this.again = obj || {}; this.renderEnd(); }

  /* ---------- 내부 ---------- */

  nameOf(uid) { return this.people.find((p) => p.uid === uid)?.name ?? "?"; }
  isHere(uid) { return !!this.people.find((p) => p.uid === uid)?.here; }
  playing() { const g = this.g; return !!g && !g.result && this.cb.now() >= g.startAt; }
  groundY(x, z) { return this.planet ? this.planet.height(x, z) : 0; }

  ensureWorld(seed) {
    seed = (Number(seed) >>> 0) || 1;
    if (this.planet && this.planet.seed === seed) return;
    this.world?.dispose();
    this.planet = planetData(seed);
    this.world = buildWorld(this.scene, this.planet);
    this.spawnKey = "";
    this.respawnIfNeeded();
  }

  respawnIfNeeded() {
    const key = `${this.planet?.seed}|${this.g?.round ?? 0}|${this.slot}`;
    if (key === this.spawnKey) return;
    this.spawnKey = key;
    const me = this.me;
    me.x = this.slot === 1 ? 3.5 : -3.5;
    me.z = 17;
    me.yaw = 0; me.pitch = -0.04; me.vx = 0; me.vz = 0;
    me.y = this.groundY(me.x, me.z);
  }

  clearMonsters() {
    for (const m of this.mons.values()) { this.scene.remove(m.rig.root, m.bar); m.rig.dispose(); m.bar.dispose(); }
    this.mons.clear();
  }

  resize() {
    const w = this.root.clientWidth || 1, h = this.root.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  initInput() {
    const typing = () => /INPUT|TEXTAREA/.test(document.activeElement?.tagName || "");
    this.canvas.addEventListener("click", () => {
      if (!this.active || this.modal || this.slot < 0 || this.g?.result) return;
      this.canvas.requestPointerLock?.();
    });
    document.addEventListener("pointerlockchange", () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) { this.firing = false; this.keys.clear(); }
    });
    document.addEventListener("mousemove", (e) => {
      if (!this.locked) return;
      const me = this.me;
      me.yaw -= e.movementX * 0.0022;
      me.pitch = Math.max(-1.35, Math.min(1.35, me.pitch - e.movementY * 0.0022));
      this.sway.x += e.movementX * 0.0004; this.sway.y += e.movementY * 0.0004;
    });
    this.canvas.addEventListener("mousedown", (e) => { if (this.locked && e.button === 0) this.firing = true; });
    window.addEventListener("mouseup", (e) => { if (e.button === 0) this.firing = false; });
    this.canvas.addEventListener("wheel", (e) => {
      if (!this.locked) return;
      e.preventDefault();
      this.setMode((this.mode + (e.deltaY > 0 ? 1 : 2)) % 3);
    }, { passive: false });
    window.addEventListener("keydown", (e) => {
      if (!this.active || typing()) return;
      if (e.code === "Digit1" || e.code === "Numpad1") this.setMode(0);
      else if (e.code === "Digit2" || e.code === "Numpad2") this.setMode(1);
      else if (e.code === "Digit3" || e.code === "Numpad3") this.setMode(2);
      else if (e.code === "KeyQ") this.setMode((this.mode + 2) % 3);
      else if (e.code === "KeyE") this.setMode((this.mode + 1) % 3);
      else if (e.code === "KeyF") this.openAccuse();
      this.keys.add(e.code);
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => { this.keys.clear(); this.firing = false; });
    this.h.accuseNo.addEventListener("click", () => this.closeAccuse());
    this.h.accuseYes.addEventListener("click", async () => {
      this.h.accuseYes.disabled = true;
      try {
        const res = await this.cb.accuse();
        if (!res?.committed) this.toast("지금은 지목할 수 없어요.", "bad");
      } catch (e) { this.toast("지목하지 못했어요: " + (e?.message || e), "bad"); }
      this.h.accuseYes.disabled = false;
      this.closeAccuse();
    });
  }

  setMode(m) {
    if (this.slot < 0) return;
    this.mode = m;
    this.gun.setMode(m);
    this.poseT = 0; // 바뀐 모드를 곧바로 보낸다
  }

  canAccuse() {
    const g = this.g;
    return this.slot >= 0 && this.playing() && g.p && Object.values(g.p).includes(this.myUid) && !g.accused?.[this.myUid];
  }
  openAccuse() {
    if (!this.canAccuse()) {
      if (this.g?.accused?.[this.myUid]) this.toast("이번 판에는 이미 지목했어요.", "info");
      return;
    }
    const g = this.g;
    const target = g.p["0"] === this.myUid ? g.p["1"] : g.p["0"];
    this.h.accuseText.textContent = `${this.nameOf(target)} 님이 외계인이라고 지목할까요?`;
    this.modal = true;
    this.firing = false;
    this.h.accuse.hidden = false;
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }
  closeAccuse() { this.modal = false; this.h.accuse.hidden = true; }

  /* ---------- 매 프레임 ---------- */

  loop() {
    requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (!this.active) return;
    const t = this.clock.elapsedTime;
    this.updateLocal(dt);
    this.updateRemote(dt);
    this.updateMonsters(dt);
    this.updateFx(dt);
    this.updateDmgTexts(dt);
    this.updateTurrets(dt);
    this.world?.update(t, this.camera.position);
    this.hudT -= dt;
    if (this.hudT <= 0) { this.hudT = 0.1; this.updateHud(); }
    this.composer.render(dt);
  }

  updateLocal(dt) {
    const cam = this.camera;
    this.gun.root.visible = this.slot >= 0;
    if (this.slot < 0) {               // 구경꾼: 기지 둘레를 천천히 돈다
      this.orbit += dt * 0.07;
      cam.position.set(Math.cos(this.orbit) * 36, 17, Math.sin(this.orbit) * 36);
      cam.lookAt(0, 2, 0);
      return;
    }
    const me = this.me;
    const control = this.locked && !this.modal;
    let ix = 0, iz = 0;
    if (control) {
      if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) iz += 1;
      if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) iz -= 1;
      if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) ix += 1;
      if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) ix -= 1;
    }
    const sp = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") ? 8.5 : 5.5;
    const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw), rx = Math.cos(me.yaw), rz = -Math.sin(me.yaw);
    let tx = fx * iz + rx * ix, tz = fz * iz + rz * ix;
    const l = Math.hypot(tx, tz);
    if (l > 0) { tx /= l; tz /= l; }
    me.vx = damp(me.vx, tx * sp, 10, dt);
    me.vz = damp(me.vz, tz * sp, 10, dt);
    me.x += me.vx * dt; me.z += me.vz * dt;
    this.collide(me);
    me.y = damp(me.y, this.groundY(me.x, me.z), 16, dt);
    const speed = Math.hypot(me.vx, me.vz);
    me.bob += dt * speed * 1.7;
    const bobAmt = Math.min(1, speed / 5);
    cam.position.set(me.x, me.y + EYE + Math.sin(me.bob * 2) * 0.045 * bobAmt, me.z);
    cam.rotation.set(me.pitch, me.yaw, 0);

    // 총 쏘기
    this.fireCd -= dt;
    if (this.firing && this.playing() && control && this.fireCd <= 0) { this.fireCd = FIRE_GAP; this.fire(); }
    // 총 흔들림 · 반동
    this.recoil = Math.max(0, this.recoil - dt * 7);
    this.sway.x = damp(this.sway.x, 0, 8, dt); this.sway.y = damp(this.sway.y, 0, 8, dt);
    const gp = this.gun.root.position;
    gp.set(0.2 - this.sway.x + Math.cos(me.bob) * 0.01 * bobAmt, -0.19 + this.sway.y - Math.abs(Math.sin(me.bob)) * 0.012 * bobAmt, -0.55 + this.recoil * 0.05);
    this.gun.root.rotation.set(this.recoil * 0.12, this.sway.x * 0.5, 0);
    this.gun.update(dt);

    // 내 위치 보내기 (1초에 15번, 바뀌었을 때만)
    this.poseT -= dt;
    if (this.poseT <= 0) {
      this.poseT = 1 / 15;
      const p = { x: r2(me.x), z: r2(me.z), ry: r2(me.yaw), p: r2(me.pitch), m: this.mode, v: r2(speed) };
      const key = JSON.stringify(p);
      if (key !== this.lastPose) { this.lastPose = key; this.cb.pose(p); }
    }
  }

  collide(me) {
    for (const c of this.planet.colliders) {
      const dx = me.x - c.x, dz = me.z - c.z, d = Math.hypot(dx, dz), R = c.r + 0.45;
      if (d < R && d > 1e-4) { me.x = c.x + (dx / d) * R; me.z = c.z + (dz / d) * R; }
    }
    const hx = BASE_HALF.x + 0.45, hz = BASE_HALF.z + 0.45;
    if (Math.abs(me.x) < hx && Math.abs(me.z) < hz) {
      if (hx - Math.abs(me.x) < hz - Math.abs(me.z)) me.x = Math.sign(me.x || 1) * hx;
      else me.z = Math.sign(me.z || 1) * hz;
    }
    const r = Math.hypot(me.x, me.z);
    if (r > WORLD_R) { me.x *= WORLD_R / r; me.z *= WORLD_R / r; }
  }

  fire() {
    const g = this.g;
    this.camera.updateMatrixWorld(); // 이번 프레임에 돌린 시선 그대로 쏜다
    this.raycaster.setFromCamera({ x: 0, y: 0 }, this.camera);
    this.raycaster.far = 160;
    // 자동 보정 없음: 십자선이 괴물의 실제 몸(머리 · 몸통 · 다리 조각)에 닿아야 맞는다
    const bodies = [];
    for (const m of this.mons.values()) if (!m.dying) bodies.push(m.rig.inner);
    const hits = this.raycaster.intersectObjects([...bodies, ...this.world.blockers], true);
    const h = hits.find((x) => x.object.isMesh && x.object !== this.monHitbox(x.object));
    const end = h ? h.point : this.raycaster.ray.at(160, V());
    const id = h?.object.userData.monId || "";
    const hs = id && h.object.userData.head ? 1 : 0;   // 머리 조각에 맞았나
    const o = this.gun.muzzle.getWorldPosition(V());
    this.cb.shoot({ r: g.round, m: this.mode, ox: r2(o.x), oy: r2(o.y), oz: r2(o.z), tx: r2(end.x), ty: r2(end.y), tz: r2(end.z), hit: id, hs });
    this.recoil = 1;
    this.gun.flash();
    sound.shot(1);
  }

  updateRemote(dt) {
    for (const r of this.remote.values()) {
      const d = r.d;
      if (!d) continue;
      const px = r.x, pz = r.z;
      r.x = damp(r.x, d.x, 12, dt); r.z = damp(r.z, d.z, 12, dt);
      r.ry = dampAngle(r.ry, d.ry, 14, dt); r.p = damp(r.p, d.p, 12, dt);
      const moved = Math.hypot(r.x - px, r.z - pz) / Math.max(dt, 1e-3);
      r.v = damp(r.v, Math.max(moved, d.v || 0), 8, dt);
      const y = this.groundY(r.x, r.z);
      r.rig.root.position.set(r.x, y, r.z);
      r.rig.root.rotation.y = r.ry + Math.PI;
      r.rig.update(dt, { speed: r.v, pitch: r.p });
      r.label.position.set(r.x, y + 2.25, r.z);
    }
  }

  updateMonsters(dt) {
    for (const m of this.mons.values()) {
      const root = m.rig.root;
      if (m.dying) {
        m.dying += dt;
        const k = Math.max(0.01, 1 - m.dying / 0.45);
        m.rig.inner.scale.setScalar(k * m.s);
        root.rotation.z += dt * 3;
        if (m.dying > 0.45) { this.scene.remove(root); m.rig.dispose(); this.mons.delete(m.id); }
        continue;
      }
      const d = m.d;
      m.x = damp(m.x, d.x, 9, dt); m.z = damp(m.z, d.z, 9, dt);
      m.ry = dampAngle(m.ry, d.ry, 8, dt); m.s = damp(m.s, d.s, 5, dt);
      root.position.set(m.x, this.groundY(m.x, m.z), m.z);
      root.rotation.y = m.ry;
      m.rig.inner.scale.setScalar(m.s);
      m.bar.position.set(m.x, root.position.y + barHeight(m.rig.kind) * m.s, m.z);
      const live = !this.g?.result;
      m.rig.update(dt, { moving: live && !d.a, attacking: live && !!d.a });
    }
  }

  updateTurrets(dt) {
    if (!this.world) return;
    for (const t of this.world.base.turrets) {
      let best = null, bd = 45;
      for (const m of this.mons.values()) {
        if (m.dying) continue;
        const d = Math.hypot(m.x - t.x, m.z - t.z);
        if (d < bd) { bd = d; best = m; }
      }
      const want = best ? Math.atan2(best.x - t.x, best.z - t.z) : Math.atan2(t.x, t.z) + Math.sin(this.clock.elapsedTime * 0.4 + t.x) * 0.6;
      t.head.rotation.y = dampAngle(t.head.rotation.y, want, 3, dt);
    }
  }

  /* ---------- 효과 (빔 · 불꽃) ---------- */

  beam(from, to, color) {
    const len = from.distanceTo(to);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    const outer = new THREE.Mesh(this.beamGeo, mat);
    outer.position.copy(from);
    outer.lookAt(to);
    outer.scale.set(0.05, 0.05, len);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    const core = new THREE.Mesh(this.beamGeo, coreMat);
    core.scale.set(0.4, 0.4, 1);
    outer.add(core);
    this.scene.add(outer);
    this.fx.push({ kind: "beam", obj: outer, mats: [mat, coreMat], life: 0.16, max: 0.16 });
  }

  monHitbox(obj) {
    const m = this.mons.get(obj.userData.monId);
    return m ? m.rig.hitbox : null;
  }

  // 피해 숫자: 3D 물체가 아니라 화면 위 글자. 괴물이 있는 자리에 뜨고, 멀든 가깝든 크기가 같다.
  floatText(m, text, css, lift = 0) {
    const el = document.createElement("div");
    el.className = "dmg";
    el.textContent = text;
    el.style.color = css;
    this.h.dmg.append(el);
    const y = (m.rig.root.position.y || this.groundY(m.x, m.z)) + barHeight(m.rig.kind) * m.s + 0.3;
    this.dmgTexts.push({ el, pos: new THREE.Vector3(m.x, y, m.z), dx: lift ? 0 : (Math.random() - 0.5) * 36, lift, life: 0.9, max: 0.9 });
    while (this.dmgTexts.length > 40) this.dmgTexts.shift().el.remove();
  }

  updateDmgTexts(dt) {
    const w = this.root.clientWidth, hgt = this.root.clientHeight, v = new THREE.Vector3();
    for (let i = this.dmgTexts.length - 1; i >= 0; i--) {
      const t = this.dmgTexts[i];
      t.life -= dt;
      if (t.life <= 0) { t.el.remove(); this.dmgTexts.splice(i, 1); continue; }
      v.copy(t.pos).project(this.camera);
      if (v.z > 1) { t.el.style.display = "none"; continue; }
      const k = 1 - t.life / t.max;
      const x = (v.x + 1) / 2 * w + t.dx, y = (1 - v.y) / 2 * hgt - k * 46 + t.lift;
      t.el.style.display = "";
      t.el.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      t.el.style.opacity = String(Math.min(1, t.life / 0.3));
    }
  }

  burst(at, color, n, speed) {
    if (this.fx.length > 400) return;
    for (let i = 0; i < n; i++) {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      const p = new THREE.Mesh(this.fxGeo, mat);
      p.position.copy(at);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random()));
      this.scene.add(p);
      const life = 0.35 + Math.random() * 0.4;
      this.fx.push({ kind: "spark", obj: p, mats: [mat], v, life, max: life });
    }
  }

  updateFx(dt) {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life -= dt;
      const k = Math.max(0, f.life / f.max);
      if (f.kind === "spark") {
        f.v.y -= 9 * dt;
        f.obj.position.addScaledVector(f.v, dt);
        f.obj.scale.setScalar(0.4 + k);
      }
      f.mats.forEach((m) => { m.opacity = k; });
      if (f.life <= 0) {
        this.scene.remove(f.obj);
        f.mats.forEach((m) => m.dispose());
        f.dispose?.();
        this.fx.splice(i, 1);
      }
    }
  }

  /* ---------- 화면 글자 (HUD) ---------- */

  toast(text, kind = "info") {
    const el = document.createElement("div");
    el.className = `toast ${kind}`;
    el.textContent = text;
    this.h.toasts.append(el);
    while (this.h.toasts.children.length > 4) this.h.toasts.firstChild.remove();
    setTimeout(() => el.remove(), 3200);
  }

  renderPeople() {
    const seatOf = (uid) => (this.seats["0"] === uid ? 1 : this.seats["1"] === uid ? 2 : 0);
    const list = [...this.people].sort((a, b) => (seatOf(a.uid) || 9) - (seatOf(b.uid) || 9) || (b.here - a.here));
    this.h.people.innerHTML = list.map((p) => {
      const s = seatOf(p.uid);
      const tag = s ? `대원${s}` : "구경";
      const sc = s ? ` · ${(this.scores[p.uid] || 0).toLocaleString()}` : "";
      return `<li class="${p.here ? "here" : "away"}"><span class="dot"></span>${esc(p.name)}${p.me ? " (나)" : ""}<small>${tag}${sc}</small></li>`;
    }).join("");
  }

  updateHud() {
    const g = this.g, h = this.h, now = this.cb.now();
    const seated = ["0", "1"].map((s) => this.seats[s]).filter(Boolean);
    const online = seated.filter((u) => this.isHere(u)).length;
    h.room.textContent = `#${this.code}`;
    h.players.textContent = `${online}/2 ${online === 2 ? "연결됨" : "기다리는 중"}`;
    h.seed.textContent = g ? g.seed : "-";
    h.planet.textContent = this.planet ? `(${this.planet.name} · ${this.planet.pal.name})` : "";
    const base = g ? g.base : 100;
    h.base.textContent = `${Math.round(base)}%`;
    h.base.className = base <= 25 ? "crit" : base <= 50 ? "warn" : "";
    const lit = Math.ceil(base / 5);
    [...h.bar.children].forEach((el, i) => { el.className = i < lit ? (base <= 40 ? "on low" : "on") : "off"; });
    h.wave.textContent = `${pad2(g?.wave || 0)} / ${pad2(WAVES)}`;
    let left = g ? g.duration : 0;
    if (g) left = g.result ? Math.max(0, g.startAt + g.duration - g.result.at) : Math.max(0, g.startAt + g.duration - Math.max(now, g.startAt));
    h.timer.textContent = g ? `${pad2(Math.floor(left / 60000))}:${pad2(Math.floor((left % 60000) / 1000))}` : "--:--";
    const spec = this.people.filter((p) => p.here && !seated.includes(p.uid)).length;
    h.spec.textContent = spec;
    const total = seated.reduce((a, u) => a + (this.scores[u] || 0), 0);
    h.score.textContent = total.toLocaleString();
    [...h.modes.children].forEach((el, i) => el.classList.toggle("on", i === this.mode));
    h.modes.hidden = this.slot < 0;
    h.cross.hidden = this.slot < 0;
    h.cross.style.setProperty("--c", MODE_CSS[this.mode]);

    // 내 역할 카드
    let role;
    if (this.slot < 0) role = `<b>👁 구경 중</b><span>대원 두 명이 이미 있어요. 이번 판이 끝나고 자리가 비면 들어가요.</span>`;
    else if (!g || !g.p || !Object.values(g.p).includes(this.myUid)) role = `<b>🧑‍🚀 대원 ${this.slot + 1}</b><span>친구가 오면 게임이 시작돼요. 지금은 걸어 다니며 둘러볼 수 있어요.</span>`;
    else if (g.alien === this.myUid) role = `<b class="alien">👽 당신은 외계인</b><span>들키지 않게 기지가 무너지도록 도우세요. 틀린 모드로 쏘면 괴물이 강해져요.</span>`;
    else role = `<b>🧑‍🚀 당신은 대원</b><span>기지를 지키세요. 팀에 외계인이 숨어 있을 수도, 없을 수도 있어요.</span>`;
    if (this.slot >= 0 && g && !g.result) {
      role += g.accused?.[this.myUid] ? `<em>지목 끝 (한 판에 한 번)</em>` : `<em>F : 외계인 지목</em>`;
    }
    role += `<small>WASD 이동 · Shift 달리기 · 클릭 발사 · 1 2 3 / 휠 모드 · Esc 마우스 풀기</small>`;
    if (h.role.dataset.v !== role) { h.role.innerHTML = role; h.role.dataset.v = role; }

    // 가운데 글자
    let center = "";
    if (!g) {
      center = online < 2 ? `<b>대원을 기다리는 중 (${online}/2)</b><span>방 코드 <i>${esc(this.code)}</i> 를 친구에게 알려 주세요</span>` : `<b>곧 시작해요…</b>`;
    } else if (!g.result && now < g.startAt) {
      const n = Math.ceil((g.startAt - now) / 1000);
      const mine = g.alien === this.myUid ? "👽 당신은 외계인입니다. 몰래 방해하세요!" : this.slot >= 0 ? "🧑‍🚀 당신은 대원입니다. 기지를 지키세요!" : "구경하는 중";
      center = `<b class="big">${n}</b><span>${mine}</span><span>괴물 색과 같은 모드로 쏘세요</span>`;
    }
    if (!center && this.slot >= 0 && !this.locked && !this.modal && !g?.result) center = `<b>클릭하면 조종을 시작해요</b>`;
    if (h.center.dataset.v !== center) { h.center.innerHTML = center; h.center.dataset.v = center; }
  }

  renderEnd() {
    const g = this.g, h = this.h;
    if (!g || !g.result) { h.end.hidden = true; return; }
    const res = g.result;
    const p = g.p || {};
    const seatsNow = [this.seats["0"], this.seats["1"]].filter(Boolean);
    const alienName = g.alien ? this.nameOf(g.alien) : "";
    let title, why;
    if (res.team === "humans") {
      title = "🧑‍🚀 대원 승리!";
      why = res.why === "found" ? `${esc(this.nameOf(res.by))} 님이 외계인 ${esc(alienName)} 님을 찾아냈어요` : "시간 안에 기지를 지켜 냈어요";
    } else if (res.team === "alien") {
      title = "👽 외계인 승리!";
      why = "기지가 무너졌어요";
    } else {
      title = "👾 괴물 승리…";
      why = "기지가 무너졌어요. 모두 졌어요";
    }
    const players = [p["0"], p["1"]].filter(Boolean);
    const winners = res.team === "humans" ? players.filter((u) => u !== g.alien) : res.team === "alien" ? [g.alien] : [];
    const reveal = g.alien ? `외계인은 <b class="alien">${esc(alienName)}</b> 님이었어요` : "이번 판에는 외계인이 <b>없었어요</b>";
    const rows = players.map((u) => `<li>${esc(this.nameOf(u))}${u === g.alien ? " 👽" : " 🧑‍🚀"}<b>${(this.scores[u] || 0).toLocaleString()}점</b></li>`).join("");
    const votes = seatsNow.map((u) => `<li>${esc(this.nameOf(u))} ${this.again[u] === g.round ? "✔ 한 판 더!" : "… 기다리는 중"}</li>`).join("");
    const canVote = this.slot >= 0 && this.again[this.myUid] !== g.round;
    const btn = this.slot < 0 ? `<p class="dim">구경 중이에요</p>`
      : `<button type="button" class="again" ${canVote ? "" : "disabled"}>${canVote ? "한 판 더" : "친구를 기다리는 중…"}</button>`;
    const html = `<h2>${title}</h2><p>${why}</p><p>${reveal}</p>
      <p class="win">이긴 사람: ${winners.length ? winners.map((u) => esc(this.nameOf(u))).join(", ") : "없음"}</p>
      <ul class="scores">${rows}</ul>
      <p class="dim">기지 ${Math.round(g.base)}% · 차례 ${g.wave || 0} / ${WAVES}</p>
      ${btn}<ul class="votes">${votes}</ul>
      <p class="dim">두 대원이 모두 "한 판 더"를 누르면 새 행성에서 시작해요.</p>`;
    if (h.endBox.dataset.v !== html) {
      h.endBox.innerHTML = html;
      h.endBox.dataset.v = html;
      h.endBox.querySelector(".again")?.addEventListener("click", (e) => {
        e.target.disabled = true;
        Promise.resolve(this.cb.again()).catch((err) => { this.toast("보내지 못했어요: " + (err?.message || err), "bad"); e.target.disabled = false; });
      });
    }
    h.end.hidden = false;
  }
}

function codeSeed(code) {
  let h = 2166136261;
  for (const ch of String(code || "ROOM")) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0) % 900000 + 100000;
}
