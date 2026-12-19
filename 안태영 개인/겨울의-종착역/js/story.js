// 프롤로그 컷신: 부모님의 허락 → 열차 안 통화 → 통화 끊김
'use strict';
let story = null;          // 지금 보여 주는 컷 { img, rect, t, title }
let storySkip = false;
let storyAdvance = null;   // 클릭하면 다음 대사로

// 만화 칸 위치 [x, y, 너비, 높이] (그림 1672x941 기준)
const FULL = [0, 0, 1672, 941];
const A_TL = [0, 0, 835, 467], A_TR = [840, 0, 832, 467], A_BL = [0, 472, 835, 469], A_BR = [840, 472, 832, 469];
const B_TOP = [0, 0, 1671, 467], B_BL = [0, 472, 835, 469], B_BR = [840, 472, 831, 469];

const INTRO = [
  { img: 'story_family', rect: FULL, title: '부모님의 허락', amb: 'wind' },
  { line: '소년: "이번 겨울방학에… 혼자 할머니 댁에 가 봐도 돼?"' },
  { line: '어머니: "혼자서? 거긴 눈이 많이 올 텐데…"' },
  { line: '아버지: "그래, 이제 그럴 나이지. 마지막 열차가 16시 44분이야."' },
  { line: '어머니: "…조심해서 다녀와. 가는 길에 꼭 전화하고."' },
  { img: 'story_call_b', rect: B_TOP, title: '0번 선로 · 열차 안', amb: 'train' },
  { line: '(소년이 휴대전화를 꺼내 엄마에게 전화를 건다.)', sfx: 'ring' },
  { img: 'story_call_b', rect: B_BR, sfx: 'connect' },
  { line: '(딸깍. 전화가 연결됐다.)', auto: 1500 },
  { img: 'story_call_b', rect: B_BL },
  { line: '소년: "여보세요? 엄마, 나야."' },
  { img: 'story_call_a', rect: A_TL },
  { line: '어머니: "잘 가고 있니?"' },
  { line: '소년: "응. 그런데 열차가 조금 이상해."' },
  { line: '어머니: "이상하다니? 무슨 일이야?"' },
  { line: '(바닥 아래에서 무언가 긁는 소리가 난다. 끼기긱… 쑤욱…)', sfx: 'creep', shake: true },
  { line: '소년: "아니야… 그냥 바닥에서 이상한 소리가 나."' },
  { line: '어머니: "잠깐, 무슨 소리야? 지금 어디니?"' },
  { line: '소년: "그게, 지금…"', auto: 1300 },
  { img: 'story_call_a', rect: A_TR, sfx: 'hangup', cutIn: true },
  { line: '(뚝— 통화가 끊겼다.)' },
  { img: 'story_call_a', rect: A_BL, sfx: 'error' },
  { line: '「서비스를 이용할 수 없습니다.」' },
  { img: 'story_call_a', rect: A_BR, sfx: 'shock', shake: true, cutIn: true },
  { line: '소년: "엄마? 엄마!"' },
];

function drawStory(dt) {
  story.t += dt;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const img = IMG[story.img], [sx, sy, sw, sh] = story.rect;
  // 칸을 화면 안에 맞춰 넣고 천천히 다가가기
  const z = 1 + Math.min(1, story.t / 9000) * 0.05;
  const fit = Math.min(W / sw, H / sh) * z;
  const dw = sw * fit, dh = sh * fit;
  ctx.drawImage(img, sx, sy, sw, sh, (W - dw) / 2, (H - dh) / 2, dw, dh);
  if (story.img === 'story_family' || story.rect === B_TOP) drawSnow(0.35, dt);
  // 영화 느낌의 위아래 띠
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, 34); ctx.fillRect(0, H - 34, W, 34);
  if (story.title && story.t < 3200) {
    ctx.globalAlpha = Math.min(1, story.t / 500, (3200 - story.t) / 500);
    ctx.fillStyle = '#FFFFFF'; ctx.font = '40px Galmuri11, monospace'; ctx.textAlign = 'left';
    ctx.fillText(story.title, 80, 110);
    ctx.fillRect(80, 128, 60, 4);
    ctx.globalAlpha = 1;
  }
}

function storyLine(text, auto) {
  const m = $('msg');
  m.innerHTML = '';
  const i = text.indexOf(':');
  if (i > 0 && i < 6) {
    const b = document.createElement('b'); b.textContent = text.slice(0, i) + ' ';
    m.appendChild(b); m.appendChild(document.createTextNode(text.slice(i + 1).trim()));
  } else m.textContent = text;
  if (!auto) { const n = document.createElement('span'); n.className = 'next'; n.textContent = ' ▼'; m.appendChild(n); }
  m.style.display = 'block';
  clearTimeout(msgTimer);
  return new Promise(r => {
    storyAdvance = r;
    setTimeout(r, auto || 9000); // 클릭하지 않아도 9초 뒤 넘어감
  });
}

async function playIntro() {
  storySkip = false;
  stage.classList.add('story');
  for (const s of INTRO) {
    if (storySkip) break;
    if (s.img) {
      if (story) { await tween(FX, 'black', 1, s.cutIn ? 60 : 250); }
      story = { img: s.img, rect: s.rect, t: 0, title: s.title };
      if (s.amb) Snd.ambient(s.amb);
      if (s.sfx) Snd.play(s.sfx);
      if (s.shake) shake(500, 12);
      await tween(FX, 'black', 0, s.cutIn ? 60 : 350);
      if (s.title) await wait(900);
    }
    if (storySkip) break;
    if (s.line) {
      if (s.img == null) { if (s.sfx) Snd.play(s.sfx); if (s.shake) shake(600, 10); }
      await storyLine(s.line, s.auto);
      storyAdvance = null;
    }
  }
  storyAdvance = null;
  $('msg').style.display = 'none';
  await tween(FX, 'black', 1, 600);
  story = null;
  stage.classList.remove('story');
  Snd.ambient('train');
}

// 클릭·스페이스·엔터로 다음 대사, 건너뛰기 버튼
stage.addEventListener('click', e => {
  if (!story || e.target.id === 'btnSkip') return;
  if (storyAdvance) { Snd.play('click'); storyAdvance(); }
});
window.addEventListener('keydown', e => {
  if (!story) return;
  if ((e.key === ' ' || e.key === 'Enter') && storyAdvance) { e.preventDefault(); storyAdvance(); }
  if (e.key === 'Escape') skipIntro();
});
function skipIntro() { storySkip = true; if (storyAdvance) storyAdvance(); }
$('btnSkip').onclick = e => { e.stopPropagation(); skipIntro(); };
