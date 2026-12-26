/* =========================================================
 * main.js — 게임 전체 흐름
 *  타이틀 → 계정 특성 고르기 → 1층 탐험(무작위 방들) → 밴시의 성소 → 승리/패배 → 영혼 결정
 *  또는 타이틀 → 연습장
 * ========================================================= */

let G = null;            // 지금 게임 상태 (없으면 타이틀 화면)
let titleTime = 0;

function newGame(mode) {
  const meta = loadMeta();
  const g = {
    mode,                 // 'run' 모험 / 'practice' 연습장
    state: 'play',        // 'play' 'menu' 'tree' 'pause' 'over' 'win'
    time: 0, now: 0,
    player: createPlayer(mode === 'practice' ? SPELLS.map(s => s.id) : STARTING_SPELLS),
    enemies: [], shots: [], hostile: [], puddles: [],
    particles: [], texts: [], lines: [], rings: [], anims: [],
    notices: [], combo: { count: 0, t: 0, pop: 0 }, ultFlash: 0,
    shake: 0, wailFlash: 0, fade: 0,
    spawnQueue: [], boss: null, bossDeath: null, victoryT: 0, banner: null, choice: null, nearProp: null,
    run: { points: 0, learned: [], passives: [], coins: 0, roomsCleared: 0, elitesCleared: 0, bossKilled: false },
    traits: mode === 'run' ? meta.equipped.slice() : [],
    mastery: loadMastery(),
    stats: { casts: 0, perfect: 0, combos: 0, fails: 0, breaks: 0, kills: 0, damage: 0, damageTaken: 0, detonations: 0, bestCombo: 0 },
	// 훈련장 DPS 측정 데이터
    practiceDps: {
      hits: [],
      totalDamage: 0,
      maxDps: 0,
      elapsed: 0
    },
    floor: null, room: null,
  };
  recomputeMods(g);
  return g;
}

// ---------- 화면 전환 ----------
function goTitle() {
  G = null;
  Practice.close();
  Overlay.title();
}

function startRun() {
  Music.play('game');   // 기본 BGM (Stone Vault Echoes)
  Practice.close();
  Overlay.hide();
  G = newGame('run');
  // 계정 특성: 시작 보너스
  if (G.mods.startChain && !G.run.learned.includes('c1')) { G.run.learned.push('c1'); recomputeMods(G); }
  if (G.mods.startSpell) {
    const pool = SPELLS.filter(s => (s.rarity === 'rare' || s.rarity === 'epic') && !G.player.spells.includes(s.id));
    const sp = pool[Math.floor(Math.random() * pool.length)];
    if (sp) { G.player.spells.push(sp.id); notice(G, `유산의 마법: ${sp.name}`, RARITIES[sp.rarity].color, ELEMENTS[sp.element].icon); }
  }
  const meta = loadMeta(); meta.runs++; saveMeta(meta);
  G.floor = generateFloor(G, 0);
  enterRoom(G, G.floor.start, null);
  G.banner = { text: G.floor.name, sub: '문 쪽으로 걸어가면 다음 방 · 지도에서 ☠ 보스방을 찾아라', t: 3 };
  if (G.traits.length) notice(G, `특성 ${G.traits.length}개 적용 중`, '#7dffd0', '✦');
}

function startPractice() {
  Music.play('game');   // 연습장도 기본 BGM
  Overlay.hide();
  G = newGame('practice');
  G.room = { type: 'start', props: [], pickups: [], decor: [], doors: {}, cleared: true };
  G.player.support.target = null;
  G.player.x = ROOM_CX - 260; G.player.y = ROOM_CY;
  spawnEnemy(G, 'dummy', ROOM_CX + 200, ROOM_CY);
  Practice.open();
}

function quitGame() {
  window.close();          // 스크립트로 연 창만 닫힌다. 안 닫히면 종료 화면을 보여 준다.
  Overlay.quit();
}

// 타이틀 메뉴: ↑↓ 로 고르고 Enter 로 누르기
function titleMenuNav() {
  if (!overlayEl.classList.contains('title-screen')) return;
  const dir = wasPressed('ArrowDown') || wasPressed('KeyS') ? 1 : wasPressed('ArrowUp') || wasPressed('KeyW') ? -1 : 0;
  if (!dir) return;
  const btns = [...overlayEl.querySelectorAll('.hit')];
  btns[(Overlay.titleSel + dir + btns.length) % btns.length].focus();   // focus 되면 빛나는 칸이 따라간다
}

function resumeGame() {
  if (G && G.state === 'pause') { G.state = 'play'; Overlay.hide(); }
}

function openTree() {
  if (!G || G.mode !== 'run' || G.state !== 'play') return;
  G.state = 'tree';
  Overlay.tree(G);
}
function closeTree() {
  if (!G || G.state !== 'tree') return;
  G.state = 'play';
  Overlay.hide();
}

// ---------- 패배 / 승리 ----------
function finishRun(win) {
  const shards = shardsForRun(G);
  const meta = loadMeta();
  meta.shards += shards;
  if (win) meta.bossWins++;
  meta.best = Math.max(meta.best, G.run.roomsCleared);
  saveMeta(meta);
  metaRef = null;
  Overlay.end(win, G, shards);
}

function onPlayerDead(G) {
  if (G.state !== 'play') return;
  if (G.mode === 'practice') { G.player.hp = G.player.maxHp; return; }
  G.state = 'over';
  Music.stop(1);        // 쓰러지면 BGM 끄기
  setTimeout(() => finishRun(false), 700);
}

// ---------- 매 프레임 ----------
function update(dt) {
  G.time += dt;
  G.now = G.time * 1000;
  G.wailFlash = Math.max(0, G.wailFlash - dt);
  if (G.banner) G.banner.t -= dt;

  updatePlayer(G, dt);
  if (G.state !== 'play') return;
  updateEnemies(G, dt);
  updateShots(G, dt);
  updateHostile(G, dt);
  updateAutoCharge(G, dt);
  G.enemies = G.enemies.filter(e => !e.dead);
  G.stats.bestCombo = Math.max(G.stats.bestCombo, G.combo.count);

  if (G.mode === 'practice') {
    if (!G.enemies.length) spawnEnemy(G, 'dummy', ROOM_CX + 200, ROOM_CY);
    return;
  }
  updateRoom(G, dt);
  if (G.victoryT > 0) {
    G.victoryT -= dt;
    if (G.victoryT <= 0 && G.state === 'play') {
      G.room.cleared = true;
      G.state = 'win';
      finishRun(true);
    }
  }
}

let lastTs = 0;
function frame(ts) {
  const dt = Math.min(1 / 30, (ts - lastTs) / 1000 || 0);
  lastTs = ts;
  try {
    pollGamepad();
    if (G) {
      // 메뉴 키
      if (wasPressed('Escape')) {
        if (G.mode === 'practice') goTitle();
        else if (G.state === 'play') { G.state = 'pause'; Overlay.pause(); }
        else if (G.state === 'pause') resumeGame();
        else if (G.state === 'tree') closeTree();
        else if (G.state === 'shop') Shop.leave();
      }
      if (G && G.state === 'shop') { Shop.keys(); Shop.tick(dt); }
      if (G && wasPressed('KeyK')) { if (G.state === 'play') openTree(); else if (G.state === 'tree') closeTree(); }
      if (G && wasPressed('KeyQ')) showSpellbook = !showSpellbook;
      if (G && G.state === 'menu' && G.choice) {
        for (let i = 1; i <= 4; i++) if (wasPressed('Digit' + i)) { pickChoice(i - 1); break; }
      }
    }
    if (G) {
      if (G.state === 'play') update(dt);
      updateFx(G, dt);
      drawGame(G);
    } else {
      titleTime += dt;
      drawTitleBackground(titleTime);
      titleMenuNav();
    }
  } catch (err) {
    // 오류가 나면 화면에 보여 줘서 원인을 찾기 쉽게
    console.error(err);
    const box = document.getElementById('error');
    box.hidden = false;
    box.textContent = '오류: ' + err.message + ' (F12 → Console 에서 자세히 볼 수 있어요)';
  }
  endFrameInput();
  requestAnimationFrame(frame);
}

goTitle();
requestAnimationFrame(frame);
