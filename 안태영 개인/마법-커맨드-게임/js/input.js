/* =========================================================
 * input.js — 키보드·게임패드 읽기 + 커맨드 입력 버퍼 + 커맨드 판정
 *
 * 흐름
 *  1) 매 프레임 지금 누르고 있는 화살표를 숫자(1~9)로 바꾼다.
 *  2) 방향이 바뀔 때마다 { 방향, 시각 } 을 버퍼에 쌓는다.
 *  3) Space(발사)를 누르면 버퍼를 뒤에서부터 읽어 마법 커맨드와 맞는지 본다.
 *
 * 게임패드는 키보드 키로 바꿔서 같은 길로 들어온다.
 *   왼쪽 스틱 → WASD   십자키 → 화살표   A → Space   B → Shift
 *   Y → C(도구)   X → V(도구 바꾸기)   LB → F(상호작용)   RB → Tab(지원병)
 *   LT / RT → [ / ](지원 비율)   Back → K(스킬트리)   Start → Esc
 * ========================================================= */

// ---------- 키보드 ----------
const Keys = { down: new Set(), pressed: new Set(), padDown: new Set() };
const BLOCK_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'];
function dashPressed() { return wasPressed('ShiftLeft') || wasPressed('ShiftRight'); }

window.addEventListener('keydown', e => {
  if (BLOCK_KEYS.includes(e.code)) e.preventDefault();   // 화면이 스크롤되지 않게
  if (!e.repeat) Keys.pressed.add(e.code);              // 이번 프레임에 "새로" 누른 키
  Keys.down.add(e.code);                                // 누르고 있는 키
  Sound.init();
});
window.addEventListener('keyup', e => {
  if (BLOCK_KEYS.includes(e.code)) e.preventDefault();   // Space 로 버튼이 눌리지 않게
  Keys.down.delete(e.code);
});
window.addEventListener('blur', () => Keys.down.clear());

function wasPressed(code) { return Keys.pressed.has(code); }
function isDown(code) { return Keys.down.has(code) || Keys.padDown.has(code); }
function endFrameInput() { Keys.pressed.clear(); }

// ---------- 게임패드 ----------
const PAD_BUTTONS = { 0:'Space', 1:'ShiftLeft', 2:'KeyV', 3:'KeyC', 4:'KeyF', 5:'Tab', 6:'BracketLeft', 7:'BracketRight', 8:'KeyK', 9:'Escape',
  12:'ArrowUp', 13:'ArrowDown', 14:'ArrowLeft', 15:'ArrowRight' };
let padConnected = false;
function pollGamepad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const pad = [...pads].find(p => p && p.connected);
  padConnected = !!pad;
  const now = new Set();
  if (pad) {
    for (const i in PAD_BUTTONS) {
      const b = pad.buttons[i];
      if (b && (b.pressed || b.value > 0.5)) now.add(PAD_BUTTONS[i]);
    }
    const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
    if (ax < -0.35) now.add('KeyA'); if (ax > 0.35) now.add('KeyD');
    if (ay < -0.35) now.add('KeyW'); if (ay > 0.35) now.add('KeyS');
  }
  for (const c of now) if (!Keys.padDown.has(c)) { Keys.pressed.add(c); Sound.init(); }
  Keys.padDown = now;
}

// 이동 방향 (WASD / 왼쪽 스틱). 길이 0 또는 1
function readMove() {
  let x = (isDown('KeyD') ? 1 : 0) - (isDown('KeyA') ? 1 : 0);
  let y = (isDown('KeyS') ? 1 : 0) - (isDown('KeyW') ? 1 : 0);
  const l = Math.hypot(x, y);
  return l ? { x: x / l, y: y / l } : { x: 0, y: 0 };
}

// 커맨드용 키(화살표)를 숫자 패드 방향으로 바꾼다.
// 커맨드는 바라보는 방향과 상관없이 늘 같다: → 는 언제나 6, ← 는 언제나 4.
function readDirection() {
  const x = (isDown('ArrowRight') ? 1 : 0) - (isDown('ArrowLeft') ? 1 : 0);
  const y = (isDown('ArrowUp') ? 1 : 0) - (isDown('ArrowDown') ? 1 : 0);
  return 5 + x + y * 3;
}

// 화면에 보여 줄 화살표
function arrowFor(d) { return ARROWS[d]; }
function cmdToArrows(cmd) { return cmd.map(d => arrowFor(d)).join(''); }

// ---------- 커맨드 입력 버퍼 ----------
class CommandBuffer {
  constructor() {
    this.list = [];     // { d: 방향, t: 시각(ms) }
    this.lastDir = 5;   // 지금 누르고 있는 방향
  }
  update(dir, now) {
    // 대각선(1·3·7·9)은 무시: ↓ 에서 → 로 굴리다 생기는 ↘ 는 기록하지 않는다
    if (dir !== 5 && dir % 2 === 1) return;
    if (dir !== this.lastDir) {
      this.list.push({ d: dir, t: now });
      this.lastDir = dir;
      if (this.list.length > 40) this.list.shift();
    }
  }
  clear() { this.list = []; }
  // 최근 ms 안에 들어온 방향들 (중립 5 제외)
  recent(now, ms) { return this.list.filter(e => e.d !== 5 && now - e.t <= ms); }
}

/* ---------------------------------------------------------
 * 커맨드 판정
 *  list       : 버퍼
 *  cmd        : 필요한 방향 배열 (예: [2,6])
 *  now        : 지금 시각(ms)
 *  currentDir : 지금 누르고 있는 방향
 *  windowMs   : 첫 방향 ~ 마지막 방향 허용 시간
 *  maxNoise   : 사이에 끼어도 되는 잘못된 방향 수
 * 결과: { ok, noise, duration, reason }
 *  reason: 'order'(순서 틀림) 'late'(Space를 너무 늦게) 'slow'(커맨드가 너무 느림) 'noise'(실수 많음)
 * --------------------------------------------------------- */
function matchCommand(list, cmd, now, currentDir, windowMs, maxNoise) {
  if (!cmd || cmd.length === 0) return { ok: false, reason: 'order' };
  const entries = list.filter(e => e.d !== 5);   // 중립은 무시
  let i = entries.length - 1;
  if (i < 0) return { ok: false, reason: 'order' };

  // 1) 마지막 방향이 맞는지, 그리고 Space 를 제때 눌렀는지
  const last = entries[i];
  if (last.d !== cmd[cmd.length - 1]) return { ok: false, reason: 'order' };
  const held = currentDir === last.d;
  if (!held && now - last.t > PLAYER_BASE.lastInputGrace) return { ok: false, reason: 'late' };

  // 2) 뒤에서부터 나머지 방향을 순서대로 찾는다
  let ci = cmd.length - 2;
  let noise = 0;
  let firstT = last.t;
  i--;
  while (ci >= 0) {
    if (i < 0) return { ok: false, reason: 'order' };
    const e = entries[i];
    if (last.t - e.t > windowMs) return { ok: false, reason: 'slow' };
    if (e.d === cmd[ci]) { firstT = e.t; ci--; }
    else noise++;
    i--;
  }
  if (noise > maxNoise) return { ok: false, reason: 'noise', noise };
  return { ok: true, noise, duration: last.t - firstT };
}

// 연습장용: 왜 실패했는지 사람이 읽을 수 있는 말로
function explainFail(list, cmd, now, currentDir, windowMs, maxNoise) {
  const r = matchCommand(list, cmd, now, currentDir, windowMs, maxNoise);
  if (r.ok) return null;
  const loose = matchCommand(list, cmd, now, currentDir, Infinity, Infinity);
  if (loose.ok) {
    if (loose.duration > windowMs) return `너무 느려요 (${(loose.duration / 1000).toFixed(2)}초 / 허용 ${(windowMs / 1000).toFixed(2)}초)`;
    if (loose.noise > maxNoise) return `사이에 잘못된 방향이 ${loose.noise}번 (허용 ${maxNoise}번)`;
  }
  if (r.reason === 'late') return '마지막 방향을 떼고 Space 를 너무 늦게 눌렀어요';
  return '순서가 달라요';
}
