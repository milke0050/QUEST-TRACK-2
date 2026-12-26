/* =========================================================
 * ui.js — 화면 그리기 (캔버스) + 메뉴 화면 (HTML)
 *  배치는 assets/reference/ui-mockup.png 를 따른다.
 *   왼쪽 위  : 지도·층·코인·스킬 포인트, 마법서(Q 로 접기)
 *   오른쪽 위: 알림 (밴시 보호막 속성, 마법진 파괴 …)
 *   왼쪽 아래: 속성 바퀴 (지금 넣는 커맨드의 속성이 빛남) + 액티브 아이템
 *   가운데 아래: COMBO · 복합 영창 · 입력 기록 · 버튼 막대
 *   오른쪽 아래: 기술 숙련 막대, 체력(하트)·마나
 *   맨 아래 줄: 특성 / 스킬 트리 / 영창 지원
 * ========================================================= */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// ---------- 기본 도형 도우미 ----------
function font(size, bold = true) { return `${bold ? 'bold ' : ''}${size}px ${PIXEL_FONT}`; }
function label(text, x, y, size = 14, color = '#fff', align = 'left', bold = true) {
  ctx.font = font(size, bold);
  ctx.textAlign = align;
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineJoin = 'round';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y);
}
function bar(x, y, w, h, ratio, color, back = '#1a1d2e') {
  ctx.fillStyle = '#0a0b12'; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = back; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color; ctx.fillRect(x, y, w * clamp(ratio, 0, 1), h);
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x, y, w * clamp(ratio, 0, 1), Math.max(2, h * 0.3));
  ctx.strokeStyle = '#5a5f7a'; ctx.lineWidth = 2; ctx.strokeRect(x - 1, y - 1, w + 2, h + 2);
}
// 픽셀 느낌 패널: 어두운 바탕 + 이중 테두리
function panel(x, y, w, h, alpha = 0.78) {
  ctx.fillStyle = `rgba(14,15,24,${alpha})`; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#0a0b10'; ctx.lineWidth = 4; ctx.strokeRect(x, y, w, h);
  ctx.strokeStyle = '#6b6f86'; ctx.lineWidth = 2; ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
}
function keycap(x, y, w, h, text, color, lit) {
  ctx.fillStyle = lit ? '#e8e2c8' : '#2a2c38'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = lit ? '#fffbe8' : '#3a3d4c'; ctx.fillRect(x + 2, y + 2, w - 4, h - 8);
  ctx.strokeStyle = '#0b0c12'; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h);
  ctx.font = font(text.length > 1 ? 13 : 18); ctx.textAlign = 'center';
  ctx.fillStyle = lit ? '#111' : (color || '#e8e8f0');
  ctx.fillText(text, x + w / 2, y + h / 2 + 5);
}

/* =========================================================
 * 방 (바닥·벽·문·장식)
 * 바닥과 벽은 미리 한 장으로 그려 둔다 (매 프레임 다시 그리지 않음)
 * ========================================================= */
const floorCache = {};
function seeded(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
/* ---------------------------------------------------------
 * 픽셀 그래픽 방 배경
 *  320×180 작은 캔버스에 픽셀을 한 칸씩 찍고, 4배로 키운다 (흐림 없이 또렷하게)
 *  색은 타이틀 그림처럼 보랏빛 던전 / 보스방은 붉은 보라
 * --------------------------------------------------------- */
const PX = 4;   // 픽셀 하나 = 화면 4px
const ROOM_PALETTES = {
  normal: {
    wall: ['#1c1938', '#211d42', '#26224c'], mortar: '#0c0a1a', wallHi: '#363170', wallLo: '#14122b',
    floor: ['#2a2750', '#2e2a57', '#322e5f'], floorLo: '#1b1936', floorHi: '#3e3a76', crack: '#16142c',
    moss: ['#2c5638', '#3c7246', '#4f8f55'], speck: '#4a4688', rune: null,
    banner: ['#4a2a78', '#5d3794', '#c9a84a'], ledge: '#3b367a',
  },
  boss: {
    wall: ['#26112a', '#2d1432', '#34183a'], mortar: '#0f0610', wallHi: '#4e2350', wallLo: '#1a0b1c',
    floor: ['#36182f', '#3d1c36', '#44203d'], floorLo: '#200d1d', floorHi: '#56284e', crack: '#1a0a17',
    moss: ['#5a1f4f', '#7a2a6a', '#9a3a86'], speck: '#5e2c58', rune: '#ff4a6a',
    banner: ['#6a1428', '#8a1c34', '#d0a040'], ledge: '#5a2656',
  },
};

function buildRoomCanvas(seed, boss) {
  const LW = W / PX, LH = H / PX;
  const lo = document.createElement('canvas'); lo.width = LW; lo.height = LH;
  const g = lo.getContext('2d');
  const R = seeded(seed * 9973 + 7);
  const P = boss ? ROOM_PALETTES.boss : ROOM_PALETTES.normal;
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const dot = (x, y, col, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const rx0 = ROOM.x0 / PX, ry0 = ROOM.y0 / PX, rx1 = ROOM.x1 / PX, ry1 = ROOM.y1 / PX;   // 18,19 ~ 302,149

  // ---------- 벽: 8×4 벽돌 (위 밝은 줄 · 아래 어두운 줄 · 가끔 깨진 모서리) ----------
  dot(0, 0, P.mortar, LW, LH);
  for (let y = 0, row = 0; y < LH; y += 5, row++) {
    for (let x = row % 2 ? -4 : 0; x < LW; x += 9) {
      dot(x, y, pick(P.wall), 8, 4);
      dot(x, y, P.wallHi, 8, 1);
      dot(x, y + 3, P.wallLo, 8, 1);
      if (R() < 0.15) dot(x + Math.floor(R() * 7), y + 1 + Math.floor(R() * 2), P.wallLo);   // 패인 곳
      if (R() < 0.08) dot(x + 7, y, P.mortar);                                                // 깨진 모서리
      if (R() < 0.06) dot(x + Math.floor(R() * 6), y + 3, pick(P.moss), 2, 1);               // 벽 이끼
    }
  }

  // ---------- 바닥: 12×12 타일 (화면 48px, 예전 타일 크기와 같음) ----------
  const T = 12;
  for (let ty = ry0; ty < ry1; ty += T) for (let tx = rx0; tx < rx1; tx += T) {
    const w = Math.min(T, rx1 - tx), h = Math.min(T, ry1 - ty);
    const base = pick(P.floor);
    dot(tx, ty, base, w, h);
    // 돌 결 (작은 점 몇 개)
    for (let k = 0; k < 5; k++) dot(tx + 1 + Math.floor(R() * (w - 2)), ty + 1 + Math.floor(R() * (h - 2)), R() < 0.5 ? P.speck : P.floorLo);
    // 테두리: 위·왼쪽 밝게, 아래·오른쪽 어둡게
    dot(tx, ty, P.floorHi, w, 1); dot(tx, ty, P.floorHi, 1, h);
    dot(tx, ty + h - 1, P.floorLo, w, 1); dot(tx + w - 1, ty, P.floorLo, 1, h);
    // 금 (계단처럼 꺾인 픽셀 선)
    if (R() < 0.22) {
      let cx = tx + 2 + Math.floor(R() * (w - 4)), cy = ty + 2;
      const len = 4 + Math.floor(R() * 6);
      for (let k = 0; k < len && cy < ty + h - 1; k++) { dot(cx, cy, P.crack); if (R() < 0.5) cx += R() < 0.5 ? 1 : -1; else cy++; }
    }
    // 이끼 덩어리
    if (R() < 0.14) {
      const mx = tx + 1 + Math.floor(R() * (w - 5)), my = ty + 1 + Math.floor(R() * (h - 4));
      for (let k = 0; k < 7; k++) dot(mx + Math.floor(R() * 4), my + Math.floor(R() * 3), pick(P.moss));
    }
    // 작은 돌멩이
    if (R() < 0.1) { const sx = tx + 2 + Math.floor(R() * (w - 4)), sy = ty + 2 + Math.floor(R() * (h - 4)); dot(sx, sy, P.floorHi, 2, 1); dot(sx, sy + 1, P.floorLo, 2, 1); }
    // 보스방: 붉은 룬 조각
    if (P.rune && R() < 0.05) { const sx = tx + 3 + Math.floor(R() * (w - 6)), sy = ty + 3 + Math.floor(R() * (h - 6)); dot(sx, sy, P.rune, 3, 1); dot(sx + 1, sy - 1, P.rune, 1, 3); }
  }

  // ---------- 벽 위쪽 턱 + 바닥으로 떨어지는 그림자 (부드러운 그라데이션 대신 계단식 띠) ----------
  dot(rx0 - 1, ry0 - 1, P.ledge, rx1 - rx0 + 2, 1);
  [0.5, 0.35, 0.22, 0.12].forEach((a, i) => dot(rx0, ry0 + i, `rgba(0,0,0,${a})`, rx1 - rx0, 1));
  dot(rx0, ry0, 'rgba(0,0,0,0.25)', 2, ry1 - ry0); dot(rx1 - 2, ry0, 'rgba(0,0,0,0.25)', 2, ry1 - ry0);

  // ---------- 윗벽 장식: 깃발 · 횃불 (문 자리는 비움) ----------
  const doorX = (rx0 + rx1) / 2;
  const torches = [];   // 횃불 자리 (작은 캔버스 픽셀 단위)
  const slots = [rx0 + 30, rx0 + 80, rx1 - 80, rx1 - 30];
  slots.forEach((x, i) => {
    x = Math.round(x);
    if (Math.abs(x - doorX) < 24) return;
    if (i % 3 === 0) {           // 횃불: 받침만 그려 두고, 불꽃은 매 프레임 drawTorchFlames 가 깜빡이게 그린다
      dot(x - 1, ry0 - 9, '#5a4a3a', 3, 4); dot(x - 2, ry0 - 9, '#3a2e24', 5, 1);
      torches.push({ x, y: ry0 - 10, seed: R() * 10 });
    } else {                     // 깃발
      const [b1, b2, gold] = P.banner;
      dot(x - 4, ry0 - 17, '#2a2230', 9, 1);
      dot(x - 3, ry0 - 16, b1, 7, 12); dot(x - 2, ry0 - 16, b2, 5, 11);
      dot(x - 3, ry0 - 4, b1, 2, 1); dot(x + 2, ry0 - 4, b1, 2, 1); dot(x - 1, ry0 - 5, b2, 3, 1);
      dot(x - 1, ry0 - 12, gold, 3, 1); dot(x, ry0 - 13, gold, 1, 3);   // 금색 문양
    }
  });

  // ---------- 가장자리 어둡게 (4단계 계단식) ----------
  for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) {
    const dx = (x - LW / 2) / (LW / 2), dy = (y - LH / 2) / (LH / 2);
    const d = Math.hypot(dx * 0.9, dy);
    const step = d > 1.15 ? 0.45 : d > 1.0 ? 0.32 : d > 0.85 ? 0.2 : d > 0.7 ? 0.1 : 0;
    if (step) dot(x, y, `rgba(0,0,0,${step})`);
  }

  // 4배로 키우기 (최근접 → 픽셀이 또렷하게)
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const big = c.getContext('2d');
  big.imageSmoothingEnabled = false;
  big.drawImage(lo, 0, 0, W, H);
  c.torches = torches;
  return c;
}

// ---------- 횃불 불꽃 (매 프레임): 4가지 모양을 번갈아 + 불빛 세기가 흔들린다 ----------
//  [dx, dy, 너비, 높이, 색] — 작은 픽셀 단위, (0,0) = 받침 바로 위 가운데
const TORCH_FLAMES = [
  [[-1, -3, 3, 3, '#ff7a1a'], [0, -5, 1, 2, '#ffb03a'], [0, -2, 1, 1, '#ffe68a']],
  [[-1, -3, 3, 3, '#ff7a1a'], [-1, -4, 2, 1, '#ff9a2a'], [-1, -6, 1, 2, '#ffb03a'], [0, -2, 1, 1, '#ffe68a']],
  [[-1, -2, 3, 2, '#ff7a1a'], [0, -4, 2, 2, '#ff9a2a'], [1, -5, 1, 1, '#ffb03a'], [0, -2, 1, 1, '#ffe68a']],
  [[-1, -3, 3, 3, '#ff6a14'], [0, -4, 1, 1, '#ff9a2a'], [0, -6, 1, 2, '#ffc04a'], [0, -3, 1, 2, '#ffe68a']],
];
function drawTorchFlames(torches, t) {
  if (!torches) return;
  for (const tc of torches) {
    const x = tc.x * PX, y = tc.y * PX;
    const k = Math.floor(t * 9 + tc.seed * 7) % TORCH_FLAMES.length;              // 1초에 9번 모양 바뀜
    const glow = 0.14 + 0.08 * Math.abs(Math.sin(t * 7.3 + tc.seed)) + 0.04 * Math.sin(t * 17 + tc.seed * 3);
    ctx.fillStyle = `rgba(255,140,40,${glow.toFixed(3)})`;
    ctx.fillRect(x - 4 * PX, y - 7 * PX, 9 * PX, 8 * PX);                          // 불빛 (네모난 도트 빛)
    ctx.fillStyle = `rgba(255,170,60,${(glow * 0.6).toFixed(3)})`;
    ctx.fillRect(x - 2 * PX, y - 6 * PX, 5 * PX, 6 * PX);
    for (const [dx, dy, w, h, col] of TORCH_FLAMES[k]) { ctx.fillStyle = col; ctx.fillRect(x + dx * PX, y + dy * PX, w * PX, h * PX); }
  }
}
function roomCanvas(G) {
  const r = G.room;
  const key = G.mode === 'practice' ? 'practice' : `${r.gx},${r.gy}`;
  if (!floorCache[key]) floorCache[key] = buildRoomCanvas(G.mode === 'practice' ? 3 : r.gx * 31 + r.gy * 17 + 1, r && r.type === 'boss');
  return floorCache[key];
}

function drawRoom(G) {
  const bg = roomCanvas(G);
  ctx.drawImage(bg, 0, 0);
  drawTorchFlames(bg.torches, G.time);
  if (G.mode === 'practice') return;
  const room = G.room;
  const locked = roomLocked(G);
  for (const d in room.doors) {
    if (!room.doors[d]) continue;
    const n = neighborRoom(G, room, d);
    drawDoor(d, locked, n && (n.seen || n.visited) ? n.type : null);
  }
  for (const k of room.decor) drawDecor(k);
}

function drawDoor(d, locked, type) {
  const p = DOOR_POS[d];
  const horiz = d === 'N' || d === 'S';
  const w = horiz ? 100 : 46, h = horiz ? 46 : 100;
  const x = p.x - w / 2 + (d === 'W' ? -26 : d === 'E' ? 26 : 0);
  const y = p.y - h / 2 + (d === 'N' ? -22 : d === 'S' ? 26 : 0);
  const frame = type === 'boss' ? '#a8243c' : type === 'treasure' ? '#c9a227' : type === 'shop' ? '#3fae6a' : type === 'elite' ? '#d98a1e' : '#4a4e60';
  ctx.fillStyle = frame; ctx.fillRect(x - 6, y - 6, w + 12, h + 12);
  ctx.fillStyle = '#05060a'; ctx.fillRect(x, y, w, h);
  if (locked) {
    ctx.fillStyle = '#3a2a1a';
    if (horiz) for (let i = 0; i < 5; i++) ctx.fillRect(x + 8 + i * 19, y + 4, 8, h - 8);
    else for (let i = 0; i < 5; i++) ctx.fillRect(x + 4, y + 8 + i * 19, w - 8, 8);
  }
  if (type === 'boss') label('☠', x + w / 2, y + h / 2 + 7, 20, '#ff6a7a', 'center');
  if (type === 'treasure') label('★', x + w / 2, y + h / 2 + 7, 18, '#ffe04a', 'center');
  if (type === 'shop') label('$', x + w / 2, y + h / 2 + 7, 18, '#6dffa8', 'center');
}

function drawDecor(k) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(k.x - 20, k.y + 10, 40, 6);
  if (k.kind === 'crate') {
    ctx.fillStyle = '#5a3c22'; ctx.fillRect(k.x - 18, k.y - 22, 36, 34);
    ctx.fillStyle = '#7a5530'; ctx.fillRect(k.x - 16, k.y - 20, 32, 6); ctx.fillRect(k.x - 16, k.y + 2, 32, 6);
    ctx.strokeStyle = '#2a1a0e'; ctx.lineWidth = 3; ctx.strokeRect(k.x - 18, k.y - 22, 36, 34);
    ctx.beginPath(); ctx.moveTo(k.x - 16, k.y - 14); ctx.lineTo(k.x + 16, k.y + 2); ctx.stroke();
  } else if (k.kind === 'barrel') {
    ctx.fillStyle = '#6a4426'; ctx.beginPath(); ctx.ellipse(k.x, k.y - 6, 15, 20, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2a1a0e'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#9a9aa8'; ctx.fillRect(k.x - 15, k.y - 16, 30, 3); ctx.fillRect(k.x - 15, k.y + 2, 30, 3);
  } else {
    ctx.fillStyle = '#6a4420'; ctx.fillRect(k.x - 20, k.y - 18, 40, 28);
    ctx.fillStyle = '#c9a227'; ctx.fillRect(k.x - 20, k.y - 8, 40, 4); ctx.fillRect(k.x - 3, k.y - 10, 6, 8);
    ctx.strokeStyle = '#2a1a0e'; ctx.lineWidth = 3; ctx.strokeRect(k.x - 20, k.y - 18, 40, 28);
  }
  ctx.restore();
}

// 상자·상점 진열대·제단·모닥불
function drawProps(G) {
  if (G.mode === 'practice') return;
  for (const pr of G.room.props) {
    const x = pr.x, y = pr.y;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(x, y + 8, 34, 10, 0, 0, Math.PI * 2); ctx.fill();
    if (pr.kind === 'chest') {
      const gold = pr.golden;
      ctx.fillStyle = pr.opened ? '#3a2a18' : (gold ? '#b8862a' : '#7a4f26'); ctx.fillRect(x - 28, y - 30, 56, 38);
      ctx.fillStyle = gold ? '#ffe28a' : '#c9a227'; ctx.fillRect(x - 28, y - 18, 56, 5); ctx.fillRect(x - 4, y - 22, 8, 12);
      ctx.strokeStyle = '#1e1208'; ctx.lineWidth = 3; ctx.strokeRect(x - 28, y - 30, 56, 38);
      if (!pr.opened) { ctx.globalAlpha = 0.4 + 0.3 * Math.sin(G.time * 4); ctx.strokeStyle = '#ffe9a8'; ctx.strokeRect(x - 32, y - 34, 64, 46); }
    } else if (pr.kind === 'shop') {
      ctx.fillStyle = '#3a3d4c'; ctx.fillRect(x - 30, y - 14, 60, 24);
      ctx.strokeStyle = '#0b0c12'; ctx.lineWidth = 3; ctx.strokeRect(x - 30, y - 14, 60, 24);
      if (!pr.sold) {
        const it = pr.item;
        const icon = it.kind === 'spell' ? ELEMENTS[SPELL_MAP[it.id].element].icon : it.title.split(' ')[0];
        ctx.restore(); ctx.save();
        label(icon, x, y - 26 + Math.sin(G.time * 3 + x) * 3, 26, '#fff', 'center', false);
        label(`🪙${shopPrice(G, it)}`, x, y + 34, 15, G.run.coins >= shopPrice(G, it) ? '#ffe04a' : '#a0a0a0', 'center');
      } else { ctx.restore(); ctx.save(); label('판매됨', x, y + 34, 13, '#777', 'center'); }
    } else if (pr.kind === 'altar') {
      ctx.fillStyle = '#4a3a5a'; ctx.fillRect(x - 26, y - 34, 52, 42);
      ctx.fillStyle = pr.used ? '#555' : '#c9b8ff'; ctx.shadowColor = '#c9b8ff'; ctx.shadowBlur = pr.used ? 0 : 18;
      ctx.beginPath(); ctx.arc(x, y - 44, 10, 0, Math.PI * 2); ctx.fill();
    } else if (pr.kind === 'campfire') {
      ctx.fillStyle = '#4a3020'; ctx.fillRect(x - 24, y - 4, 48, 8);
      if (!pr.used) {
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = ['#ff6a3d', '#ffb347', '#ffe08a'][i]; ctx.globalAlpha = 0.9;
          const f = Math.sin(G.time * 10 + i) * 4;
          ctx.beginPath(); ctx.moveTo(x - 14 + i * 4, y); ctx.quadraticCurveTo(x, y - 46 + i * 10 + f, x + 14 - i * 4, y); ctx.fill();
        }
      }
    }
    ctx.restore();
  }
  // 줍는 것
  for (const k of G.room.pickups) {
    const bob = Math.sin(G.time * 5 + k.x) * 3;
    if (k.kind === 'coin') { ctx.fillStyle = '#ffd84a'; ctx.beginPath(); ctx.ellipse(k.x, k.y - 6 + bob, 6, 7, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#8a6a10'; ctx.lineWidth = 2; ctx.stroke(); }
    else { ctx.fillStyle = k.kind === 'hp' ? '#ff5a6a' : '#4a8aff'; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12; ctx.beginPath(); ctx.arc(k.x, k.y - 8 + bob, 8, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0; }
  }
  // 상호작용 안내
  if (G.nearProp) {
    const pr = G.nearProp;
    const what = pr.kind === 'chest' ? '상자 열기' : pr.kind === 'shop' ? `${pr.item.title} 사기 (🪙${shopPrice(G, pr.item)})` : pr.kind === 'altar' ? '제단 살펴보기' : '모닥불에서 쉬기';
    label(`[F] ${what}`, pr.x, pr.y - 70, 15, '#ffe9a8', 'center');
    if (pr.kind === 'shop') label(pr.item.desc, pr.x, pr.y - 52, 12, '#c9cbe0', 'center', false);
  }
}

/* =========================================================
 * 플레이어
 * ========================================================= */
function drawPlayer(G) {
  const p = G.player;
  const c = p.casting;
  const progress = c ? 1 - c.t / c.total : 0;
  // 발밑 마법진 (화살표를 넣는 동안 펼쳐지고, 영창하면 끝까지 커짐)
  if ((p.circleR || 0) > 2) drawFloorCircle(G, p);
  // 조준 화살표
  ctx.save();
  ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(p.aim.y, p.aim.x));
  ctx.fillStyle = 'rgba(120,255,220,0.35)';
  ctx.beginPath(); ctx.moveTo(30, 0); ctx.lineTo(20, -6); ctx.lineTo(20, 6); ctx.fill();
  ctx.restore();
  // 그림자
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, 18, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  if (p.invuln > 0 && !p.dash && Math.floor(G.time * 20) % 2 === 0) ctx.globalAlpha = 0.45;   // 무적 깜빡임
  if (Sprites.ready('playerWalk')) drawPlayerSprite(G, p, progress);
  else drawHoodedMage(G, p, progress);       // 그림을 아직 못 불러왔으면 예전 도형 그림
  ctx.restore();
  if (c) label(`파괴 ${Math.round(c.breakChance * 100)}%`, p.x, p.y - 92, 12, p.charm > 0 ? '#ffe9a8' : '#ffb0b0', 'center');
  if (p.charm > 0) {
    ctx.strokeStyle = 'rgba(255,233,168,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(p.x, p.y - 34, 30, 44, 0, 0, Math.PI * 2); ctx.stroke();
  }
  // 내 상태 (머리 위)
  const st = [];
  if (p.vulnerable > 0) st.push(['취약', '#ff6b6b']);
  if (p.curse > 0) st.push(['저주', '#ff4fd8']);
  if (p.hourglass > 0) st.push(['⏳', '#ffd27f']);
  if (p.amplify) st.push(['💎', '#9ff']);
  st.forEach(([t, col], i) => label(t, p.x + (i - (st.length - 1) / 2) * 34, p.y - 108, 12, col, 'center'));
}

// 주인공 걷기 시트로 그리기
//  걸을 때는 걷는 쪽을, 영창할 때는 조준하는 쪽을 본다 (위 · 아래 · 왼쪽 · 오른쪽).
//  아무 키도 안 누르고 서 있으면 정면의 가만히 선 그림(playerIdle).
const PLAYER_SPRITE = {
  scale: 0.59,                                    // 칸 150px → 화면에서 약 88px
  rows: { down: 0, up: 1, left: 2, right: 3 },
  // 다리가 3개로 보이는 칸은 걷기에서 뺀다 (0부터 센 칸 번호)
  skip: { 0: [2, 3, 5, 6, 8], 1: [5, 6, 12], 2: [5, 12] },
  // 아무 키도 안 누를 때: 서 있기 그림(playerIdle). 그 그림이 없으면 정면 줄 1번째 칸
};
function playerDir(p) {
  const moving = p.walking && !p.casting;
  const vx = moving ? (p.mvx || 0) : p.aim.x, vy = moving ? (p.mvy || 0) : p.aim.y;
  if (Math.abs(vx) >= Math.abs(vy)) return vx < 0 ? 'left' : 'right';
  return vy < 0 ? 'up' : 'down';
}
function drawPlayerSprite(G, p, progress) {
  const s = SHEETS.playerWalk, P = PLAYER_SPRITE;
  const dir = playerDir(p);
  const list = [];
  for (let i = 0; i < s.cols; i++) if (!(P.skip[P.rows[dir]] || []).includes(i)) list.push(i);
  const casting = !!p.casting || (p.circleR || 0) > 10;
  let row = P.rows[dir], frame, img = s.img;
  if (p.walking) frame = list[Math.floor((p.walkT || 0) * s.fps) % list.length];
  else if (casting || p.dash || p.dodgeT > 0) frame = list[0];
  else if (Sprites.ready('playerIdle')) { img = SHEETS.playerIdle.img; row = 0; frame = 0; }   // 가만히 서 있음
  else { row = P.rows.down; frame = 0; }
  const w = s.fw * P.scale, h = s.fh * P.scale;
  ctx.save();
  ctx.translate(p.x, p.y);
  // 대쉬 기울기: 옆으로 갈 때만 그쪽으로 기울고, 위아래로 갈 때는 똑바로
  if (p.dash || p.dodgeT > 0) {
    const vx = p.dash ? p.dash.vx : p.dodgeVX, vy = p.dash ? p.dash.vy : p.dodgeVY;
    if (Math.abs(vx) > Math.abs(vy)) ctx.rotate(vx < 0 ? -0.18 : 0.18);
  }
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';   // 줄여 그릴 때 픽셀이 들쭉날쭉하지 않게
  if (p.vulnerable > 0) ctx.filter = 'hue-rotate(95deg) saturate(1.3)'; // 취약하면 붉게
  ctx.drawImage(img, frame * s.fw, row * s.fh, s.fw, s.fh, -w / 2, -(s.fh - 2) * P.scale, w, h);
  ctx.restore();
  // 영창 중: 손끝의 빛 구슬 (예전 그림과 같은 신호)
  if (casting) {
    progress = Math.max(progress, Math.min(1, (p.circleR || 0) / 60));
    const off = { right: [24, -36], left: [-24, -36], down: [12, -28], up: [-12, -44] }[dir];
    ctx.save();
    ctx.fillStyle = '#c8fff2'; ctx.shadowColor = '#4ff0d0'; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(p.x + off[0], p.y + off[1], 3 + 2 * progress, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

// 후드 로브 마법사 (UI 그림의 주인공처럼). 오른쪽을 보는 모습으로 그리고, 왼쪽을 보면 뒤집는다.
function drawHoodedMage(G, p, progress) {
  const f = p.facing;
  const casting = !!p.casting || (p.circleR || 0) > 10;
  progress = Math.max(progress, Math.min(1, (p.circleR || 0) / 60));
  const walk = p.walking ? Math.sin(p.walkT * 12) : 0;

  ctx.translate(p.x, p.y);
  ctx.scale(f, 1);
  if (p.dash || p.dodgeT > 0) ctx.rotate(0.18);
  ctx.translate(0, -Math.abs(walk) * 2);

  const hurt = p.vulnerable > 0;
  const dark = hurt ? '#3a1822' : '#1c2030';
  const mid = hurt ? '#5c2433' : '#2f3550';
  const light = hurt ? '#86404f' : '#4d5880';
  const edge = '#07080d';

  // 망토 자락
  ctx.fillStyle = dark;
  ctx.beginPath(); ctx.moveTo(-10, -50); ctx.quadraticCurveTo(-24, -28, -20 - walk * 3, 0); ctx.lineTo(-6, 0); ctx.closePath(); ctx.fill();
  // 로브
  const g = ctx.createLinearGradient(-16, -60, 16, 0);
  g.addColorStop(0, light); g.addColorStop(0.45, mid); g.addColorStop(1, dark);
  ctx.fillStyle = g; ctx.strokeStyle = edge; ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-14, -48);
  ctx.quadraticCurveTo(-19, -24, -17 - walk * 2, 0);
  [-17, -11, -5, 1, 7, 13, 17].forEach((x, i) => ctx.lineTo(x + walk * (i % 2 ? 2 : -1), i % 2 ? -4 : 0));
  ctx.quadraticCurveTo(16, -26, 11, -46);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // 후드
  ctx.fillStyle = mid;
  ctx.beginPath();
  ctx.moveTo(-15, -44); ctx.quadraticCurveTo(-21, -68, -6, -76); ctx.quadraticCurveTo(7, -80, 13, -68); ctx.quadraticCurveTo(18, -58, 12, -46);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = light; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-12, -64); ctx.quadraticCurveTo(-4, -77, 8, -72); ctx.stroke();
  // 얼굴 (어둠 속 빛나는 눈)
  ctx.fillStyle = '#04050a';
  ctx.beginPath(); ctx.ellipse(5, -59, 7, 9, 0.1, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = casting ? `rgba(110,255,220,${0.6 + 0.4 * progress})` : 'rgba(110,230,255,0.85)';
  ctx.shadowColor = '#6effdc'; ctx.shadowBlur = casting ? 10 : 5;
  ctx.fillRect(3, -61, 3, 3); ctx.fillRect(8, -61, 3, 3);
  ctx.shadowBlur = 0;
  // 팔과 손 (손끝의 빛 구슬)
  ctx.strokeStyle = mid; ctx.lineCap = 'round'; ctx.lineWidth = 8;
  const reach = casting ? 14 + 8 * Math.min(1, progress * 2) : 0;
  if (casting) { ctx.beginPath(); ctx.moveTo(4, -44); ctx.lineTo(4 + reach, -40); ctx.stroke(); }
  else { ctx.beginPath(); ctx.moveTo(4, -44); ctx.lineTo(8 + walk * 3, -26); ctx.stroke(); }
  ctx.lineCap = 'butt';
  const hx = casting ? 9 + reach : 9 + walk * 3, hy = casting ? -40 : -23;
  ctx.fillStyle = '#c8fff2'; ctx.shadowColor = '#4ff0d0'; ctx.shadowBlur = 12;
  ctx.beginPath(); ctx.arc(hx, hy, casting ? 4.5 : 3, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
}

// 발밑 마법진 (UI 그림처럼 바닥에 크게 깔리고, 복합 마법이면 속성 색이 나뉜다)
function drawFloorCircle(G, p) {
  const c = p.casting;
  const r = p.circleR * 1.6;
  const teal = '#4ff0d0';
  const els = c && c.combo ? c.combo.seq : [p.circleEl || 'none'];
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(1, 0.5);
  ctx.globalAlpha = c ? 0.95 : 0.7;
  ctx.shadowColor = ELEMENTS[els[0]].color; ctx.shadowBlur = 20;
  // 바깥 고리: 속성마다 한 조각씩
  els.forEach((el, i) => {
    const a0 = G.time * 0.8 + i * Math.PI * 2 / els.length, a1 = a0 + Math.PI * 2 / els.length;
    ctx.strokeStyle = ELEMENTS[el].color; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(0, 0, r, a0, a1); ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.82, a0, a1); ctx.stroke();
  });
  // 별 (육각/오각)
  ctx.rotate(-G.time * 1.2);
  ctx.strokeStyle = c ? '#e8fff8' : teal; ctx.lineWidth = 2.5;
  const n = c && c.combo ? 6 : 5, step = n === 6 ? 2 : 2;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = i * Math.PI * 2 * step / n - Math.PI / 2;
    ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78);
  }
  ctx.stroke();
  // 룬 (입력한 칸 수만큼)
  const runes = Math.max(1, p.circleRunes || 1);
  ctx.fillStyle = '#d8fff6';
  for (let i = 0; i < runes; i++) {
    const a = i * Math.PI * 2 / Math.max(runes, 6);
    ctx.fillRect(Math.cos(a) * r * 0.91 - 3, Math.sin(a) * r * 0.91 - 3, 6, 6);
  }
  ctx.fillStyle = `rgba(79,240,208,${c ? 0.16 + 0.2 * (1 - c.t / c.total) : 0.08})`;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/* =========================================================
 * 적
 * ========================================================= */
function enemyZ(G, e) {
  if (e.type === 'bat') return e.state === 'dive' ? 8 : 34 + Math.sin(G.time * 4 + e.orbit) * 4;
  return 0;
}

function drawEnemy(G, e) {
  if (e.isBoss) { drawBanshee(G, e); return; }
  const z = enemyZ(G, e);
  const x = e.x, by = e.y - z;   // by = 몸 바닥
  const r = e.r;
  // 그림자 (+ 정예는 금빛 고리)
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(x, e.y + 2, r * 0.95, r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
  if (e.elite) {
    ctx.strokeStyle = `rgba(255,200,60,${0.5 + 0.3 * Math.sin(G.time * 5)})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(x, e.y + 2, r * 1.3, r * 0.5, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.save();
  if (e.spawnT > 0) ctx.globalAlpha = 1 - e.spawnT / 0.5;
  const tele = e.state === 'tele';
  if (tele) { ctx.shadowColor = '#ff4040'; ctx.shadowBlur = 25; }
  else if (e.elite) { ctx.shadowColor = '#ffc83c'; ctx.shadowBlur = 16; }
  const base = e.flash > 0 ? '#ffffff' : (e.status.freeze > 0 ? '#bfefff' : e.def.color);
  ctx.fillStyle = base;
  ctx.strokeStyle = '#08090e'; ctx.lineWidth = 2.5;
  const dir = Math.sign(G.player.x - x) || 1;

  switch (e.type) {
    case 'slime': {
      const sq = Math.sin(G.time * 8 + x * 0.05) * 3;
      ctx.beginPath(); ctx.ellipse(x, by - r * 0.8 + sq / 2, r + sq, r * 0.8 - sq / 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(x - r * 0.35, by - r * 1.2, r * 0.3, r * 0.18, -0.4, 0, Math.PI * 2); ctx.fill();
      eyes(x, by - r, dir, 6);
      break;
    }
    case 'bat': {
      // 박쥐 시트(24×17, 날기 3프레임 12fps)를 3배로 키워 그린다. 맞으면 하얗게, 얼면 푸르게
      if (Sprites.ready('bat')) {
        const s = SHEETS.bat;
        if (e.flapPhase === undefined) e.flapPhase = Math.random() * s.frames;   // 박쥐마다 날갯짓 박자를 조금씩 다르게
        const frame = Math.floor(G.time * s.fps + e.flapPhase) % s.frames;
        ctx.filter = e.flash > 0 ? 'brightness(3)' : e.status.freeze > 0 ? 'grayscale(0.5) brightness(1.4) hue-rotate(150deg)' : 'none';
        Sprites.drawFrame(ctx, 'bat', frame, x, by - r, { scale: 3, flip: -dir });
        ctx.filter = 'none';
        break;
      }
      // 그림을 아직 못 불러왔으면 예전 도형으로
      const flap = Math.sin(G.time * 18) * 10;
      ctx.beginPath(); ctx.ellipse(x, by - r, r * 0.75, r * 0.7, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + s * 8, by - r - 4); ctx.lineTo(x + s * 30, by - r - 10 - flap); ctx.lineTo(x + s * 22, by - r + 4); ctx.lineTo(x + s * 10, by - r + 6); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      eyes(x, by - r - 2, dir, 4, '#ffef6a');
      break;
    }
    case 'imp': {
      // 빨간 꼬마 도깨비 + 손에 불꽃
      ctx.beginPath(); ctx.ellipse(x, by - r, r * 0.85, r, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 9, by - r * 1.8); ctx.lineTo(x - 5, by - r * 2.4); ctx.lineTo(x - 1, by - r * 1.85); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x + 9, by - r * 1.8); ctx.lineTo(x + 5, by - r * 2.4); ctx.lineTo(x + 1, by - r * 1.85); ctx.fill();
      eyes(x, by - r * 1.15, dir, 5, '#ffef6a');
      ctx.fillStyle = '#ffb347'; ctx.shadowColor = '#ff6a3d'; ctx.shadowBlur = 12;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(x + s * (r + 6), by - r * 0.9 + Math.sin(G.time * 12 + s) * 2, 5, 0, Math.PI * 2); ctx.fill(); }
      break;
    }
    case 'goblin':
      ctx.fillRect(x - r * 0.7, by - r * 2, r * 1.4, r * 1.6); ctx.strokeRect(x - r * 0.7, by - r * 2, r * 1.4, r * 1.6);
      ctx.beginPath(); ctx.arc(x, by - r * 2.2, r * 0.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#5a3a8a'; ctx.beginPath(); ctx.moveTo(x - 14, by - r * 2.6); ctx.lineTo(x + 14, by - r * 2.6); ctx.lineTo(x, by - r * 3.6); ctx.fill(); ctx.stroke();
      eyes(x, by - r * 2.25, dir, 4);
      break;
    case 'cultist': {
      // 두건 쓴 사제 (UI 그림의 보라색 두건)
      ctx.beginPath(); ctx.moveTo(x - r, by); ctx.quadraticCurveTo(x - r * 0.9, by - r * 2.2, x, by - r * 2.8); ctx.quadraticCurveTo(x + r * 0.9, by - r * 2.2, x + r, by); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#0a0612'; ctx.beginPath(); ctx.ellipse(x + dir * 3, by - r * 2, r * 0.45, r * 0.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = tele ? '#ff6a6a' : '#ffb84a'; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 10;
      ctx.fillRect(x + dir * 3 - 6, by - r * 2.05, 4, 3); ctx.fillRect(x + dir * 3 + 2, by - r * 2.05, 4, 3);
      break;
    }
    case 'golem':
      ctx.fillRect(x - r, by - r * 2.2, r * 2, r * 1.9); ctx.strokeRect(x - r, by - r * 2.2, r * 2, r * 1.9);
      ctx.fillRect(x - r * 0.6, by - r * 2.8, r * 1.2, r * 0.8); ctx.strokeRect(x - r * 0.6, by - r * 2.8, r * 1.2, r * 0.8);
      ctx.fillStyle = '#6fd8ff'; ctx.shadowColor = '#6fd8ff'; ctx.shadowBlur = 10; ctx.fillRect(x - 12, by - r * 2.55, 7, 5); ctx.fillRect(x + 5, by - r * 2.55, 7, 5);
      break;
    case 'dummy':
      ctx.fillRect(x - 5, by - 70, 10, 70);
      ctx.fillRect(x - 30, by - 56, 60, 8);
      ctx.beginPath(); ctx.arc(x, by - 78, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      break;
  }
  ctx.restore();

  // 체력바 + 상태이상 표시
  const top = by - (e.type === 'golem' ? r * 3 : e.type === 'goblin' ? r * 3.7 : e.type === 'cultist' ? r * 3 : e.type === 'dummy' ? 100 : r * 2.4) - 6;
  if (e.type !== 'dummy') bar(x - 22, top, 44, 5, e.hp / e.maxHp, e.elite ? '#ffb627' : '#ff5a5a');
  drawStatusRow(G, e, x, top - 8);
}

function eyes(x, y, dir, size, color = '#111') {
  ctx.shadowBlur = 0;
  ctx.fillStyle = color;
  ctx.fillRect(x + dir * 4 - size / 2 - 4, y - size / 2, size, size);
  ctx.fillRect(x + dir * 4 + 4 - size / 2, y - size / 2, size, size);
}

// 적 머리 위: 🔥세기 💧중첩 +양전하 −음전하 ⚡❄
function drawStatusRow(G, e, x, y) {
  const st = e.status;
  const items = [];
  if (st.burnDps > 0) items.push([`🔥${st.burnDps.toFixed(1)}`, '#ffb070']);
  if (st.wet > 0) items.push([`💧${st.wet}`, '#7fd8ff']);
  if (st.pos > 0) items.push([`+${st.pos}`, '#ffe04a']);
  if (st.neg > 0) items.push([`−${st.neg}`, '#7fd8ff']);
  if (st.shock > 0) items.push(['⚡', '#ffe04a']);
  if (st.freeze > 0) items.push(['❄', '#bfefff']);
  if (st.slow > 0) items.push(['🐌', '#ccc']);
  if (!items.length) return;
  ctx.font = font(12);
  const widths = items.map(([t]) => ctx.measureText(t).width + 6);
  let cx = x - widths.reduce((a, b) => a + b, 0) / 2;
  items.forEach(([t, col], i) => { label(t, cx + widths[i] / 2, y, 12, col, 'center'); cx += widths[i]; });
}

// 밴시: 사용자 그림(4×4 시트)으로 그린다. 그림이 없으면 예전 도형.
function drawBanshee(G, e) {
  const p = G.player;
  const z = e.shield > 0 ? 34 + Math.sin(G.time * 2) * 8 : 6;
  // 바닥 마법진 (노출·복구 중)
  if (e.shield <= 0) {
    ctx.save();
    ctx.translate(e.x, e.y + 6); ctx.scale(1, 0.45); ctx.rotate(G.time);
    ctx.strokeStyle = e.state === 'restore' ? '#ff9ad5' : '#b07aff'; ctx.lineWidth = 6; ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 20;
    ctx.beginPath(); ctx.arc(0, 0, 150, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 128, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i <= 5; i++) { const a = i * Math.PI * 4 / 5; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 125, Math.sin(a) * 125); }
    ctx.stroke();
    ctx.restore();
  }
  // 그림자
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath(); ctx.ellipse(e.x, e.y + 4, 46 - z * 0.3, 14 - z * 0.1, 0, 0, Math.PI * 2); ctx.fill();

  const flip = p.x < e.x ? -1 : 1;
  if (Sprites.ready('banshee')) {
    const frames = BANSHEE_FRAMES[e.anim] || BANSHEE_FRAMES.idle;
    let fi;
    if (e.state.startsWith('tele_') && frames.length > 1) fi = frames[Math.min(frames.length - 1, Math.floor((1 - e.t / (e.teleMax || 1)) * frames.length))];
    else fi = frames[Math.floor(G.time * (e.anim === 'idle' ? 6 : 4)) % frames.length];
    ctx.save();
    if (e.flash > 0) ctx.filter = 'brightness(2.2)';
    else if (e.status.freeze > 0) ctx.filter = 'hue-rotate(20deg) brightness(1.3)';
    Sprites.drawFrame(ctx, 'banshee', fi, e.x, e.y + 22 - z, { scale: 0.9, flip, anchor: 'bottom' });
    ctx.restore();
  } else {
    ctx.fillStyle = '#dfe8ff'; ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.ellipse(e.x, e.y - 80 - z, 40, 80, 0, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
  }
  const cy = e.y - 92 - z;
  // 통곡 예고 고리
  if (e.state === 'tele_wail') {
    const k = 1 - e.t / BOSS_TELE.wail;
    ctx.strokeStyle = `rgba(255,80,80,${0.3 + 0.5 * k})`; ctx.lineWidth = 4;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(e.x, cy, 70 + ((k * 120 + i * 40) % 120), 0, Math.PI * 2); ctx.stroke(); }
  }
  // 보호막 (속성 색)
  if (e.shield > 0) {
    const k = e.shield / e.shieldMax;
    const col = ELEMENTS[e.shieldEl].color;
    ctx.save();
    ctx.strokeStyle = col; ctx.globalAlpha = 0.45 + 0.45 * k; ctx.lineWidth = (e.fortify > 0 ? 7 : 3) + 3 * k;
    ctx.shadowColor = col; ctx.shadowBlur = 18;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.ellipse(e.x, cy, 100, 110, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 0.08; ctx.fill();
    ctx.globalAlpha = 0.3; ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3 + G.time * 0.5;
      ctx.beginPath(); ctx.moveTo(e.x, cy); ctx.lineTo(e.x + Math.cos(a) * 100, cy + Math.sin(a) * 110); ctx.stroke();
    }
    ctx.restore();
    label(`${ELEMENTS[e.shieldEl].icon} ${ELEMENTS[e.shieldEl].name} 보호막`, e.x, cy - 122, 14, col, 'center');
  }
  drawStatusRow(G, e, e.x, e.y + 34);
}

// 밴시가 쓰러지는 모습
function drawBossDeath(G) {
  const d = G.bossDeath;
  if (!d || !Sprites.ready('banshee')) return;
  d.t += 1 / 60;
  const a = Math.max(0, 1 - d.t / 2.2);
  if (a <= 0) return;
  ctx.save(); ctx.globalAlpha = a;
  Sprites.drawFrame(ctx, 'banshee', d.t < 1.1 ? 14 : 15, d.x, d.y + 16 - d.t * 20, { scale: 0.9, anchor: 'bottom' });
  ctx.restore();
}

// ---------- 적의 공격 ----------
function drawHostile(G) {
  for (const h of G.hostile) {
    ctx.save();
    if (h.kind === 'ring') {
      ctx.strokeStyle = h.color; ctx.lineWidth = h.w; ctx.globalAlpha = 0.55; ctx.shadowColor = h.color; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.ellipse(h.x, h.y, h.r, h.r * 0.75, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (h.kind === 'mark') {
      const k = 1 - h.t / h.max;
      ctx.strokeStyle = h.color; ctx.lineWidth = 3; ctx.globalAlpha = 0.5 + 0.5 * k;
      ctx.beginPath(); ctx.ellipse(h.x, h.y, h.r, h.r * 0.75, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = h.color; ctx.globalAlpha = 0.12 + 0.25 * k;
      ctx.beginPath(); ctx.ellipse(h.x, h.y, h.r * k, h.r * 0.75 * k, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      const z = 22;
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(h.x, h.y + 2, h.r * 0.8, h.r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = h.color; ctx.shadowColor = h.color; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(h.x, h.y - z, h.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.globalAlpha = 0.6;
      ctx.beginPath(); ctx.arc(h.x, h.y - z, h.r * 0.45, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

/* =========================================================
 * HUD
 * ========================================================= */
let showSpellbook = true;

function drawPracticeDps(G) {
  if (G.mode !== 'practice') return;

  const dps = G.practiceDps;
  const now = G.time;

  // 최근 5초 동안의 피해만 계산
  dps.hits = dps.hits.filter(
    hit => now - hit.time <= 5
  );

  const recentDamage = dps.hits.reduce(
    (sum, hit) => sum + hit.damage,
    0
  );

  const currentDps = recentDamage / 5;

  dps.maxDps = Math.max(
    dps.maxDps,
    currentDps
  );

  dps.elapsed = now;

  // 화면 표시
  const x = 1080;
  const y = 100;

  ctx.fillStyle = 'rgba(10, 12, 22, 0.85)';
  ctx.fillRect(x - 145, y - 30, 280, 145);

  label('TRAINING DPS', x, y, 17, '#ffffff', 'center');
  label(
    `현재 DPS : ${currentDps.toFixed(1)}`,
    x, y + 32, 20, '#7dffd0', 'center'
  );
  label(
    `최고 DPS : ${dps.maxDps.toFixed(1)}`,
    x, y + 60, 16, '#ffd36a', 'center'
  );
  label(
    `누적 피해 : ${Math.round(dps.totalDamage)}`,
    x, y + 85, 16, '#ffffff', 'center'
  );
}

function drawHUD(G) {
  const p = G.player;
  if (G.mode === 'run') drawMinimap(G);
  if (showSpellbook) drawSpellbook(G);
  drawNotices(G);
  if (G.boss && !G.boss.dead) drawBossBar(G, G.boss);
  else if (G.mode === 'practice') label('연습장 — 아래에서 연습할 마법을 고르세요 (Esc: 처음으로)', W / 2, 34, 16, '#dfe4ff', 'center');
  drawPracticeDps(G);
  drawElementWheel(G);
  drawCommandBar(G);
  drawChainHint(G);
  drawSupport(G);
  drawVitals(G);
  drawBottomRow(G);

  if (G.banner && G.banner.t > 0) {
    ctx.globalAlpha = Math.min(1, G.banner.t);
    label(G.banner.text, W / 2, 230, 40, '#ffffff', 'center');
    if (G.banner.sub) label(G.banner.sub, W / 2, 266, 17, '#c9d0ff', 'center');
    ctx.globalAlpha = 1;
  }
}

// 왼쪽 위: 지도
function drawMinimap(G) {
  const fl = G.floor;
  const cw = 20, ch = 14, gap = 3;
  const rooms = fl.rooms.filter(r => r.visited || r.seen);
  const minX = Math.min(...fl.rooms.map(r => r.gx)), minY = Math.min(...fl.rooms.map(r => r.gy));
  const maxX = Math.max(...fl.rooms.map(r => r.gx)), maxY = Math.max(...fl.rooms.map(r => r.gy));
  const w = (maxX - minX + 1) * (cw + gap) + 16, h = (maxY - minY + 1) * (ch + gap) + 16;
  panel(12, 12, Math.max(w, 170), h + 44);
  for (const r of rooms) {
    const x = 20 + (r.gx - minX) * (cw + gap), y = 20 + (r.gy - minY) * (ch + gap);
    ctx.fillStyle = r === G.room ? '#ffffff' : r.visited ? '#7a7f9a' : '#3a3d50';
    ctx.fillRect(x, y, cw, ch);
    if (r.type !== 'combat' && r.type !== 'start') { ctx.fillStyle = ROOM_TYPES[r.type].color; ctx.fillRect(x + 6, y + 3, cw - 12, ch - 6); }
  }
  const y0 = 20 + h;
  label(`${fl.name}`, 20, y0 + 4, 12, '#c9cbe0');
  label(`🪙 ${G.run.coins}`, 20, y0 + 24, 14, '#ffd84a');
  label(`✦ 포인트 ${G.run.points}`, 92, y0 + 24, 14, G.run.points ? '#c9b8ff' : '#777');
}

// 마법서 (Q 로 접기)
function drawSpellbook(G) {
  const p = G.player;
  const list = p.spells.map(id => SPELL_MAP[id])
    .sort((a, b) => ELEMENT_KEYS.indexOf(a.element) - ELEMENT_KEYS.indexOf(b.element) || RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity));
  const x = 12, y0 = G.mode === 'run' ? 196 : 56, lh = 19;
  panel(x, y0, 250, list.length * lh + 30, 0.6);
  label('마법서 (Q 접기)', x + 12, y0 + 18, 12, '#aab');
  list.forEach((sp, i) => {
    const y = y0 + 36 + i * lh;
    const cd = p.cooldowns[sp.id] || 0;
    const lv = masteryLevel(G, sp.id);
    const col = cd > 0 ? '#666' : RARITIES[sp.rarity].color;
    label(ELEMENTS[sp.element].icon, x + 12, y, 12, '#fff', 'left', false);
    label(sp.name, x + 32, y, 13, col);
    label(cmdToArrows(sp.cmd), x + 116, y, 14, cd > 0 ? '#666' : '#fff');
    label(cd > 0 ? cd.toFixed(1) : (lv ? `Lv${lv}` : ''), x + 238, y, 11, cd > 0 ? '#aaa' : '#9dffb0', 'right');
  });
}

// 오른쪽 위: 알림
function drawNotices(G) {
  G.notices.forEach((n, i) => {
    const y = (G.boss && !G.boss.dead ? 104 : 30) + i * 26;
    ctx.globalAlpha = Math.min(1, n.t);
    label(n.msg, W - 52, y, 14, n.color, 'right');
    if (n.icon) label(n.icon, W - 28, y, 16, '#fff', 'center', false);
    ctx.globalAlpha = 1;
  });
}

function drawBossBar(G, b) {
  const x = W / 2 - 260, y = 22;
  label(`${BANSHEE.name}${b.phase === 2 ? ' (분노)' : ''}`, W / 2, y + 2, 18, '#ffd0ff', 'center');
  bar(x, y + 10, 520, 14, b.hp / b.maxHp, '#d94a8a');
  if (b.shield > 0) {
    bar(x, y + 30, 520, 7, b.shield / b.shieldMax, ELEMENTS[b.shieldEl].color);
    const c = SHIELD_COUNTER[b.shieldEl];
    label(`보호막 [${ELEMENTS[b.shieldEl].name}] — ${ELEMENTS[c].icon}${ELEMENTS[c].name} ×${BANSHEE.counterMul} · 복합 마법 ×${BANSHEE.comboShieldMul}${b.fortify > 0 ? ' · 강화 중 ×0.5' : ''}`, W / 2, y + 56, 13, ELEMENTS[b.shieldEl].color, 'center');
  } else if (b.state === 'restore') {
    bar(x, y + 30, 520, 7, b.restoreDmg / BANSHEE.restoreInterrupt, '#ff9ad5');
    label(`마법진 복구 중! ${Math.round(b.restoreDmg)}/${BANSHEE.restoreInterrupt} 피해로 저지`, W / 2, y + 56, 13, '#ff9ad5', 'center');
  } else {
    bar(x, y + 30, 520, 7, b.exposed / BANSHEE.exposeTime, '#b07aff');
    label(`마법진 노출! 피해 ×1.5 (${Math.max(0, b.exposed).toFixed(1)}초)`, W / 2, y + 56, 14, '#d8b0ff', 'center');
  }
}

// 왼쪽 아래: 속성 바퀴 (위 바람 · 왼쪽 불 · 오른쪽 전기 · 아래 물)
function drawElementWheel(G) {
  const p = G.player;
  const cx = 86, cy = 616, R = 46;
  ctx.fillStyle = 'rgba(14,15,24,0.7)'; ctx.beginPath(); ctx.arc(cx, cy, R + 10, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#6b6f86'; ctx.lineWidth = 3; ctx.stroke();
  const pos = { wind: [0, -1], fire: [-1, 0], electric: [1, 0], water: [0, 1] };
  const chainEls = p.chainTimer > 0 ? p.chain.map(c => c.element) : [];
  const active = p.casting ? (p.casting.combo ? p.casting.combo.element : p.casting.spell.element) : p.precastEl;
  for (const el of ELEMENT_KEYS) {
    const [dx, dy] = pos[el];
    const x = cx + dx * R, y = cy + dy * R;
    const on = el === active;
    ctx.save();
    ctx.fillStyle = on ? ELEMENTS[el].color : '#2a2c38';
    if (on) { ctx.shadowColor = ELEMENTS[el].color; ctx.shadowBlur = 20; }
    ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c99a5a'; ctx.lineWidth = 3; ctx.stroke();
    ctx.restore();
    label(ELEMENTS[el].icon, x, y + 7, 20, '#fff', 'center', false);
    const ci = chainEls.lastIndexOf(el);
    if (ci >= 0) label(String(ci + 1), x + 16, y - 12, 12, '#ffd84a', 'center');
  }
  // 액티브 아이템 칸
  const ax = 152, ay = 600;
  panel(ax, ay, 64, 64, 0.8);
  if (p.actives.length) {
    const it = ACTIVES[p.actives[p.activeIndex]];
    label(it.icon, ax + 32, ay + 40, 26, '#fff', 'center', false);
    label(`${p.activeIndex + 1}/${p.actives.length}`, ax + 58, ay + 58, 10, '#ccc', 'right');
  } else label('없음', ax + 32, ay + 38, 12, '#777', 'center');
  label('C', ax + 8, ay + 16, 11, '#ffe9a8');
}

// 가운데 아래: COMBO · 복합 영창 · 입력 기록 · 버튼 막대
function drawCommandBar(G) {
  const p = G.player;
  const caps = [['↑', 'ArrowUp'], ['↓', 'ArrowDown'], ['←', 'ArrowLeft'], ['→', 'ArrowRight'],
    ['A', 'Space', '#5fd068'], ['B', 'ShiftLeft', '#ff5a5a'], ['Y', 'KeyC', '#ffe04a'], ['X', 'KeyV', '#4aa3ff'], ['LT', 'BracketLeft'], ['RT', 'BracketRight']];
  const cw = 42, gap = 6, total = caps.length * (cw + gap) - gap;
  const x0 = W / 2 - total / 2, y0 = 652;
  panel(x0 - 12, y0 - 8, total + 24, 54, 0.85);
  caps.forEach(([t, code, col], i) => {
    const lit = isDown(code) || (code === 'ShiftLeft' && isDown('ShiftRight'));
    keycap(x0 + i * (cw + gap), y0, cw, 38, t, col, lit);
  });
  // 입력 기록
  const now = G.now;
  const items = p.buffer.list.filter(e => e.d !== 5 && now - e.t < 1600).slice(-12);
  items.forEach((e, i) => {
    ctx.globalAlpha = clamp(1 - (now - e.t) / 1600, 0.15, 1);
    label(arrowFor(e.d), W / 2 + (i - (items.length - 1) / 2) * 24, 636, 20, '#ffffff', 'center');
  });
  ctx.globalAlpha = 1;
  // COMBO / 복합 영창
  if (G.combo.count >= 2) {
    const s = 26 + G.combo.pop * 30;
    label(`COMBO ${G.combo.count}!`, W / 2, 590, s, '#ffd84a', 'center');
  }
  if (G.ultFlash > 0) {
    ctx.globalAlpha = Math.min(1, G.ultFlash * 2);
    label('복합 영창! [ULT]', W / 2, 614, 18, '#ffffff', 'center');
    ctx.globalAlpha = 1;
  }
}

// 연속 영창 중: 다음에 이 속성을 쓰면 무엇이 나가는지
function drawChainHint(G) {
  const p = G.player;
  if (!p.chain.length || p.chainTimer <= 0) return;
  const els = p.chain.map(c => c.element);
  const hints = [];
  for (const cb of COMBOS) {
    if (!comboAvailable(G, cb)) continue;
    for (let k = Math.min(els.length, cb.seq.length - 1); k >= 1; k--) {
      if (els.slice(-k).join(',') === cb.seq.slice(0, k).join(',')) {
        hints.push(`${cb.seq.slice(k).map(e => ELEMENTS[e].icon).join('→')} ${cb.name}`);
        break;
      }
    }
  }
  const y = 556;
  bar(W / 2 - 160, y - 30, 320, 5, p.chainTimer / (PLAYER_BASE.chainWindow + G.mods.chainWindowAdd), '#ffd84a');
  label(`연속 영창 ${els.map(e => ELEMENTS[e].icon).join('→')}→?`, W / 2, y - 38, 14, '#ffd84a', 'center');
  label(hints.slice(0, 4).join('   ') || '이어질 복합 마법 없음', W / 2, y - 6, 13, hints.length ? '#fff3c0' : '#999', 'center');
}

// 오른쪽 아래 위쪽: 영창 지원병
function drawSupport(G) {
  const p = G.player, s = p.support;
  if (!s.target) return;
  const x = W - 296, y = 500;
  panel(x, y, 284, 86, 0.8);
  const sp = SPELL_MAP[s.target];
  const auto = supportAutoCount(p);
  label(`지원병: ${ELEMENTS[sp.element].icon} ${sp.name}`, x + 12, y + 20, 13, RARITIES[sp.rarity].color);
  label(`자동 ${Math.round(SUPPORT.ratios[s.ratioIndex] * 100)}% · 위력 ${Math.round(SUPPORT.power[s.ratioIndex] * 100)}%`, x + 272, y + 20, 11, '#ccc', 'right');
  sp.cmd.forEach((d, i) => {
    const bx = x + 12 + i * 36, by = y + 32;
    let fill = 'rgba(255,255,255,0.08)', col = '#fff';
    if (i < s.progress) { fill = 'rgba(80,220,120,0.5)'; col = '#dfffe5'; }
    else if (i < auto) { fill = 'rgba(255,220,90,0.2)'; col = '#ffe08a'; }
    ctx.fillStyle = fill; ctx.fillRect(bx, by, 30, 30);
    const isNext = i === s.progress && i >= auto;
    ctx.strokeStyle = isNext && s.displayLv > 0 ? '#ff6' : (i === sp.cmd.length - 1 ? '#ff9a9a' : '#556');
    ctx.lineWidth = isNext && s.displayLv > 0 ? 3 : 1.5; ctx.strokeRect(bx, by, 30, 30);
    label(arrowFor(d), bx + 15, by + 22, 18, col, 'center');
  });
  label(`남은 입력 ${cmdToArrows(sp.cmd.slice(s.progress))} + A`, x + 12, y + 78, 12, '#fff');
}

// 오른쪽 아래: 기술 숙련 + 체력 하트 + 마나
function drawVitals(G) {
  const p = G.player;
  const id = p.lastSpell || (p.casting && p.casting.spell.id) || p.spells[0];
  const lv = masteryLevel(G, id);
  label(`기술 숙련: Lv.${lv} (${SPELL_MAP[id].name})`, W - 14, 604, 15, '#ffd84a', 'right');
  label('숙련도', W - 290, 626, 13, '#fff');
  bar(W - 226, 614, 210, 14, masteryProgress(G, id), '#ff8a3d');

  const x = W - 296, y = 636;
  panel(x, y, 284, 72, 0.85);
  label('체력', x + 14, y + 28, 15, '#fff');
  // 하트 하나 = 20 (최대 체력이 많으면 하트 하나가 더 큰 값을 맡음, 최대 7칸)
  const per = Math.max(20, Math.ceil(p.maxHp / 7 / 10) * 10);
  const hearts = Math.ceil(p.maxHp / per);
  for (let i = 0; i < hearts; i++) {
    const fill = clamp((p.hp - i * per) / per, 0, 1);
    drawHeart(x + 82 + i * 26, y + 20, fill);
  }
  label(`${Math.ceil(p.hp)}`, x + 276, y + 30, 11, '#ffb0b0', 'right');
  label('마나', x + 14, y + 56, 15, '#fff');
  bar(x + 70, y + 44, 196, 14, p.mana / p.maxMana, '#4a9aff');
}
function drawHeart(cx, cy, fill) {
  const path = () => { ctx.beginPath(); ctx.moveTo(cx, cy + 9); ctx.bezierCurveTo(cx - 14, cy, cx - 9, cy - 10, cx, cy - 4); ctx.bezierCurveTo(cx + 9, cy - 10, cx + 14, cy, cx, cy + 9); ctx.closePath(); };
  path(); ctx.fillStyle = '#3a2028'; ctx.fill();
  if (fill > 0) {
    ctx.save(); path(); ctx.clip();
    ctx.fillStyle = '#ff3a4a'; ctx.fillRect(cx - 12, cy - 12, 24 * fill, 24);
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(cx - 7, cy - 6, 4, 3);
    ctx.restore();
  }
  path(); ctx.strokeStyle = '#0b0c12'; ctx.lineWidth = 2.5; ctx.stroke();
}

// 맨 아래 줄: 특성 / 스킬 트리 / 영창 지원
function drawBottomRow(G) {
  const y = 714;
  const t = G.traits.length ? TRAITS.find(x => x.id === G.traits[0]) : null;
  label(t ? `특성: ${t.name}${G.traits.length > 1 ? ` 외 ${G.traits.length - 1}` : ''} (적용 중)` : '특성: 없음', 12, y, 13, '#7dffd0');
  if (G.mode === 'run') label(`스킬 트리: [K 열기]${G.run.points ? ` 포인트 ${G.run.points}` : ''}`, W / 2 - 40, y + 0, 13, G.run.points ? '#7fd8ff' : '#8f98c8', 'center');
  const s = G.player.support;
  label(`영창 지원: ${s.target ? `ON (자동 ${Math.round(SUPPORT.ratios[s.ratioIndex] * 100)}%)` : 'OFF'}`, W - 12, y, 13, s.target ? '#9dffb0' : '#ff7070', 'right');
}

/* =========================================================
 * 전체 그리기
 * ========================================================= */
function drawGame(G) {
  ctx.save();
  if (G.shake > 0) ctx.translate(rand(-G.shake, G.shake), rand(-G.shake, G.shake));
  drawRoom(G);
  drawFloorShots(ctx, G);
  drawProps(G);
  // 위에서 내려다보는 방: 아래(y 큰 쪽)에 있는 것을 나중에 그린다
  const things = [...G.enemies.filter(e => !e.dead).map(e => ({ y: e.y, f: () => drawEnemy(G, e) })), { y: G.player.y, f: () => drawPlayer(G) }];
  things.sort((a, b) => a.y - b.y).forEach(t => t.f());
  drawBossDeath(G);
  drawAirShots(ctx, G);
  drawHostile(G);
  drawFx(ctx, G);
  if (G.wailFlash > 0) { ctx.fillStyle = `rgba(255,60,80,${G.wailFlash * 0.4})`; ctx.fillRect(-20, -20, W + 40, H + 40); }
  ctx.restore();
  drawHUD(G);
  if (G.fade > 0) { ctx.fillStyle = `rgba(0,0,0,${G.fade / 0.35})`; ctx.fillRect(0, 0, W, H); }
}

function drawTitleBackground(t) {
  ctx.drawImage(floorCache.title || (floorCache.title = buildRoomCanvas(5, true)), 0, 0);
  ctx.fillStyle = 'rgba(5,6,14,0.55)'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2 + 60); ctx.scale(1, 0.5); ctx.rotate(t * 0.3);
  ctx.strokeStyle = 'rgba(79,240,208,0.35)'; ctx.lineWidth = 6; ctx.shadowColor = '#4ff0d0'; ctx.shadowBlur = 20;
  ctx.beginPath(); ctx.arc(0, 0, 300, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i <= 5; i++) { const a = i * Math.PI * 4 / 5; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 270, Math.sin(a) * 270); }
  ctx.stroke();
  ctx.restore();
  if (Sprites.ready('banshee')) {
    ctx.save(); ctx.globalAlpha = 0.55;
    Sprites.drawFrame(ctx, 'banshee', Math.floor(t * 6) % 4, W - 200, H - 120 + Math.sin(t * 2) * 8, { scale: 1.1, flip: -1, anchor: 'bottom' });
    ctx.restore();
  }
}

/* =========================================================
 * Overlay — HTML 로 만드는 메뉴 화면
 * ========================================================= */
const overlayEl = document.getElementById('overlay');
const Overlay = {
  show(html) { overlayEl.className = ''; overlayEl.innerHTML = html; overlayEl.hidden = false; },
  hide() { overlayEl.hidden = true; overlayEl.className = ''; overlayEl.innerHTML = ''; },

  // 타이틀: 그림(assets/images/title.png)을 그대로 깔고, 그림 속 버튼 칸 위에 투명 버튼을 겹친다.
  // 시작하기·종료 = 그림 글자 그대로 / 가운데 두 칸(그림의 "설정"·"도전 기록")은 글자만 덮어서 바꾼다.
  // 빛나는 칸(커서)은 고른 버튼으로 미끄러져 움직인다. 시작하기를 떠나면 그림 속 빛나는 칸은 평범한 칸으로 덮는다.
  titleSel: 0,
  title() {
    // 그림 속 버튼 칸 위치 (그림 1672×941 픽셀 기준)
    const IW = 1672, IH = 941;
    const box = (x, y, w, h) => `left:${x / IW * 100}%;top:${y / IH * 100}%;width:${w / IW * 100}%;height:${h / IH * 100}%`;
    this.titleBoxes = [[1155, 535, 340, 83], [1162, 630, 328, 62], [1162, 702, 328, 62], [1162, 774, 328, 62]];
    const b = this.titleBoxes;
    this.show(`
      <div class="title-menu">
        <img class="start-plain" src="assets/images/title-start-plain.png" alt="" style="${box(1106, 498, 438, 156)}">
        <div class="title-cursor" style="${box(...b[0])}"><i class="arrow"></i></div>
        <button class="hit" style="${box(...b[0])}" onclick="startRun()" aria-label="시작하기"></button>
        <button class="hit slot" style="${box(...b[1])}" onclick="Overlay.traits()"><span>능력 선택</span></button>
        <button class="hit slot" style="${box(...b[2])}" onclick="startPractice()"><span>커맨드 연습장</span></button>
        <button class="hit" style="${box(...b[3])}" onclick="quitGame()" aria-label="종료"></button>
      </div>`);
    overlayEl.className = 'title-screen';
    Music.playTitle();
    overlayEl.querySelectorAll('.hit').forEach((btn, i) => {
      btn.addEventListener('mouseenter', () => this.selectTitle(i));
      btn.addEventListener('focus', () => this.selectTitle(i));
    });
    this.titleSel = 0;
    this.selectTitle(0, true);
  },

  selectTitle(i, instant) {
    if (!overlayEl.classList.contains('title-screen')) return;
    this.titleSel = i;
    const cur = overlayEl.querySelector('.title-cursor');
    const [x, y, w, h] = this.titleBoxes[i];
    if (instant) cur.style.transition = 'none';
    cur.style.left = x / 1672 * 100 + '%'; cur.style.top = y / 941 * 100 + '%';
    cur.style.width = w / 1672 * 100 + '%'; cur.style.height = h / 941 * 100 + '%';
    if (instant) { void cur.offsetWidth; cur.style.transition = ''; }
    // 시작하기에 있을 때는 그림 속 원래 빛나는 칸을 그대로 보여 준다
    overlayEl.querySelector('.title-menu').classList.toggle('on-start', i === 0);
  },

  quit() {
    Music.stop();
    this.show(`
      <h2 style="margin-top:220px">게임을 종료했어요</h2>
      <p class="sub">이 탭을 닫으면 돼요. (브라우저가 막아서 탭을 직접 닫을 수는 없어요)</p>
      <div class="btns"><button onclick="Overlay.title()">타이틀로 돌아가기</button></div>`);
  },

  help() {
    this.show(`
      <h2>조작법</h2>
      <table class="keys">
        <tr><td>WASD (왼쪽 스틱)</td><td>이동 (8방향)</td></tr>
        <tr><td>화살표 + Space (십자키 + A)</td><td>마법 커맨드. 예) ↓ → + Space = 화염구. 마법은 가장 가까운 적에게 나가요</td></tr>
        <tr><td>Space 만</td><td>기본 마력탄 (마나 0)</td></tr>
        <tr><td>Shift (B)</td><td>대쉬 — 잠깐 무적, 영창 중이면 안전하게 취소</td></tr>
        <tr><td>C / V (Y / X)</td><td>액티브 아이템 사용 / 바꾸기</td></tr>
        <tr><td>F (LB)</td><td>상자·상점·제단·모닥불</td></tr>
        <tr><td>K (Back)</td><td>스킬 트리</td></tr>
        <tr><td>Tab (RB) · [ ] (LT RT)</td><td>영창 지원병 마법 고르기 · 자동 비율</td></tr>
        <tr><td>Q</td><td>마법서 접기/펴기</td></tr>
        <tr><td>Esc (Start)</td><td>일시정지</td></tr>
      </table>
      <h3>핵심 규칙</h3>
      <ul>
        <li><b>방 탐험</b>: 적을 모두 쓰러뜨리면 문이 열리고 스킬 포인트를 받아요. 지도에서 ★ 보물방, $ 상점, ☠ 보스방을 찾으세요.</li>
        <li><b>다중 영창</b>: 스킬 트리의 "2중 영창"을 배우면, 마법을 쓰고 1.3초 안에 다음 마법을 써서 <b>복합 마법</b>을 만들 수 있어요.</li>
        <li><b>화상</b>은 쌓이고 5초마다 절반으로, <b>젖음</b>은 중첩마다 느려지고 더 아파요, <b>전하</b>는 양·음을 쌓아 번개 강타·뇌신의 심판으로 터뜨려요.</li>
        <li><b>밴시</b>: 보호막 속성을 보고 상극 속성(불←물, 물←전기, 전기←바람, 바람←불)이나 복합 마법으로 깨세요. 통곡은 대쉬로 피해요.</li>
      </ul>
      <div class="btns"><button onclick="Overlay.title()">돌아가기</button></div>`);
  },

  // 계정 특성: 해금하고 장착해서 시작 세팅을 만든다
  traits() {
    const meta = loadMeta();
    const limit = traitLimit(meta), used = traitCostUsed(meta);
    const groups = ['공격', '영창', '생존', '탐험'].map(g => {
      const items = TRAITS.filter(t => t.group === g).map(t => {
        const unlocked = meta.unlocked.includes(t.id), on = meta.equipped.includes(t.id);
        const cls = on ? 'tr on' : unlocked ? 'tr' : 'tr locked';
        const act = unlocked ? `toggleTrait(loadMetaRef(), '${t.id}'); Overlay.traits()` : `unlockTrait(loadMetaRef(), '${t.id}'); Overlay.traits()`;
        const tail = unlocked ? (on ? '장착 중' : `코스트 ${t.cost}`) : `🔒 결정 ${t.unlock}`;
        return `<button class="${cls}" onclick="${act}"><b>${t.name}</b><span>${t.desc}</span><i>${tail}</i></button>`;
      }).join('');
      return `<div class="grp"><b>${g}</b>${items}</div>`;
    }).join('');
    this.show(`
      <h2>계정 특성 — 시작 세팅</h2>
      <p class="small">영혼 결정 <b style="color:#c9b8ff">${meta.shards}</b> · 장착 코스트 <b style="color:#ffe08a">${used} / ${limit}</b> (밴시를 처치할 때마다 한도 +1, 최대 ${TRAIT_LIMIT.max})</p>
      <div class="pr-list traits">${groups}</div>
      <div class="btns"><button onclick="startRun()">이 세팅으로 출발</button><button onclick="Overlay.title()">돌아가기</button></div>`);
    metaRef = meta;
  },

  // 런 내부 스킬트리
  tree(G) {
    const cols = Object.keys(TREE_BRANCHES).map(b => {
      const br = TREE_BRANCHES[b];
      const nodes = TREE.filter(n => n.branch === b).map(n => {
        const learned = G.run.learned.includes(n.id), can = canLearn(G, n.id), reqOk = reqMet(G, n);
        const cls = learned ? 'node on' : can ? 'node can' : reqOk ? 'node' : 'node locked';
        const req = n.req ? `<i>필요: ${(Array.isArray(n.req) ? n.req : [n.req]).map(r => treeNode(r).name).join(' 또는 ')}</i>` : '';
        return `<button class="${cls}" style="--c:${br.color}" onclick="learnNode(G,'${n.id}'); Overlay.tree(G)"><b>${n.name} <small>${learned ? '✔' : n.cost + 'P'}</small></b><span>${n.desc}</span>${req}</button>`;
      }).join('');
      return `<div class="grp"><b style="color:${br.color}">${br.icon} ${br.name}</b>${nodes}</div>`;
    }).join('');
    this.show(`
      <h2>스킬 트리 <small style="color:#c9b8ff">포인트 ${G.run.points}</small></h2>
      <p class="small">방을 클리어하면 포인트를 받아요(정예방 2). 이번 판에서만 유지되고, 한 판에 전부 배울 수는 없어요.</p>
      <div class="pr-list tree">${cols}</div>
      <div class="btns"><button onclick="closeTree()">닫기 (K)</button></div>`);
  },

  choice(title, sub, options) {
    const cards = options.map((o, i) => `
      <button class="card" style="border-color:${o.color || '#888'}" onclick="pickChoice(${i})">
        <div class="tag" style="color:${o.color || '#ccc'}">${i + 1}. ${o.tag || ''}</div>
        <div class="name">${o.title}</div>
        ${o.cmd ? `<div class="cmd">${o.cmd} + Space</div>` : ''}
        <div class="desc">${o.desc || ''}</div>
      </button>`).join('');
    this.show(`<h2>${title}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}<div class="cards">${cards}</div><p class="small">숫자 키로도 고를 수 있어요.</p>`);
  },

  end(win, G, shards) {
    const s = G.stats;
    this.show(`
      <h1>${win ? '승리!' : '쓰러졌다…'}</h1>
      <p class="sub">${win ? '밴시를 물리쳤어요.' : `${ROOM_TYPES[G.room.type].name}에서 쓰러졌어요.`}</p>
      <table class="keys">
        <tr><td>클리어한 방</td><td>${G.run.roomsCleared} (정예 ${G.run.elitesCleared})</td></tr>
        <tr><td>마법 사용</td><td>${s.casts}번 (완벽 ${s.perfect}번)</td></tr>
        <tr><td>복합 마법</td><td>${s.combos}번 · 전하 폭발 ${s.detonations}번</td></tr>
        <tr><td>커맨드 실패 / 마법진 파괴</td><td>${s.fails}번 / ${s.breaks}번</td></tr>
        <tr><td>처치 · 최고 COMBO</td><td>${s.kills} · ${s.bestCombo}</td></tr>
        <tr><td>준 피해 / 받은 피해</td><td>${Math.round(s.damage)} / ${s.damageTaken}</td></tr>
        <tr><td>얻은 영혼 결정</td><td><b style="color:#c9b8ff">+${shards}</b></td></tr>
      </table>
      <div class="btns"><button onclick="Overlay.traits()">특성 고르고 다시 도전</button><button onclick="goTitle()">처음으로</button></div>`);
  },

  pause() {
    this.show(`<h2>일시정지</h2><div class="btns"><button onclick="resumeGame()">계속하기 (Esc)</button><button onclick="Overlay.help()">조작법</button><button onclick="goTitle()">포기하고 처음으로</button></div>`);
  },
};
let metaRef = null;
function loadMetaRef() { return metaRef || (metaRef = loadMeta()); }

/* =========================================================
 * Practice — 커맨드 연습장
 *  아래 패널에서 마법을 고르고, 허수아비에게 연습.
 *  Space 를 누를 때마다 성공/실패와 그 이유를 알려 줌. 복합 마법도 모두 열려 있음.
 * ========================================================= */
const practiceEl = document.getElementById('practice');
const Practice = {
  target: 'fireball',
  tries: 0, ok: 0, streak: 0, best: 0,
  last: '',

  open() {
    this.tries = 0; this.ok = 0; this.streak = 0; this.last = '마법을 고르고 화살표로 커맨드를 넣은 뒤 Space 를 눌러 보세요.';
    practiceEl.hidden = false;
    this.render();
  },
  close() { practiceEl.hidden = true; },

  select(id) { if (document.activeElement) document.activeElement.blur(); this.target = id; this.streak = 0; this.last = `${SPELL_MAP[id].name} 연습 시작!`; this.render(); },

  onAttempt(G, now) {
    const sp = SPELL_MAP[this.target];
    const p = G.player;
    const lv = masteryLevel(G, sp.id);
    const win = spellWindow(G, sp);
    const noise = PLAYER_BASE.baseNoise + (lv >= 2 ? 1 : 0);
    this.tries++;
    const m = matchCommand(p.buffer.list, sp.cmd, now, p.buffer.lastDir, win, noise);
    if (m.ok) {
      this.ok++; this.streak++; this.best = Math.max(this.best, this.streak);
      this.last = `<b class="good">성공!</b> ${(m.duration / 1000).toFixed(2)}초 (허용 ${(win / 1000).toFixed(2)}초) · 실수 ${m.noise}번${m.noise === 0 && sp.cmd.length >= 3 ? ' · <b class="good">완벽 보너스</b>' : ''}`;
    } else {
      this.streak = 0;
      const typed = p.buffer.recent(now, 1500).map(e => arrowFor(e.d)).join('') || '(없음)';
      this.last = `<b class="bad">실패</b> — ${explainFail(p.buffer.list, sp.cmd, now, p.buffer.lastDir, win, noise)}<br>입력: ${typed} / 정답: ${cmdToArrows(sp.cmd)}`;
    }
    this.render();
  },

  render() {
    const sp = SPELL_MAP[this.target];
    const groups = ELEMENT_KEYS.map(el => {
      const btns = SPELLS.filter(s => s.element === el).map(s =>
        `<button class="sp ${s.id === this.target ? 'on' : ''}" style="color:${RARITIES[s.rarity].color}" onclick="Practice.select('${s.id}')">${s.name}<span>${cmdToArrows(s.cmd)}</span></button>`).join('');
      return `<div class="grp"><b>${ELEMENTS[el].icon} ${ELEMENTS[el].name}</b>${btns}</div>`;
    }).join('');
    const rate = this.tries ? Math.round(this.ok / this.tries * 100) : 0;
    practiceEl.innerHTML = `
      <div class="pr-top">
        <div class="pr-target">
          <div class="pr-name" style="color:${RARITIES[sp.rarity].color}">${ELEMENTS[sp.element].icon} ${sp.name} <small>${RARITIES[sp.rarity].name}</small></div>
          <div class="pr-cmd">${cmdToArrows(sp.cmd)} + Space</div>
          <div class="small">${sp.desc} · 허용 시간 ${(windowFor(sp) / 1000).toFixed(2)}초</div>
        </div>
        <div class="pr-result">
          <div>${this.last}</div>
          <div class="small">성공률 ${rate}% (${this.ok}/${this.tries}) · 연속 ${this.streak} · 최고 연속 ${this.best}</div>
        </div>
      </div>
      <div class="pr-list">${groups}</div>
      <p class="small">연습장에서는 마나가 무한이고 숙련도는 오르지 않아요. 복합 마법(2단·3단·고급)도 모두 시험할 수 있어요.</p>`;
  },
};
