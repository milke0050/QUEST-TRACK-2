/* =========================================================
 * map.js — 랜덤 방 탐험 (아이작처럼 격자 위에 방을 붙여 층을 만든다)
 *  - generateFloor : 방 배치 + 방 종류 정하기
 *  - enterRoom     : 방에 들어가기 (적 등장, 문 닫힘)
 *  - updateRoom    : 문 지나기, 방 클리어, 줍기, 상호작용(F)
 *  - 보상           : 보물 상자 · 상점 · 이벤트 · 휴식 · 정예 상자
 * ========================================================= */

const DIRS = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] };
const OPP = { N: 'S', S: 'N', W: 'E', E: 'W' };
const DOOR_POS = {
  N: { x: ROOM_CX, y: ROOM.y0 }, S: { x: ROOM_CX, y: ROOM.y1 },
  W: { x: ROOM.x0, y: ROOM_CY }, E: { x: ROOM.x1, y: ROOM_CY },
};
const DOOR_HALF = 48;   // 문 반쪽 너비

function pickWeighted(weights) {
  const keys = Object.keys(weights);
  let n = Math.random() * keys.reduce((a, k) => a + weights[k], 0);
  for (const k of keys) { n -= weights[k]; if (n <= 0) return k; }
  return keys[0];
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/* ---------------------------------------------------------
 * 층 만들기
 *  1) 가운데 시작방에서 이웃 칸으로 방을 붙여 나간다.
 *     이웃이 하나뿐인 칸에만 붙여서 갈래가 많은 지도가 된다.
 *  2) 막다른 방 중 가장 먼 곳 = 보스방. 다른 막다른 방 = 보물방·상점.
 *  3) 휴식·정예 하나씩, 나머지는 확률(ROOM_WEIGHTS)로 정한다.
 * --------------------------------------------------------- */
function generateFloor(G, floorIndex) {
  const F = FLOORS[floorIndex];
  const N = F.rooms;
  const SIZE = 9, start = { gx: 4, gy: 4 };
  const grid = {};
  const key = (x, y) => `${x},${y}`;
  const rooms = [];
  const add = (gx, gy) => { const r = { gx, gy, type: 'combat', visited: false, cleared: false, props: [], decor: [], pickups: [] }; grid[key(gx, gy)] = r; rooms.push(r); return r; };
  add(start.gx, start.gy);
  const neighbors = (x, y) => Object.values(DIRS).filter(([dx, dy]) => grid[key(x + dx, y + dy)]).length;

  let guard = 0;
  while (rooms.length < N && guard++ < 5000) {
    const base = rooms[Math.floor(Math.random() * rooms.length)];
    const [dx, dy] = Object.values(DIRS)[Math.floor(Math.random() * 4)];
    const nx = base.gx + dx, ny = base.gy + dy;
    if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE || grid[key(nx, ny)]) continue;
    if (neighbors(nx, ny) > 1 && guard < 4000) continue;
    add(nx, ny);
  }

  // 문 연결
  for (const r of rooms) {
    r.doors = {};
    for (const d in DIRS) { const [dx, dy] = DIRS[d]; r.doors[d] = !!grid[key(r.gx + dx, r.gy + dy)]; }
  }

  // 시작방에서의 거리
  const distMap = { [key(start.gx, start.gy)]: 0 };
  const q = [rooms[0]];
  while (q.length) {
    const r = q.shift();
    for (const d in DIRS) {
      const [dx, dy] = DIRS[d]; const n = grid[key(r.gx + dx, r.gy + dy)];
      if (n && distMap[key(n.gx, n.gy)] === undefined) { distMap[key(n.gx, n.gy)] = distMap[key(r.gx, r.gy)] + 1; q.push(n); }
    }
  }
  rooms.forEach(r => { r.dist = distMap[key(r.gx, r.gy)]; });

  const startRoom = rooms[0];
  startRoom.type = 'start';
  const deadEnds = rooms.filter(r => r !== startRoom && Object.values(r.doors).filter(Boolean).length === 1).sort((a, b) => b.dist - a.dist);
  const others = () => shuffle(rooms.filter(r => r.type === 'combat'));
  const assign = (type, prefer) => {
    const c = (prefer || []).find(r => r.type === 'combat') || others()[0];
    if (c) c.type = type;
  };
  assign('boss', deadEnds);
  assign('treasure', deadEnds);
  assign('shop', deadEnds);
  if (G.mods.extraTreasure) assign('treasure', deadEnds);
  assign('rest');
  assign('elite', shuffle(rooms.filter(r => r.type === 'combat' && r.dist >= 2)));
  // 나머지 방: 가중치로 바꾸되, 정예 2 · 이벤트 2 · 휴식 2 까지만, 전투방은 최소 4개 남긴다
  const cap = { elite: 2, event: 2, rest: 2 };
  const count = (t) => rooms.filter(r => r.type === t).length;
  for (const r of shuffle(rooms.filter(r => r.type === 'combat'))) {
    if (count('combat') <= 4 || Math.random() * 100 < ROOM_WEIGHTS.combat) continue;
    const t = pickWeighted({ elite: ROOM_WEIGHTS.elite, event: ROOM_WEIGHTS.event, rest: ROOM_WEIGHTS.rest });
    if (count(t) < cap[t]) r.type = t;
  }

  // 방 안 내용 미리 정하기
  for (const r of rooms) {
    r.decor = makeDecor(r);
    switch (r.type) {
      case 'start': case 'treasure': case 'shop': case 'event': case 'rest':
        r.cleared = true; break;
    }
    if (r.type === 'combat') r.wave = F.pools[Math.floor(Math.random() * F.pools.length)].slice();
    if (r.type === 'elite') {
      const et = F.elitePool[Math.floor(Math.random() * F.elitePool.length)];
      r.wave = [et, ...F.pools[Math.floor(Math.random() * 4)].slice(0, 2)];
      r.eliteType = et;
    }
    if (r.type === 'treasure') r.props.push({ kind: 'chest', x: ROOM_CX, y: ROOM_CY, reward: 'treasure' });
    if (r.type === 'shop') makeShop(G, r);
    if (r.type === 'event') r.props.push({ kind: 'altar', x: ROOM_CX, y: ROOM_CY, event: EVENTS[Math.floor(Math.random() * EVENTS.length)].id });
    if (r.type === 'rest') r.props.push({ kind: 'campfire', x: ROOM_CX, y: ROOM_CY });
  }
  return { index: floorIndex, name: F.name, rooms, grid, key, start: startRoom };
}

// 방 가장자리에 놓는 상자·통 (그림용, 부딪히지 않음)
function makeDecor(r) {
  const list = [];
  const n = 3 + Math.floor(Math.random() * 5);
  for (let i = 0; i < n; i++) {
    const side = Math.floor(Math.random() * 4);
    let x, y;
    if (side === 0) { x = rand(ROOM.x0 + 30, ROOM.x1 - 30); y = ROOM.y0 + 26; }
    else if (side === 1) { x = rand(ROOM.x0 + 30, ROOM.x1 - 30); y = ROOM.y1 - 20; }
    else if (side === 2) { x = ROOM.x0 + 28; y = rand(ROOM.y0 + 40, ROOM.y1 - 30); }
    else { x = ROOM.x1 - 28; y = rand(ROOM.y0 + 40, ROOM.y1 - 30); }
    if (Math.abs(x - ROOM_CX) < 110 && (side <= 1)) continue;   // 문 앞은 비움
    if (Math.abs(y - ROOM_CY) < 100 && side >= 2) continue;
    list.push({ kind: Math.random() < 0.65 ? 'crate' : (Math.random() < 0.5 ? 'barrel' : 'chestDecor'), x, y });
  }
  return list;
}

/* ---------- 방 들어가기 ---------- */
function enterRoom(G, room, fromDir) {
  G.room = room;
  G.enemies = []; G.shots = []; G.hostile = []; G.puddles = []; G.spawnQueue = [];
  G.boss = null;
  const p = G.player;
  p.dash = null; p.dodgeT = 0; p.kx = 0; p.ky = 0;
  if (fromDir) {
    // fromDir 쪽 문으로 들어옴 → 그 문 앞에 선다
    const d = DOOR_POS[fromDir];
    p.x = d.x + (fromDir === 'W' ? 60 : fromDir === 'E' ? -60 : 0);
    p.y = d.y + (fromDir === 'N' ? 60 : fromDir === 'S' ? -60 : 0);
  } else { p.x = ROOM_CX; p.y = ROOM_CY + 80; }
  G.fade = 0.35;
  const firstVisit = !room.visited;
  room.visited = true;
  // 이웃 방은 지도에 "보이게"
  for (const d in DIRS) { if (!room.doors[d]) continue; const n = neighborRoom(G, room, d); if (n) n.seen = true; }

  if (room.type === 'boss' && !room.cleared) {
    spawnBoss(G);
    Music.play('boss');   // 밴시 보스전 BGM
    G.banner = { text: '밴시의 성소', sub: '보호막의 속성을 읽고 상극 속성 · 복합 마법으로 깨라!', t: 3 };
  } else if (!room.cleared && room.wave) {
    queueWave(G, room);
    G.banner = { text: ROOM_TYPES[room.type].name, sub: room.type === 'elite' ? `정예 ${ENEMIES[room.eliteType].name}!` : '', t: 1.6 };
  } else if (room.type === 'shop') {
    Shop.open(G, fromDir);   // 상점방: 방 대신 고블린 상점 화면
  } else if (firstVisit && room.type !== 'start') {
    G.banner = { text: ROOM_TYPES[room.type].name, sub: { treasure: '상자를 열어 보상을 고르세요 (F)', shop: '물건 앞에서 F 로 구매', event: '제단 앞에서 F', rest: '모닥불 앞에서 F' }[room.type] || '', t: 2 };
  }
}

function neighborRoom(G, room, d) {
  const [dx, dy] = DIRS[d];
  return G.floor.grid[G.floor.key(room.gx + dx, room.gy + dy)];
}

// 적을 플레이어에게서 먼 자리에 차례로 등장시킨다
function queueWave(G, room) {
  const p = G.player;
  room.wave.forEach((type, i) => {
    let x, y, tries = 0;
    do { x = rand(ROOM.x0 + 80, ROOM.x1 - 80); y = rand(ROOM.y0 + 70, ROOM.y1 - 70); } while (Math.hypot(x - p.x, y - p.y) < 300 && tries++ < 30);
    G.spawnQueue.push({ type, x, y, elite: room.type === 'elite' && i === 0, delay: 0.6 + i * 0.35 });
  });
}

function roomLocked(G) {
  return !G.room.cleared && (G.enemies.some(e => !e.dead) || G.spawnQueue.length > 0 || G.room.type === 'boss');
}

/* ---------- 매 프레임 ---------- */
function updateRoom(G, dt) {
  const room = G.room, p = G.player;
  G.fade = Math.max(0, (G.fade || 0) - dt);

  for (const q of G.spawnQueue) {
    q.delay -= dt;
    if (q.delay <= 0) { spawnEnemy(G, q.type, q.x, q.y, q.elite); FX.burst(G, q.x, q.y, '#b07aff', 16, 200); q.done = true; }
  }
  G.spawnQueue = G.spawnQueue.filter(q => !q.done);

  // 방 클리어
  if (!room.cleared && room.type !== 'boss' && G.spawnQueue.length === 0 && !G.enemies.some(e => !e.dead)) onRoomCleared(G, room);

  // 줍기 (코인·체력·마나 구슬)
  for (const k of room.pickups) {
    const d = Math.hypot(k.x - p.x, k.y - p.y);
    if (d < 110) { k.x += (p.x - k.x) / d * 420 * dt; k.y += (p.y - k.y) / d * 420 * dt; }
    if (d < 22) {
      k.taken = true;
      if (k.kind === 'coin') { G.run.coins += k.v; Sound.tick(); }
      if (k.kind === 'hp') { p.hp = Math.min(p.maxHp, p.hp + 15); FX.text(G, p.x, p.y - 70, '+15 체력', '#ff9a9a', 15); Sound.tool(); }
      if (k.kind === 'mana') { p.mana = Math.min(p.maxMana, p.mana + 40); FX.text(G, p.x, p.y - 70, '+40 마나', '#7fb2ff', 15); Sound.tool(); }
    }
  }
  room.pickups = room.pickups.filter(k => !k.taken);

  // 상호작용 (F / 게임패드 LB)
  G.nearProp = null;
  let bd = 80;
  for (const pr of room.props) {
    if (pr.used || pr.sold || pr.opened) continue;
    const d = Math.hypot(pr.x - p.x, pr.y - p.y);
    if (d < bd) { bd = d; G.nearProp = pr; }
  }
  if (G.nearProp && wasPressed('KeyF')) interact(G, G.nearProp);

  // 문 지나기: 방이 열려 있고 문 쪽으로 밀고 있으면
  if (!roomLocked(G) && G.fade <= 0.05) {
    const mv = readMove();
    for (const d in room.doors) {
      if (!room.doors[d]) continue;
      const pos = DOOR_POS[d];
      const atDoor = (d === 'N' && p.y <= ROOM.y0 + p.r + 2 && mv.y < 0 && Math.abs(p.x - pos.x) < DOOR_HALF) ||
        (d === 'S' && p.y >= ROOM.y1 - p.r - 2 && mv.y > 0 && Math.abs(p.x - pos.x) < DOOR_HALF) ||
        (d === 'W' && p.x <= ROOM.x0 + p.r + 2 && mv.x < 0 && Math.abs(p.y - pos.y) < DOOR_HALF) ||
        (d === 'E' && p.x >= ROOM.x1 - p.r - 2 && mv.x > 0 && Math.abs(p.y - pos.y) < DOOR_HALF);
      if (atDoor) { enterRoom(G, neighborRoom(G, room, d), OPP[d]); return; }
    }
  }
}

function onRoomCleared(G, room) {
  room.cleared = true;
  const pts = room.type === 'elite' ? ROOM_REWARD.elitePoints : ROOM_REWARD.combatPoints;
  G.run.points += pts;
  G.run.roomsCleared++;
  if (room.type === 'elite') {
    G.run.elitesCleared++;
    room.props.push({ kind: 'chest', x: ROOM_CX, y: ROOM_CY, reward: 'elite', golden: true });
  } else if (Math.random() < ROOM_REWARD.dropChance) {
    room.pickups.push({ kind: Math.random() < 0.5 ? 'hp' : 'mana', x: ROOM_CX + rand(-40, 40), y: ROOM_CY + rand(-40, 40) });
  }
  notice(G, `방 클리어! 스킬 포인트 +${pts} (K 로 스킬트리)`, '#9dffb0', '✔');
  FX.text(G, W / 2, 200, '방 클리어!', '#9dffb0', 30, 1.4);
  Sound.levelUp();
}

function dropCoins(G, e) {
  const [a, b] = e.def.coin || [0, 0];
  let n = Math.floor(rand(a, b + 1)) * (e.elite ? ELITE.coinMul : 1);
  while (n-- > 0) G.room.pickups.push({ kind: 'coin', v: 1, x: e.x + rand(-26, 26), y: e.y + rand(-26, 26) });
}

/* ---------- 상호작용 ---------- */
function interact(G, pr) {
  switch (pr.kind) {
    case 'chest': {
      pr.opened = true;
      Sound.combo();
      const opts = pr.reward === 'elite' ? makeChoices(G, { spells: 2, minRarity: 'rare', passives: 1 }) : makeChoices(G, { spells: 2, passives: 1 });
      openChoice(G, pr.reward === 'elite' ? '정예 상자! 하나를 고르세요' : '보물 상자! 하나를 고르세요', '', opts);
      break;
    }
    case 'shop': buyShopItem(G, pr); break;
    case 'altar': {
      const ev = EVENTS.find(x => x.id === pr.event);
      openChoice(G, ev.title, ev.text, ev.options(G).map(o => Object.assign({ color: '#c9b8ff' }, o)), () => { pr.used = true; });
      break;
    }
    case 'campfire':
      openChoice(G, '모닥불', '잠시 쉬어 갑니다. 하나를 고르세요.', [
        { tag: '휴식', title: '체력 회복', desc: `최대 체력의 40% (${Math.round(G.player.maxHp * 0.4)}) 회복, 마나 가득.`, color: '#ff9a9a',
          apply: () => { const p = G.player; p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.4); p.mana = p.maxMana; } },
        { tag: '명상', title: '스킬 포인트 +1', desc: '이번 판에서 쓸 스킬 포인트를 하나 얻는다.', color: '#c9b8ff', apply: () => { G.run.points++; } },
        { tag: '수련', title: '숙련 수련', desc: '가진 마법 중 하나의 숙련도가 사용 5회만큼 오른다 (영구).', color: '#9dffb0',
          apply: () => { const ids = G.player.spells; const id = ids[Math.floor(Math.random() * ids.length)]; for (let i = 0; i < 5; i++) addMastery(G, id); notice(G, `${SPELL_MAP[id].name} 수련 +5`, '#9dffb0', '📈'); } },
      ], () => { pr.used = true; });
      break;
  }
}

/* ---------- 보상 만들기 (선택형 3택1) ---------- */
function rollRarity(minRarity) {
  const min = RARITY_ORDER.indexOf(minRarity || 'common');
  const list = RARITY_ORDER.filter((r, i) => i >= min);
  let n = Math.random() * list.reduce((a, r) => a + RARITIES[r].chance, 0);
  for (const r of list) { n -= RARITIES[r].chance; if (n <= 0) return r; }
  return list[0];
}
function spellOption(G, minRarity, exclude) {
  const p = G.player;
  let rar = rollRarity(minRarity);
  for (let idx = RARITY_ORDER.indexOf(rar); idx >= 0; idx--) {
    const pool = SPELLS.filter(s => s.rarity === RARITY_ORDER[idx] && !p.spells.includes(s.id) && !exclude.includes(s.id));
    if (pool.length) {
      const sp = pool[Math.floor(Math.random() * pool.length)];
      exclude.push(sp.id);
      return { kind: 'spell', id: sp.id, tag: `${RARITIES[sp.rarity].name} ${ELEMENTS[sp.element].icon} ${ELEMENTS[sp.element].name} 마법`,
        title: sp.name, cmd: cmdToArrows(sp.cmd), desc: sp.desc, color: RARITIES[sp.rarity].color, price: RARITIES[sp.rarity].price,
        apply: () => { p.spells.push(sp.id); } };
    }
  }
  return null;
}
function passiveOption(G, exclude) {
  const pool = Object.keys(PASSIVES).filter(id => !G.run.passives.includes(id) && !exclude.includes(id));
  if (!pool.length) return null;
  // 희귀도 확률로 고른다
  const rar = rollRarity();
  let cand = pool.filter(id => RARITY_ORDER.indexOf(PASSIVES[id].rarity) <= RARITY_ORDER.indexOf(rar));
  if (!cand.length) cand = pool;
  const id = cand[Math.floor(Math.random() * cand.length)];
  exclude.push(id);
  const it = PASSIVES[id];
  return { kind: 'passive', id, tag: `${RARITIES[it.rarity].name} 패시브`, title: `${it.icon} ${it.name}`, desc: it.desc, color: RARITIES[it.rarity].color, price: it.price,
    apply: () => { G.run.passives.push(id); recomputeMods(G); notice(G, `패시브 획득: ${it.name}`, RARITIES[it.rarity].color, it.icon); } };
}
function activeOption(G) {
  const ids = Object.keys(ACTIVES);
  const id = ids[Math.floor(Math.random() * ids.length)];
  const it = ACTIVES[id];
  return { kind: 'active', id, tag: '액티브 (C 사용)', title: `${it.icon} ${it.name}`, desc: it.desc, color: '#ffe9a8', price: it.price,
    apply: () => { if (G.player.actives.length < MAX_ACTIVES) G.player.actives.push(id); else notice(G, '액티브 아이템이 가득 찼어요', '#aaaaaa'); } };
}
function supportOption(G) {
  const p = G.player, s = p.support;
  const opts = [];
  if (s.speedLv < 3) opts.push({ kind: 'support', tag: '지원병 강화', title: '빠른 손놀림', desc: `자동 입력 간격 ${supportInterval(p).toFixed(2)}초 → ${Math.max(SUPPORT.minInterval, supportInterval(p) - SUPPORT.intervalStep).toFixed(2)}초`, color: '#ffd27f', apply: () => s.speedLv++ });
  if (s.displayLv < 1) opts.push({ kind: 'support', tag: '지원병 강화', title: '친절한 안내', desc: '다음에 넣을 방향을 크게 표시해 준다.', color: '#ffd27f', apply: () => s.displayLv++ });
  if (s.manaLv < 3) opts.push({ kind: 'support', tag: '지원병 강화', title: '마나 절약', desc: '지원병이 도운 마법의 마나 소모 -8%.', color: '#ffd27f', apply: () => s.manaLv++ });
  return opts.length ? opts[Math.floor(Math.random() * opts.length)] : null;
}
// spells 개 마법 + passives 개 패시브, 남는 칸은 액티브/지원병
function makeChoices(G, { spells = 2, passives = 1, minRarity = null }) {
  const total = 3 + G.mods.rewardChoicesAdd;
  const opts = [], ex = [];
  for (let i = 0; i < spells; i++) { const o = spellOption(G, minRarity, ex); if (o) opts.push(o); }
  for (let i = 0; i < passives; i++) { const o = passiveOption(G, ex); if (o) opts.push(o); }
  while (opts.length < total) {
    const o = Math.random() < 0.5 ? activeOption(G) : (supportOption(G) || passiveOption(G, ex) || activeOption(G));
    if (o) opts.push(o); else break;
  }
  return opts.slice(0, total);
}

/* ---------- 상점 ---------- */
function makeShop(G, r) {
  // 상점 그림의 상자가 5칸이라 물건도 5개
  const items = [spellOption(G, 'uncommon', []), passiveOption(G, []), activeOption(G),
    { kind: 'heal', icon: '❤', tag: '소모품', title: '❤ 체력 물약', desc: '체력 30 회복', color: '#ff9a9a', price: 8, apply: () => { G.player.hp = Math.min(G.player.maxHp, G.player.hp + 30); } },
    { kind: 'point', icon: '✦', tag: '수련서', title: '✦ 스킬 포인트', desc: '이번 판에서 쓸 스킬 포인트 +1 (K 로 스킬 트리)', color: '#c9b8ff', price: 14, apply: () => { G.run.points++; } }];
  items.filter(Boolean).forEach((it, i, arr) => {
    r.props.push({ kind: 'shop', item: it, x: ROOM_CX + (i - (arr.length - 1) / 2) * 170, y: ROOM_CY });
  });
}
function shopPrice(G, it) { return Math.max(1, Math.round(it.price * (1 - G.mods.shopDiscount))); }
function buyShopItem(G, pr) {
  const price = shopPrice(G, pr.item);
  if (G.run.coins < price) { FX.text(G, pr.x, pr.y - 60, `코인이 모자라요 (${price})`, '#ff9a9a', 16); Sound.fail(); return; }
  if (pr.item.kind === 'spell' && G.player.spells.includes(pr.item.id)) return;
  G.run.coins -= price;
  pr.item.apply();
  pr.sold = true;
  FX.text(G, pr.x, pr.y - 60, `${pr.item.title} 구매!`, '#9dffb0', 18);
  Sound.combo();
}

/* ---------- 이벤트방 ---------- */
const EVENTS = [
  { id: 'blood', title: '피의 제단', text: '제단이 피를 원한다. 대가를 치르면 강한 마법을 내준다.',
    options: (G) => [
      { tag: '체력 -20', title: '피를 바친다', desc: '희귀 이상 마법 3개 중 하나를 고른다.', apply: () => {
        G.player.hp = Math.max(1, G.player.hp - 20);
        setTimeout(() => openChoice(G, '제단의 답', '', makeChoices(G, { spells: 3, passives: 0, minRarity: 'rare' })), 50);
      } },
      { tag: '', title: '지나간다', desc: '아무 일도 없다.', apply: () => {} },
    ] },
  { id: 'ghost', title: '떠도는 상인 유령', text: '"코인 15개면 좋은 걸 주지…"',
    options: (G) => [
      { tag: '코인 -15', title: '거래한다', desc: G.run.coins >= 15 ? '무작위 패시브 아이템을 얻는다.' : '코인이 모자란다.', apply: () => {
        if (G.run.coins < 15) return;
        G.run.coins -= 15; const o = passiveOption(G, []); if (o) o.apply();
      } },
      { tag: '', title: '거절한다', desc: '유령이 사라진다.', apply: () => {} },
    ] },
  { id: 'spring', title: '마나의 샘', text: '맑은 마나가 솟는 샘이다.',
    options: (G) => [
      { tag: '이번 판', title: '마시기', desc: '마나 가득 + 이번 판 최대 마나 +15.', apply: () => { G.run.bonusMana = (G.run.bonusMana || 0) + 15; G.player.maxMana += 15; G.player.mana = G.player.maxMana; } },
      { tag: '액티브', title: '병에 담기', desc: '마나 물약 2개를 얻는다.', apply: () => { for (let i = 0; i < 2; i++) if (G.player.actives.length < MAX_ACTIVES) G.player.actives.push('potion'); } },
    ] },
  { id: 'stone', title: '선택의 비석', text: '비석에 두 가지 글귀가 새겨져 있다.',
    options: (G) => [activeOption(G), activeOption(G), { tag: '코인 +10', title: '비석을 부순다', desc: '안에서 코인 10개.', apply: () => { G.run.coins += 10; } }] },
];

// 선택 화면 열기 (보상·이벤트·휴식 공통)
function openChoice(G, title, sub, options, onDone) {
  G.state = 'menu';
  G.choice = { options, onDone };
  Overlay.choice(title, sub, options);
}
function pickChoice(i) {
  if (!G || !G.choice) return;
  const c = G.choice;
  const o = c.options[i];
  if (!o) return;
  G.choice = null;
  Overlay.hide();
  G.state = 'play';
  if (o.apply) o.apply();
  if (c.onDone) c.onDone();
}
