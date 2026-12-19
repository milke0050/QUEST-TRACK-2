// 그림 불러오기 + 시트에서 아이템·정어리 잘라내기
'use strict';

// 오르카 에셋 슬롯 이름 → 파일
const BG_SRC = {
  bg_car4_front: 'assets/bg/bg_car4_front.png',
  bg_car4_left: 'assets/bg/bg_car4_left.png',
  bg_car4_right: 'assets/bg/bg_car4_right.png',
  window_loop_2: 'assets/bg/window_loop_2.png',
  window_loop_3: 'assets/bg/window_loop_3.png',
  window_loop_4: 'assets/bg/window_loop_4.png',
  bg_station_platform: 'assets/bg/bg_station_platform.png',
  cutscene_window_watcher: 'assets/bg/cutscene_window_watcher.png',
  story_family: 'assets/story/story_family.png',
  story_call_a: 'assets/story/story_call_a.png',
  story_call_b: 'assets/story/story_call_b.png',
  sheet_items: 'assets/sheets/items_sheet.png',
  sheet_sardine: 'assets/sheets/sardine_sheet.png',
};
// 시트 안에서 잘라낼 칸 [시트, x, y, 너비, 높이]
const CROPS = {
  icon_ticket: ['sheet_items', 18, 530, 262, 210],
  icon_salt: ['sheet_items', 288, 500, 196, 240],
  icon_watch: ['sheet_items', 512, 482, 242, 268],
  icon_note: ['sheet_items', 772, 505, 238, 258],
  icon_yuzu: ['sheet_items', 1062, 395, 142, 362],
  spr_sardine_stage1: ['sheet_sardine', 12, 690, 186, 132],
  spr_sardine_stage2: ['sheet_sardine', 228, 635, 190, 188],
  spr_sardine_stage3: ['sheet_sardine', 448, 560, 190, 262],
  spr_sardine_stage4: ['sheet_sardine', 662, 510, 252, 312],
  spr_sardine_snow: ['sheet_sardine', 948, 445, 300, 380],
};

const IMG = {};
const SPR = {};
let SPR_SCREEN = false; // 파일로 직접 열면 픽셀을 못 읽어서 '스크린' 합성으로 대신 그림

function loadImg(src) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('그림을 불러오지 못했어요: ' + src));
    i.src = src;
  });
}

// 가장자리에서 이어진 검은 배경만 투명하게 (안쪽 검은 선은 남김)
function keyOutBlack(d, w, h, th) {
  const p = d.data, seen = new Uint8Array(w * h), stack = [];
  const lum = i => (p[i * 4] + p[i * 4 + 1] + p[i * 4 + 2]) / 3;
  const push = i => { if (!seen[i] && lum(i) < th) { seen[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop(); p[i * 4 + 3] = 0;
    const x = i % w, y = (i / w) | 0;
    if (x > 0) push(i - 1); if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w); if (y < h - 1) push(i + w);
  }
}
function trimCanvas(c, g) {
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    if (d[(y * c.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return c;
  const o = document.createElement('canvas');
  o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
  o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  return o;
}
function cutSprite(box) {
  const [sheet, x, y, w, h] = box;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.drawImage(IMG[sheet], x, y, w, h, 0, 0, w, h);
  try {
    const d = g.getImageData(0, 0, w, h);
    keyOutBlack(d, w, h, 40);
    g.putImageData(d, 0, 0);
    return trimCanvas(c, g);
  } catch (e) {
    SPR_SCREEN = true;
    return c;
  }
}
// 소금으로 하얗게 굳은 정어리
function makeFrozen(src) {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(255,255,255,0.45)';
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

async function loadAssets(onProgress) {
  const keys = Object.keys(BG_SRC);
  let done = 0;
  await Promise.all(keys.map(k => loadImg(BG_SRC[k]).then(img => {
    IMG[k] = img; done++; onProgress && onProgress(done, keys.length);
  })));
  for (const k in CROPS) SPR[k] = cutSprite(CROPS[k]);
  SPR.spr_sardine_frozen = SPR_SCREEN ? SPR.spr_sardine_snow : makeFrozen(SPR.spr_sardine_stage4);
}

// (x, y) = 발밑 가운데, h = 그릴 높이
function drawSpr(g, spr, x, y, h, o = {}) {
  const w = spr.width * (h / spr.height);
  g.save();
  if (SPR_SCREEN) g.globalCompositeOperation = 'screen';
  if (o.alpha != null) g.globalAlpha = o.alpha;
  if (o.flip) { g.translate(x, 0); g.scale(-1, 1); g.translate(-x, 0); }
  g.drawImage(spr, x - w / 2, y - h, w, h);
  g.restore();
}
