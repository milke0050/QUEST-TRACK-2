/* =========================================================
 * status.js — 상태이상과 키워드 피해
 *   화상 : 세기(초당 피해)가 쌓인다. 5초마다 남은 세기가 절반. 상한 있음.
 *   젖음 : 중첩(최대 5). 중첩마다 이동 -5%, 적 탄막 -5%, 받는 피해 +4%(최대 +20%).
 *   전하 : 양전하·음전하 따로 중첩(최대 8). 특정 전기 마법으로 터뜨린다.
 *          양전하가 터지면 근처의 "음전하" 적에게 번지고, 그 반대도 같다. 번짐은 한 번만.
 *   둔화·감전(경직)·빙결 : 초 단위
 * 수치는 data.js 의 STATUS 에 있다.
 * ========================================================= */

function newStatus() {
  return { burnDps: 0, burnT: 0, burnTick: STATUS.burn.tick, wet: 0, wetT: 0,
    pos: 0, neg: 0, detLock: 0, spreadCd: 0, slow: 0, shock: 0, freeze: 0 };
}

function burnCap(G) { return STATUS.burn.cap + G.mods.burnCapAdd; }
function wetMax(G) { return STATUS.wet.max + G.mods.wetMaxStacks; }
function chargeMax(G) { return STATUS.charge.max + G.mods.chargeMax; }
// 젖음 때문에 받는 피해 증가 비율
function wetAmp(G, e) {
  const per = STATUS.wet.ampPer + G.mods.wetAmpPer;
  return Math.min(STATUS.wet.ampCap + G.mods.wetAmpCap, per * e.status.wet);
}
function wetSlowMul(e) { return 1 - STATUS.wet.slowPer * e.status.wet; }
function wetBulletMul(e) { return 1 - STATUS.wet.bulletPer * e.status.wet; }

/* ---------------------------------------------------------
 * applyStatus: 상태이상 걸기
 *  status : { burn, wet, pos, neg, slow, shock, freeze }
 *  mul    : 숙련도 Lv4 등 상태이상 배율
 *  power  : 마법 위력 (화상 세기에 조금 반영)
 * --------------------------------------------------------- */
function applyStatus(G, e, status, mul = 1, power = 1) {
  if (!status || e.dead) return [];
  const st = e.status;
  const tags = [];
  for (const k in status) {
    const v = status[k];
    if (!v) continue;
    switch (k) {
      case 'burn': {
        const add = v * mul * G.mods.burnDmgMul * (1 + (power - 1) * 0.4);
        st.burnDps = Math.min(burnCap(G), st.burnDps + add);
        st.burnT = STATUS.burn.phase * G.mods.burnPhaseMul;
        tags.push('burn');
        break;
      }
      case 'wet': {
        const before = st.wet;
        st.wet = Math.min(wetMax(G), st.wet + Math.max(1, Math.round(v * mul)));
        st.wetT = STATUS.wet.dur * G.mods.wetDurMul;
        if (G.mods.wetFreeze && st.wet >= wetMax(G) && before < wetMax(G) && !(e.isBoss && e.shield > 0)) {
          st.freeze = Math.max(st.freeze, e.isBoss ? 0.3 : 1);
          FX.text(G, e.x, e.y - e.r - 40, '빙결!', '#bfefff', 15);
        }
        tags.push('wet');
        break;
      }
      case 'pos': case 'neg':
        addCharge(G, e, k, Math.max(1, Math.round(v * mul)));
        tags.push('charge');
        break;
      default: {   // slow / shock / freeze (초)
        let t = v * mul;
        if (e.isBoss) {
          if (k === 'slow') continue;                      // 보스는 둔화 무시
          if (e.shield > 0) continue;                      // 보호막이 있으면 경직 무시
          t *= 0.3;                                        // 보스는 경직 30%만
        }
        st[k] = Math.max(st[k] || 0, t);
      }
    }
  }
  return tags;
}

// 전하 쌓기. 최대치를 넘친 만큼은 가장 가까운 다른 적에게 옮겨 간다(0.5초에 한 번).
function addCharge(G, e, kind, n) {
  const st = e.status, max = chargeMax(G);
  const room = max - st[kind];
  st[kind] = Math.min(max, st[kind] + n);
  const over = n - Math.max(0, room);
  if (over > 0 && st.spreadCd <= 0) {
    const o = nearestOther(G, e, STATUS.charge.spreadRange);
    if (o) {
      o.status[kind] = Math.min(max, o.status[kind] + over);
      st.spreadCd = 0.5;
      FX.lightning(G, e.x, e.y - e.r, o.x, o.y - o.r, kind === 'pos' ? '#ffe04a' : '#7fd8ff');
    }
  }
}

function nearestOther(G, e, range) {
  let best = null, bd = range;
  for (const o of G.enemies) {
    if (o === e || o.dead) continue;
    const d = Math.hypot(o.x - e.x, o.y - e.y);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}

/* ---------------------------------------------------------
 * detonate: 쌓인 전하 터뜨리기
 *  kind  : 'pos' | 'neg'
 *  power : 터뜨린 마법의 위력 배율 (피해에 40% 반영)
 * 한 적은 lockout 초 동안 다시 터지지 않는다 → 무한 연쇄 방지.
 * 번짐은 1단계만: 번진 적의 전하는 사라지지만, 거기서 또 번지지 않는다.
 * --------------------------------------------------------- */
function detonate(G, e, kind, power = 1) {
  const st = e.status;
  const n = st[kind];
  if (n <= 0 || st.detLock > 0 || e.dead) return 0;
  const C = STATUS.charge;
  const detMul = kind === 'pos' ? G.mods.posDetMul : G.mods.negDetMul;
  const base = (kind === 'pos' ? C.posDmg : C.negDmg) * detMul * G.mods.statusDmgMul * (0.6 + 0.4 * power);
  st[kind] = 0;
  st.detLock = C.lockout;
  pureDamage(G, e, n * base, 'electric', `${kind === 'pos' ? '양' : '음'}전하 폭발 ×${n}`);
  if (G.mods.detShock) applyStatus(G, e, { shock: 0.5 });
  FX.burst(G, e.x, e.y - e.r, kind === 'pos' ? '#ffe04a' : '#7fd8ff', 18, 320);
  playAnim(G, 'spark', e.x, e.y - e.r - 20, { scale: 0.6, fps: 40 });
  Sound.boom();

  // 반대 전하를 가진 근처 적에게 번짐
  const opp = kind === 'pos' ? 'neg' : 'pos';
  const range = C.chainRange * G.mods.chainRangeMul;
  let chained = 0;
  for (const o of G.enemies) {
    if (o === e || o.dead || o.status[opp] <= 0 || o.status.detLock > 0) continue;
    if (Math.hypot(o.x - e.x, o.y - e.y) > range) continue;
    const m = o.status[opp];
    o.status[opp] = 0;
    o.status.detLock = C.lockout;
    const oMul = opp === 'pos' ? G.mods.posDetMul : G.mods.negDetMul;
    FX.lightning(G, e.x, e.y - e.r, o.x, o.y - o.r, '#ffffff');
    pureDamage(G, o, m * C.posDmg * oMul * C.chainMul * G.mods.statusDmgMul, 'electric', '연쇄 폭발');
    if (G.mods.detShock) applyStatus(G, o, { shock: 0.5 });
    chained++;
  }
  G.stats.detonations++;
  return chained;
}

/* ---------------------------------------------------------
 * tickStatus: 매 프레임 상태이상 시간 줄이기 + 화상 피해
 * --------------------------------------------------------- */
function tickStatus(G, e, dt) {
  const st = e.status;
  st.slow = Math.max(0, st.slow - dt);
  st.shock = Math.max(0, st.shock - dt);
  st.freeze = Math.max(0, st.freeze - dt);
  st.detLock = Math.max(0, st.detLock - dt);
  st.spreadCd = Math.max(0, st.spreadCd - dt);

  // 화상: 0.5초마다 (세기 × 0.5) 피해, 5초마다 세기 절반
  if (st.burnDps > 0) {
    st.burnTick -= dt;
    if (st.burnTick <= 0) {
      st.burnTick += STATUS.burn.tick;
      const dmg = st.burnDps * STATUS.burn.tick * G.mods.statusDmgMul;
      directDamage(G, e, dmg);
    }
    st.burnT -= dt;
    if (st.burnT <= 0) {
      st.burnDps *= 0.5;
      st.burnT = STATUS.burn.phase * G.mods.burnPhaseMul;
      if (st.burnDps < STATUS.burn.min) st.burnDps = 0;
    }
  }

  // 젖음: 마지막으로 젖은 뒤 dur 초가 지나면 dryStep 초마다 1중첩씩 마름
  if (st.wet > 0) {
    st.wetT -= dt;
    if (st.wetT <= 0) { st.wet--; st.wetT = STATUS.wet.dryStep; }
  }
  e.flash -= dt;
}

/* ---------------------------------------------------------
 * 자기장(스킬트리)·피뢰침 왕관(아이템): 2.5초마다 가까운 적 2명에게 전하
 * --------------------------------------------------------- */
function updateAutoCharge(G, dt) {
  if (!G.mods.autoCharge) return;
  G.autoChargeT = (G.autoChargeT || 2.5) - dt;
  if (G.autoChargeT > 0) return;
  G.autoChargeT = 2.5;
  const p = G.player;
  const list = G.enemies.filter(e => !e.dead && e.type !== 'dummy')
    .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y)).slice(0, 2);
  G.autoChargeFlip = !G.autoChargeFlip;
  list.forEach((e, i) => {
    const kind = (i === 0) === G.autoChargeFlip ? 'pos' : 'neg';
    addCharge(G, e, kind, G.mods.autoCharge);
    FX.lightning(G, p.x, p.y - 30, e.x, e.y - e.r, kind === 'pos' ? '#ffe04a' : '#7fd8ff');
  });
}

// 화상 입은 적이 죽을 때 (불길 확산 / 업화)
function onBurningDeath(G, e) {
  const dps = e.status.burnDps;
  if (dps <= 0) return;
  if (G.mods.burnSpread) {
    const near = G.enemies.filter(o => o !== e && !o.dead && Math.hypot(o.x - e.x, o.y - e.y) < 220)
      .sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y)).slice(0, 2);
    for (const o of near) {
      o.status.burnDps = Math.min(burnCap(G), o.status.burnDps + dps * 0.6);
      o.status.burnT = STATUS.burn.phase * G.mods.burnPhaseMul;
      FX.lightning(G, e.x, e.y - e.r, o.x, o.y - o.r, '#ff8a3d');
    }
    if (near.length) FX.text(G, e.x, e.y - e.r - 30, '불길 확산!', '#ffb070', 15);
  }
  if (G.mods.burnDeathBlast) {
    const r = 90 * G.mods.fireExplodeMul;
    FX.ring(G, e.x, e.y, r, '#ff6a3d');
    playAnim(G, 'fireBomb', e.x, e.y - 10, { scale: r * 2 / 58, startFrame: 7 });
    for (const o of G.enemies) {
      if (o !== e && !o.dead && Math.hypot(o.x - e.x, o.y - e.y) < r + o.r) pureDamage(G, o, 10 + dps * 3, 'fire', '업화');
    }
  }
}
