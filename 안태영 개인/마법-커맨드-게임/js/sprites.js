/* =========================================================
 * sprites.js — 스프라이트 시트(그림 파일) 불러오기와 이펙트 애니메이션
 *
 *  시트 = 같은 크기 프레임이 가로 한 줄로 이어진 PNG (cols 가 있으면 격자)
 *  Anim = 화면에 한 번 재생되는 애니메이션 (위치, 크기, 시간)
 *
 *  그림이 아직 안 불러와졌으면 Sprites.ready() 가 false 라서
 *  예전의 도형 이펙트로 대신 그린다. (그림 파일이 없어도 게임은 돌아감)
 * ========================================================= */

// 화면 글꼴: 픽셀 글꼴(Galmuri)이 있으면 쓰고, 없으면 맑은 고딕
const PIXEL_FONT = "'Galmuri11', 'Galmuri9', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";

// 에셋: Torch Drop (CC0, 출처 표기 필요 없음) + 밴시 시트(사용자 제공, 4×4 격자)
const SHEETS = {
  bat:         { src: 'assets/images/bat_fly.png',                  fw: 24,  fh: 17,  frames: 3,  fps: 12, loop: true },  // 박쥐 날기 (Torch Drop)
  banshee:     { src: 'assets/images/banshee.png',                  fw: 214, fh: 213, frames: 16, cols: 4, fps: 6,  loop: true },  // 밴시 (4×4)
  windFly:     { src: 'assets/images/wind_fly.png',                 fw: 48,  fh: 35,  frames: 5,  fps: 12, loop: true },  // 바람 칼날 날기
  windExplode: { src: 'assets/images/wind_explode.png',             fw: 48,  fh: 35,  frames: 5,  fps: 14, loop: false }, // 바람 칼날 터짐
  spark:       { src: 'assets/images/lightning-spark_explode.png',  fw: 104, fh: 220, frames: 20, fps: 24, loop: false }, // 하늘색 전기 스파크
  strike:      { src: 'assets/images/lightning-strike_strike.png',  fw: 64,  fh: 128, frames: 10, fps: 10, loop: true },  // 번개 내려치기
  fireBomb:    { src: 'assets/images/fire-bomb_explode.png',        fw: 64,  fh: 64,  frames: 14, fps: 18, loop: false }, // 불꽃 폭탄 (0~6 모이기, 7~13 폭발)
  // 불 투사체 (사용자 제공 4×2 시트를 배경만 투명하게 → 가로 8프레임. 원본: assets/reference/fireball-sheet-original.png)
  //  0~2 생겨나기 · 3~6 날아가기(반복) · 7 흩어지기.  px,py = 불덩이 심지 위치(회전·위치 기준점)
  fireball:    { src: 'assets/images/fireball_fly.png',             fw: 353, fh: 274, frames: 8,  fps: 14, loop: true, px: 258, py: 143 },
  // 물 투사체 (사용자 제공 4×2 시트, 같은 방식. 흰 배경만 빼고 둘레 빛 번짐은 반투명으로 남김. 원본: assets/reference/waterball-sheet-original.png)
  waterball:   { src: 'assets/images/waterball_fly.png',            fw: 406, fh: 263, frames: 8,  fps: 14, loop: true, px: 318, py: 132 },
  // 물 장판(ZONE) (사용자 제공 4×4 시트 → 가로 16프레임. 원본: assets/reference/water-zone-sheet-original.png)
  //  0~3 솟아오르기 · 4~11 소용돌이(반복) · 12~15 흩어지기.  px,py = 링 가운데
  waterZone:   { src: 'assets/images/water_zone.png',               fw: 359, fh: 244, frames: 16, fps: 10, loop: true, px: 180, py: 128 },
  // 주인공 걷기 (사용자 제공 14×4 시트를 같은 크기 칸으로 정리. 원본: assets/reference/player-walk-sheet-original.png)
  //  줄: 0 아래(앞) · 1 위(뒤) · 2 왼쪽 · 3 오른쪽.  발끝 = 칸 아래에서 2px 위
  // 마법 효과 (사용자 제공 8줄×8칸 시트에서 5줄만 잘라 씀. 원본: assets/reference/magic-fx-sheet-original.png)
  //  칸 192×140, 8프레임.  px,py = 기준점 (기둥·파도·회오리는 바닥 가운데, 장판은 가운데)
  firePillar:  { src: 'assets/images/fx_fire_pillar.png',  fw: 192, fh: 140, frames: 8, fps: 14, loop: false, px: 96, py: 130 }, // 화염 기둥
  infernoRing: { src: 'assets/images/fx_inferno_ring.png', fw: 192, fh: 140, frames: 8, fps: 8,  loop: true,  px: 96, py: 75 },  // 폭염진
  tideWave:    { src: 'assets/images/fx_tide_wave.png',    fw: 192, fh: 140, frames: 8, fps: 10, loop: true,  px: 96, py: 113 }, // 물결 · 빙결 해일 (오른쪽으로 밀려감)
  whirlFx:     { src: 'assets/images/fx_whirlpool.png',    fw: 192, fh: 140, frames: 8, fps: 10, loop: true,  px: 96, py: 71 },  // 소용돌이
  tornadoFx:   { src: 'assets/images/fx_tornado.png',      fw: 192, fh: 140, frames: 8, fps: 12, loop: true,  px: 96, py: 126 }, // 회오리
  playerWalk:  { src: 'assets/images/player_walk.png',              fw: 140, fh: 150, frames: 56, cols: 14, fps: 12, loop: true },
};

const Sprites = {
  load() {
    for (const key in SHEETS) {
      const s = SHEETS[key];
      s.img = new Image();
      s.img.onload = () => { s.loaded = true; };
      s.img.onerror = () => console.warn('그림을 못 불러왔어요:', s.src);
      s.img.src = s.src;
    }
  },
  ready(key) { return !!(SHEETS[key] && SHEETS[key].loaded); },

  // 한 프레임 그리기. anchor: 'center'(가운데 기준) / 'bottom'(아래 가운데 기준)
  drawFrame(ctx, key, frame, x, y, opt = {}) {
    const s = SHEETS[key];
    if (!s || !s.loaded) return;
    const scale = opt.scale || 1;
    ctx.save();
    ctx.imageSmoothingEnabled = false;          // 픽셀 아트: 최근접(nearest) 필터
    ctx.globalAlpha = opt.alpha === undefined ? 1 : opt.alpha;
    ctx.translate(x, y);
    if (opt.rot) ctx.rotate(opt.rot);
    ctx.scale((opt.flip || 1) * scale, scale);
    const dy = s.py !== undefined ? -s.py : opt.anchor === 'bottom' ? -s.fh : -s.fh / 2;
    const dx = s.px !== undefined ? -s.px : -s.fw / 2;     // 시트에 기준점(px,py)이 있으면 그 점을 (x,y)에
    const cols = s.cols || s.frames;
    const sx = (frame % cols) * s.fw, sy = Math.floor(frame / cols) * s.fh;
    ctx.drawImage(s.img, sx, sy, s.fw, s.fh, dx, dy, s.fw, s.fh);
    ctx.restore();
  },
};

/* ---------------------------------------------------------
 * Anim: 화면에 재생되는 이펙트
 *  key        : SHEETS 이름
 *  x, y       : 위치
 *  scale      : 크기 배율
 *  fps        : 재생 속도 (없으면 시트 기본값)
 *  startFrame : 몇 번째 프레임부터 재생할지
 *  chargeTime / chargeFrames : 앞쪽 chargeFrames 장을 chargeTime 초에 걸쳐 천천히 재생
 *                              (불꽃 폭탄이 "모였다가" 정확히 피해가 들어갈 때 터지도록)
 *  vx, vy     : 움직이는 이펙트
 *  life       : 반복 애니메이션이면 몇 초 동안 보일지
 * --------------------------------------------------------- */
function playAnim(G, key, x, y, opt = {}) {
  if (!Sprites.ready(key)) return false;
  G.anims.push(Object.assign({ key, x, y, t: 0, scale: 1, flip: 1, rot: 0, vx: 0, vy: 0, anchor: 'center', alpha: 1 }, opt));
  return true;
}

function animFrame(a) {
  const s = SHEETS[a.key];
  const fps = a.fps || s.fps;
  if (a.chargeTime && a.t < a.chargeTime) return Math.floor(a.t / a.chargeTime * a.chargeFrames);
  const base = a.chargeTime ? a.chargeFrames : (a.startFrame || 0);
  const tt = a.chargeTime ? a.t - a.chargeTime : a.t;
  const i = base + Math.floor(tt * fps);
  return a.life ? i % s.frames : i;      // life 가 있으면 반복
}

function updateAnims(G, dt) {
  for (const a of G.anims) {
    a.t += dt;
    a.x += a.vx * dt; a.y += a.vy * dt;
    if (a.life) { if (a.t >= a.life) a.dead = true; }
    else if (animFrame(a) >= SHEETS[a.key].frames) a.dead = true;
  }
  G.anims = G.anims.filter(a => !a.dead);
}

function drawAnims(ctx, G) {
  for (const a of G.anims) {
    const fade = a.life ? Math.min(1, (a.life - a.t) / 0.15) : 1;
    Sprites.drawFrame(ctx, a.key, animFrame(a), a.x, a.y, { scale: a.scale, flip: a.flip, rot: a.rot, anchor: a.anchor, alpha: a.alpha * fade });
  }
}

Sprites.load();
