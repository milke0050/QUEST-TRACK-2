/* =========================================================
 * progress.js — 성장 시스템 세 겹을 한곳에서 계산한다
 *   ① 아이템(패시브)    : 전투 중 즉각 성장
 *   ② 런 내부 스킬트리  : 이번 판에서만 유지
 *   ③ 계정 영구 특성    : 판이 끝나도 남음 (브라우저 저장)
 * 셋 다 "mods"(능력치 더하기)를 내고, recomputeMods 가 합쳐서 G.mods 를 만든다.
 * 다른 파일은 G.mods.xxx 만 읽으면 된다.
 * ========================================================= */

// 모든 값은 "더하기"로 합친다. ~Mul 은 1에서 시작하는 배율.
const MOD_DEFAULTS = {
  // 화염
  burnDmgMul: 1, burnPhaseMul: 1, burnCapAdd: 0, fireExplodeMul: 1, burnSpread: 0, burnDeathBlast: 0,
  // 물
  wetMaxStacks: 0, wetDurMul: 1, wetAmpCap: 0, wetAmpPer: 0, waterRadiusMul: 1, wetFreeze: 0,
  // 전기
  chargeMax: 0, posDetMul: 1, negDetMul: 1, chainRangeMul: 1, autoCharge: 0, detShock: 0,
  // 영창
  chainLevel: 1, linkEffects: 0, chainWindowAdd: 0, windowMul: 1, castTimeMul: 1, manaCostMul: 1, comboDmgMul: 1, advCombos: 0,
  // 생존
  maxHpAdd: 0, dodgeCdMul: 1, castDmgReduce: 0, breakChanceMul: 1, manaRegenMul: 1, maxManaAdd: 0, hitstunMul: 1,
  // 공격
  dmgMul: 1, elemFire: 0, elemWater: 0, elemWind: 0, elemElectric: 0, statusDmgMul: 1,
  // 아이템 특수
  windSpread: 0, steam: 0,
  // 탐험·시작 세팅 (특성)
  extraTreasure: 0, shopDiscount: 0, rewardChoicesAdd: 0, startSpell: 0, startChain: 0,
};
// 지나치게 커지지 않게 하는 한계
const MOD_LIMITS = {
  breakChanceMul: [0.3, 2], castTimeMul: [0.5, 2], manaCostMul: [0.5, 2], dodgeCdMul: [0.4, 2],
  castDmgReduce: [0, 0.6], hitstunMul: [0.3, 1], windowMul: [1, 2.2], shopDiscount: [0, 0.4],
};

function elemModKey(el) {
  return { fire: 'elemFire', water: 'elemWater', wind: 'elemWind', electric: 'elemElectric' }[el];
}

function recomputeMods(G) {
  const m = Object.assign({}, MOD_DEFAULTS);
  const add = (mods) => { for (const k in mods) m[k] = (m[k] || 0) + mods[k]; };
  for (const id of G.run.learned) { const n = TREE.find(t => t.id === id); if (n) add(n.mods); }
  for (const id of G.run.passives) add(PASSIVES[id].mods);
  for (const id of G.traits) { const t = TRAITS.find(x => x.id === id); if (t) add(t.mods); }
  for (const k in MOD_LIMITS) m[k] = clamp(m[k], MOD_LIMITS[k][0], MOD_LIMITS[k][1]);
  G.mods = m;

  // 최대 체력·마나가 바뀌면 늘어난 만큼 채워 준다
  const p = G.player;
  if (p) {
    const newHp = Math.max(30, PLAYER_BASE.maxHp + m.maxHpAdd);
    if (newHp > p.maxHp) p.hp += newHp - p.maxHp;
    p.maxHp = newHp; p.hp = Math.min(p.hp, p.maxHp);
    const newMana = PLAYER_BASE.maxMana + m.maxManaAdd;
    if (newMana > p.maxMana) p.mana += newMana - p.maxMana;
    p.maxMana = newMana; p.mana = Math.min(p.mana, p.maxMana);
  }
}

/* ---------- ② 런 내부 스킬트리 ---------- */
function treeNode(id) { return TREE.find(t => t.id === id); }
function reqMet(G, node) {
  if (!node.req) return true;
  const reqs = Array.isArray(node.req) ? node.req : [node.req];
  return reqs.some(r => G.run.learned.includes(r));
}
function canLearn(G, id) {
  const n = treeNode(id);
  return n && !G.run.learned.includes(id) && G.run.points >= n.cost && reqMet(G, n);
}
function learnNode(G, id) {
  if (!canLearn(G, id)) return false;
  const n = treeNode(id);
  G.run.points -= n.cost;
  G.run.learned.push(id);
  recomputeMods(G);
  notice(G, `스킬 습득: ${n.name}`, TREE_BRANCHES[n.branch].color, TREE_BRANCHES[n.branch].icon);
  Sound.levelUp();
  return true;
}

/* ---------- ③ 계정 영구 특성 (브라우저 저장) ---------- */
const META_KEY = 'command-magic-meta';
function loadMeta() {
  let m = {};
  try { m = JSON.parse(localStorage.getItem(META_KEY) || '{}'); } catch (e) { m = {}; }
  return Object.assign({ shards: 0, unlocked: [], equipped: [], bossWins: 0, runs: 0, best: 0 }, m);
}
function saveMeta(m) {
  try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch (e) { /* 저장 실패해도 게임은 계속 */ }
}
function traitLimit(meta) { return Math.min(TRAIT_LIMIT.max, TRAIT_LIMIT.base + meta.bossWins * TRAIT_LIMIT.perBossWin); }
function traitCostUsed(meta) {
  return meta.equipped.reduce((s, id) => s + (TRAITS.find(t => t.id === id)?.cost || 0), 0);
}
function unlockTrait(meta, id) {
  const t = TRAITS.find(x => x.id === id);
  if (!t || meta.unlocked.includes(id) || meta.shards < t.unlock) return false;
  meta.shards -= t.unlock;
  meta.unlocked.push(id);
  saveMeta(meta);
  return true;
}
function toggleTrait(meta, id) {
  const t = TRAITS.find(x => x.id === id);
  if (!t || !meta.unlocked.includes(id)) return false;
  if (meta.equipped.includes(id)) meta.equipped = meta.equipped.filter(x => x !== id);
  else if (traitCostUsed(meta) + t.cost <= traitLimit(meta)) meta.equipped.push(id);
  else return false;
  saveMeta(meta);
  return true;
}

// 판이 끝날 때 영혼 결정 계산
function shardsForRun(G) {
  const r = G.run;
  return Math.floor(r.roomsCleared * SHARDS.perRoom + r.elitesCleared * SHARDS.perElite +
    (r.bossKilled ? SHARDS.perBoss : 0) + G.stats.kills * SHARDS.perKill);
}
