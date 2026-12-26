// host.js — 괴물을 움직이는 계산. 대원 두 사람 중 "호스트" 한 명의 브라우저에서만 돈다.
// 계산한 결과는 방의 state 칸(monsters · game)에 적고, 화면은 모두 그 값을 받아 그린다.
import { planetData, BASE_HALF } from "./world.js";

export const KINDS = [
  { name: "골렘", hp: 14, speed: 2.3, dps: 0.9, pts: 300, reach: 2.6 },   // 0 · 처음 색 파랑
  { name: "하운드", hp: 7, speed: 4.2, dps: 0.55, pts: 150, reach: 1.9 }, // 1 · 처음 색 빨강
  { name: "거미", hp: 4, speed: 5.4, dps: 0.35, pts: 100, reach: 1.7 },   // 2 · 처음 색 초록
];
export const WAVES = 10;
export const DURATION = 180000;  // 한 판 3분
export const ACCUSE_COST = 30;   // 잘못 지목하면 기지 -30%
const SPAWN_R = 62;
const MAX_ALIVE = 16;

const r2 = (n) => Math.round(n * 100) / 100;
// 기지 건물(네모)까지 거리
export function distToBase(x, z) {
  return Math.hypot(Math.max(Math.abs(x) - BASE_HALF.x, 0), Math.max(Math.abs(z) - BASE_HALF.z, 0));
}

export class HostSim {
  // net: { now(), writeMonsters(obj), commitGame(fn) → {committed}, addScore(uid, n), removeShots(ids), error(e) }
  constructor(net) {
    this.net = net;
    this.timer = null;
    this.game = null;
    this.round = null;
    this.planet = null;
    this.mons = {};
    this.meta = {};
    this.queue = [];
    this.wave = 0;
    this.dmg = 0;
    this.sending = false;
    this.lastCommit = 0;
    this.seen = new Map();
    this.lastPrune = 0;
  }

  get running() { return !!this.timer; }

  start(serverMonsters) {
    if (this.timer) return;
    this.adopt(serverMonsters);
    this.last = performance.now();
    this.timer = setInterval(() => this.tick(), 100);
  }
  stop() { clearInterval(this.timer); this.timer = null; }

  setGame(g) {
    const newRound = !g || !this.game || g.round !== this.game.round;
    this.game = g;
    if (g && (!this.planet || this.planet.seed !== (g.seed >>> 0))) this.planet = planetData(g.seed);
    if (newRound) {
      this.mons = {}; this.meta = {}; this.queue = []; this.dmg = 0;
      this.wave = g?.wave || 0;
      this.round = g?.round ?? null;
    } else {
      this.wave = Math.max(this.wave, g.wave || 0);
    }
  }

  // 호스트가 바뀌면, 서버에 있던 괴물을 이어받는다
  adopt(obj) {
    if (!this.game) return;
    const now = this.net.now();
    for (const [id, m] of Object.entries(obj || {})) {
      if (!id.startsWith(`r${this.game.round}w`) || this.mons[id]) continue;
      this.mons[id] = { ...m };
      this.meta[id] = { next: now + 4000 + Math.random() * 6000 };
    }
  }

  // 서버가 받아 준 총알 하나를 처리한다
  shot(s) {
    if (!s?.id || this.seen.has(s.id)) return;
    this.seen.set(s.id, s.at || this.net.now());
    const g = this.game;
    if (!g || g.result || s.r !== g.round || !s.hit) return;
    const m = this.mons[s.hit];
    if (!m) return;
    if (s.m === m.c) {          // 맞는 모드 → 피해
      m.h = r2(m.h - 1);
      m.f = (m.f || 0) + 1;
      if (m.h <= 0) {
        delete this.mons[s.hit];
        delete this.meta[s.hit];
        this.net.addScore(s.u, KINDS[m.k].pts);
      }
    } else {                    // 틀린 모드 → 괴물에게 이롭다 (회복 · 커짐 · 빨라짐)
      m.h = r2(Math.min(m.mx * 1.5, m.h + 1));
      m.s = r2(Math.min(1.6, m.s + 0.06));
      m.sp = r2(Math.min(1.8, m.sp + 0.05));
      m.g = (m.g || 0) + 1;
    }
  }

  queueWave(w, now) {
    const n = 1 + w;
    for (let i = 0; i < n; i++) {
      const roll = Math.random();
      const pGolem = 0.08 + w * 0.035;
      const k = roll < pGolem ? 0 : roll < pGolem + 0.38 ? 1 : 2;
      this.queue.push({ at: now + i * 900 + Math.random() * 400, k, id: `r${this.round}w${w}n${i}` });
    }
  }

  spawn(q, now) {
    const P = this.planet;
    let a = Math.random() * Math.PI * 2, x = 0, z = 0;
    for (let tries = 0; tries < 12; tries++) {
      x = Math.cos(a) * SPAWN_R; z = Math.sin(a) * SPAWN_R;
      if (!P.colliders.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 2)) break;
      a += 0.35;
    }
    const K = KINDS[q.k];
    this.mons[q.id] = { k: q.k, c: q.k, x: r2(x), z: r2(z), ry: r2(Math.atan2(-x, -z)), h: K.hp, mx: K.hp, s: 1, sp: 1, a: 0, w: 0, f: 0, g: 0 };
    this.meta[q.id] = { next: now + 5000 + Math.random() * 6000 };
  }

  tick() {
    const g = this.game;
    const t = performance.now();
    const dt = Math.min((t - this.last) / 1000, 1);
    this.last = t;
    if (!g || g.result || g.round !== this.round) return;
    const now = this.net.now();
    if (now < g.startAt) return;

    // 차례(웨이브)
    const w = Math.min(WAVES, Math.floor((now - g.startAt) / (g.duration / WAVES)) + 1);
    while (this.wave < w) { this.wave++; this.queueWave(this.wave, now); }
    const alive = Object.keys(this.mons).length;
    this.queue.sort((a, b) => a.at - b.at);
    let room = MAX_ALIVE - alive;
    while (room > 0 && this.queue.length && this.queue[0].at <= now) { this.spawn(this.queue.shift(), now); room--; }

    // 움직이기
    const P = this.planet;
    const list = Object.entries(this.mons);
    for (const [id, m] of list) {
      const K = KINDS[m.k];
      const meta = this.meta[id] || (this.meta[id] = { next: now + 6000 });
      // 색 바꾸기: 0.9초 동안 깜빡여서 미리 알려 준다
      if (!meta.warned && now > meta.next - 900) { if (Math.random() < 0.45) { meta.warned = true; m.w = 1; } else meta.next = now + 6000 + Math.random() * 7000; }
      if (meta.warned && now > meta.next) {
        m.c = (m.c + 1 + Math.floor(Math.random() * 2)) % 3;
        m.w = 0; meta.warned = false;
        meta.next = now + 6000 + Math.random() * 7000;
      }
      const d = distToBase(m.x, m.z);
      if (d > K.reach * m.s) {
        const len = Math.hypot(m.x, m.z) || 1;
        let dx = -m.x / len, dz = -m.z / len;
        for (const c of P.colliders) {
          const ox = m.x - c.x, oz = m.z - c.z, od = Math.hypot(ox, oz), R = c.r + 3.5;
          if (od < R && od > 0.01) { const push = ((R - od) / R) * 2.2; dx += (ox / od) * push; dz += (oz / od) * push; }
        }
        for (const [oid, o] of list) {
          if (oid === id) continue;
          const ox = m.x - o.x, oz = m.z - o.z, od = Math.hypot(ox, oz);
          if (od < 2.4 && od > 0.01) { dx += (ox / od) * 0.8; dz += (oz / od) * 0.8; }
        }
        const l = Math.hypot(dx, dz) || 1;
        dx /= l; dz /= l;
        const spd = K.speed * m.sp;
        m.x = r2(m.x + dx * spd * dt);
        m.z = r2(m.z + dz * spd * dt);
        m.ry = r2(Math.atan2(dx, dz));
        m.a = 0;
      } else {
        m.a = 1;
        const cx = Math.max(-BASE_HALF.x, Math.min(BASE_HALF.x, m.x)), cz = Math.max(-BASE_HALF.z, Math.min(BASE_HALF.z, m.z));
        m.ry = r2(Math.atan2(cx - m.x, cz - m.z));
        this.dmg += K.dps * m.s * dt;
      }
    }

    this.net.writeMonsters(JSON.parse(JSON.stringify(this.mons)));
    if (now - this.lastCommit >= 1000 && !this.sending) this.commit(now);
    if (now - this.lastPrune > 3000) this.prune(now);
  }

  // 1초마다: 기지 피해 · 차례 · 끝났는지를 한 번에 서버에 적는다
  commit(now) {
    const sent = Math.round(this.dmg * 10) / 10;
    const wave = this.wave, round = this.round;
    this.sending = true;
    this.lastCommit = now;
    this.net.commitGame((cur) => {
      if (!cur) return cur;
      if (cur.round !== round || cur.result) return;
      const n = { ...cur };
      n.base = Math.max(0, Math.round((cur.base - sent) * 10) / 10);
      n.wave = Math.max(cur.wave || 0, wave);
      const t = this.net.now();
      if (n.base <= 0) n.result = { team: cur.alien ? "alien" : "monsters", why: "base", at: t };
      else if (t >= cur.startAt + cur.duration) n.result = { team: "humans", why: "time", at: t };
      return n;
    }).then((res) => { if (res?.committed) this.dmg = Math.max(0, this.dmg - sent); })
      .catch((e) => this.net.error?.(e))
      .finally(() => { this.sending = false; });
  }

  prune(now) {
    this.lastPrune = now;
    const old = [];
    for (const [id, at] of this.seen) if (now - at > 8000) { old.push(id); this.seen.delete(id); }
    if (old.length) this.net.removeShots(old);
  }
}
