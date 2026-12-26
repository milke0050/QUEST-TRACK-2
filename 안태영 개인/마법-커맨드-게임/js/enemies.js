/* =========================================================
 * enemies.js — 적과 보스(밴시)의 행동 (위에서 내려다본 방)
 *  - spawnEnemy / updateEnemies : 일반 적 6종 + 정예
 *  - spawnBoss / updateBoss     : 밴시
 *  - updateHostile              : 적이 쏜 공격 (구슬 · 충격파 고리 · 조준 표식)
 * 모든 적은 공격 전에 "예고"(빛남·글자·바닥 표시)를 보여 준다. 피할 시간을 주기 위해서.
 * ========================================================= */

function spawnEnemy(G, type, x, y, elite = false) {
  const d = ENEMIES[type];
  const e = {
    type, def: d, elite,
    x, y, r: d.r * (elite ? ELITE.rMul : 1),
    hp: d.hp * (elite ? ELITE.hpMul : 1), maxHp: d.hp * (elite ? ELITE.hpMul : 1),
    dmg: d.dmg * (elite ? ELITE.dmgMul : 1),
    atkMul: elite ? ELITE.atkSpeedMul : 1,
    status: newStatus(),
    state: 'move', t: rand(1.2, 2.4), orbit: Math.random() * Math.PI * 2,
    flash: 0, kx: 0, ky: 0, vx: 0, vy: 0, spawnT: 0.5,
  };
  G.enemies.push(e);
  return e;
}

function updateEnemies(G, dt) {
  for (const e of G.enemies) {
    if (e.dead) continue;
    if (e.isBoss) updateBoss(G, e, dt);
    else updateEnemy(G, e, dt);
  }
  separateEnemies(G);
}

// 적끼리 겹치지 않게 살짝 밀어냄
function separateEnemies(G) {
  const list = G.enemies.filter(e => !e.dead && !e.isBoss && !e.def.fly);
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01, min = a.r + b.r;
    if (d < min) { const push = (min - d) / 2; a.x -= dx / d * push; a.y -= dy / d * push; b.x += dx / d * push; b.y += dy / d * push; }
  }
}

// 적 탄 쏘기 (젖은 적은 탄이 느려진다)
function shootOrb(G, e, ang, speed, opt = {}) {
  const sp = speed * wetBulletMul(e);
  G.hostile.push(Object.assign({ kind: 'orb', x: e.x, y: e.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, r: 10, dmg: e.dmg, life: 5, color: '#ffb347' }, opt));
}

function updateEnemy(G, e, dt) {
  tickStatus(G, e, dt);
  if (e.dead) return;
  const st = e.status;
  const p = G.player;
  e.spawnT = Math.max(0, e.spawnT - dt);

  // 밀려남
  if (e.kx || e.ky) {
    e.x += e.kx * dt; e.y += e.ky * dt;
    const k = Math.pow(0.02, dt); e.kx *= k; e.ky *= k;
    if (Math.hypot(e.kx, e.ky) < 5) { e.kx = 0; e.ky = 0; }
  }
  clampToRoom(e);

  if (e.type === 'dummy') { e.hp = e.maxHp; return; }   // 연습용: 죽지 않음
  if (st.shock > 0 || st.freeze > 0 || e.spawnT > 0) return;   // 감전·빙결·등장 중: 아무것도 못 함

  const sp = e.def.speed * (st.slow > 0 ? 0.5 : 1) * wetSlowMul(e);
  const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
  const toward = (s) => { e.x += dx / d * s * dt; e.y += dy / d * s * dt; };
  e.t -= dt * e.atkMul;

  switch (e.type) {
    case 'slime':
      toward(sp);
      break;

    case 'bat': {
      // 플레이어 둘레를 돌다가(move) → 예고(tele) → 내리꽂기(dive) → 다시 떠오르기(rise)
      if (e.state === 'move') {
        e.orbit += dt * 1.6;
        const tx = p.x + Math.cos(e.orbit) * 170, ty = p.y + Math.sin(e.orbit) * 120;
        const l = Math.hypot(tx - e.x, ty - e.y) || 1;
        e.x += (tx - e.x) / l * Math.min(l, sp * dt); e.y += (ty - e.y) / l * Math.min(l, sp * dt);
        if (e.t <= 0 && d < 420) { e.state = 'tele'; e.t = 0.45; }
      } else if (e.state === 'tele') {
        if (e.t <= 0) {
          const s = 430 * (st.slow > 0 ? 0.5 : 1) * wetSlowMul(e);
          e.vx = dx / d * s; e.vy = dy / d * s;
          e.state = 'dive'; e.t = 0.7;
        }
      } else if (e.state === 'dive') {
        e.x += e.vx * dt; e.y += e.vy * dt;
        if (e.t <= 0) { e.state = 'rise'; e.t = 0.6; }
      } else if (e.state === 'rise') {
        if (e.t <= 0) { e.state = 'move'; e.t = rand(2.0, 3.0); }
      }
      break;
    }

    case 'imp':
      // 가까이 다가와 불덩이 3발
      if (e.state === 'move') {
        if (d > 240) toward(sp); else if (d < 160) toward(-sp * 0.7);
        e.x += Math.cos(G.time * 3 + e.orbit) * 40 * dt;
        if (e.t <= 0 && d < 480) { e.state = 'tele'; e.t = 0.5; }
      } else if (e.state === 'tele' && e.t <= 0) {
        const a = Math.atan2(dy, dx);
        for (let i = -1; i <= 1; i++) shootOrb(G, e, a + i * 0.28, 290, { r: 8, color: '#ff7a3d' });
        e.state = 'move'; e.t = rand(2.2, 3.0);
      }
      break;

    case 'goblin':
      // 거리를 두고 마법탄을 쏜다
      if (e.state === 'move') {
        if (d < 260) toward(-sp); else if (d > 420) toward(sp);
        if (e.t <= 0) { e.state = 'tele'; e.t = 0.7; }
      } else if (e.state === 'tele' && e.t <= 0) {
        shootOrb(G, e, Math.atan2(dy, dx), 330);
        e.state = 'move'; e.t = rand(2.3, 3.0);
      }
      break;

    case 'cultist':
      // 천천히 걷다가 사방으로 구슬 8발
      if (e.state === 'move') {
        e.orbit += dt * 0.6;
        e.x += Math.cos(e.orbit) * sp * dt; e.y += Math.sin(e.orbit * 1.3) * sp * dt;
        if (e.t <= 0) { e.state = 'tele'; e.t = 0.9; }
      } else if (e.state === 'tele' && e.t <= 0) {
        const off = Math.random() * Math.PI;
        for (let i = 0; i < 8; i++) shootOrb(G, e, off + i * Math.PI / 4, 190, { color: '#b38aff' });
        e.state = 'move'; e.t = rand(3.0, 3.8);
      }
      break;

    case 'golem':
      // 느리게 다가오다가 땅을 내리쳐 퍼지는 충격파
      if (e.state === 'move') {
        toward(sp);
        if (e.t <= 0 && d < 420) { e.state = 'tele'; e.t = 0.85; }
      } else if (e.state === 'tele' && e.t <= 0) {
        G.hostile.push({ kind: 'ring', x: e.x, y: e.y, r: e.r, vr: 300 * wetBulletMul(e), max: 300, w: 16, dmg: 14, color: '#c9a36b' });
        G.shake = Math.max(G.shake, 5);
        e.state = 'move'; e.t = rand(3.2, 4.0);
      }
      break;
  }

  // 몸통 박치기 (박쥐는 내리꽂을 때만)
  const touchable = e.type !== 'bat' || e.state === 'dive';
  if (touchable && e.dmg > 0 && Math.hypot(p.x - e.x, p.y - e.y) < e.r + p.r) hurtPlayer(G, e.dmg, e.x, e.y);
}

/* =========================================================
 * 밴시 (보스)
 *  1) 보호막(shield)이 있으면 본체 피해 15%만 들어간다.
 *     보호막에는 속성이 있다 → 상극 속성 ×2.2, 같은 속성 ×0.4, 복합 마법 ×2.
 *  2) 보호막이 깨지면 바닥으로 내려와 휘청이고, 8초 동안 마법진이 노출된다(피해 ×1.5).
 *  3) 노출이 끝나면 "마법진 복구" 영창(2.5초). 120 피해를 주면 복구 실패 → 다시 노출.
 *     복구에 성공하면 다른 속성의 보호막이 생긴다.
 *  4) 체력 50% 이하: 분노 — 탄이 늘고, 저주·광역 탄막 강화.
 * 패턴: 통곡(영창 방해) · 영혼탄 · 광역 탄막 · 비명파(퍼지는 고리) · 영창 조준 · 망령 소환 · 저주의 속삭임 · 보호막 강화
 * ========================================================= */

// 시트 프레임 번호 (4×4: 0~3 둥둥, 4 통곡, 5 소환, 6 속삭임, 7 보호막, 8 가리키기, 9·10 마법진, 11 불꽃 탄, 12 아픔, 13 휘청, 14 사라짐)
const BANSHEE_FRAMES = { idle: [0, 1, 2, 3], wail: [4], summon: [5], whisper: [6], fortify: [7], sonic: [8], mark: [8],
  orbs: [9, 10, 11], barrage: [9, 10, 11], restore: [9, 10], hurt: [12], stagger: [13], death: [14, 15] };

function spawnBoss(G) {
  const d = BANSHEE;
  const e = {
    isBoss: true, type: 'banshee', def: { name: d.name, color: '#bfe6ff', fly: true },
    x: ROOM_CX, y: ROOM.y0 + 170, r: d.r,
    hp: d.hp, maxHp: d.hp, shield: d.shield, shieldMax: d.shield, shieldEl: null,
    status: newStatus(),
    state: 'intro', t: 2.2, exposed: 0, restoreDmg: 0, fortify: 0,
    phase: 1, lastAttack: null, tx: ROOM_CX, ty: ROOM.y0 + 170, flash: 0, kx: 0, ky: 0, hurtT: 0, anim: 'idle',
  };
  setBossShieldElement(G, e);
  G.enemies.push(e);
  G.boss = e;
  return e;
}

function setBossShieldElement(G, e) {
  const options = ELEMENT_KEYS.filter(k => k !== e.shieldEl);
  e.shieldEl = options[Math.floor(Math.random() * options.length)];
  const c = SHIELD_COUNTER[e.shieldEl];
  notice(G, `밴시 보호막: [속성: ${ELEMENTS[e.shieldEl].name}] → ${ELEMENTS[c].icon} ${ELEMENTS[c].name} ×${BANSHEE.counterMul}`, ELEMENTS[e.shieldEl].color, '🛡');
}

// 보스가 받는 피해 조정 (damageEnemy 에서 부름)
function bossModifyDamage(G, e, dmg, src) {
  if (e.shield > 0) {
    let sd = dmg;
    if (src.isCombo) sd *= BANSHEE.comboShieldMul;
    if (src.element === SHIELD_COUNTER[e.shieldEl]) sd *= BANSHEE.counterMul;
    else if (src.element === e.shieldEl) sd *= BANSHEE.sameMul;
    if (src.element === 'none') sd *= BANSHEE.basicShieldMul;
    if (e.fortify > 0) sd *= BANSHEE.fortifyMul;
    e.shield -= sd;
    if (e.shield <= 0) breakBossShield(G, e);
    return dmg * BANSHEE.shieldReduce;
  }
  if (dmg > 40) e.hurtT = 0.2;
  if (e.state === 'restore') e.restoreDmg += dmg;
  if (e.exposed > 0) return dmg * BANSHEE.exposedMul;
  return dmg;
}

function breakBossShield(G, e) {
  e.shield = 0;
  e.fortify = 0;
  e.state = 'stagger';
  e.t = BANSHEE.staggerTime;
  e.exposed = BANSHEE.exposeTime;
  FX.text(G, e.x, e.y - 170, '보호막 파괴! 마법진 노출!', '#7ff7ff', 26, 1.6);
  FX.burst(G, e.x, e.y - 90, '#7ff7ff', 40, 420);
  notice(G, '밴시 보호막 파괴! 8초 동안 피해 ×1.5', '#7ff7ff', '💥');
  Sound.shatter();
  G.shake = 10;
}

function bossPickAttack(G, e) {
  const p = G.player;
  const list = ['wail', 'orbs', 'orbs', 'sonic', 'barrage', 'mark'];
  if (p.casting || (p.circleR || 0) > 8) list.push('mark', 'mark');   // 영창하는 자리를 노린다
  if (G.enemies.filter(x => !x.dead && !x.isBoss).length < 3) list.push('summon');
  if (e.shield > 0 && e.fortify <= 0) list.push('fortify');
  if (e.phase === 2) list.push('whisper', 'wail', 'barrage');
  const choices = list.filter(a => a !== e.lastAttack);
  return choices[Math.floor(Math.random() * choices.length)];
}

const BOSS_TELE = { wail: 1.1, orbs: 0.6, barrage: 0.9, sonic: 0.7, summon: 0.8, whisper: 0.7, mark: 0.5, fortify: 0.8 };
const BOSS_TELE_TEXT = { wail: '밴시가 숨을 들이쉰다… (Shift 대쉬로 회피!)', orbs: '영혼탄', barrage: '광역 탄막!', sonic: '비명파 — 퍼지는 고리를 대쉬로 넘어라',
  summon: '망령 소환', whisper: '저주의 속삭임', mark: '영창하는 자리를 노린다!', fortify: '보호막 강화' };

function updateBoss(G, e, dt) {
  tickStatus(G, e, dt);
  if (e.dead) return;
  const p = G.player;
  e.t -= dt;
  e.hurtT = Math.max(0, e.hurtT - dt);
  e.fortify = Math.max(0, e.fortify - dt);

  // 분노 (2페이즈)
  if (e.phase === 1 && e.hp < e.maxHp * 0.5) {
    e.phase = 2;
    FX.text(G, W / 2, 200, '밴시가 분노한다!', '#ff5a7a', 34, 2);
    notice(G, '밴시 분노: 탄막 증가, 저주 패턴', '#ff5a7a', '😡');
    Sound.wail();
  }

  // 노출 시간이 끝나면 마법진 복구
  if (e.exposed > 0) e.exposed -= dt;
  if (e.shield <= 0 && e.exposed <= 0 && e.state !== 'restore' && e.state !== 'stagger') {
    e.state = 'restore'; e.t = BANSHEE.restoreTime; e.restoreDmg = 0;
    FX.text(G, e.x, e.y - 160, '마법진 복구 중! 막아라!', '#ff9ad5', 22, 1.5);
  }

  // 떠다니기
  e.x += clamp(e.tx - e.x, -160 * dt, 160 * dt);
  e.y += clamp(e.ty - e.y, -160 * dt, 160 * dt);
  const stunned = e.status.shock > 0 || e.status.freeze > 0;

  switch (e.state) {
    case 'intro':
      e.anim = 'idle';
      if (e.t <= 0) { e.state = 'idle'; e.t = 1.0; }
      break;
    case 'stagger':
      e.anim = 'stagger';
      if (e.t <= 0) { e.state = 'idle'; e.t = 1.2; }
      break;
    case 'restore':
      e.anim = 'restore';
      if (e.restoreDmg >= BANSHEE.restoreInterrupt) {
        e.state = 'stagger'; e.t = 1.5; e.exposed = 4;
        FX.text(G, e.x, e.y - 160, '복구 실패! 다시 노출!', '#7ff7ff', 24, 1.5);
        notice(G, '마법진 복구 저지! 4초 더 노출', '#7ff7ff', '✨');
        Sound.shatter();
      } else if (e.t <= 0) {
        e.shieldMax = Math.round(BANSHEE.shield * (e.phase === 2 ? 1.25 : 1));
        e.shield = e.shieldMax;
        e.exposed = 0;
        e.state = 'idle'; e.t = 1.5;
        setBossShieldElement(G, e);
        FX.text(G, e.x, e.y - 160, '보호막 재생성', '#7ff7ff', 22, 1.3);
      }
      break;
    case 'idle':
      e.anim = e.hurtT > 0 ? 'hurt' : (e.fortify > 0 ? 'fortify' : 'idle');
      if (stunned) break;
      if (e.t <= 0) {
        const atk = bossPickAttack(G, e);
        e.lastAttack = atk;
        e.state = 'tele_' + atk;
        e.t = BOSS_TELE[atk] * (e.phase === 2 ? 0.85 : 1);
        e.teleMax = e.t;
        e.anim = atk;
        if (atk === 'mark') e.markAt = { x: p.x, y: p.y };   // 예고를 시작한 순간의 자리
        FX.text(G, e.x, e.y - 175, BOSS_TELE_TEXT[atk], atk === 'wail' ? '#ff6b6b' : '#e8e0ff', atk === 'wail' ? 22 : 16, BOSS_TELE[atk] + 0.3);
      }
      break;
    default:
      if (e.state.startsWith('tele_') && e.t <= 0) {
        bossDoAttack(G, e, e.state.slice(5));
        e.state = 'idle';
        e.t = (e.phase === 2 ? rand(1.2, 1.8) : rand(1.7, 2.4)) * (e.exposed > 0 ? 1.4 : 1);
        // 가끔 다른 자리로 떠간다 (위쪽 절반)
        if (Math.random() < 0.5) { e.tx = rand(ROOM.x0 + 160, ROOM.x1 - 160); e.ty = rand(ROOM.y0 + 120, ROOM_CY - 20); }
      }
  }
}

function bossDoAttack(G, e, atk) {
  const p = G.player;
  const aim = Math.atan2(p.y - e.y, p.x - e.x);
  const fan = (n, spread, speed, opt) => { for (let i = 0; i < n; i++) shootOrb(G, e, aim + (i - (n - 1) / 2) * spread, speed, opt); };
  switch (atk) {
    case 'wail': {
      // 통곡: 영창 방해. 회피(무적) 중이면 피할 수 있다.
      Sound.wail();
      Sound.bansheeSkill();   // 통곡 비명 (banshee-skill.mp3)
      G.wailFlash = 0.5;
      FX.ring(G, e.x, e.y, 400, '#ff6b6b');
      if (p.invuln > 0 || p.dash) { FX.text(G, p.x, p.y - 90, '통곡 회피!', '#9dffb0', 20); break; }
      p.buffer.clear();
      if (p.chain.length) { p.chain = []; p.chainTimer = 0; }
      if (p.casting) {
        if (p.charm > 0) FX.text(G, p.x, p.y - 100, '부적이 영창을 지켰다!', '#ffe9a8', 18);
        else breakCircle(G, '통곡');
      }
      FX.text(G, p.x, p.y - 80, '영창 방해!', '#ff6b6b', 20);
      hurtPlayer(G, 6, e.x, e.y);
      break;
    }
    case 'orbs':
      fan(e.phase === 2 ? 5 : 3, 0.22, 270, { r: 12, dmg: 10, color: '#c7b8ff' });
      break;
    case 'barrage': {
      const n = e.phase === 2 ? 22 : 14;
      const off = Math.random();
      for (let i = 0; i < n; i++) shootOrb(G, e, off + i * Math.PI * 2 / n, 200, { r: 10, dmg: 9, color: '#9fdcff' });
      break;
    }
    case 'sonic':
      G.hostile.push({ kind: 'ring', x: e.x, y: e.y, r: 30, vr: 420, max: 900, w: 18, dmg: 14, color: '#ff8fc8' });
      G.shake = Math.max(G.shake, 4);
      Sound.bansheeSkill();   // 비명파도 비명 소리 (banshee-skill.mp3)
      break;
    case 'mark': {
      // 영창 조준: 예고를 시작한 순간의 플레이어 자리에 폭발
      const at = e.markAt || { x: p.x, y: p.y };
      G.hostile.push({ kind: 'mark', x: at.x, y: at.y, r: 80, t: 0.9, max: 0.9, dmg: 16, color: '#ff4a6a' });
      break;
    }
    case 'summon':
      spawnEnemy(G, 'bat', clamp(e.x - 120, ROOM.x0 + 30, ROOM.x1 - 30), e.y + 40);
      spawnEnemy(G, 'bat', clamp(e.x + 120, ROOM.x0 + 30, ROOM.x1 - 30), e.y + 40);
      break;
    case 'whisper':
      shootOrb(G, e, aim, 200, { kind: 'curse', r: 14, dmg: 4, color: '#ff4fd8', homing: true });
      break;
    case 'fortify':
      e.fortify = 5;
      FX.ring(G, e.x, e.y, 120, '#7ff7ff');
      notice(G, '밴시 보호막 강화 (5초 동안 보호막 피해 ×0.5)', '#7ff7ff', '🛡');
      break;
  }
}

function onBossDefeated(G) {
  const b = G.boss;
  FX.text(G, W / 2, 220, '밴시 처치!', '#ffd84a', 44, 3);
  notice(G, '밴시 처치!', '#ffd84a', '🏆');
  G.bossDeath = { x: b.x, y: b.y, t: 0 };
  G.run.bossKilled = true;
  G.victoryT = 2.5;
  Music.stop(2);        // 보스를 쓰러뜨리면 보스 BGM 을 2초 동안 서서히 끈다
}

// ---------- 적의 공격 ----------
function updateHostile(G, dt) {
  const p = G.player;
  const canHit = p.invuln <= 0 && !p.dash;
  for (const h of G.hostile) {
    if (h.dead) continue;
    if (h.kind === 'ring') {
      // 퍼지는 충격파: 고리가 지나가는 순간에 몸이 고리 위에 있으면 맞음
      h.r += h.vr * dt;
      const d = Math.hypot(p.x - h.x, p.y - h.y);
      if (!h.hitDone && Math.abs(d - h.r) < h.w + p.r && canHit) { if (hurtPlayer(G, h.dmg, h.x, h.y)) h.hitDone = true; }
      if (h.r > h.max) h.dead = true;
      continue;
    }
    if (h.kind === 'mark') {
      h.t -= dt;
      if (h.t <= 0) {
        FX.burst(G, h.x, h.y, h.color, 30, 360); FX.ring(G, h.x, h.y, h.r, h.color); Sound.boom();
        if (Math.hypot(p.x - h.x, p.y - h.y) < h.r + p.r && canHit) hurtPlayer(G, h.dmg, h.x, h.y);
        h.dead = true;
      }
      continue;
    }
    if (h.homing) {
      // 천천히 플레이어 쪽으로 방향을 튼다
      const want = Math.atan2(p.y - h.y, p.x - h.x);
      const cur = Math.atan2(h.vy, h.vx);
      let diff = want - cur;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const na = cur + clamp(diff, -1.2 * dt, 1.2 * dt);
      const sp = Math.hypot(h.vx, h.vy);
      h.vx = Math.cos(na) * sp; h.vy = Math.sin(na) * sp;
    }
    h.x += h.vx * dt; h.y += h.vy * dt; h.life -= dt;
    if (Math.hypot(p.x - h.x, p.y - h.y) < h.r + p.r - 2 && canHit) {
      const hurt = hurtPlayer(G, h.dmg, h.x, h.y);
      if (hurt && h.kind === 'curse') {
        p.curse = 5;
        FX.text(G, p.x, p.y - 100, '저주: 영창 느려짐', '#ff4fd8', 18);
      }
      if (hurt) h.dead = true;
    }
    if (h.life <= 0 || !inRoom(h.x, h.y, 20)) h.dead = true;
  }
  G.hostile = G.hostile.filter(h => !h.dead);
}
