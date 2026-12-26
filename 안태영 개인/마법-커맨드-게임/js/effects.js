/* =========================================================
 * effects.js — 마법이 실제로 "나가는" 부분 (위에서 내려다본 방)
 *  - castEffect   : 마법 모양(shape)에 맞게 투사체·폭발·장판 등을 만든다
 *  - updateShots  : 만들어진 마법을 움직이고 적과 부딪히면 피해를 준다
 *  - damageEnemy  : 피해 계산, 속성 상호작용, 상태이상, 전하 폭발
 *  - FX           : 숫자 글자, 파티클 같은 화면 효과
 *
 * 좌표: 모든 것은 "바닥" 위의 점(x, y)이다. 부딪힘은 바닥 위의 원으로 판정하고,
 *       그릴 때만 위로 띄워서(높이) 그린다.
 * ========================================================= */

// ---------- 작은 도우미 함수들 ----------
function rand(a, b) { return a + Math.random() * (b - a); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function inRoom(x, y, pad = 0) { return x > ROOM.x0 - pad && x < ROOM.x1 + pad && y > ROOM.y0 - pad && y < ROOM.y1 + pad; }
function clampToRoom(o, r = o.r || 0) {
  o.x = clamp(o.x, ROOM.x0 + r, ROOM.x1 - r);
  o.y = clamp(o.y, ROOM.y0 + r, ROOM.y1 - r);
}
// 떠 있는 적: 땅을 타는 물결·회오리가 닿지 않는다
function isAirborne(e) { return (e.def.fly && e.state !== 'dive') || (e.isBoss && e.shield > 0); }

// 가장 가까운 적
function nearestEnemy(G, x, y, maxDist = 99999, exclude = null) {
  let best = null, bd = maxDist;
  for (const e of G.enemies) {
    if (e.dead || e === exclude) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

// ---------- 화면 효과 ----------
const TAG_STYLE = { burn: ['화상', '#ff9a3d'], wet: ['젖음', '#5ad8ff'], charge: ['전하', '#7dff9a'] };
const FX = {
  // tags: ['burn','wet','charge'] — 숫자 아래에 키워드 표시 (UI 그림처럼)
  text(G, x, y, msg, color = '#fff', size = 18, life = 0.9, tags = null) {
    G.texts.push({ x, y, msg, color, size, life, max: life, tags });
  },
  burst(G, x, y, color, n = 12, speed = 220) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = rand(speed * 0.3, speed);
      G.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.3, 0.6), max: 0.6, color, size: rand(2, 5) });
    }
  },
  ring(G, x, y, r, color) { G.rings.push({ x, y, r, color, life: 0.35, max: 0.35 }); },
  lightning(G, x1, y1, x2, y2, color) { G.lines.push({ x1, y1, x2, y2, color, life: 0.2, max: 0.2 }); },
};

// 오른쪽 위 알림 (UI 그림의 "BANSHEE BARRIER / MAGIC CIRCLE DESTROYED" 자리)
function notice(G, msg, color = '#ffffff', icon = '') {
  G.notices.unshift({ msg, color, icon, t: 4.5 });
  if (G.notices.length > 4) G.notices.pop();
}

/* =========================================================
 * 피해 계산
 * ========================================================= */
function hitCircle(G, x, y, r, src) {
  for (const e of G.enemies) {
    if (e.dead) continue;
    if (src.ground && isAirborne(e)) continue;
    if (Math.hypot(e.x - x, e.y - y) <= r + e.r) damageEnemy(G, e, src.dmg, src);
  }
}

/* 속성 상호작용
 *  전기 → 젖은 적 : 젖음 중첩마다 +10% (감전 증폭), 젖음을 모두 씀
 *  불   → 언 적   : 피해 ×2 (융해), 빙결 해제
 *  불   → 젖은 적 : 피해 ×0.75 (증발), 젖음 2 줄어듦  ← 증기 기관 아이템이 있으면 증기 폭발
 *  바람 → 상태이상 적 : 화상·젖음·전하가 주변으로 퍼짐 (바람의 "확산 보조")
 */
function damageEnemy(G, e, amount, src) {
  if (e.dead) return;
  const st = e.status;
  const el = src.element;
  const M = G.mods;
  let dmg = amount * M.dmgMul * (1 + (M[elemModKey(el)] || 0));
  let tag = null;

  if (el === 'electric' && st.wet > 0) {
    dmg *= 1 + 0.1 * st.wet; tag = `감전 증폭 ×${st.wet}`; st.wet = 0;
    electrifyPuddle(G, e, dmg);
  } else if (el === 'fire' && st.freeze > 0) { dmg *= 2; st.freeze = 0; tag = '융해!'; }
  else if (el === 'fire' && st.wet > 0) {
    st.wet = Math.max(0, st.wet - 2);
    if (M.steam) { tag = '증기 폭발!'; steamBurst(G, e, dmg * 0.5); }
    else { dmg *= 0.75; tag = '증발…'; }
  }
  if (el === 'wind') { const s = windSpread(G, e, src); if (s) tag = tag || s; }

  if (e.def.weak === el) dmg *= 1.5;
  else if (e.def.resist === el) dmg *= 0.6;
  dmg *= 1 + wetAmp(G, e);

  if (e.isBoss) dmg = bossModifyDamage(G, e, dmg, src);

  const tags = src.status ? applyStatus(G, e, src.status, src.statusMul || 1, src.power || 1) : [];
  if (src.knock && !e.isBoss) {
    const dx = e.x - (src.fromX ?? G.player.x), dy = e.y - (src.fromY ?? G.player.y);
    const l = Math.hypot(dx, dy) || 1;
    const k = src.knock * (e.type === 'golem' ? 0.4 : 1);
    e.kx = dx / l * k; e.ky = dy / l * k;
  }

  dealDamage(G, e, dmg, src.isCombo ? '#ffd84a' : (ELEMENTS[el] ? ELEMENTS[el].color : '#fff'), src.isCombo ? 30 : 20, tags);
  if (tag) FX.text(G, e.x, e.y - e.r - 58, tag, '#ffffff', 15);
  if (src.fromPlayer !== false) addCombo(G);

  // 전하 폭발 (번개 강타·뇌신의 심판 등)
  if (src.detonate && !e.dead) {
    if (src.detonate.pos) detonate(G, e, 'pos', src.power || 1);
    if (src.detonate.neg) detonate(G, e, 'neg', src.power || 1);
  }
}

// 체력을 실제로 깎고 숫자를 띄운다
function dealDamage(G, e, dmg, color, size, tags) {
  dmg = Math.round(dmg);
  if (dmg <= 0 && !(e.isBoss && e.shield > 0)) return;
  e.hp -= dmg;
  e.flash = 0.12;
  G.stats.damage += Math.max(0, dmg);
// 훈련장 허수아비 피해량 기록
  if (G.mode === 'practice' && e.type === 'dummy') {
    G.practiceDps.hits.push({
      time: G.time,
      damage: Math.max(0, dmg)
    });

    G.practiceDps.totalDamage += Math.max(0, dmg);
  }
  FX.text(G, e.x + rand(-14, 14), e.y - e.r - 30, `+${Math.max(0, dmg)}!`, color, size, 0.9, tags && tags.length ? tags : null);
  Sound.hit();
  if (e.hp <= 0) killEnemy(G, e);
}

// 상태이상·전하 폭발처럼 상호작용 없이 들어가는 피해 (젖음 증가와 보스 보호막은 적용)
function pureDamage(G, e, amount, element, tag) {
  if (e.dead) return;
  let dmg = amount * (1 + wetAmp(G, e));
  if (e.isBoss) dmg = bossModifyDamage(G, e, dmg, { element, isPure: true });
  dealDamage(G, e, dmg, '#ffffff', 22, element === 'electric' ? ['charge'] : null);
  if (tag) FX.text(G, e.x, e.y - e.r - 58, tag, element === 'electric' ? '#fff27a' : '#ffb070', 15);
}

// 화상 지속 피해 (작은 숫자)
function directDamage(G, e, amount) {
  if (e.dead) return;
  if (e.isBoss && e.shield > 0) { e.shield = Math.max(0, e.shield - amount * 0.5); if (e.shield <= 0) breakBossShield(G, e); return; }
  amount *= 1 + wetAmp(G, e);
  e.hp -= amount;
  G.stats.damage += amount;
// 화상 등 지속 피해도 DPS에 포함
  if (G.mode === 'practice' && e.type === 'dummy') {
    G.practiceDps.hits.push({
      time: G.time,
      damage: Math.max(0, amount)
    });

    G.practiceDps.totalDamage += Math.max(0, amount);
  }

  if (Math.random() < 0.5) FX.text(G, e.x + rand(-10, 10), e.y - e.r - 20, String(Math.max(1, Math.round(amount))), '#ff9a5a', 13, 0.6);
  if (e.hp <= 0) killEnemy(G, e);
}

function killEnemy(G, e) {
  if (e.dead) return;
  e.dead = true;
  FX.burst(G, e.x, e.y - e.r, e.def.color, 22, 300);
  if (e.type === 'dummy') return;
  G.stats.kills++;
  onBurningDeath(G, e);
  if (e.isBoss) { onBossDefeated(G); return; }
  dropCoins(G, e);
}

// 연속 타격 (화면의 COMBO 숫자). 맞거나 3초 동안 못 때리면 끊김.
function addCombo(G) {
  G.combo.count++;
  G.combo.t = 3;
  G.combo.pop = 0.25;
  G.stats.bestCombo = Math.max(G.stats.bestCombo, G.combo.count);
}

// 바람: 맞은 적의 상태이상을 주변으로 퍼뜨림
function windSpread(G, e, src) {
  const st = e.status;
  if (e.windCd > G.time) return null;
  if (st.burnDps <= 0 && st.wet <= 0 && st.pos <= 0 && st.neg <= 0) return null;
  e.windCd = G.time + 0.4;
  const R = (src.spreadAll ? 200 : 140) * (G.mods.windSpread ? 1.8 : 1);
  let n = 0;
  for (const o of G.enemies) {
    if (o === e || o.dead || Math.hypot(o.x - e.x, o.y - e.y) > R) continue;
    if (st.burnDps > 0) { o.status.burnDps = Math.min(burnCap(G), o.status.burnDps + st.burnDps * 0.5); o.status.burnT = STATUS.burn.phase * G.mods.burnPhaseMul; }
    if (st.wet > 0) { o.status.wet = Math.min(wetMax(G), o.status.wet + Math.ceil(st.wet / 2)); o.status.wetT = STATUS.wet.dur * G.mods.wetDurMul; }
    if (st.pos > 0) o.status.pos = Math.min(chargeMax(G), o.status.pos + 1);
    if (st.neg > 0) o.status.neg = Math.min(chargeMax(G), o.status.neg + 1);
    FX.lightning(G, e.x, e.y - e.r, o.x, o.y - o.r, '#6dffa8');
    n++;
  }
  return n ? '확산!' : null;
}

// 증기 기관: 젖은 적에게 불 → 주변 증기 폭발
function steamBurst(G, e, dmg) {
  FX.burst(G, e.x, e.y - e.r, '#e8f4ff', 24, 260);
  FX.ring(G, e.x, e.y, 110, '#e8f4ff');
  for (const o of G.enemies) {
    if (o !== e && !o.dead && Math.hypot(o.x - e.x, o.y - e.y) < 110 + o.r) pureDamage(G, o, dmg, 'fire');
  }
}

// 물웅덩이 위의 적이 전기에 맞으면 같은 웅덩이의 적도 감전
function electrifyPuddle(G, e, dmg) {
  for (const pd of G.puddles) {
    if (Math.hypot(e.x - pd.x, e.y - pd.y) > pd.r || pd.zapCd > 0) continue;
    pd.zapCd = 0.5;
    FX.ring(G, pd.x, pd.y, pd.r, '#ffe04a');
    for (const o of G.enemies) {
      if (o !== e && !o.dead && !isAirborne(o) && Math.hypot(o.x - pd.x, o.y - pd.y) < pd.r) pureDamage(G, o, dmg * 0.4, 'electric', '수면 감전');
    }
  }
}

// 번개 그림 + 맞은 자리에 스파크. 그림이 없으면 false.
function strikeAnim(G, x, y, element) {
  if (!playAnim(G, 'strike', x, y + 4, { anchor: 'bottom', scale: 2.0, fps: 22, life: 10 / 22 })) return false;
  if (element === 'electric') playAnim(G, 'spark', x, y - 50, { scale: 0.5, fps: 40 });
  return true;
}

/* ---------------------------------------------------------
 * castEffect: 마법을 실제로 만든다
 *  spell : SPELLS / COMBOS / BASIC_BOLT 의 항목
 *  power : 최종 위력 배율
 *  opts  : { isCombo, statusMul, status(덮어쓸 상태이상) }
 * 마법은 "가장 가까운 적" 쪽으로 나간다. 적이 없으면 마지막으로 걸은 방향.
 * --------------------------------------------------------- */
function castEffect(G, spell, power, opts = {}) {
  const p = G.player;
  const M = G.mods;
  const color = ELEMENTS[spell.element].color;
  const target0 = nearestEnemy(G, p.x, p.y, 1100);
  let ax = p.aim.x, ay = p.aim.y;
  if (target0) { const l = Math.hypot(target0.x - p.x, target0.y - p.y) || 1; ax = (target0.x - p.x) / l; ay = (target0.y - p.y) / l; }
  const hx = p.x + ax * 22, hy = p.y + ay * 22;   // 손 위치
  const areaMul = spell.element === 'fire' ? M.fireExplodeMul : spell.element === 'water' ? M.waterRadiusMul : 1;
  const src = {
    element: spell.element,
    dmg: spell.dmg * power * (spell.element === 'fire' && (spell.shape === 'blast' || spell.explode) ? M.fireExplodeMul : 1),
    power,
    status: opts.status || spell.status || null,
    detonate: spell.detonate || null,
    knock: spell.knock || 0,
    isCombo: !!opts.isCombo,
    statusMul: opts.statusMul || 1,
    spreadAll: !!spell.spreadAll,
    fromX: p.x, fromY: p.y,
  };
  const targetPoint = (d) => target0 && Math.hypot(target0.x - p.x, target0.y - p.y) < 750 ? { x: target0.x, y: target0.y } : { x: p.x + ax * d, y: p.y + ay * d };

  if (spell.id === 'fireball' || spell.id === 'ember') Sound.fireball();   // 화염구 · 불씨 소리
  if (spell.id === 'gust' || spell.id === 'galeblade' || spell.name === '진공 칼날') Sound.windBlade();  // 바람칼 · 질풍 베기 · 진공 칼날(합성) 소리
  if (spell.id === 'droplet' || spell.id === 'tidal') Sound.water();        // 물방울 · 빙결 해일 소리
  if (spell.element === 'electric' && !opts.isCombo) Sound.lightning();     // 번개 기술 (스파크·번개 강타·연쇄 번개·전하 분열·뇌신의 심판)
  switch (spell.shape) {
    case 'bolt':
      G.shots.push({ kind: 'bolt', x: hx, y: hy, vx: ax * spell.speed, vy: ay * spell.speed,
        r: spell.size, pierce: spell.pierce || 0, explode: (spell.explode || 0) * areaMul, hit: new Set(), life: 1.8, color,
        sprite: spell.element === 'wind' ? 'windFly' : spell.element === 'fire' ? 'fireball' : spell.element === 'water' ? 'waterball' : null, born: G.time,
        fxScale: spell.fxScale || 1,   // 그림 크기 배율 (맞는 범위는 그대로)
        cutBullets: !!spell.cutBullets, ...src });
      break;
    case 'blast': {
      const t = targetPoint(spell.dist);
      const r = spell.radius * areaMul;
      const anim = spell.element === 'fire' && !spell.fx &&
        playAnim(G, 'fireBomb', t.x, t.y - 20, { scale: r * 2 / 58, chargeTime: spell.delay, chargeFrames: 7 });
      G.shots.push({ kind: 'blast', x: t.x, y: t.y, r, t: spell.delay, max: spell.delay, color, anim, sprite: spell.fx || null, ...src });
      break;
    }
    case 'wave':
      G.shots.push({ kind: 'wave', x: hx, y: hy, vx: ax * spell.speed, vy: ay * spell.speed, r: spell.w / 2 * areaMul, life: spell.life, max: spell.life,
        multiHit: spell.multiHit || 0, hitTimes: new Map(), color, ground: true, sprite: spell.fx || null, puddle: !!spell.puddle, puddleT: 0, cutBullets: !!spell.cutBullets, ...src });
      break;
    case 'zone': {
      const t = spell.dist === 0 ? { x: p.x, y: p.y } : targetPoint(spell.dist);
      G.shots.push({ kind: 'zone', x: t.x, y: t.y, r: spell.radius * areaMul, life: spell.life, max: spell.life, tick: spell.tick, timer: 0,
        pull: spell.pull || 0, push: spell.push || 0, follow: spell.dist === 0, slowBullets: !!spell.slowBullets, color,
        sprite: spell.fx || (spell.element === 'water' ? 'waterZone' : null), ...src });
      break;
    }
    case 'strike': {
      const targets = G.enemies.filter(e => !e.dead && Math.hypot(e.x - p.x, e.y - p.y) <= spell.range)
        .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y)).slice(0, spell.count);
      if (targets.length === 0) {
        const t = { x: p.x + ax * 200, y: p.y + ay * 200 };
        if (!strikeAnim(G, t.x, t.y, spell.element)) FX.lightning(G, t.x, t.y - 400, t.x, t.y, color);
      }
      for (const t of targets) {
        if (!strikeAnim(G, t.x, t.y, spell.element)) FX.lightning(G, t.x + rand(-30, 30), t.y - 420, t.x, t.y - t.r, color);
        FX.burst(G, t.x, t.y - t.r, color, 10);
        if (spell.radius) hitCircle(G, t.x, t.y, spell.radius * areaMul, src);
        else damageEnemy(G, t, src.dmg, src);
      }
      break;
    }
    case 'chain': {
      let cur = nearestEnemy(G, p.x, p.y, spell.range);
      let fromX = hx, fromY = hy - 26, dmg = src.dmg;
      const hit = new Set();
      for (let j = 0; j <= spell.jumps && cur; j++) {
        FX.lightning(G, fromX, fromY, cur.x, cur.y - cur.r, color);
        playAnim(G, 'spark', cur.x, cur.y - cur.r, { scale: 0.45, fps: 40 });
        hit.add(cur);
        damageEnemy(G, cur, dmg, src);
        dmg *= 0.85;   // 튈 때마다 15% 약해짐
        fromX = cur.x; fromY = cur.y - cur.r;
        let next = null, nd = spell.jumpRange * M.chainRangeMul;
        for (const e of G.enemies) {
          if (e.dead || hit.has(e)) continue;
          const d = Math.hypot(e.x - cur.x, e.y - cur.y);
          if (d < nd) { nd = d; next = e; }
        }
        cur = next;
      }
      break;
    }
    case 'cone': {
      const half = 0.75;   // 부채꼴 반각(라디안)
      for (const e of G.enemies) {
        if (e.dead) continue;
        const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
        if (d > spell.range + e.r) continue;
        const ang = Math.acos(clamp((dx * ax + dy * ay) / (d || 1), -1, 1));
        if (ang <= half || d < 40) damageEnemy(G, e, src.dmg, src);
      }
      if (spell.reflect) reflectBullets(G, p.x, p.y, ax, ay, spell.range, half);
      const a0 = Math.atan2(ay, ax);
      for (let k = 0; k < 6; k++) {
        const a = a0 + (k - 2.5) * 0.22;
        playAnim(G, 'windFly', hx, hy - 26, { scale: 2.0, rot: a, vx: Math.cos(a) * 950, vy: Math.sin(a) * 950, life: 0.36, t: k * 0.03 });
      }
      for (let k = 0; k < 30; k++) {
        const a = a0 + rand(-half, half), s = rand(500, 900);
        G.particles.push({ x: hx, y: hy - 26, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.4, max: 0.4, color, size: rand(2, 4), noGrav: true });
      }
      break;
    }
    case 'dash':
      p.dash = { t: 0.22, vx: ax * spell.distance / 0.22, vy: ay * spell.distance / 0.22, hit: new Set(), src, color };
      p.invuln = Math.max(p.invuln, 0.3);
      break;
    case 'rain':
      G.shots.push({ kind: 'rain', left: spell.count, timer: 0, interval: 0.09, color, boltSound: spell.name === '뇌운', ...src });
      break;
  }
}

// 대폭풍: 부채꼴 안의 적 탄을 되돌려 보낸다 (내 마법이 됨)
function reflectBullets(G, x, y, ax, ay, range, half) {
  for (const h of G.hostile) {
    if (h.kind === 'ring' || h.dead) continue;
    const dx = h.x - x, dy = h.y - y, d = Math.hypot(dx, dy);
    if (d > range) continue;
    if (Math.acos(clamp((dx * ax + dy * ay) / (d || 1), -1, 1)) > half) continue;
    h.dead = true;
    const sp = Math.hypot(h.vx, h.vy) * 1.4;
    G.shots.push({ kind: 'bolt', x: h.x, y: h.y, vx: dx / (d || 1) * sp, vy: dy / (d || 1) * sp, r: h.r, pierce: 0, explode: 0,
      hit: new Set(), life: 2, color: '#6dffa8', element: 'wind', dmg: 14, power: 1, status: null, knock: 80, fromX: h.x, fromY: h.y });
  }
}

// ---------- 매 프레임: 마법 움직이기 ----------
function updateShots(G, dt) {
  for (const s of G.shots) {
    switch (s.kind) {
      case 'bolt': {
        s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
        if (s.cutBullets) cutBullets(G, s.x, s.y, s.r + 6);
        for (const e of G.enemies) {
          if (e.dead || s.hit.has(e)) continue;
          if (Math.hypot(e.x - s.x, e.y - s.y) > s.r + e.r) continue;
          s.hit.add(e);
          if (isBallSprite(s) && (s.explode || s.pierce <= 0)) fireballFade(G, s);
          if (s.explode) {
            hitCircle(G, s.x, s.y, s.explode, s);
            if (!playAnim(G, 'fireBomb', s.x, s.y - 26, { scale: s.explode * 2 / 58, startFrame: 7 })) FX.ring(G, s.x, s.y, s.explode, s.color);
            FX.burst(G, s.x, s.y - 26, s.color, 12, 260);
            s.dead = true;
          } else {
            if (s.sprite === 'windFly') playAnim(G, 'windExplode', s.x, s.y - 26, { scale: 1 + s.r / 10, rot: Math.atan2(s.vy, s.vx) });
            damageEnemy(G, e, s.dmg, s);
            if (s.pierce <= 0) s.dead = true; else s.pierce--;
          }
          break;
        }
        if (s.life <= 0 || !inRoom(s.x, s.y, 10)) {
          if (isBallSprite(s) && !s.dead) fireballFade(G, s);
          if (s.explode && !s.dead) { hitCircle(G, s.x, s.y, s.explode, s); FX.ring(G, s.x, s.y, s.explode, s.color); }
          s.dead = true;
        }
        break;
      }
      case 'blast':
        s.t -= dt;
        if (s.t <= 0) {
          hitCircle(G, s.x, s.y, s.r, s);
          const pillar = s.sprite && playAnim(G, s.sprite, s.x, s.y + 6, { scale: s.r * 1.7 / 110 });   // 화염 기둥: 솟아오르는 불기둥
          FX.burst(G, s.x, s.y - 20, s.color, s.anim || pillar ? 14 : 30, 380);
          if (!s.anim && !pillar) FX.ring(G, s.x, s.y, s.r, s.color);
          G.shake = Math.max(G.shake, 6);
          Sound.boom();
          s.dead = true;
        }
        break;
      case 'wave': {
        s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
        if (s.cutBullets) cutBullets(G, s.x, s.y, s.r);
        for (const e of G.enemies) {
          if (e.dead || isAirborne(e) || Math.hypot(e.x - s.x, e.y - s.y) > s.r + e.r) continue;
          const lastT = s.hitTimes.get(e);
          if (lastT === undefined || (s.multiHit && G.time - lastT >= s.multiHit)) {
            s.hitTimes.set(e, G.time);
            damageEnemy(G, e, s.dmg, s);
          }
        }
        if (s.puddle) {
          s.puddleT -= dt;
          if (s.puddleT <= 0) { s.puddleT = 0.18; G.puddles.push({ x: s.x, y: s.y, r: s.r * 0.8, life: 5, tick: 0, zapCd: 0 }); }
        }
        if (s.life <= 0 || !inRoom(s.x, s.y, 40)) s.dead = true;
        break;
      }
      case 'zone':
        s.life -= dt; s.timer -= dt;
        if (s.follow) { s.x = G.player.x; s.y = G.player.y; }
        if (s.timer <= 0) { s.timer = s.tick; hitCircle(G, s.x, s.y, s.r, s); }
        for (const e of G.enemies) {
          if (e.dead || e.isBoss) continue;
          const dx = s.x - e.x, dy = s.y - e.y, d = Math.hypot(dx, dy) || 1;
          if (d > s.r * 1.3) continue;
          if (s.pull) { e.x += dx / d * s.pull * dt; e.y += dy / d * s.pull * dt; }
          if (s.push) { e.x -= dx / d * s.push * dt; e.y -= dy / d * s.push * dt; clampToRoom(e); }
        }
        if (s.slowBullets) {
          for (const h of G.hostile) {
            if (h.kind === 'ring' || h.slowed || Math.hypot(h.x - s.x, h.y - s.y) > s.r) continue;
            h.vx *= 0.45; h.vy *= 0.45; h.slowed = true;
          }
        }
        if (s.life <= 0) s.dead = true;
        break;
      case 'rain':
        s.timer -= dt;
        if (s.timer <= 0 && s.left > 0) {
          s.timer = s.interval; s.left--;
          // 0.35정도만 적에게 적중 나머지는 랜덤위치
          const alive = G.enemies.filter(e => !e.dead);
          let x, y;
          if (alive.length && Math.random() < 0.35) { const e = alive[Math.floor(Math.random() * alive.length)]; x = e.x + rand(-30, 30); y = e.y + rand(-30, 30); }
          else { x = rand(ROOM.x0 + 40, ROOM.x1 - 40); y = rand(ROOM.y0 + 40, ROOM.y1 - 40); }
          if (!(s.element === 'electric' && strikeAnim(G, x, y, s.element))) {
            FX.lightning(G, x + rand(-20, 20), y - 420, x, y, s.color);
            FX.burst(G, x, y, s.color, 6, 140);
          }
          hitCircle(G, x, y, 50, s);
          // 뇌운: 번개가 떨어지는 동안 번개 소리가 계속 난다 (매번 틀면 너무 시끄러워서 3번에 1번)
          if (s.boltSound && s.left % 3 === 2) Sound.lightning(0.35);
        }
        if (s.left <= 0) s.dead = true;
        break;
    }
  }
  G.shots = G.shots.filter(s => !s.dead);

  // 물웅덩이: 위에 선 적은 젖고 느려진다
  for (const pd of G.puddles) {
    pd.life -= dt; pd.tick -= dt; pd.zapCd = Math.max(0, pd.zapCd - dt);
    if (pd.tick <= 0) {
      pd.tick = 0.6;
      for (const e of G.enemies) {
        if (e.dead || isAirborne(e) || Math.hypot(e.x - pd.x, e.y - pd.y) > pd.r) continue;
        applyStatus(G, e, { wet: 1, slow: 0.7 });
      }
    }
  }
  G.puddles = G.puddles.filter(pd => pd.life > 0);
  if (G.puddles.length > 60) G.puddles.splice(0, G.puddles.length - 60);
}

// 바람 마법이 지나가며 적 탄(구슬)을 벤다
function cutBullets(G, x, y, r) {
  for (const h of G.hostile) {
    if (h.kind === 'ring' || h.dead) continue;
    if (Math.hypot(h.x - x, h.y - y) < r + h.r) { h.dead = true; FX.burst(G, h.x, h.y - 20, '#6dffa8', 6, 120); }
  }
}

// ---------- 매 프레임: 화면 효과 ----------
function updateFx(G, dt) {
  updateAnims(G, dt);
  for (const pt of G.particles) { pt.x += pt.vx * dt; pt.y += pt.vy * dt; if (!pt.noGrav) pt.vy += 260 * dt; pt.life -= dt; }
  for (const t of G.texts) { t.y -= 38 * dt; t.life -= dt; }
  for (const l of G.lines) l.life -= dt;
  for (const r of G.rings) r.life -= dt;
  for (const n of G.notices) n.t -= dt;
  G.particles = G.particles.filter(p => p.life > 0);
  G.texts = G.texts.filter(t => t.life > 0);
  G.lines = G.lines.filter(l => l.life > 0);
  G.rings = G.rings.filter(r => r.life > 0);
  G.notices = G.notices.filter(n => n.t > 0);
  G.shake = Math.max(0, G.shake - 30 * dt);
  if (G.combo.t > 0) { G.combo.t -= dt; if (G.combo.t <= 0) G.combo.count = 0; }
  G.combo.pop = Math.max(0, G.combo.pop - dt);
  G.ultFlash = Math.max(0, (G.ultFlash || 0) - dt);
}

// ---------- 그리기: 바닥에 깔리는 것 (웅덩이·장판·폭발 예고) ----------
function drawFloorShots(ctx, G) {
  for (const pd of G.puddles) {
    ctx.save();
    ctx.globalAlpha = 0.28 * Math.min(1, pd.life / 1.2);
    ctx.fillStyle = '#3da5ff';
    ctx.beginPath(); ctx.ellipse(pd.x, pd.y, pd.r, pd.r * 0.7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  for (const s of G.shots) {
    ctx.save();
    if (s.kind === 'zone' && FX8[s.sprite] && Sprites.ready(s.sprite)) {
      // 8칸 장판 그림 (폭염진 · 소용돌이): 그림 속 지름(dia px)이 장판 지름의 1.1배가 되도록
      Sprites.drawFrame(ctx, s.sprite, fx8Frame(s), s.x, s.y, { scale: s.r * 2.2 / FX8[s.sprite].dia });
    } else if (s.kind === 'zone' && s.sprite && Sprites.ready(s.sprite)) {
      // 그림 장판: 링 너비(시트 속 약 350px)가 장판 지름의 1.15배가 되도록
      Sprites.drawFrame(ctx, s.sprite, zoneFrame(s), s.x, s.y, { scale: s.r * 2.3 / 350 });
    } else if (s.kind === 'zone') {
      ctx.translate(s.x, s.y);
      ctx.scale(1, 0.8);
      ctx.rotate(G.time * 2);
      ctx.strokeStyle = s.color; ctx.lineWidth = 5; ctx.globalAlpha = 0.6 * Math.min(1, s.life);
      ctx.shadowColor = s.color; ctx.shadowBlur = 16;
      ctx.beginPath(); ctx.arc(0, 0, s.r, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i <= 5; i++) {
        const a = i * Math.PI * 4 / 5;
        ctx[i === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * s.r * 0.85, Math.sin(a) * s.r * 0.85);
      }
      ctx.stroke();
      ctx.fillStyle = s.color; ctx.globalAlpha = 0.1;
      ctx.beginPath(); ctx.arc(0, 0, s.r, 0, Math.PI * 2); ctx.fill();
    } else if (s.kind === 'blast') {
      const k = 1 - s.t / s.max;   // 0 → 1 (곧 터짐)
      ctx.strokeStyle = s.color; ctx.lineWidth = 2; ctx.globalAlpha = (0.5 + 0.5 * k) * (s.anim ? 0.6 : 1);
      ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.ellipse(s.x, s.y, s.r, s.r * 0.8, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = s.color; ctx.globalAlpha = 0.1 + 0.2 * k;
      ctx.beginPath(); ctx.ellipse(s.x, s.y, s.r * k, s.r * 0.8 * k, 0, 0, Math.PI * 2); ctx.fill();
    } else if (s.kind === 'wave' && FX8[s.sprite] && Sprites.ready(s.sprite)) {
      // 물결·빙결 해일·회오리: 옆에서 본 그림이라 돌리지 않고, 왼쪽으로 가면 좌우만 뒤집는다
      const k = FX8[s.sprite];
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath(); ctx.ellipse(s.x, s.y + 2, s.r * 1.1, s.r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
      Sprites.drawFrame(ctx, s.sprite, fx8Frame(s), s.x, s.y + s.r * 0.3, { scale: s.r * 2.2 / k.dia, flip: s.vx < 0 ? -1 : 1, alpha: Math.min(1, s.life / 0.2) });
    } else if (s.kind === 'wave') {
      const a = Math.atan2(s.vy, s.vx);
      ctx.translate(s.x, s.y); ctx.rotate(a);
      ctx.fillStyle = s.color; ctx.globalAlpha = 0.42 * Math.min(1, s.life / 0.3 + 0.2);
      ctx.shadowColor = s.color; ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.moveTo(-s.r * 0.6, -s.r);
      ctx.quadraticCurveTo(s.r * 0.9 + Math.sin(G.time * 20) * 4, 0, -s.r * 0.6, s.r);
      ctx.quadraticCurveTo(s.r * 0.2, 0, -s.r * 0.6, -s.r);
      ctx.fill();
      ctx.globalAlpha *= 0.6;
      ctx.beginPath(); ctx.ellipse(-s.r * 0.3, 0, s.r * 0.5, s.r * 0.9, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

// ---------- 8칸 마법 그림 (폭염진·소용돌이·물결·회오리) ----------
//  dia: 그림 속 효과 폭(px) · inN: 처음 생겨나는 칸 수 · loop: 반복하는 칸 [시작, 끝] · out: 사라지는 칸 [시작, 끝]
const FX8 = {
  infernoRing: { dia: 140, inN: 2, loop: [2, 4], out: [5, 7] },
  whirlFx:     { dia: 120, inN: 2, loop: [2, 5], out: [6, 7] },
  tideWave:    { dia: 135, inN: 3, loop: [3, 6], out: [7, 7] },
  tornadoFx:   { dia: 105, inN: 1, loop: [1, 6], out: [7, 7] },
};
function fx8Frame(s) {
  const k = FX8[s.sprite], fps = SHEETS[s.sprite].fps, age = s.max - s.life;
  const outN = k.out[1] - k.out[0] + 1, OUT = outN / fps;
  if (s.life < OUT) return Math.min(k.out[1], k.out[0] + Math.floor((OUT - s.life) * fps));
  if (age < k.inN / fps) return Math.floor(age * fps);
  const n = k.loop[1] - k.loop[0] + 1;
  return k.loop[0] + Math.floor(age * fps - k.inN) % n;
}

// ---------- 물 장판 그림: 몇 번째 프레임? ----------
//  처음 0~3 (솟아오르기, 1초에 12장) → 4~11 반복 (1초에 10장) → 끝나기 0.4초 전부터 12~15 (흩어지기)
function zoneFrame(s) {
  const age = s.max - s.life, OUT = 0.4;
  if (s.life < OUT) return 12 + Math.min(3, Math.floor((OUT - s.life) / (OUT / 4)));
  if (age < 4 / 12) return Math.floor(age * 12);
  return 4 + Math.floor((age - 4 / 12) * 10) % 8;
}

// ---------- 불·물 투사체 그림 (8프레임 시트: 0~2 생겨나기 · 3~6 날아가기 반복 · 7 맞을 때) ----------
// ballPx: 시트 속 불덩이/물덩이 머리 크기(px). 이 크기가 투사체 크기(r)의 2.6배가 되도록 줄인다.
const BALL_SPRITES = { fireball: { ballPx: 230 }, waterball: { ballPx: 150 } };
function isBallSprite(s) { return !!BALL_SPRITES[s.sprite]; }
// fxScale: 마법마다 그림만 키우는 배율 (data.js 의 fxScale, 예: 불씨 1.5)
function fireballScale(s) { return s.r * 2.6 / BALL_SPRITES[s.sprite].ballPx * (s.fxScale || 1); }
// 몇 번째 프레임? 처음 0→1→2 한 번(생겨나기), 그다음 3~6 반복(날아가기)
function fireballFrame(G, s) {
  const i = Math.floor((G.time - (s.born || 0)) * SHEETS[s.sprite].fps);
  return i < 3 ? i : 3 + (i - 3) % 4;
}
// 맞거나 사라질 때: 7번 프레임을 잠깐 보여 준다
function fireballFade(G, s) {
  playAnim(G, s.sprite, s.x, s.y - 26, { scale: fireballScale(s), rot: Math.atan2(s.vy, s.vx), startFrame: 7, fps: 8 });
}

// ---------- 그리기: 떠 있는 마법 (투사체) ----------
function drawAirShots(ctx, G) {
  for (const s of G.shots) {
    if (s.kind !== 'bolt') continue;
    const z = 26;   // 높이
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(s.x, s.y + 2, s.r * 0.9, s.r * 0.4, 0, 0, Math.PI * 2); ctx.fill();
    if (isBallSprite(s) && Sprites.ready(s.sprite)) {
      Sprites.drawFrame(ctx, s.sprite, fireballFrame(G, s), s.x, s.y - z, { scale: fireballScale(s), rot: Math.atan2(s.vy, s.vx) });
    } else if (s.sprite && Sprites.ready(s.sprite)) {
      const sh = SHEETS[s.sprite];
      const frame = Math.floor(G.time * sh.fps) % sh.frames;
      Sprites.drawFrame(ctx, s.sprite, frame, s.x, s.y - z, { scale: 1 + s.r / 10, rot: Math.atan2(s.vy, s.vx) });
    } else {
      ctx.fillStyle = s.color; ctx.shadowColor = s.color; ctx.shadowBlur = 16;
      ctx.beginPath(); ctx.arc(s.x, s.y - z, s.r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.4;
      ctx.beginPath(); ctx.arc(s.x - s.vx * 0.02, s.y - z - s.vy * 0.02, s.r * 0.8, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

function drawFx(ctx, G) {
  drawAnims(ctx, G);
  for (const l of G.lines) {
    ctx.save();
    ctx.strokeStyle = l.color; ctx.lineWidth = 3; ctx.shadowColor = l.color; ctx.shadowBlur = 14;
    ctx.globalAlpha = l.life / l.max;
    ctx.beginPath(); ctx.moveTo(l.x1, l.y1);
    const n = 7;
    for (let i = 1; i < n; i++) {
      const k = i / n;
      ctx.lineTo(l.x1 + (l.x2 - l.x1) * k + rand(-14, 14), l.y1 + (l.y2 - l.y1) * k + rand(-8, 8));
    }
    ctx.lineTo(l.x2, l.y2); ctx.stroke();
    ctx.restore();
  }
  for (const r of G.rings) {
    ctx.save();
    const k = 1 - r.life / r.max;
    ctx.strokeStyle = r.color; ctx.lineWidth = 4 * (1 - k) + 1; ctx.globalAlpha = 1 - k;
    ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r * (0.6 + 0.6 * k), r.r * 0.8 * (0.6 + 0.6 * k), 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  for (const pt of G.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.max);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  for (const t of G.texts) {
    ctx.globalAlpha = Math.min(1, t.life / t.max * 2);
    ctx.font = `bold ${t.size}px ${PIXEL_FONT}`;
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.strokeText(t.msg, t.x, t.y);
    ctx.fillStyle = t.color;
    ctx.fillText(t.msg, t.x, t.y);
    if (t.tags) {
      ctx.font = `bold 13px ${PIXEL_FONT}`;
      t.tags.forEach((k, i) => {
        const [name, col] = TAG_STYLE[k];
        const y = t.y + 15 + i * 14;
        ctx.strokeText(name, t.x, y);
        ctx.fillStyle = col; ctx.fillText(name, t.x, y);
      });
    }
  }
  ctx.globalAlpha = 1;
}
