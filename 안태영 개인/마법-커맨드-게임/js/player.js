/* =========================================================
 * player.js — 플레이어: 이동(8방향), 회피, 영창, 다중 영창, 마법진 파괴,
 *             액티브 아이템, 영창 지원병, 기술 숙련도
 * ========================================================= */

function createPlayer(spells) {
  return {
    x: ROOM_CX, y: ROOM_CY + 60, r: PLAYER_BASE.r,
    aim: { x: 1, y: 0 }, facing: 1, kx: 0, ky: 0,
    hp: PLAYER_BASE.maxHp, maxHp: PLAYER_BASE.maxHp,
    mana: PLAYER_BASE.maxMana, maxMana: PLAYER_BASE.maxMana,
    invuln: 0, hitstun: 0, dodgeT: 0, dodgeCd: 0, dodgeVX: 0, dodgeVY: 0, dash: null,
    casting: null,            // 지금 영창 중인 마법
    queuedCast: 0,            // 영창 중에 미리 누른 Space (선입력)
chain: [],
chainTimer: 0,

// 복합 영창 쿨타임
comboCooldowns: {
  2: 0,  // 2중 영창
  3: 0,  // 3중 영창
},

cooldowns: {},
    vulnerable: 0,            // 마법진 파괴 페널티: 받는 피해 증가
    curse: 0,                 // 밴시 저주: 영창 시간 ×1.5
    charm: 0, hourglass: 0, amplify: false,
    actives: ['potion', 'charm'], activeIndex: 0,
    spells: spells.slice(),
    lastSpell: null,          // 마지막으로 쓴 마법 (오른쪽 아래 숙련도 막대)
    support: { target: null, ratioIndex: 2, progress: 0, timer: 0, speedLv: 0, displayLv: 0, manaLv: 0 },
    buffer: new CommandBuffer(),
  };
}

// ---------- 기술 숙련도 (브라우저 localStorage 에 저장) ----------
const MASTERY_KEY = 'command-magic-mastery';
function loadMastery() {
  try { return JSON.parse(localStorage.getItem(MASTERY_KEY) || '{}'); } catch (e) { return {}; }
}
function saveMastery(m) {
  try { localStorage.setItem(MASTERY_KEY, JSON.stringify(m)); } catch (e) { /* 저장 실패해도 게임은 계속 */ }
}
function masteryLevel(G, id) {
  const uses = G.mastery[id] || 0;
  let lv = 0;
  MASTERY.thresholds.forEach((th, i) => { if (uses >= th) lv = i; });
  return lv;
}
// 다음 레벨까지 진행도 0~1
function masteryProgress(G, id) {
  const uses = G.mastery[id] || 0, lv = masteryLevel(G, id);
  if (lv >= MASTERY.thresholds.length - 1) return 1;
  const a = MASTERY.thresholds[lv], b = MASTERY.thresholds[lv + 1];
  return (uses - a) / (b - a);
}
function addMastery(G, id) {
  if (G.mode === 'practice') return;   // 연습장에서는 숙련도가 오르지 않음
  const before = masteryLevel(G, id);
  G.mastery[id] = (G.mastery[id] || 0) + 1;
  saveMastery(G.mastery);
  const after = masteryLevel(G, id);
  if (after > before) {
    FX.text(G, G.player.x, G.player.y - 120, `${SPELL_MAP[id].name} 숙련도 Lv${after}!`, '#9dffb0', 20, 1.5);
    notice(G, `기술 숙련: ${SPELL_MAP[id].name} Lv${after}`, '#9dffb0', '📈');
    Sound.levelUp();
  }
}

// ---------- 영창 지원병 ----------
function supportInterval(p) {
  return Math.max(SUPPORT.minInterval, SUPPORT.baseInterval - SUPPORT.intervalStep * p.support.speedLv);
}
// 지원병이 자동으로 입력해 줄 칸 수 (마지막 칸은 항상 플레이어 몫)
function supportAutoCount(p) {
  const s = p.support;
  if (!s.target) return 0;
  const len = SPELL_MAP[s.target].cmd.length;
  return Math.round(SUPPORT.ratios[s.ratioIndex] * (len - 1));
}
function updateSupport(G, dt) {
  const p = G.player, s = p.support;
  if (!s.target) return;
  const auto = supportAutoCount(p);
  if (s.progress > auto) s.progress = auto;
  if (s.progress < auto) {
    s.timer -= dt;
    if (s.timer <= 0) { s.progress++; s.timer = supportInterval(p); Sound.tick(); }
  }
}
function cycleSupportTarget(G) {
  const p = G.player;
  const options = [null, ...p.spells.filter(id => SPELL_MAP[id].cmd.length >= 2)];
  const i = options.indexOf(p.support.target);
  p.support.target = options[(i + 1) % options.length];
  p.support.progress = 0;
  p.support.timer = supportInterval(p);
  FX.text(G, p.x, p.y - 90, p.support.target ? `지원병: ${SPELL_MAP[p.support.target].name}` : '지원병 쉬는 중', '#ffe9a8', 16);
}
function changeSupportRatio(G, delta) {
  const s = G.player.support;
  s.ratioIndex = clamp(s.ratioIndex + delta, 0, SUPPORT.ratios.length - 1);
}

// ---------- 매 프레임 ----------
function updatePlayer(G, dt) {
  const p = G.player;
  const M = G.mods;
  const now = G.now;

  // 타이머 줄이기
  p.invuln = Math.max(0, p.invuln - dt);
  p.hitstun = Math.max(0, p.hitstun - dt);
  p.dodgeCd = Math.max(0, p.dodgeCd - dt);
  p.vulnerable = Math.max(0, p.vulnerable - dt);
  p.curse = Math.max(0, p.curse - dt);
  p.charm = Math.max(0, p.charm - dt);
  p.hourglass = Math.max(0, p.hourglass - dt);
  p.queuedCast = Math.max(0, p.queuedCast - dt);
  for (const k in p.cooldowns) p.cooldowns[k] = Math.max(0, p.cooldowns[k] - dt);
  // 2중·3중 영창 쿨타임 감소
  for (const tier of [2, 3]) {
    p.comboCooldowns[tier] = Math.max(
      0,
      p.comboCooldowns[tier] - dt
    );
  }
  if (p.chainTimer > 0) {
    p.chainTimer -= dt;
    if (p.chainTimer <= 0) p.chain = [];
  }

  // 마나 회복 (영창 중엔 느리게)
  if (G.mode === 'practice') p.mana = p.maxMana;
  p.mana = Math.min(p.maxMana, p.mana + PLAYER_BASE.manaRegen * M.manaRegenMul * (p.casting ? 0.4 : 1) * dt);

  const mv = readMove();
  // 조준: 가장 가까운 적 쪽 (영창 중에는 고정). 적이 없으면 걷는 방향.
  if (!p.casting && !p.dash) {
    const t = nearestEnemy(G, p.x, p.y);
    if (t) { const l = Math.hypot(t.x - p.x, t.y - p.y) || 1; p.aim = { x: (t.x - p.x) / l, y: (t.y - p.y) / l }; }
    else if (mv.x || mv.y) p.aim = { x: mv.x, y: mv.y };
    if (Math.abs(p.aim.x) > 0.15) p.facing = Math.sign(p.aim.x);
  }

  // 커맨드 버퍼에 방향 기록 (영창 중에도 기록 → 다음 마법을 미리 입력 가능)
  p.buffer.update(readDirection(), now);

  // 밀려남
  if (p.kx || p.ky) {
    p.x += p.kx * dt; p.y += p.ky * dt;
    const k = Math.pow(0.01, dt); p.kx *= k; p.ky *= k;
    if (Math.hypot(p.kx, p.ky) < 5) { p.kx = 0; p.ky = 0; }
  }

  // 움직임: 돌진 > 회피 > 걷기(영창 중엔 40% 속도)
  if (p.dash) {
    const d = p.dash;
    d.t -= dt;
    p.x += d.vx * dt; p.y += d.vy * dt;
    for (const e of G.enemies) {
      if (!e.dead && !d.hit.has(e) && Math.hypot(e.x - p.x, e.y - p.y) < e.r + 34) { d.hit.add(e); damageEnemy(G, e, d.src.dmg, d.src); }
    }
    G.particles.push({ x: p.x, y: p.y - rand(10, 50), vx: -d.vx * 0.2, vy: -d.vy * 0.2, life: 0.3, max: 0.3, color: d.color, size: 4, noGrav: true });
    if (d.t <= 0) p.dash = null;
  } else if (p.dodgeT > 0) {
    p.dodgeT -= dt;
    p.x += p.dodgeVX * dt; p.y += p.dodgeVY * dt;
  } else if (p.hitstun <= 0) {
    const sp = PLAYER_BASE.speed * (p.casting ? 0.4 : 1);
    p.x += mv.x * sp * dt; p.y += mv.y * sp * dt;
  }
  p.walking = !!(mv.x || mv.y) && !p.dash && p.dodgeT <= 0;
  if (mv.x || mv.y) { p.mvx = mv.x; p.mvy = mv.y; }   // 걷는 방향 (그림 방향 고르기에 씀)
  if (p.walking) p.walkT = (p.walkT || 0) + dt;
  if (p.casting) { p.casting.t -= dt; if (p.casting.t <= 0) finishCast(G); }
  clampToRoom(p);

  // 버튼
  if (dashPressed()) dodge(G);   // 대쉬: Shift
  if (wasPressed('Space')) {
    if (p.casting || p.hitstun > 0 || p.dodgeT > 0 || p.dash) p.queuedCast = 0.2;   // 선입력
    else tryCast(G);
  } else if (p.queuedCast > 0 && !p.casting && p.hitstun <= 0 && p.dodgeT <= 0 && !p.dash) {
    p.queuedCast = 0;
    tryCast(G);
  }
  if (wasPressed('KeyC')) useActive(G);
  if (wasPressed('KeyV') && p.actives.length) p.activeIndex = (p.activeIndex + 1) % p.actives.length;
  if (wasPressed('Tab')) cycleSupportTarget(G);
  if (wasPressed('BracketLeft')) changeSupportRatio(G, -1);
  if (wasPressed('BracketRight')) changeSupportRatio(G, 1);

  updateSupport(G, dt);
  updatePrecast(G, dt);
}

/* ---------- 마법진 전개 (화살표를 넣는 동안 발밑 마법진이 조금씩 펼쳐짐) ----------
 * 최근에 이어서 넣은 화살표(간격 0.6초 이내)가 어떤 마법 커맨드의 앞부분과 맞으면
 * 맞은 칸 수만큼 마법진이 커지고, 그 마법의 속성 색을 띤다.
 */
function updatePrecast(G, dt) {
  const p = G.player, now = G.now;
  const ents = p.buffer.list.filter(e => e.d !== 5);
  const dirs = [];
  const last = ents[ents.length - 1];
  if (last && (now - last.t < 700 || p.buffer.lastDir !== 5)) {
    dirs.unshift(last.d);
    let t = last.t;
    for (let i = ents.length - 2; i >= 0; i--) {
      if (t - ents[i].t > 600) break;
      dirs.unshift(ents[i].d);
      t = ents[i].t;
    }
  }
  let best = null, level = 0;
  for (const id of p.spells) {
    const cmd = SPELL_MAP[id].cmd;
    for (let k = Math.min(dirs.length, cmd.length); k >= 1; k--) {
      if (dirs.slice(-k).join() === cmd.slice(0, k).join()) {
        if (k > level || (k === level && best && k === cmd.length && best.cmd.length !== k)) { best = SPELL_MAP[id]; level = k; }
        break;
      }
    }
  }
  p.precastEl = best ? best.element : null;

  let targetR = 0, el = best ? best.element : 'none', runes = level;
  if (p.casting) {
    const c = p.casting;
    const progress = 1 - c.t / c.total;
    targetR = Math.max(p.circleR || 0, (40 + c.stage * 22) * (0.45 + 0.55 * progress));
    el = c.combo ? c.combo.element : c.spell.element;
    runes = c.combo ? 8 : 6;
  } else if (level > 0) {
    targetR = Math.min(46, 12 + 9 * level);
  }
  p.circleR = (p.circleR || 0) + (targetR - (p.circleR || 0)) * Math.min(1, dt * (targetR > (p.circleR || 0) ? 7 : 5));
  if (targetR > 0) { p.circleEl = el; p.circleRunes = runes; p.circleCombo = !!(p.casting && p.casting.combo); }
}

// ---------- 대쉬 (회피) ----------
function dodge(G) {
  const p = G.player;
  if (p.dodgeCd > 0 || p.dash) return;
  if (p.casting) {
    // 스스로 취소하면 마법진 파괴 페널티 없이 마나 절반만 돌려받음
    p.mana += p.casting.mana * 0.5;
    p.casting = null;
    FX.text(G, p.x, p.y - 80, '영창 취소', '#cccccc', 15);
  }
  const mv = readMove();
  const dx = mv.x || mv.y ? mv.x : -p.aim.x, dy = mv.x || mv.y ? mv.y : -p.aim.y;
  p.dodgeVX = dx * PLAYER_BASE.dodgeSpeed; p.dodgeVY = dy * PLAYER_BASE.dodgeSpeed;
  p.dodgeT = PLAYER_BASE.dodgeTime;
  p.dodgeCd = PLAYER_BASE.dodgeCd * G.mods.dodgeCdMul;
  p.invuln = Math.max(p.invuln, PLAYER_BASE.dodgeTime + 0.04);
  p.hitstun = 0;
}

// ---------- 어떤 마법을 입력했는지 찾기 ----------
function spellWindow(G, sp) {
  const lv = masteryLevel(G, sp.id);
  return windowFor(sp) * (1 + MASTERY.window * lv) * G.mods.windowMul * (G.player.hourglass > 0 ? 1.6 : 1);
}
function resolveSpell(G, now) {
  const p = G.player;
  // 긴 커맨드부터 검사 (↓→ 가 ↓ 보다 먼저 판정되도록)
  const owned = p.spells.map(id => SPELL_MAP[id]).sort((a, b) => b.cmd.length - a.cmd.length);
  for (const sp of owned) {
    const lv = masteryLevel(G, sp.id);
    const win = spellWindow(G, sp);
    const noise = PLAYER_BASE.baseNoise + (lv >= 2 ? 1 : 0);
    let m = matchCommand(p.buffer.list, sp.cmd, now, p.buffer.lastDir, win, noise);
    let supportUsed = 0;
    // 지원병이 앞부분을 채워 줬다면 남은 부분만 입력해도 됨
    if (!m.ok && p.support.target === sp.id && p.support.progress > 0) {
      const rest = sp.cmd.slice(p.support.progress);
      const m2 = matchCommand(p.buffer.list, rest, now, p.buffer.lastDir, win, noise);
      if (m2.ok) { m = m2; supportUsed = p.support.progress; }
    }
    if (m.ok) {
      if ((p.cooldowns[sp.id] || 0) > 0) return { blocked: `${sp.name} 재사용 대기 ${p.cooldowns[sp.id].toFixed(1)}초` };
      return { spell: sp, noise: m.noise, supportUsed, lv };
    }
  }
  return null;
}

// 지금 배운 단계에서 쓸 수 있는 복합 마법인지

function comboAvailable(G, cb) {
  // 이중·삼중 영창의 개별 쿨타임 확인
  const comboCdKey = `combo${cb.seq.length}`;

  if ((G.player.cooldowns[comboCdKey] || 0) > 0) {
    return false;
  }

  if (G.mode === 'practice') return true;
  if (cb.seq.length > G.mods.chainLevel) return false;
  if (cb.adv && !G.mods.advCombos) return false;

  return true;
}
// 지금까지 쌓인 속성 + 이번 속성으로 만들어지는 복합 마법 (3단 먼저)
function findCombo(G, elements) {
  for (const len of [3, 2]) {
    if (elements.length < len) continue;
    const tail = elements.slice(-len).join(',');
    const c = COMBOS.find(cb => cb.seq.length === len && cb.seq.join(',') === tail && comboAvailable(G, cb));
    if (c) return c;
  }
  return null;
}
function chainLevel(G) { return G.mode === 'practice' ? 3 : G.mods.chainLevel; }

// ---------- Space 를 눌렀을 때 ----------
function tryCast(G) {
  const p = G.player;
  const now = G.now;
  if (G.mode === 'practice') Practice.onAttempt(G, now);

  const r = resolveSpell(G, now);
  if (r && r.blocked) { FX.text(G, p.x, p.y - 80, r.blocked, '#aaaaaa', 15); Sound.fail(); return; }
  if (r) { beginCast(G, r); return; }

  // 커맨드를 시도했는데 틀렸다: 최근에 위/아래가 섞인 방향을 2개 이상 넣었으면 시도로 본다
  const recent = p.buffer.recent(now, 700);
  const triedMotion = recent.length >= 2 && recent.some(e => e.d <= 3 || e.d >= 7);
  if (triedMotion) {
    FX.text(G, p.x, p.y - 80, '커맨드 실패', '#ff7070', 18);
    Sound.fail();
    if (p.chain.length) { p.chain = []; p.chainTimer = 0; FX.text(G, p.x, p.y - 102, '연속 영창 끊김', '#ff9a9a', 14); }
    p.buffer.clear();
    G.stats.fails++;
    return;
  }

  // 아무 커맨드 없이 Space: 기본 마력탄
  if ((p.cooldowns.basic || 0) <= 0) {
    castEffect(G, BASIC_BOLT, 1, {});
    p.cooldowns.basic = BASIC_BOLT.cooldown;
    Sound.basic();
  }
}

// ---------- 영창 시작 ----------
function beginCast(G, r) {
  const p = G.player, M = G.mods, sp = r.spell, rar = RARITIES[sp.rarity], lv = r.lv;

const chainEls = p.chainTimer > 0 && chainLevel(G) >= 2
  ? p.chain.map(c => c.element)
  : [];

const elements = [...chainEls, sp.element];

// 쿨타임이 끝난 복합 마법만 선택
let combo = null;
let blockedCombo = null;

for (const len of [3, 2]) {
  if (elements.length < len) continue;

  const tail = elements.slice(-len).join(',');

  const candidate = COMBOS.find(cb =>
    cb.seq.length === len &&
    cb.seq.join(',') === tail &&
    comboAvailable(G, cb)
  );

  if (!candidate) continue;

  const remaining = p.comboCooldowns[len] || 0;

  if (remaining > 0) {
    if (!blockedCombo) {
      blockedCombo = {
        combo: candidate,
        remaining
      };
    }
    continue;
  }

  combo = candidate;
  break;
}

// 복합 마법 쿨타임 중이면 남은 시간 표시
if (!combo && blockedCombo) {
  FX.text(
    G,
    p.x,
    p.y - 110,
    `${blockedCombo.combo.seq.length}중 영창 대기 ${blockedCombo.remaining.toFixed(1)}초`,
    '#ffcf70',
    18,
    1.2
  );
}

const stage = combo ? combo.seq.length : 1;

  const perfect = r.noise === 0 && r.supportUsed === 0 && sp.cmd.length >= 3;   // 실수 없이 긴 커맨드 → 완벽 보너스
  const supportMul = r.supportUsed > 0 ? SUPPORT.power[p.support.ratioIndex] : 1;
  let power = rar.power * (1 + MASTERY.power * lv) * supportMul * (perfect ? 1.1 : 1);
  if (p.amplify) { power *= 1.6; p.amplify = false; }

  let mana = rar.mana * (1 - MASTERY.mana * lv) * M.manaCostMul;
  if (r.supportUsed > 0) mana *= (1 - SUPPORT.manaDiscountStep * p.support.manaLv);
  if (combo) mana += 8 * (stage - 1);          // 다중 영창은 마나가 더 든다
  if (G.mode === 'practice') mana = 0;
  if (p.mana < mana) { FX.text(G, p.x, p.y - 80, '마나 부족', '#7fb2ff', 16); Sound.fail(); return; }
  p.mana -= mana;

  const castTime = rar.castTime * (1 - MASTERY.cast * lv) * M.castTimeMul * (p.curse > 0 ? 1.5 : 1) * (combo ? 1.4 : 1);
  const breakChance = Math.min(0.95, (rar.breakChance + (combo ? 0.15 * (stage - 1) : 0)) * M.breakChanceMul);

  p.casting = { spell: sp, combo, stage, power, mana, t: castTime, total: castTime, breakChance, perfect, supportUsed: r.supportUsed };
  p.buffer.clear();
  if (p.support.target === sp.id) { p.support.progress = 0; p.support.timer = supportInterval(p); }

  const label = sp.name + (perfect ? ' · 완벽!' : '') + (r.supportUsed ? ' (지원)' : '');
  FX.text(G, p.x, p.y - 86, label, RARITIES[sp.rarity].color, 18);
  if (perfect) { Sound.perfect(); G.stats.perfect++; } else Sound.success();
}

// ---------- 영창 완료 → 마법 발사 ----------
function finishCast(G) {
  const p = G.player, c = p.casting, M = G.mods;
  p.casting = null;
  const sp = c.spell;
  const statusMul = masteryLevel(G, sp.id) >= 4 ? 1.5 : 1;
  p.lastSpell = sp.id;

  if (c.combo) {
    // 복합 마법 위력 = 재료 마법들 위력의 평균 × 복합 마법 강화 (지원병이 도왔으면 ×0.9)
    const parts = [...p.chain.slice(-(c.stage - 1)), { power: c.power, element: sp.element, status: sp.status, supported: c.supportUsed > 0 }];
    const avg = parts.reduce((a, b) => a + b.power, 0) / parts.length;
    const supported = parts.some(x => x.supported);
    const power = avg * M.comboDmgMul * (supported ? SUPPORT.comboPenalty : 1);
    // 속성 연계: 재료 마법의 상태이상도 절반씩 함께 건다
    let status = c.combo.status ? Object.assign({}, c.combo.status) : {};
    if (M.linkEffects || G.mode === 'practice') {
      for (const part of parts) for (const k in (part.status || {})) status[k] = (status[k] || 0) + part.status[k] * 0.5;
    }
    castEffect(G, c.combo, power, { isCombo: true, statusMul, status });
    FX.text(G, p.x, p.y - 130, `★ ${c.combo.name} ★`, '#ffd84a', 30, 1.4);
    notice(G, `복합 영창: ${c.combo.name} (${c.combo.seq.map(e => ELEMENTS[e].icon).join('→')})`, '#ffd84a', '★');
    G.ultFlash = 1.4;
    Sound.combo();
    G.shake = Math.max(G.shake, 8);

G.stats.combos++;

// 복합 마법 단계에 따라 쿨타임 적용
if (c.stage === 2) {
  p.comboCooldowns[2] = 10;
}

if (c.stage === 3) {
  p.comboCooldowns[3] = 12;
}

p.chain = [];
p.chainTimer = 0;

  } else {
    castEffect(G, sp, c.power, { statusMul });
    if (chainLevel(G) >= 2) {
      p.chain.push({ element: sp.element, power: c.power, status: sp.status, supported: c.supportUsed > 0 });
      while (p.chain.length > chainLevel(G) - 1) p.chain.shift();   // 3중이면 최근 2개, 2중이면 1개만 기억
      p.chainTimer = (PLAYER_BASE.chainWindow + M.chainWindowAdd) * (p.hourglass > 0 ? 1.5 : 1);
    }
  }
  p.cooldowns[sp.id] = RARITIES[sp.rarity].cooldown;
  G.stats.casts++;
  addMastery(G, sp.id);
}

// ---------- 마법진 파괴 ----------
// 페널티 조합: ① 낸 마나는 사라짐 ② 받는 피해 +30% ③ 그 마법 재사용 대기 증가
function breakCircle(G, why = '피격') {
  const p = G.player, c = p.casting;
  if (!c) return;
  p.casting = null;
  const pen = RARITIES[c.spell.rarity].penaltyTime * (c.combo ? 1.5 : 1);
  p.vulnerable = Math.max(p.vulnerable, pen);
  p.cooldowns[c.spell.id] = (p.cooldowns[c.spell.id] || 0) + pen;
  p.chain = [];
  p.chainTimer = 0;
  FX.text(G, p.x, p.y - 110, '마법진 파괴!', '#ff4a4a', 24, 1.2);
  notice(G, `마법진 파괴! [${why} 시]`, '#ff6a6a', '😡');
  FX.burst(G, p.x, p.y, ELEMENTS[c.spell.element].color, 30, 350);
  Sound.shatter();
  G.stats.breaks++;
}

// ---------- 플레이어가 맞았을 때 ----------
function hurtPlayer(G, dmg, fromX, fromY) {
  const p = G.player;
  if (p.invuln > 0 || p.dash) return false;
  if (G.mode === 'practice') return false;   // 연습장에서는 다치지 않음
  if (p.vulnerable > 0) dmg *= PLAYER_BASE.vulnerableMul;
  if (p.casting) dmg *= 1 - G.mods.castDmgReduce;
  dmg = Math.round(dmg);
  p.hp -= dmg;
  p.invuln = PLAYER_BASE.hitInvuln;
  FX.text(G, p.x, p.y - 60, `-${dmg}`, '#ff5050', 22);
  Sound.hurt();
  G.shake = Math.max(G.shake, 8);
  G.combo.count = 0; G.combo.t = 0;
  G.stats.damageTaken += dmg;

  if (p.casting) {
    if (p.charm > 0) FX.text(G, p.x, p.y - 100, '부적이 마법진을 지켰다', '#ffe9a8', 15);
    else if (Math.random() < p.casting.breakChance) { breakCircle(G); p.hitstun = 0.35 * G.mods.hitstunMul; }
    else FX.text(G, p.x, p.y - 100, '마법진 버팀!', '#9dd8ff', 15);
  } else {
    p.hitstun = 0.2;
  }
  if (fromX !== undefined) {
    const dx = p.x - fromX, dy = p.y - (fromY ?? p.y), l = Math.hypot(dx, dy) || 1;
    p.kx = dx / l * 260; p.ky = dy / l * 260;
  }
  if (p.hp <= 0) { p.hp = 0; onPlayerDead(G); }
  return true;
}

// ---------- 액티브 아이템 ----------
function useActive(G) {
  const p = G.player;
  if (!p.actives.length) { FX.text(G, p.x, p.y - 80, '아이템 없음', '#aaaaaa', 15); return; }
  const id = p.actives[p.activeIndex];
  const near = (r) => G.enemies.filter(e => !e.dead && Math.hypot(e.x - p.x, e.y - p.y) < r + e.r);
  switch (id) {
    case 'potion': p.mana = Math.min(p.maxMana, p.mana + 50); break;
    case 'charm': p.charm = 10; break;
    case 'repair':
      p.vulnerable = 0; p.curse = 0;
      for (const k in p.cooldowns) p.cooldowns[k] = 0;
      break;
    case 'blink':
      p.x -= p.aim.x * 240; p.y -= p.aim.y * 240; clampToRoom(p);
      p.invuln = Math.max(p.invuln, 1.2);
      FX.burst(G, p.x, p.y - 20, '#bfe6ff', 20);
      break;
    case 'hourglass': p.hourglass = 15; break;
    case 'amplifier': p.amplify = true; break;
    case 'boltstorm':
      for (const e of near(320)) {
        FX.lightning(G, p.x, p.y - 30, e.x, e.y - e.r, '#ffe04a');
        damageEnemy(G, e, 20, { element: 'electric', status: { pos: 3 }, power: 1 });
      }
      break;
    case 'firenova':
      FX.ring(G, p.x, p.y, 220, '#ff6a3d');
      playAnim(G, 'fireBomb', p.x, p.y - 20, { scale: 440 / 58, startFrame: 7 });
      for (const e of near(220)) damageEnemy(G, e, 25, { element: 'fire', status: { burn: 4 }, power: 1 });
      break;
    case 'deluge':
      for (const e of G.enemies) if (!e.dead) applyStatus(G, e, { wet: 3 });
      FX.burst(G, p.x, p.y - 20, '#3da5ff', 40, 400);
      break;
  }
  FX.text(G, p.x, p.y - 90, `${ACTIVES[id].icon} ${ACTIVES[id].name}`, '#ffe9a8', 17);
  Sound.tool();
  p.actives.splice(p.activeIndex, 1);
  if (p.activeIndex >= p.actives.length) p.activeIndex = 0;
}
