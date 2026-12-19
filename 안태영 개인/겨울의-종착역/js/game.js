// 겨울의 종착역, 0번 선로 — 1장
'use strict';
const W = 1672, H = 941;
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const $ = id => document.getElementById(id);
const stage = $('stage');

// ───────── 전역 상태 변수 (인수인계서 2번) ─────────
const SAVE_KEY = 'winter-terminal-0-save-v1';
function freshState() {
  return {
    current_scene: 'Car4_Main',   // Car4_Main, Car4_LeftWindow, Corridor_4to3, Station_Platform
    view_direction: 0,            // 0 정면 통로, 1 우측 좌석, 2 후면 문, 3 좌측 창가
    loop_count: 0,
    selected_item: null,
    is_sardine_frozen: false,
    sardine_wave_height: 1,       // 1 낮음, 2 중간, 3 최고점
    fusebox_thawed: false,
    stamp_count: 0,
    inventory: ['item_ticket', 'item_note', 'item_watch'],
    flags: { seqSeen: false, blindSolved: false, saltTaken: false, yuzuTaken: false, yuzuEmpty: false, corridorSeen: false, crossingNoted: false, stationSeen: false, cleared: false },
    notes: [],
  };
}
let S = freshState();
let onTitle = true;

function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} }
function loadSave() {
  try { const t = localStorage.getItem(SAVE_KEY); if (!t) return null; const o = JSON.parse(t); return o && o.flags ? o : null; } catch (e) { return null; }
}

// ───────── 아이템 (인수인계서 3번) ─────────
const SLOT_ORDER = ['item_ticket', 'item_salt', 'item_watch', 'item_note', 'item_yuzu'];
const ITEMS = {
  item_ticket: { icon: 'icon_ticket', name: () => '종이 승차권', view: true },
  item_salt: { icon: 'icon_salt', name: () => '제설용 굵은 소금' },
  item_watch: { icon: 'icon_watch', name: () => '수동 태엽 손목시계' },
  item_note: { icon: 'icon_note', name: () => '겨울방학 관찰노트', view: true },
  item_yuzu: { icon: 'icon_yuzu', name: () => S.flags.yuzuEmpty ? '빈 유자차 캔' : '따뜻한 유자차 캔' },
};
const has = id => S.inventory.includes(id);

function addNote(text) {
  if (S.notes.includes(text)) return;
  S.notes.push(text);
  save();
  setTimeout(() => toast('✎ 관찰노트에 적었다.'), 50);
}

// ───────── 연출 도구 ─────────
const FX = { black: 0, white: 0, shake: 0, dark: 0, frost: 1, zoom: 1 };
let cut = null;          // 3인칭 감시 컷신
let busy = false;        // 연출 중에는 클릭을 막음
const tweens = [];
const rises = [];        // 솟아오르는 정어리
const parts = [];        // 입자 (눈가루, 김, 불꽃)
const wait = ms => new Promise(r => setTimeout(r, ms));
function tween(obj, key, to, ms) {
  return new Promise(r => {
    for (let i = tweens.length - 1; i >= 0; i--) if (tweens[i].obj === obj && tweens[i].key === key) tweens.splice(i, 1);
    tweens.push({ obj, key, from: obj[key], to, ms: Math.max(1, ms), t: 0, r });
  });
}
function shake(ms, power = 10) { FX.shake = power; FX.shakeUntil = T + ms; }

function spawnRise(x, y, h, o = {}) {
  rises.push({ x, y, h, t: 0, dur: o.dur || 1300, stage: o.stage || 'spr_sardine_stage3', flip: Math.random() < 0.5 });
  for (let i = 0; i < 10; i++) parts.push({ x: x + (Math.random() - 0.5) * h * 0.5, y, vx: (Math.random() - 0.5) * 3, vy: -Math.random() * 4 - 1, g: 0.25, life: 600 + Math.random() * 400, t: 0, size: 3 + Math.random() * 4, c: '#FFFFFF' });
}

async function playCutscene(kind, ms, label) {
  cut = { kind, t: 0, dur: ms, label };
  stage.classList.add('cut');
  Snd.play('whoosh');
  await wait(ms);
  cut = null;
  stage.classList.remove('cut');
}

// ───────── 메시지 ─────────
let msgTimer = null;
function say(text, ms) {
  const m = $('msg');
  m.textContent = text; m.style.display = 'block';
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => { m.style.display = 'none'; }, ms || Math.max(2600, text.length * 85));
}
function toast(text) { say(text, 1800); }

// ───────── 장면 그리기 ─────────
let T = 0;
const SNOW = Array.from({ length: 140 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: 1 + Math.random() * 3, v: 0.4 + Math.random() * 1.2, w: Math.random() * 6 }));
function drawSnow(alpha = 1, dt = 16) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = '#FFFFFF';
  for (const f of SNOW) {
    f.y += f.v * dt / 16; f.x += Math.sin((T / 900) + f.w) * 0.4;
    if (f.y > H) { f.y = -5; f.x = Math.random() * W; }
    const s = Math.round(f.s);
    ctx.fillRect(Math.round(f.x), Math.round(f.y), s, s);
  }
  ctx.restore();
}
function drawBg(img, o = {}) {
  ctx.save();
  if (o.flip) { ctx.translate(W, 0); ctx.scale(-1, 1); }
  if (o.alpha != null) ctx.globalAlpha = o.alpha;
  ctx.drawImage(img, 0, 0, W, H);
  ctx.restore();
  if (o.dim) { ctx.fillStyle = `rgba(0,0,0,${o.dim})`; ctx.fillRect(0, 0, W, H); }
}
// 디더링 무늬로 칠하기 (흑백 도트 느낌)
function ditherRect(x, y, w, h, c1, c2, step = 4) {
  ctx.fillStyle = c1; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = c2;
  for (let yy = 0; yy < h; yy += step) for (let xx = ((yy / step) % 2) * (step / 2); xx < w; xx += step) ctx.fillRect(x + xx, y + yy, step / 2, step / 2);
}

// 비늘 성에 (연결문·배전함을 덮는 얼음)
function makeFrost(w, h, seed) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  let s = seed; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  g.fillStyle = 'rgba(170,170,170,0.55)'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h / 18; i++) { g.fillStyle = rnd() < 0.5 ? '#FFFFFF' : '#444444'; g.fillRect((rnd() * w) | 0, (rnd() * h) | 0, 2, 2); }
  g.strokeStyle = '#FFFFFF'; g.lineWidth = 2;
  for (let y = 0; y < h + 12; y += 12) for (let x = (y / 12 % 2) * 9; x < w + 18; x += 18) { g.beginPath(); g.arc(x, y, 9, 0, Math.PI); g.stroke(); }
  return c;
}
let FROST_DOOR, FROST_BOX, CORRIDOR_BG;

// ── 4호차 블라인드 (퍼즐 1) ──
const BLIND = {
  L: [[0, 138, 212, 390], [262, 255, 140, 268], [448, 285, 150, 240]],
  R: [[1460, 138, 212, 390], [1270, 255, 140, 268], [1074, 285, 150, 240]],
  C: [[800, 318, 72, 108]],
};
const BLIND_NAME = { L: '왼쪽 좌석 쪽 블라인드', R: '오른쪽 좌석 쪽 블라인드', C: '가운데 연결문 창 블라인드' };
const RISE_AT = { L: [330, 880, 230], R: [1340, 880, 230], C: [836, 700, 150] };
const ORDER = ['L', 'R', 'C']; // 좌측 좌석 밑 → 우측 좌석 밑 → 중앙 통로
const blind = { L: 0, R: 0, C: 0 };  // 0 열림 ~ 1 닫힘
let blindStep = 0;

function drawBlinds() {
  for (const z of ORDER) for (const [x, y, w, h] of BLIND[z]) {
    const p = blind[z];
    ctx.fillStyle = '#444444'; ctx.fillRect(x, y - 6, w, 10); // 말린 블라인드
    if (p <= 0.01) continue;
    const bh = Math.round(h * p);
    ditherRect(x, y, w, bh, '#444444', '#222222', 4);
    ctx.fillStyle = '#AAAAAA';
    for (let yy = y + 8; yy < y + bh; yy += 12) ctx.fillRect(x, yy, w, 2);
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x, y + bh - 4, w, 4);
  }
}

let loopSardines = [];
function makeLoopSardines() {
  let s = 77; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  loopSardines = [];
  const n = Math.min(45, S.loop_count * 6);
  for (let i = 0; i < n; i++) {
    const y = 640 + rnd() * 290;
    const spread = 160 + (y - 600) * 1.6;
    const x = 836 + (rnd() - 0.5) * 2 * spread;
    loopSardines.push({ x, y, h: 30 + (y - 600) * 0.55, st: 1 + ((rnd() * Math.min(4, 1 + S.loop_count)) | 0), flip: rnd() < 0.5 });
  }
  loopSardines.sort((a, b) => a.y - b.y);
}
function drawLoopSardines() {
  for (const f of loopSardines) {
    const bob = Math.sin(T / 700 + f.x) * 2;
    drawSpr(ctx, SPR['spr_sardine_stage' + f.st], f.x, f.y + bob, f.h, { flip: f.flip });
  }
}

function drawRises(dt) {
  for (let i = rises.length - 1; i >= 0; i--) {
    const r = rises[i]; r.t += dt;
    const k = r.t / r.dur;
    if (k >= 1) { rises.splice(i, 1); continue; }
    const up = k < 0.25 ? k / 0.25 : k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25;
    const ease = 1 - Math.pow(1 - up, 3);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, r.y); ctx.clip();
    drawSpr(ctx, SPR[r.stage], r.x, r.y + r.h * (1 - ease), r.h, { flip: r.flip });
    ctx.restore();
  }
}
function drawParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.t += dt;
    if (p.t > p.life) { parts.splice(i, 1); continue; }
    p.vy += (p.g || 0) * dt / 16; p.x += p.vx * dt / 16; p.y += p.vy * dt / 16;
    ctx.globalAlpha = 1 - p.t / p.life;
    ctx.fillStyle = p.c;
    const s = Math.round(p.size); ctx.fillRect(Math.round(p.x), Math.round(p.y), s, s);
  }
  ctx.globalAlpha = 1;
}

// ── 좌측 창가: 창밖 풍경이 15초 주기로 반복 ──
const WINDOW_FRAMES = ['bg_car4_left', 'window_loop_2', 'window_loop_3', 'window_loop_4'];
const WINDOW_TEXT = [
  '눈 덮인 들판. 아까도 본 것 같은 풍경이다.',
  '건널목 차단기가 땡-땡-땡-땡 울리며 지나간다.',
  '건널목이 또 지나간다. 경보기는 언제나 네 번 울린다.',
  '눈 속에 작은 역사가 보였다가… 다시 처음 풍경으로 돌아간다.',
];
const FRAME_MS = 3750;
function windowFrame() { return Math.floor(T / FRAME_MS) % WINDOW_FRAMES.length; }
function drawLeftWindow() {
  const f = windowFrame();
  const k = (T % FRAME_MS) / FRAME_MS;
  drawBg(IMG[WINDOW_FRAMES[f]]);
  if (k > 0.85) drawBg(IMG[WINDOW_FRAMES[(f + 1) % 4]], { alpha: (k - 0.85) / 0.15 });
  // 지나가는 전봇대 그림자
  const px = W * 1.3 - ((T % 2500) / 2500) * W * 1.6;
  ctx.save();
  ctx.beginPath(); ctx.rect(90, 50, 1080, 780); ctx.clip();
  ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillRect(px, 0, 34, H);
  ctx.restore();
}

// ── 연결 통로 (그림이 아직 없어서 코드로 그림) ──
function makeCorridorBg() {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  let s = 5; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  // 벽
  g.fillStyle = '#222'; g.beginPath(); g.moveTo(0, 0); g.lineTo(620, 200); g.lineTo(620, 600); g.lineTo(0, H); g.fill();
  g.beginPath(); g.moveTo(W, 0); g.lineTo(1052, 200); g.lineTo(1052, 600); g.lineTo(W, H); g.fill();
  // 주름진 연결막
  g.strokeStyle = '#444'; g.lineWidth = 6;
  for (let i = 0; i < 9; i++) {
    const t = i / 9, xl = t * 620, xr = W - t * 620;
    g.beginPath(); g.moveTo(xl, t * 200); g.lineTo(xl, H - t * 341); g.stroke();
    g.beginPath(); g.moveTo(xr, t * 200); g.lineTo(xr, H - t * 341); g.stroke();
  }
  // 천장
  g.fillStyle = '#111'; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(1052, 200); g.lineTo(620, 200); g.fill();
  // 바닥 (양옆 판자만 남음)
  g.fillStyle = '#333'; g.beginPath(); g.moveTo(0, H); g.lineTo(620, 600); g.lineTo(700, 600); g.lineTo(480, H); g.fill();
  g.beginPath(); g.moveTo(W, H); g.lineTo(1052, 600); g.lineTo(972, 600); g.lineTo(1192, H); g.fill();
  // 뜯긴 바닥 사이 선로 자갈
  g.fillStyle = '#111'; g.beginPath(); g.moveTo(480, H); g.lineTo(700, 600); g.lineTo(972, 600); g.lineTo(1192, H); g.fill();
  for (let i = 0; i < 2600; i++) {
    const y = 600 + Math.pow(rnd(), 0.8) * 341, t = (y - 600) / 341;
    const x0 = 700 - t * 220, x1 = 972 + t * 220, x = x0 + rnd() * (x1 - x0);
    g.fillStyle = rnd() < 0.3 ? '#AAAAAA' : '#444444';
    const sz = 2 + t * 5; g.fillRect(x | 0, y | 0, sz, sz * 0.7);
  }
  // 침목
  g.fillStyle = '#2a2a2a';
  [640, 700, 780, 880].forEach(y => { const t = (y - 600) / 341; g.fillRect(700 - t * 220, y, 272 + t * 440, 8 + t * 14); });
  // 3호차 문
  g.fillStyle = '#AAAAAA'; g.fillRect(728, 245, 216, 360);
  g.fillStyle = '#1a1a1a'; g.fillRect(740, 257, 192, 343);
  g.fillStyle = '#444'; g.fillRect(780, 290, 112, 120);
  g.fillStyle = '#AAAAAA'; g.fillRect(784, 294, 104, 112);
  for (let i = 0; i < 300; i++) { g.fillStyle = rnd() < 0.5 ? '#FFFFFF' : '#777'; g.fillRect(784 + rnd() * 104, 294 + rnd() * 112, 3, 3); }
  g.fillStyle = '#444'; g.fillRect(900, 440, 14, 40); // 손잡이
  g.fillStyle = '#FFFFFF'; g.fillRect(808, 210, 56, 28);
  g.fillStyle = '#000'; g.font = 'bold 24px monospace'; g.textAlign = 'center'; g.fillText('3', 836, 232);
  // 고드름
  g.fillStyle = '#FFFFFF';
  for (let x = 630; x < 1050; x += 22 + rnd() * 20) { const l = 10 + rnd() * 40; g.beginPath(); g.moveTo(x, 200); g.lineTo(x + 8, 200); g.lineTo(x + 4, 200 + l); g.fill(); }
  return c;
}
const WAVE_SEQ = [1, 2, 3, 2];
let waveIdx = 0, waveTimer = 0, waveVis = 1;
const WAVE_ROWS = [ // 깊이별 정어리 줄
  { y: 640, xs: [740, 790, 840, 890, 935], s: 0.5 },
  { y: 740, xs: [660, 730, 800, 870, 940, 1010], s: 0.75 },
  { y: 870, xs: [570, 660, 750, 840, 930, 1020, 1110], s: 1.05 },
];
function drawCorridor() {
  ctx.drawImage(CORRIDOR_BG, 0, 0);
  // 깜빡이는 등
  const flick = Math.sin(T / 90) > 0.93 ? 0.4 : 1;
  ctx.fillStyle = `rgba(255,255,255,${0.9 * flick})`; ctx.fillRect(800, 205, 72, 10);
  const hv = S.is_sardine_frozen ? S.sardine_wave_height : waveVis;
  for (const row of WAVE_ROWS) {
    row.xs.forEach((x, i) => {
      const ph = S.is_sardine_frozen ? 0 : Math.sin(T / 260 + i * 0.9) * 0.15;
      const hh = (40 + hv * 50 + ph * 50) * row.s;
      if (S.is_sardine_frozen) drawSpr(ctx, SPR.spr_sardine_frozen, x, row.y, hh * 1.1, { flip: i % 2 === 0 });
      else drawSpr(ctx, SPR['spr_sardine_stage' + Math.min(4, Math.round(hv) + 1)], x, row.y, hh, { flip: i % 2 === 0 });
    });
  }
  if (S.is_sardine_frozen) {
    // 굳은 정어리 위 소금 결정
    ctx.fillStyle = '#FFFFFF';
    for (let i = 0; i < 60; i++) { const x = 560 + ((i * 97) % 560), y = 560 + ((i * 53) % 330); if ((T / 200 + i) % 7 < 1) ctx.fillRect(x, y, 4, 4); }
    if (S.sardine_wave_height === 3) { // 하얀 계단 다리
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      [[620, 880, 440, 18], [680, 770, 320, 14], [730, 670, 210, 10], [760, 600, 150, 8]].forEach(([x, y, w, h]) => ctx.fillRect(x, y - 40, w, h));
    }
  }
  // 높이 표시 막대 (단서)
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(1200, 300, 40, 220);
  for (let i = 1; i <= 3; i++) {
    const on = (S.is_sardine_frozen ? S.sardine_wave_height : WAVE_SEQ[waveIdx]) >= i;
    ctx.fillStyle = on ? (i === 3 ? '#FFFFFF' : '#AAAAAA') : '#222';
    ctx.fillRect(1206, 520 - i * 70, 28, 60);
  }
}

// ── 간이역 플랫폼 ──
const FUSE = { x: 688, y: 372, w: 74, h: 96 };
const BELL = { x: 482, y: 300 };
const FIELD_SPOTS = [[1250, 720, 80], [1405, 780, 95], [1540, 700, 80], [1330, 870, 110]];
let beatTimer = 0, beatIdx = -1;
const fuse = { ice: 1 };
function drawFusebox() {
  const { x, y, w, h } = FUSE;
  ctx.fillStyle = '#000'; ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
  ctx.fillStyle = '#444'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#AAAAAA'; ctx.fillRect(x + 6, y + 6, w - 12, h - 12);
  ctx.fillStyle = '#000';
  ctx.beginPath(); ctx.moveTo(x + 40, y + 18); ctx.lineTo(x + 26, y + 50); ctx.lineTo(x + 38, y + 50); ctx.lineTo(x + 32, y + 78); ctx.lineTo(x + 50, y + 42); ctx.lineTo(x + 38, y + 42); ctx.fill();
  if (S.fusebox_thawed) { ctx.fillStyle = (T % 600 < 300) ? '#FFFFFF' : '#444'; ctx.fillRect(x + w - 16, y + 10, 6, 6); }
  if (fuse.ice > 0) {
    ctx.save(); ctx.globalAlpha = fuse.ice;
    ctx.drawImage(FROST_BOX, x - 14, y - 18);
    ctx.restore();
  }
}
function drawBell() {
  const { x, y } = BELL;
  ctx.fillStyle = '#000'; ctx.fillRect(x - 18, y - 4, 36, 34);
  ctx.fillStyle = '#AAAAAA'; ctx.fillRect(x - 14, y, 28, 22);
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x - 10, y + 3, 8, 6);
  ctx.fillStyle = '#444'; ctx.fillRect(x - 3, y + 22, 6, 6);
  if (!S.fusebox_thawed) { ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(x - 16, y - 6, 32, 6); }
}
function drawStation() {
  drawBg(IMG.bg_station_platform);
  drawFusebox();
  drawBell();
  if (S.fusebox_thawed) {
    // 신호등 점등
    const on = 0.7 + Math.sin(T / 200) * 0.3;
    const g = ctx.createRadialGradient(1452, 72, 2, 1452, 72, 60);
    g.addColorStop(0, `rgba(255,255,255,${on})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(1390, 10, 124, 124);
    // 배전함 → 들판 정어리 → 신호등으로 이어지는 전기
    ctx.fillStyle = '#FFFFFF';
    const path = [[FUSE.x + 37, FUSE.y], [1150, 520], [1405, 640], [1470, 300], [1452, 90]];
    for (let i = 0; i < 18; i++) {
      const u = ((T / 1400) + i / 18) % 1, seg = u * (path.length - 1), si = Math.floor(seg), f = seg - si;
      const [ax, ay] = path[si], [bx, by] = path[si + 1];
      ctx.fillRect(ax + (bx - ax) * f + (Math.random() - 0.5) * 6, ay + (by - ay) * f + (Math.random() - 0.5) * 6, 4, 4);
    }
  }
}

// ── 3인칭 감시 컷신 ──
function drawCutscene() {
  const k = cut.t / cut.dur;
  const img = cut.kind === 'station' ? IMG.bg_station_platform : IMG.cutscene_window_watcher;
  const z = 1.12 - k * 0.08;
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2);
  ctx.drawImage(img, 0, 0, W, H);
  ctx.restore();
  drawSnow(0.8);
  // 감시 화면 효과
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  for (let y = (T / 20) % 6; y < H; y += 6) ctx.fillRect(0, y, W, 2);
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.95);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.9)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 4;
  [[40, 40, 1, 1], [W - 40, 40, -1, 1], [40, H - 40, 1, -1], [W - 40, H - 40, -1, -1]].forEach(([x, y, a, b]) => {
    ctx.beginPath(); ctx.moveTo(x, y + 60 * b); ctx.lineTo(x, y); ctx.lineTo(x + 60 * a, y); ctx.stroke();
  });
  ctx.fillStyle = '#FFFFFF'; ctx.font = '32px Galmuri11, monospace'; ctx.textAlign = 'left';
  if (T % 1000 < 600) { ctx.beginPath(); ctx.arc(90, 95, 11, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillText('REC', 112, 106);
  ctx.textAlign = 'right';
  ctx.fillText(cut.label || '', W - 80, 106);
  ctx.fillText('16:44:00', W - 80, H - 80);
  ctx.textAlign = 'left';
  ctx.fillText('LOOP ' + String(S.loop_count).padStart(2, '0'), 80, H - 80);
}

// ───────── 장면별 핫스팟 ─────────
function rect(x, y, w, h) { return { x, y, w, h }; }
function sceneName() {
  if (S.current_scene === 'Car4_Main' || S.current_scene === 'Car4_LeftWindow')
    return S.view_direction === 3 ? 'Car4_LeftWindow' : 'Car4_Main';
  return S.current_scene;
}
function hotspots() {
  const sc = S.current_scene;
  const out = [];
  if (sc === 'Car4_Main' || sc === 'Car4_LeftWindow') {
    const v = S.view_direction;
    if (v === 0) {
      if (!S.flags.blindSolved) {
        out.push({ ...rect(795, 312, 84, 118), name: BLIND_NAME.C, click: () => clickBlind('C'), use: it => useOnBlind(it) });
        out.push({ ...rect(0, 130, 610, 400), name: BLIND_NAME.L, click: () => clickBlind('L'), use: it => useOnBlind(it) });
        out.push({ ...rect(1062, 130, 610, 400), name: BLIND_NAME.R, click: () => clickBlind('R'), use: it => useOnBlind(it) });
        out.push({ ...rect(770, 430, 135, 170), name: '4호차 연결문', click: () => say('비늘 같은 성에가 문을 꽉 물고 있다. 꿈쩍도 하지 않는다.'), use: it => it === 'item_yuzu' && !S.flags.yuzuEmpty ? say('캔을 대 보았지만 성에는 녹지 않는다. 이건 열기로 녹는 얼음이 아닌 것 같다.') : null });
      } else {
        out.push({ ...rect(770, 290, 135, 310), name: '연결문 → 연결 통로', click: () => goCorridor() });
      }
      out.push({ ...rect(600, 620, 470, 320), name: '바닥 틈새', click: () => { if (!S.flags.blindSolved) playSequence(); else say('정어리들이 조용히 숨을 고르고 있다.'); } });
    } else if (v === 1) {
      if (!S.flags.saltTaken) out.push({ ...rect(150, 540, 200, 220), name: '제설용 소금 통', click: () => pickUp('item_salt', '제설용 굵은 소금 통을 주웠다. 자루에 눈꽃 무늬가 찍혀 있다.') });
      out.push({ ...rect(500, 40, 1040, 760), name: '창문', click: () => say('창밖은 온통 하얗다. 성에 너머로 정어리 한 마리가 이쪽을 보고 있다.'), use: it => it === 'item_yuzu' && !S.flags.yuzuEmpty ? say('성에가 잠깐 녹았다가 금세 다시 얼어붙었다.') : null });
      out.push({ ...rect(0, 780, 520, 160), name: '좌석', click: () => say('좌석에 서리가 앉아 있다. 오래 아무도 앉지 않은 것 같다.') });
    } else if (v === 2) {
      if (!S.flags.yuzuTaken) out.push({ ...rect(870, 560, 110, 150), name: '유자차 캔', click: () => takeYuzu() });
      out.push({ ...rect(770, 290, 135, 310), name: '후면 문 (5호차)', click: () => say('두꺼운 얼음이 문을 통째로 삼켰다. 5호차로는 갈 수 없다.'), use: it => it === 'item_yuzu' && !S.flags.yuzuEmpty ? say('이 정도 얼음은 캔 하나로는 어림없다.') : null });
      out.push({ ...rect(940, 270, 110, 120), name: '노선도', click: () => { say('노선도: 「0번 선로 — 발아행」. 중간 역 이름은 성에에 지워져 있다.'); addNote('노선도: 0번 선로, 종착역은 [발아]. 역 이름은 지워져 있었다.'); } });
    } else if (v === 3) {
      out.push({ ...rect(90, 50, 1080, 560), name: '창밖 풍경', click: () => lookWindow(), use: it => it === 'item_yuzu' && !S.flags.yuzuEmpty ? say('성에가 잠깐 녹았다가 금세 다시 얼었다.') : null });
      out.push({ ...rect(100, 620, 600, 240), name: '창틀', click: () => say('창틀 틈에서도 정어리가 고개를 내밀었다. …눈이 마주쳤다.') });
      out.push({ ...rect(1180, 500, 492, 441), name: '좌석', click: () => say('빈 좌석. 시트가 얼음처럼 차갑다.') });
    }
  } else if (sc === 'Corridor_4to3') {
    out.push({ ...rect(728, 245, 216, 330), name: '3호차 연결문', click: () => crossCorridor() });
    out.push({ ...rect(480, 560, 712, 381), name: '정어리 파도', click: () => say(S.is_sardine_frozen ? (S.sardine_wave_height === 3 ? '하얗게 굳은 정어리가 계단처럼 이어져 있다.' : '정어리가 낮게 굳어 버렸다. 이 높이로는 건널 수 없다.') : '바닥이 뜯긴 자리에서 정어리 떼가 파도처럼 오르내린다.'), use: it => useOnWave(it) });
  } else if (sc === 'Station_Platform') {
    out.push({ ...rect(FUSE.x - 14, FUSE.y - 18, FUSE.w + 28, FUSE.h + 36), name: '신호 배전함', click: () => say(S.fusebox_thawed ? '배전함이 웅웅 소리를 내며 살아났다.' : '두꺼운 얼음과 비늘 서리에 덮여 있다. 녹일 수 있다면…'), use: it => useOnFuse(it) });
    out.push({ ...rect(BELL.x - 30, BELL.y - 20, 60, 60), name: '발차 벨', click: () => ringBell() });
    out.push({ ...rect(1420, 30, 70, 110), name: '신호등', click: () => say(S.fusebox_thawed ? '신호등이 하얗게 빛난다. 출발해도 좋다는 뜻이다.' : '신호등이 꺼져 있다. 전기가 끊긴 것 같다.') });
    out.push({ ...rect(300, 525, 135, 185), name: '역 안내판', click: () => { say('「설국 건널목」 — 다음 역: 지워져 있음. 아래에 작은 글씨: "발차 전, 신호를 확인할 것."'); addNote('역 안내판: 발차 전에 신호를 확인할 것.'); } });
    out.push({ ...rect(930, 190, 450, 420), name: '열차', click: () => say('열차가 숨을 쉬듯 하얀 김을 뿜는다. 기다려 주고 있는 것 같다.') });
    out.push({ ...rect(1100, 450, 572, 491), name: '눈밭의 정어리', click: () => { say('건널목이 땡-땡-땡-땡 울릴 때마다 정어리들이 박자에 맞춰 솟아오른다.'); addNote('간이역 눈밭: 정어리들이 건널목 4박자에 맞춰 솟아오른다.'); } });
  }
  return out;
}
function findSpot(x, y) {
  return hotspots().find(h => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
}

// ───────── 퍼즐 1: 리듬 블라인드 ─────────
async function playSequence() {
  if (busy) return;
  busy = true;
  say('바닥 틈새가 꿈틀거린다…', 2200);
  await wait(900);
  for (const z of ORDER) {
    const [x, y, h] = RISE_AT[z];
    spawnRise(x, y, h, { stage: 'spr_sardine_stage4' });
    Snd.play('rise');
    await wait(950);
  }
  busy = false;
  if (!S.flags.seqSeen) {
    S.flags.seqSeen = true;
    addNote('정어리 순서: 왼쪽 좌석 밑 → 오른쪽 좌석 밑 → 가운데 통로');
  }
}
function clickBlind(z) {
  if (busy) return;
  if (blind[z] > 0.5) { say('이미 내려 둔 블라인드다.'); return; }
  if (!S.flags.seqSeen) { say('블라인드를 내려 볼까… 아니, 먼저 바닥에서 뭔가 움직인 것 같다.'); playSequence(); return; }
  if (z === ORDER[blindStep]) {
    blindStep++;
    Snd.play('blind');
    tween(blind, z, 1, 400);
    if (blindStep === ORDER.length) solveBlinds();
  } else {
    Snd.play('blind');
    tween(blind, z, 1, 300);
    failLoop();
  }
}
async function solveBlinds() {
  busy = true;
  await wait(500);
  await tween(FX, 'dark', 0.45, 900);
  say('객차가 어두워지자, 연결문의 비늘 성에가 스르르 사라졌다.', 3000);
  await tween(FX, 'frost', 0, 1400);
  Snd.play('unlock');
  S.flags.blindSolved = true;
  save();
  await wait(600);
  say('덜컥— 연결문의 잠금이 풀렸다.');
  busy = false;
}
async function failLoop() {
  busy = true;
  Snd.play('wrong');
  shake(500, 8);
  say('…순서가 틀렸다.', 1200);
  await wait(600);
  await tween(FX, 'black', 1, 700);
  S.loop_count++;
  makeLoopSardines();
  save();
  updateHud();
  FX.black = 0;
  await playCutscene('watcher', 2700, 'CAM-04  4호차 창밖');
  FX.black = 1;
  blind.L = blind.R = blind.C = 0; blindStep = 0;
  await wait(300);
  await tween(FX, 'black', 0, 800);
  say(`16:44. 시계는 여전히 멈춰 있다. 바닥의 정어리가 늘어난 것 같다… (루프 ${S.loop_count}회)`, 3200);
  await wait(1600);
  busy = false;
  playSequence();
}
async function useOnBlind(it) {
  if (it === 'item_watch') {
    if (blindStep === 0) { say('되돌릴 것이 없다.'); return true; }
    await rewindFx();
    blind.L = blind.R = blind.C = 0; blindStep = 0;
    say('블라인드가 거꾸로 말려 올라갔다.');
    return true;
  }
  return null;
}

// ───────── 아이템 줍기 ─────────
function pickUp(id, text) {
  if (!has(id)) S.inventory.push(id);
  if (id === 'item_salt') S.flags.saltTaken = true;
  if (id === 'item_yuzu') S.flags.yuzuTaken = true;
  Snd.play('pickup');
  save(); renderInv();
  say(text);
}
async function takeYuzu() {
  if (busy) return;
  busy = true;
  pickUp('item_yuzu', '따뜻한 유자차 캔을 주웠다. 아직 김이 난다. …누가 두고 간 걸까?');
  await wait(1400);
  FX.black = 0;
  await playCutscene('watcher', 2200, 'CAM-04  4호차 창밖');
  say('누군가 창밖에서 보고 있었던 것 같다.');
  busy = false;
}

function lookWindow() {
  const f = windowFrame();
  say(WINDOW_TEXT[f]);
  if (f === 1 || f === 2) {
    for (let i = 0; i < 4; i++) setTimeout(() => Snd.play('ding', 0.12), i * 450);
    if (!S.flags.crossingNoted) { S.flags.crossingNoted = true; addNote('창밖 건널목 경보기: 땡-땡-땡-땡, 언제나 4박자.'); }
  }
}

// ───────── 퍼즐 2: 소금 발판 ─────────
async function goCorridor() {
  if (busy) return;
  busy = true;
  Snd.play('door');
  await tween(FX, 'black', 1, 500);
  setScene('Corridor_4to3');
  await tween(FX, 'black', 0, 500);
  if (!S.flags.corridorSeen) {
    S.flags.corridorSeen = true;
    say('바닥이 뜯겨 선로 자갈이 드러나 있다. 그 틈에서 정어리 떼가 파도처럼 오르내린다.', 3600);
    addNote('연결 통로 파도: 낮음 → 중간 → 최고 → 중간 → … 반복.');
  }
  busy = false;
}
async function useOnWave(it) {
  if (it === 'item_salt') {
    if (S.is_sardine_frozen) { say('이미 하얗게 굳어 있다.'); return true; }
    S.is_sardine_frozen = true;
    S.sardine_wave_height = WAVE_SEQ[waveIdx];
    Snd.play('freeze');
    for (let i = 0; i < 40; i++) parts.push({ x: 600 + Math.random() * 480, y: 560, vx: (Math.random() - 0.5) * 2, vy: Math.random() * 3, g: 0.3, life: 900, t: 0, size: 4, c: '#FFFFFF' });
    save();
    say(S.sardine_wave_height === 3 ? '소금을 뿌리자 정어리 파도가 꼭대기에서 하얗게 굳었다! 계단 다리가 생겼다.' : '소금을 뿌리자 정어리가 하얗게 굳었다. …그런데 너무 낮은 데서 굳어 버렸다.');
    return true;
  }
  if (it === 'item_watch') {
    if (!S.is_sardine_frozen) { say('아직 되돌릴 것이 없다.'); return true; }
    await rewindFx();
    S.is_sardine_frozen = false;
    save();
    say('태엽을 감자, 굳었던 정어리들이 다시 꿈틀거리기 시작했다.');
    return true;
  }
  return null;
}
async function crossCorridor() {
  if (busy) return;
  if (!S.is_sardine_frozen) { say('정어리 떼가 넘실거려 건널 수 없다. 저 파도를 멈출 방법이 없을까?'); return; }
  if (S.sardine_wave_height < 3) { say('높이가 부족해 건널 수 없다.'); return; }
  busy = true;
  Snd.play('click');
  await tween(FX, 'zoom', 1.25, 900);
  Snd.play('door');
  await tween(FX, 'black', 1, 500);
  FX.zoom = 1;
  Snd.play('brake');
  shake(1500, 14);
  say('끼이이익—! 열차가 급정거했다.', 2000);
  await wait(1700);
  Snd.play('door');
  FX.black = 0;
  setScene('Station_Platform');
  await playCutscene('station', 3000, 'CAM-02  설국 건널목역');
  FX.black = 1;
  await wait(200);
  await tween(FX, 'black', 0, 900);
  if (!S.flags.stationSeen) {
    S.flags.stationSeen = true;
    save();
    say('문이 열렸다. 눈 내리는 간이역. 어디선가 건널목 경보기가 울리고 있다.', 3600);
  }
  busy = false;
}

// ───────── 퍼즐 3: 해빙과 발차 ─────────
async function useOnFuse(it) {
  if (it !== 'item_yuzu') return null;
  if (S.fusebox_thawed) { say('이미 녹였다.'); return true; }
  if (S.flags.yuzuEmpty) { say('빈 캔은 이제 따뜻하지 않다.'); return true; }
  busy = true;
  say('따뜻한 유자차 캔을 배전함에 꼭 대었다…', 2000);
  Snd.play('steam');
  for (let i = 0; i < 50; i++) setTimeout(() => parts.push({ x: FUSE.x + Math.random() * FUSE.w, y: FUSE.y + Math.random() * FUSE.h, vx: (Math.random() - 0.5), vy: -1 - Math.random() * 1.5, g: -0.01, life: 1400, t: 0, size: 6 + Math.random() * 6, c: 'rgba(255,255,255,0.6)' }), i * 30);
  await tween(fuse, 'ice', 0, 1800);
  S.fusebox_thawed = true;
  S.flags.yuzuEmpty = true;
  renderInv();
  save();
  Snd.play('zap');
  shake(300, 4);
  await wait(500);
  say('배전함이 녹자, 눈밭의 정어리들이 꼬리를 맞대어 전기를 이었다. 신호등이 켜졌다!', 4200);
  busy = false;
  return true;
}
async function ringBell() {
  if (busy) return;
  if (!S.fusebox_thawed) { say('발차 벨을 눌렀지만 소리가 나지 않는다. 신호가 꺼져 있다.'); return; }
  if (S.stamp_count >= 1) { Snd.play('bell'); say('따르르릉— 이미 스탬프를 받았다.'); return; }
  busy = true;
  Snd.play('bell');
  shake(400, 3);
  say('따르르르릉——!', 1600);
  await wait(1600);
  S.stamp_count = 1;
  save();
  openTicket(true);
  Snd.play('stamp');
  addNote('멜로디 조각 1: 발차 벨 — 따르르릉 (설국 건널목)');
  await wait(2600);
  busy = false;
  closePopup();
  chapterClear();
}
function chapterClear() {
  S.flags.cleared = true; save();
  const c = $('popupCard');
  c.innerHTML = `<h2>1장 클리어 · 설국 건널목</h2>
    <p>승차권에 첫 번째 스탬프가 찍혔다.<br>열차는 다시 하얀 들판을 달리기 시작한다.</p>
    <p class="muted">2장 · 식당차와 대합실 — 만드는 중</p>
    <p class="muted">루프 ${S.loop_count}회 · 스탬프 ${S.stamp_count}개</p>
    <button class="close" id="btnStay">계속 둘러보기</button>
    <button class="close" id="btnTitle">처음 화면</button>`;
  $('popup').hidden = false;
  $('btnStay').onclick = closePopup;
  $('btnTitle').onclick = () => { closePopup(); showTitle(); };
}

async function rewindFx() {
  busy = true;
  Snd.play('rewind');
  for (let i = 0; i < 6; i++) { FX.white = 0.5; await wait(80); FX.white = 0; await wait(120); }
  busy = false;
}

// ───────── 장면 전환 ─────────
function setScene(name) {
  S.current_scene = name;
  if (name === 'Car4_Main' && S.view_direction === 3) S.current_scene = 'Car4_LeftWindow';
  Snd.ambient(name === 'Station_Platform' ? 'wind' : 'train');
  save();
  updateNav();
}
async function turn(d) {
  if (busy || onTitle || !$('popup').hidden) return;
  if (!(S.current_scene === 'Car4_Main' || S.current_scene === 'Car4_LeftWindow')) return;
  busy = true;
  Snd.play('click');
  await tween(FX, 'black', 0.85, 150);
  S.view_direction = (S.view_direction + d + 4) % 4;
  S.current_scene = S.view_direction === 3 ? 'Car4_LeftWindow' : 'Car4_Main';
  save(); updateNav();
  await tween(FX, 'black', 0, 200);
  busy = false;
}
async function backToCar() {
  if (busy) return;
  if (S.current_scene !== 'Corridor_4to3') return;
  busy = true;
  Snd.play('door');
  await tween(FX, 'black', 1, 400);
  S.view_direction = 0;
  setScene('Car4_Main');
  await tween(FX, 'black', 0, 400);
  busy = false;
}

// ───────── 그리기 루프 ─────────
let last = performance.now();
function frame(now) {
  const dt = Math.min(50, now - last); last = now; T += dt;
  update(dt);
  draw(dt);
  requestAnimationFrame(frame);
}
function update(dt) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i]; tw.t += dt;
    const k = Math.min(1, tw.t / tw.ms);
    tw.obj[tw.key] = tw.from + (tw.to - tw.from) * k;
    if (k >= 1) { tweens.splice(i, 1); tw.r(); }
  }
  if (cut) cut.t += dt;
  if (S.current_scene === 'Corridor_4to3' && !S.is_sardine_frozen) {
    waveTimer += dt;
    if (waveTimer > 700) { waveTimer = 0; waveIdx = (waveIdx + 1) % WAVE_SEQ.length; S.sardine_wave_height = WAVE_SEQ[waveIdx]; }
    waveVis += (WAVE_SEQ[waveIdx] - waveVis) * Math.min(1, dt / 110);
  }
  if (S.current_scene === 'Station_Platform' && !onTitle && !cut) {
    beatTimer += dt;
    const cycle = 4200, b = Math.floor(beatTimer / 450);
    if (beatTimer > cycle) { beatTimer = 0; beatIdx = -1; }
    else if (b < 4 && b !== beatIdx) {
      beatIdx = b;
      Snd.play('ding', 0.07);
      const [x, y, h] = FIELD_SPOTS[b];
      spawnRise(x, y, h, { stage: 'spr_sardine_stage2', dur: 700 });
    }
  }
}
function draw(dt) {
  ctx.save();
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (FX.shakeUntil && T < FX.shakeUntil) ctx.translate((Math.random() - 0.5) * FX.shake, (Math.random() - 0.5) * FX.shake);
  if (FX.zoom !== 1) { ctx.translate(W / 2, H * 0.45); ctx.scale(FX.zoom, FX.zoom); ctx.translate(-W / 2, -H * 0.45); }

  if (onTitle) {
    drawBg(IMG.cutscene_window_watcher, { dim: 0.2 });
    drawSnow(1, dt);
  } else {
    const sc = S.current_scene;
    if (sc === 'Car4_Main' || sc === 'Car4_LeftWindow') {
      const v = S.view_direction;
      if (v === 0) {
        drawBg(IMG.bg_car4_front);
        drawLoopSardines();
        drawBlinds();
        if (FX.frost > 0) { ctx.save(); ctx.globalAlpha = FX.frost; ctx.drawImage(FROST_DOOR, 776, 298); ctx.restore(); }
        drawRises(dt);
        if (S.flags.blindSolved || FX.dark > 0) {
          ctx.fillStyle = `rgba(0,0,0,${S.flags.blindSolved ? 0.45 : FX.dark})`; ctx.fillRect(0, 0, W, H);
          if (S.flags.blindSolved) { // 열린 문 틈으로 새는 빛
            const g = ctx.createRadialGradient(836, 450, 10, 836, 450, 220);
            g.addColorStop(0, 'rgba(255,255,255,0.25)'); g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = g; ctx.fillRect(600, 230, 470, 440);
          }
        }
      } else if (v === 1) {
        drawBg(IMG.bg_car4_right, { flip: true });
        if (!S.flags.saltTaken) drawSpr(ctx, SPR.icon_salt, 250, 740, 170);
      } else if (v === 2) {
        drawBg(IMG.bg_car4_front, { flip: true, dim: 0.35 });
        drawLoopSardines();
        ctx.save(); ctx.globalAlpha = 0.95; ctx.drawImage(FROST_DOOR, 776, 298); ctx.drawImage(FROST_DOOR, 776, 298); ctx.restore();
        ctx.fillStyle = '#444444'; ctx.fillRect(946, 276, 98, 108); ctx.fillStyle = '#111'; ctx.fillRect(952, 282, 86, 96);
        ctx.fillStyle = '#777777'; for (let i = 0; i < 5; i++) ctx.fillRect(962, 296 + i * 16, 66 - (i % 2) * 20, 4);
        if (!S.flags.yuzuTaken) {
          drawSpr(ctx, SPR.icon_yuzu, 925, 700, 130);
          if (Math.random() < 0.15) parts.push({ x: 920 + Math.random() * 14, y: 575, vx: (Math.random() - 0.5) * 0.4, vy: -0.6, g: 0, life: 1200, t: 0, size: 4, c: 'rgba(255,255,255,0.5)' });
        }
      } else {
        drawLeftWindow();
      }
    } else if (sc === 'Corridor_4to3') {
      drawCorridor();
    } else if (sc === 'Station_Platform') {
      drawStation();
      drawRises(dt);
      drawSnow(0.7, dt);
    }
    drawParts(dt);
  }
  ctx.restore();

  if (story) drawStory(dt);
  if (cut) drawCutscene();
  if (FX.white > 0) { ctx.fillStyle = `rgba(255,255,255,${FX.white})`; ctx.fillRect(0, 0, W, H); }
  if (FX.black > 0) { ctx.fillStyle = `rgba(0,0,0,${FX.black})`; ctx.fillRect(0, 0, W, H); }
}

// ───────── 인벤토리 / 팝업 ─────────
function renderInv() {
  const inv = $('inv');
  inv.innerHTML = '';
  SLOT_ORDER.forEach((id, i) => {
    const d = document.createElement('div');
    d.className = 'slot';
    const k = document.createElement('span'); k.className = 'key'; k.textContent = i + 1; d.appendChild(k);
    if (has(id)) {
      d.classList.add('has');
      if (S.selected_item === id) d.classList.add('sel');
      const spr = SPR[ITEMS[id].icon];
      const c = document.createElement('canvas'); c.width = spr.width; c.height = spr.height;
      const g = c.getContext('2d');
      if (id === 'item_yuzu' && S.flags.yuzuEmpty) g.globalAlpha = 0.5;
      g.drawImage(spr, 0, 0);
      d.appendChild(c);
      d.title = ITEMS[id].name();
      d.onclick = e => { e.stopPropagation(); clickSlot(id); };
      d.onmouseenter = () => showHover(d, ITEMS[id].name());
      d.onmouseleave = hideHover;
    }
    inv.appendChild(d);
  });
}
function clickSlot(id) {
  if (busy || onTitle) return;
  Snd.ensure();
  if (ITEMS[id].view) {
    S.selected_item = null;
    if (id === 'item_ticket') openTicket(false); else openNote();
  } else {
    S.selected_item = S.selected_item === id ? null : id;
    Snd.play('select');
    if (S.selected_item) toast(`[${ITEMS[id].name()}] 을(를) 들었다. 쓸 곳을 클릭해 보자. (Esc: 내려놓기)`);
  }
  renderInv();
}
function openTicket(stampNow) {
  const c = $('popupCard');
  const dest = S.stamp_count >= 1 ? '[발아행] · 1역: 설국 건널목 → 2역: ？？？' : '[발아행]';
  c.innerHTML = `<h2>종이 승차권</h2>
    <div class="ticket-wrap"><div id="tkImg" style="width:40%"></div>
    <div><p>0번 선로 · 16:44 발<br><b>${dest}</b></p>
    <div class="stamps">
      <div class="stamp ${S.stamp_count >= 1 ? 'on' : ''} ${stampNow ? 'pop' : ''}">1역<br>설국<br>건널목</div>
      <div class="stamp">2역</div><div class="stamp">3역</div>
    </div></div></div>
    ${stampNow ? '' : '<button class="close" id="btnClose">닫기</button>'}`;
  const spr = SPR.icon_ticket, cvs = document.createElement('canvas');
  cvs.width = spr.width; cvs.height = spr.height; cvs.style.width = '100%';
  cvs.getContext('2d').drawImage(spr, 0, 0);
  $('tkImg').appendChild(cvs);
  $('popup').hidden = false;
  if (!stampNow) $('btnClose').onclick = closePopup;
}
function openNote() {
  const c = $('popupCard');
  const list = S.notes.length ? S.notes.map(n => `<li>${n}</li>`).join('') : '<li class="muted">아직 아무것도 적지 않았다.</li>';
  c.innerHTML = `<h2>겨울방학 관찰노트</h2><ul>${list}</ul><button class="close" id="btnClose">닫기</button>`;
  $('popup').hidden = false;
  $('btnClose').onclick = closePopup;
}
function closePopup() { $('popup').hidden = true; Snd.play('click'); }

// ───────── 입력 ─────────
function toGame(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
function showHover(el, text, x, y) {
  const h = $('hover');
  h.textContent = text; h.style.display = 'block';
  const sr = stage.getBoundingClientRect();
  if (x == null) { const r = el.getBoundingClientRect(); x = r.left + r.width / 2 - sr.left; y = r.top - sr.top - 30; }
  h.style.left = Math.min(sr.width - h.offsetWidth - 4, Math.max(4, x - h.offsetWidth / 2)) + 'px';
  h.style.top = Math.max(4, y) + 'px';
}
function hideHover() { $('hover').style.display = 'none'; }

cv.addEventListener('mousemove', e => {
  if (onTitle || busy) { cv.style.cursor = 'default'; hideHover(); return; }
  const p = toGame(e), s = findSpot(p.x, p.y);
  cv.style.cursor = s ? 'pointer' : 'default';
  if (s) {
    const sr = stage.getBoundingClientRect();
    const label = S.selected_item ? `${ITEMS[S.selected_item].name()} → ${s.name}` : s.name;
    showHover(null, label, e.clientX - sr.left, e.clientY - sr.top - 40);
  } else hideHover();
});
cv.addEventListener('mouseleave', hideHover);
cv.addEventListener('click', async e => {
  Snd.ensure();
  if (onTitle || busy || !$('popup').hidden) return;
  const p = toGame(e), s = findSpot(p.x, p.y);
  if (!s) { if (S.selected_item) { S.selected_item = null; renderInv(); } return; }
  const it = S.selected_item;
  if (it) {
    let r = s.use ? await s.use(it) : null;
    if (r == null) {
      if (it === 'item_yuzu' && S.flags.yuzuEmpty) { Snd.play('hum'); say('빈 캔을 불자 "우우웅—" 낮은 공명음이 울렸다.'); }
      else say(`${ITEMS[it].name()}은(는) 여기엔 쓸 수 없을 것 같다.`);
    }
    S.selected_item = null; renderInv();
  } else {
    s.click();
  }
});
cv.addEventListener('contextmenu', e => { e.preventDefault(); S.selected_item = null; renderInv(); });

window.addEventListener('keydown', e => {
  if (onTitle) return;
  const k = e.key;
  if (k === 'Escape') { if (!$('popup').hidden && !busy) closePopup(); S.selected_item = null; renderInv(); return; }
  if (!$('popup').hidden) return;
  if (k === 'ArrowLeft') turn(-1);
  else if (k === 'ArrowRight') turn(1);
  else if (k === 'ArrowUp' && S.current_scene === 'Car4_Main' && S.view_direction === 0 && S.flags.blindSolved) goCorridor();
  else if (k === 'ArrowDown') backToCar();
  else if (/^[1-5]$/.test(k)) { const id = SLOT_ORDER[+k - 1]; if (has(id)) clickSlot(id); }
});

$('navL').onclick = () => turn(-1);
$('navR').onclick = () => turn(1);
$('navD').onclick = () => backToCar();
$('popup').onclick = e => { if (e.target === $('popup') && !busy) closePopup(); };
$('btnSound').onclick = () => { Snd.ensure(); const on = Snd.toggle(); $('btnSound').textContent = on ? '♪ 소리' : '♪ 꺼짐'; };
$('btnMenu').onclick = () => { if (!busy) showTitle(); };

function updateNav() {
  const inCar = !onTitle && (S.current_scene === 'Car4_Main' || S.current_scene === 'Car4_LeftWindow');
  $('navL').classList.toggle('hide', !inCar);
  $('navR').classList.toggle('hide', !inCar);
  $('navD').classList.toggle('hide', onTitle || S.current_scene !== 'Corridor_4to3');
  ['inv', 'hud', 'topbtns'].forEach(id => $(id).classList.toggle('hide', onTitle));
}
function updateHud() { $('loop').textContent = S.loop_count > 0 ? `↻ 루프 ${S.loop_count}` : ''; }

// ───────── 시작 화면 ─────────
function showTitle() {
  onTitle = true;
  $('title').hidden = false;
  $('btnLoad').classList.toggle('hide', !loadSave());
  $('msg').style.display = 'none';
  Snd.ambient('wind');
  updateNav();
}
function applyState(st) {
  S = Object.assign(freshState(), st);
  S.flags = Object.assign(freshState().flags, st.flags || {});
  S.selected_item = null;
  blind.L = blind.R = blind.C = S.flags.blindSolved ? 1 : 0; blindStep = 0;
  FX.frost = S.flags.blindSolved ? 0 : 1; FX.dark = 0;
  fuse.ice = S.fusebox_thawed ? 0 : 1;
  makeLoopSardines(); updateHud(); renderInv();
}
async function startGame(st) {
  Snd.ensure();
  onTitle = false;
  $('title').hidden = true;
  applyState(st);
  FX.black = 1;
  setScene(S.current_scene);
  if (st === NEW_GAME) {
    busy = true;
    await playIntro();          // story.js: 부모님의 허락 → 열차 안 통화
    FX.black = 1;
    await tween(FX, 'black', 0, 900);
    say('16시 44분. 손목시계가 멈췄다.', 2600); await wait(2700);
    say('할머니 댁으로 가는 마지막 열차… 그런데 이 객차엔 아무도 없다.', 3200); await wait(3300);
    say('바닥 틈새에서, 무언가가 솟아나고 있다.', 2600); await wait(2000);
    busy = false;
    playSequence();
  } else {
    say('16:44. 다시 열차 안이다.');
  }
}
let NEW_GAME = null;
$('btnNew').onclick = () => { NEW_GAME = freshState(); startGame(NEW_GAME); };
$('btnLoad').onclick = () => { const s = loadSave(); if (s) startGame(s); };

// 화면 크기에 맞춰 글자 크기 조절
function fit() { stage.style.fontSize = (stage.clientWidth / 1672 * 22) + 'px'; }
window.addEventListener('resize', fit);

// ───────── 출발 ─────────
(async function boot() {
  fit();
  try {
    await loadAssets((d, n) => { $('loading').textContent = `불러오는 중… ${d}/${n}`; });
  } catch (e) {
    $('loading').textContent = '그림을 불러오지 못했어요.\n' + e.message;
    return;
  }
  FROST_DOOR = makeFrost(120, 300, 11);
  FROST_BOX = makeFrost(FUSE.w + 28, FUSE.h + 36, 23);
  CORRIDOR_BG = makeCorridorBg();
  $('loading').classList.add('hide');
  renderInv();
  showTitle();
  requestAnimationFrame(frame);
})();
