/* =========================================================
 * data.js — 게임의 "숫자와 글"을 모아 둔 곳
 * 밸런스를 바꾸고 싶으면 대부분 이 파일만 고치면 됩니다.
 * (v0.2: 위에서 내려다보는 방 탐험 + 상태이상·스킬트리·아이템·계정 특성)
 * ========================================================= */

// 화면 크기와 방 안쪽(바닥) 영역
const W = 1280, H = 720;
const ROOM = { x0: 72, y0: 76, x1: 1208, y1: 596 };      // 벽 안쪽 바닥
const ROOM_CX = (ROOM.x0 + ROOM.x1) / 2, ROOM_CY = (ROOM.y0 + ROOM.y1) / 2;


/* ---------------------------------------------------------
 * 방향 표기 (격투게임에서 쓰는 "숫자 패드 표기")
 *   7 8 9      ↖ ↑ ↗
 *   4 5 6  =   ← · →
 *   1 2 3      ↙ ↓ ↘
 * 커맨드는 화살표(또는 게임패드 십자키)로 넣고, 이동은 WASD(왼쪽 스틱)로 한다.
 * 대각선(1·3·7·9)은 커맨드에 쓰지 않는다. 굴리다 생기는 대각선은 무시한다.
 * --------------------------------------------------------- */
const ARROWS = { 1:'↙', 2:'↓', 3:'↘', 4:'←', 5:'·', 6:'→', 7:'↖', 8:'↑', 9:'↗' };

// 속성
const ELEMENTS = {
  fire:     { name:'불',   color:'#ff6a3d', icon:'🔥' },
  water:    { name:'물',   color:'#3da5ff', icon:'💧' },
  wind:     { name:'바람', color:'#6dffa8', icon:'🌪' },
  electric: { name:'전기', color:'#ffe04a', icon:'⚡' },
  none:     { name:'무',   color:'#c9b8ff', icon:'✦' },
};
const ELEMENT_KEYS = ['fire', 'water', 'wind', 'electric'];

/* ---------------------------------------------------------
 * 희귀도
 *  chance      : 보상에서 나올 확률(%)
 *  power       : 위력 배율
 *  mana        : 마나 소모
 *  castTime    : 영창 시간(초) — 이 동안 맞으면 마법진이 깨질 수 있음
 *  cooldown    : 재사용 대기(초)
 *  breakChance : 영창 중 맞았을 때 마법진이 깨질 확률
 *  penaltyTime : 마법진이 깨졌을 때 페널티 시간(초)
 *  price       : 상점 가격(코인)
 * --------------------------------------------------------- */
const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
const RARITIES = {
  common:    { name:'일반', color:'#cfcfcf', chance:50, power:1.0, mana:8,  castTime:0.12, cooldown:0.35, breakChance:0.30, penaltyTime:1.0, price:12 },
  uncommon:  { name:'고급', color:'#5fd068', chance:28, power:1.4, mana:14, castTime:0.18, cooldown:0.6,  breakChance:0.40, penaltyTime:1.5, price:20 },
  rare:      { name:'희귀', color:'#4aa3ff', chance:14, power:1.9, mana:22, castTime:0.25, cooldown:1.0,  breakChance:0.55, penaltyTime:2.0, price:32 },
  epic:      { name:'영웅', color:'#b56cff', chance:6,  power:2.6, mana:32, castTime:0.35, cooldown:1.8,  breakChance:0.70, penaltyTime:2.5, price:48 },
  legendary: { name:'전설', color:'#ffb627', chance:2,  power:3.5, mana:45, castTime:0.45, cooldown:3.0,  breakChance:0.80, penaltyTime:3.0, price:70 },
};

/* ---------------------------------------------------------
 * 마법 목록 (속성마다 5개 = 20개)
 *  cmd   : 커맨드(숫자 패드 표기). 마지막 방향 + Space(공격) 로 발동
 *  shape : bolt(투사체) blast(폭발) wave(넓게 밀려가는 파도) zone(장판)
 *          strike(번개 꽂기) chain(연쇄) cone(전방 부채꼴) dash(돌진) rain(비)
 *  dmg   : 기본 피해 (희귀도 배율이 곱해짐)
 *  status: 상태이상
 *     burn  : 화상 세기(초당 피해에 더해짐)   wet : 젖음 중첩 수
 *     pos/neg : 양전하/음전하 중첩 수        slow/shock/freeze : 초
 *  detonate: { pos:true, neg:true } — 쌓인 전하를 터뜨림
 * --------------------------------------------------------- */
const SPELLS = [
  // ---- 불: 지속 피해·폭발·화상·확산 ----
  { id:'ember',      name:'불씨',      element:'fire', rarity:'common',    cmd:[2],           shape:'bolt',  dmg:10, speed:620, size:10, fxScale:1.5, status:{ burn:1.5 }, desc:'작은 불꽃. 화상 +1.5.' },
  { id:'fireball',   name:'화염구',    element:'fire', rarity:'uncommon',  cmd:[2,6],         shape:'bolt',  dmg:14, speed:520, size:18, explode:80, status:{ burn:2 }, desc:'닿으면 폭발하는 불덩이. 화상 +2.' },
  { id:'flamepillar',name:'화염 기둥', element:'fire', rarity:'rare',      cmd:[6,2,6],       shape:'blast', fx:'firePillar', dmg:18, dist:240, radius:80, delay:0.25, status:{ burn:3 }, desc:'적 발밑에서 불기둥이 솟는다. 화상 +3.' },
  { id:'inferno',    name:'폭염진',    element:'fire', rarity:'epic',      cmd:[4,2,6,2,6],   shape:'zone',  fx:'infernoRing', dmg:7,  dist:220, radius:130, life:3, tick:0.3, status:{ burn:1 }, desc:'불타는 마법진 3초. 밟은 적의 화상이 계속 쌓인다.' },
  { id:'sunfall',    name:'태양 낙하', element:'fire', rarity:'legendary', cmd:[2,6,2,6,8,8], shape:'blast', dmg:34, dist:280, radius:170, delay:0.6, status:{ burn:6 }, desc:'하늘에서 작은 태양이 떨어진다. 화상 +6.' },

  // ---- 물: 젖음·둔화·범위·물웅덩이 ----
  { id:'droplet',    name:'물방울',    element:'water', rarity:'common',   cmd:[4],           shape:'bolt',  dmg:7,  speed:560, size:11, status:{ wet:1 }, desc:'적을 적신다(젖음 1). 젖은 적은 느려지고 더 아프다.' },
  { id:'wave',       name:'물결',      element:'water', rarity:'uncommon', cmd:[2,4],         shape:'wave',  fx:'tideWave', dmg:10, speed:420, w:70, life:1.3, puddle:true, status:{ wet:2, slow:1.5 }, desc:'밀려가는 물결. 젖음 2 + 둔화. 지나간 자리에 물웅덩이.' },
  { id:'whirlpool',  name:'소용돌이',  element:'water', rarity:'rare',     cmd:[6,2,4],       shape:'zone',  fx:'whirlFx', dmg:5,  dist:200, radius:115, life:3, tick:0.35, pull:130, status:{ wet:1, slow:1 }, desc:'적을 끌어당기는 소용돌이.' },
  { id:'tidal',      name:'빙결 해일', element:'water', rarity:'epic',     cmd:[6,2,4,2,4],   shape:'wave',  fx:'tideWave', dmg:22, speed:380, w:150, life:2.0, status:{ wet:3, freeze:1.5 }, desc:'거대한 파도가 적을 얼린다.' },
  { id:'abyss',      name:'심연의 감옥', element:'water', rarity:'legendary', cmd:[4,2,6,2,4,4], shape:'zone', dmg:10, dist:0, radius:240, life:4, tick:0.4, pull:90, slowBullets:true, status:{ wet:2, slow:1 }, desc:'내 주변을 깊은 물로 가둔다. 적 탄막도 느려진다.' },

  // ---- 바람: 빠른 투사체·넉백·탄막 경로 변경·확산 보조 ----
  { id:'gust',       name:'바람칼',    element:'wind', rarity:'common',    cmd:[6,6],         shape:'bolt',  dmg:9,  speed:950, size:8, pierce:2, knock:140, cutBullets:true, desc:'아주 빠른 칼날. 3명 관통, 적 탄을 벤다.' },
  { id:'tornado',    name:'회오리',    element:'wind', rarity:'uncommon',  cmd:[2,8],         shape:'wave',  fx:'tornadoFx', dmg:6,  speed:260, w:60, life:2.0, multiHit:0.25, knock:60, cutBullets:true, desc:'천천히 나아가며 여러 번 때리고 탄을 빨아들인다.' },
  { id:'galeblade',  name:'질풍 베기', element:'wind', rarity:'rare',      cmd:[6,4,6],       shape:'dash',  dmg:18, distance:260, knock:220, desc:'앞으로 돌진하며 벤다. 돌진 중 무적.' },
  { id:'tempest',    name:'대폭풍',    element:'wind', rarity:'epic',      cmd:[2,8,2,8,6],   shape:'cone',  dmg:20, range:360, knock:520, reflect:true, desc:'앞쪽의 적을 날려 버리고, 적 탄을 되돌려 보낸다.' },
  { id:'skybreath',  name:'천공의 숨', element:'wind', rarity:'legendary', cmd:[8,2,8,2,6,6], shape:'zone',  dmg:8,  dist:0, radius:300, life:3, tick:0.25, push:200, spreadAll:true, desc:'내 주변에 폭풍. 적을 밀어내고 상태이상을 주변으로 퍼뜨린다.' },

  // ---- 전기: 순간 폭발 피해·연쇄·양전하/음전하 ----
  { id:'spark',      name:'스파크',    element:'electric', rarity:'common',    cmd:[8],             shape:'strike', dmg:12,  count:1, range:520, status:{ pos:1, shock:0.25 }, desc:'가까운 적에게 작은 번개. 양전하 +1.' },
  { id:'thunder',    name:'번개 강타', element:'electric', rarity:'uncommon',  cmd:[6,2],           shape:'strike', dmg:18, count:1, range:620, radius:60, status:{ shock:0.5 }, detonate:{ pos:true }, desc:'굵은 번개. 쌓인 양전하를 터뜨린다.' },
  { id:'chainbolt',  name:'연쇄 번개', element:'electric', rarity:'rare',      cmd:[4,6,4,6],       shape:'chain',  dmg:15, jumps:4, range:560, jumpRange:230, status:{ neg:1, shock:0.3 }, desc:'적 사이를 튀는 번개. 맞은 적마다 음전하 +1.' },
  { id:'polarity',   name:'전하 분열', element:'electric', rarity:'epic',      cmd:[8,2,4,6,8],     shape:'strike', dmg:12, count:5, range:700, radius:50, status:{ pos:2, neg:2 }, desc:'다섯 적에게 양전하·음전하를 2씩 심는다.' },
  { id:'judgment',   name:'뇌신의 심판', element:'electric', rarity:'legendary', cmd:[6,2,4,6,8,8], shape:'strike', dmg:30, count:6, range:1500, radius:80, status:{ shock:1.0 }, detonate:{ pos:true, neg:true }, desc:'여섯 적에게 벼락. 양·음전하를 모두 터뜨린다.' },
];
const SPELL_MAP = {};
SPELLS.forEach(s => { SPELL_MAP[s.id] = s; });

// 처음 가지고 시작하는 마법 (속성마다 일반 1개)
const STARTING_SPELLS = ['ember', 'droplet', 'gust', 'spark'];

// 방향키 없이 Space 만 누르면 나가는 기본 마력탄 (마나 0, 약함)
const BASIC_BOLT = { id:'basic', name:'마력탄', element:'none', rarity:'common', cmd:[], shape:'bolt', dmg:5, speed:720, size:7, cooldown:0.28 };

// 커맨드 입력 허용 시간(ms): 첫 방향 ~ 마지막 방향 사이. 길수록 넉넉하게.
function windowFor(spell) { 
	if (spell.cmd.length == 1){
		return 150 + 10;
	}
	if (spell.cmd.length == 2){
		return 150 + 100;
	}
	if (spell.cmd.length == 3){
		return 150 + 240;
	}
	return 150 + 180 *  spell.cmd.length;
}

/* ---------------------------------------------------------
 * 상태이상 수치 (status.js 가 씀)
 * --------------------------------------------------------- */
const STATUS = {
  burn: {
    tick: 0.5,        // 0.5초마다 피해
    phase: 5,         // 5초마다 남은 화상 세기가 절반으로 줄어듦
    cap: 10,          // 화상 세기(초당 피해) 최대치 — 스킬트리·아이템으로 늘어남
    min: 0.6,         // 이보다 약해지면 화상 끝
  },
  wet: {
    max: 5,           // 최대 중첩
    dur: 4,           // 마지막으로 젖은 뒤 이 시간이 지나면 1중첩씩 마름
    dryStep: 1.5,     // 그 뒤로 이 간격마다 1중첩씩 마름
    slowPer: 0.05,    // 중첩당 이동 속도 -5%
    bulletPer: 0.05,  // 중첩당 적 탄막 속도 -5%
    ampPer: 0.04,     // 중첩당 받는 피해 +4%
    ampCap: 0.20,     // 받는 피해 증가 최대 +20%
  },
  charge: {
    max: 8,           // 양전하·음전하 각각 최대 중첩
    posDmg: 7,        // 양전하 1개가 터질 때 피해
    negDmg: 7,        // 음전하 1개가 터질 때 피해
    chainRange: 210,  // 터질 때 반대 전하를 가진 적에게 번지는 거리
    chainMul: 0.7,    // 번진 폭발의 피해 배율
    lockout: 0.6,     // 한 적이 다시 터질 수 있을 때까지(초) — 무한 연쇄 방지
    spreadRange: 160, // 최대 중첩에서 넘친 전하가 옮겨 가는 거리
  },
};

/* ---------------------------------------------------------
 * 복합 마법 (다중 영창)
 *  tier 2 : "2중 영창" 노드 필요
 *  tier 3 : "3중 영창" 노드 필요
 *  adv    : "고급 다중 영창" 노드 필요
 * 규칙: 3단 조합의 앞 두 개는 2단 조합과 겹치지 않게 만든다.
 *      (겹치면 2단이 먼저 터져서 3단을 만들 수 없기 때문)
 * --------------------------------------------------------- */
const COMBOS = [
  // 2단 (10)
  { seq:['fire','wind'],         tier:2, name:'화염 폭풍',  role:'광역 피해', element:'fire',     shape:'wave',   dmg:26, speed:430, w:140, life:1.6, multiHit:0.2, knock:80, status:{ burn:3 } },
  { seq:['water','electric'],    tier:2, name:'광역 감전',  role:'광역 피해', element:'electric', shape:'strike', dmg:22, count:8, range:1000, radius:90, status:{ shock:0.8, pos:1 } },
  { seq:['wind','electric'],     tier:2, name:'번개 폭풍',  role:'장판',     element:'electric', shape:'zone',   dmg:9,  dist:230, radius:150, life:2.5, tick:0.2, status:{ shock:0.2, neg:1 } },
  { seq:['water','fire'],        tier:2, name:'증기 안개',  role:'방어',     element:'water',    shape:'zone',   dmg:6,  dist:0,   radius:190, life:3, tick:0.3, status:{ slow:1, wet:1 }, slowBullets:true },
  { seq:['electric','fire'],     tier:2, name:'플라즈마 창', role:'단일 관통', element:'fire',   shape:'bolt',   dmg:40, speed:1300, size:16, pierce:99, status:{ burn:2 } },
  { seq:['wind','water'],        tier:2, name:'폭우',       role:'군중 제어', element:'water',   shape:'rain',   dmg:10, count:14, status:{ wet:2, slow:1.5 } },
  { seq:['wind','wind'],         tier:2, name:'진공 칼날',  role:'단일 관통', element:'wind',    shape:'bolt',   dmg:22, speed:1100, size:22, pierce:99, knock:250, cutBullets:true },
  { seq:['fire','water'],        tier:2, name:'열수 분출',  role:'상태이상', element:'fire',     shape:'blast',  dmg:16, dist:220, radius:120, delay:0.3, status:{ burn:2, wet:2 } },
  { seq:['fire','electric'],     tier:2, name:'전하 연소',  role:'상태이상', element:'electric', shape:'chain',  dmg:14, jumps:5, range:560, jumpRange:240, status:{ burn:2, pos:1 } },
  { seq:['electric','wind'],     tier:2, name:'뇌전 질주',  role:'이동·관통', element:'electric', shape:'dash',  dmg:24, distance:320, knock:160, status:{ neg:2 } },
  // 3단 (6)
  { seq:['water','wind','fire'],             tier:3, name:'증기 폭발',   role:'광역 피해', element:'fire',     shape:'blast',  dmg:100, dist:240, radius:200, delay:0.35, status:{ burn:3 } },
  { seq:['electric','electric','electric'],  tier:3, name:'뇌운',       role:'광역 피해', element:'electric', shape:'rain',   dmg:16, count:20, status:{ shock:0.4, pos:1 } },
  { seq:['water','water','water'],           tier:3, name:'절대 영도',   role:'군중 제어', element:'water',    shape:'strike', dmg:50, count:99, range:2000, radius:0, status:{ freeze:3, wet:2 } },
  { seq:['fire','fire','electric'],          tier:3, adv:true, name:'초고온 폭발', role:'최대 단일', element:'fire', shape:'blast', dmg:85, dist:220, radius:150, delay:0.4, status:{ burn:6 } },
  { seq:['wind','fire','electric'],          tier:3, adv:true, name:'뇌염 회오리', role:'광역 지속', element:'electric', shape:'wave', dmg:14, speed:300, w:170, life:2.4, multiHit:0.15, status:{ burn:2, neg:1 } },
  { seq:['water','water','electric'],        tier:3, adv:true, name:'전하 해일',   role:'전하 폭발', element:'electric', shape:'strike', dmg:18, count:10, range:1200, radius:70, status:{ wet:2, pos:3, neg:3 }, detonate:{ pos:true } },
];

/* ---------------------------------------------------------
 * 영창 지원병
 *  ratios : 자동 입력 비율 단계 (마지막 입력은 항상 플레이어)
 *  power  : 비율별 위력
 * --------------------------------------------------------- */
const SUPPORT = {
  ratios: [0, 0.25, 0.5, 0.75, 1],
  power:  [1, 0.95, 0.85, 0.70, 0.60],
  baseInterval: 0.45,   // 자동 입력 1칸에 걸리는 시간(초)
  intervalStep: 0.10,   // 속도 업그레이드 1단계마다 줄어드는 시간
  minInterval: 0.15,
  manaDiscountStep: 0.08,
  comboPenalty: 0.9,    // 지원병이 도운 마법이 들어간 복합 마법은 위력 ×0.9
};

/* ---------------------------------------------------------
 * 기술 숙련도 (브라우저에 저장되어 판이 끝나도 남음)
 *  thresholds: 레벨별 필요 사용 횟수 (Lv0 ~ Lv4)
 *  레벨마다 : 위력 +3%, 마나 -5%, 입력 허용 시간 +12%, 영창 시간 -6%
 *  Lv2      : 방향 실수 1번 더 허용
 *  Lv4      : 상태이상 효과 +50%
 * --------------------------------------------------------- */
const MASTERY = { thresholds:[0, 5, 15, 30, 60], power:0.03, mana:0.05, window:0.12, cast:0.06 };

/* ---------------------------------------------------------
 * 아이템
 *  액티브(직접 사용, C) — 한 번 쓰면 사라짐, 최대 5개
 *  패시브(항상 적용)    — mods 를 능력치에 더한다 (progress.js 의 recomputeMods)
 * --------------------------------------------------------- */
const ACTIVES = {
  potion:    { name:'마나 물약',       icon:'🧪', rarity:'common',   price:10, desc:'마나를 50 회복한다.' },
  charm:     { name:'영창 보호 부적',   icon:'📜', rarity:'uncommon', price:16, desc:'10초 동안 맞아도 마법진이 깨지지 않는다.' },
  repair:    { name:'마법진 복구 도구', icon:'🔧', rarity:'common',   price:12, desc:'마법진 파괴 페널티·저주·재사용 대기를 없앤다.' },
  blink:     { name:'순간 회피 장치',   icon:'💨', rarity:'common',   price:12, desc:'뒤로 순간이동하고 1.2초 무적.' },
  hourglass: { name:'영창 모래시계',    icon:'⏳', rarity:'uncommon', price:18, desc:'15초 동안 입력 허용 시간 ×1.6, 연속 영창 시간 ×1.5.' },
  amplifier: { name:'증폭 수정',       icon:'💎', rarity:'rare',     price:22, desc:'다음 마법(복합 포함) 위력 ×1.6.' },
  boltstorm: { name:'뇌격 방출기',     icon:'🔋', rarity:'rare',     price:24, desc:'주변 적에게 번개 20 피해 + 양전하 3.' },
  firenova:  { name:'화염 폭발 구슬',   icon:'☄', rarity:'uncommon', price:18, desc:'주변에 화염 폭발 25 피해 + 화상 4.' },
  deluge:    { name:'대홍수 병',       icon:'🌊', rarity:'uncommon', price:16, desc:'방 안의 모든 적에게 젖음 3.' },
};
const MAX_ACTIVES = 5;

const PASSIVES = {
  emberRing:  { name:'잔불 반지',     icon:'💍', rarity:'common',    price:18, mods:{ burnDmgMul:0.3, elemFire:0.3  },                  desc:'화상 피해 +30%.' },
  wetCloak:   { name:'젖은 망토',     icon:'🧥', rarity:'common',    price:18, mods:{ wetMaxStacks:1, wetDurMul:0.3 },   desc:'젖음 최대 중첩 +1, 마르는 시간 +30%.' },
  capacitor:  { name:'축전기',        icon:'🔌', rarity:'uncommon',  price:24, mods:{ chargeMax:4 },                     desc:'전하 최대 중첩 +4.' },
  manaCrystal:{ name:'마나 결정',     icon:'🔷', rarity:'common',    price:18, mods:{ manaRegenMul:0.35 },               desc:'마나 회복 +35%.' },
  metronome:  { name:'메트로놈',      icon:'🎵', rarity:'common',    price:16, modds:{ windowMul:0.2 },                   desc:'커맨드 입력 허용 시간 +20%.' },
  circleStone:{ name:'마법진 초석',   icon:'🪨', rarity:'uncommon',  price:22, mods:{ breakChanceMul:-0.2 },             desc:'마법진이 깨질 확률 -20%.' },
  echoCharm:  { name:'메아리 부적',   icon:'🔔', rarity:'uncommon',  price:26, mods:{ comboDmgMul:0.25 },                desc:'복합 마법 피해 +25%.' },
  giantHeart: { name:'거인의 심장',   icon:'❤', rarity:'uncommon',  price:24, mods:{ maxHpAdd:25 },                     desc:'최대 체력 +25.' },
  emberPouch: { name:'불씨 주머니',   icon:'👝', rarity:'rare',      price:34, mods:{ burnSpread:1 },                    desc:'화상 입은 적이 죽으면 화상이 주변 2명에게 옮는다.' },
  lightningRod:{ name:'피뢰침 왕관',  icon:'👑', rarity:'rare',      price:36, mods:{ autoCharge:1 },                    desc:'2.5초마다 가까운 적 2명에게 전하가 저절로 쌓인다.' },
  stormEye:   { name:'폭풍의 눈',     icon:'🌀', rarity:'rare',      price:34, mods:{ windSpread:1 },                    desc:'바람에 맞은 적의 화상·젖음·전하가 주변으로 크게 퍼진다.' },
  tideHeart:  { name:'조수의 심장',   icon:'🧊', rarity:'epic',      price:48, mods:{ wetFreeze:1 },                     desc:'젖음이 최대가 된 적은 1초 얼어붙는다.' },
  overcoil:   { name:'과부하 코일',   icon:'🌩', rarity:'epic',      price:48, mods:{ posDetMul:0.3, negDetMul:0.3, detShock:1 }, desc:'전하 폭발 +30%, 터진 적은 감전된다.' },
  glassCannon:{ name:'유리 대포',     icon:'🔮', rarity:'epic',      price:44, mods:{ dmgMul:0.3, maxHpAdd:-30 },        desc:'모든 피해 +30%, 최대 체력 -30.' },
  steamEngine:{ name:'증기 기관',     icon:'⚙', rarity:'epic',      price:46, mods:{ steam:1 },                         desc:'젖은 적에게 불: 피해가 줄지 않고 증기 폭발(주변 피해)이 일어난다.' },
};

/* ---------------------------------------------------------
 * 런 내부 스킬트리 (방을 클리어하면 포인트, 이번 판에서만 유지)
 *  req  : 먼저 배워야 하는 노드 (배열이면 그중 하나)
 *  mods : 능력치에 더해지는 값 (progress.js)
 * 전체 비용 합 = 41, 한 판에서 얻는 포인트 ≈ 11~14 → 3분의 1 정도만 배울 수 있다.
 * --------------------------------------------------------- */
const TREE = [
  // 🔥 화염
  { id:'f1', branch:'fire', name:'타오르는 손',  cost:1, req:null,   mods:{ burnDmgMul:0.25 },               desc:'화상 피해 +25%.' },
  { id:'f2', branch:'fire', name:'오래 타는 불', cost:1, req:'f1',   mods:{ burnPhaseMul:0.4 },              desc:'화상이 절반으로 줄어드는 간격 5초 → 7초.' },
  { id:'f3', branch:'fire', name:'폭발 강화',    cost:2, req:'f1',   mods:{ fireExplodeMul:0.35 },           desc:'불 폭발 범위·피해 +35%.' },
  { id:'f4', branch:'fire', name:'불길 확산',    cost:2, req:'f2',   mods:{ burnSpread:1 },                  desc:'화상 입은 적이 죽으면 주변 2명에게 화상이 옮는다.' },
  { id:'f5', branch:'fire', name:'업화',         cost:3, req:'f4',   mods:{ burnCapAdd:8, burnDeathBlast:1 }, desc:'화상 최대 세기 +8. 화상 입은 적이 죽으면 폭발.' },
  // 💧 수속성
  { id:'w1', branch:'water', name:'깊은 젖음',   cost:1, req:null,   mods:{ wetMaxStacks:2 },                desc:'젖음 최대 중첩 5 → 7.' },
  { id:'w2', branch:'water', name:'마르지 않는 물', cost:1, req:'w1', mods:{ wetDurMul:0.5 },                desc:'젖음이 마르는 시간 +50%.' },
  { id:'w3', branch:'water', name:'약점 노출',   cost:2, req:'w1',   mods:{ wetAmpCap:0.10, wetAmpPer:0.01 }, desc:'젖음 피해 증가 중첩당 +5%, 최대 +30%.' },
  { id:'w4', branch:'water', name:'넓은 물결',   cost:1, req:'w2',   mods:{ waterRadiusMul:0.3 },            desc:'물 마법 범위 +30%.' },
  { id:'w5', branch:'water', name:'빙결의 흐름', cost:3, req:'w3',   mods:{ wetFreeze:1 },                   desc:'젖음이 최대가 된 적은 1초 얼어붙는다.' },
  // ⚡ 전기
  { id:'e1', branch:'electric', name:'축전',     cost:1, req:null,   mods:{ chargeMax:3 },                   desc:'전하 최대 중첩 8 → 11.' },
  { id:'e2', branch:'electric', name:'양극 폭발', cost:1, req:'e1',  mods:{ posDetMul:0.4 },                 desc:'양전하 폭발 피해 +40%.' },
  { id:'e3', branch:'electric', name:'음극 폭발', cost:1, req:'e1',  mods:{ negDetMul:0.4 },                 desc:'음전하 폭발 피해 +40%.' },
  { id:'e4', branch:'electric', name:'전도',     cost:2, req:['e2','e3'], mods:{ chainRangeMul:0.4 },        desc:'전하 연쇄 거리·연쇄 번개 튐 거리 +40%.' },
  { id:'e5', branch:'electric', name:'자기장',   cost:3, req:'e4',   mods:{ autoCharge:1 },                  desc:'2.5초마다 가까운 적 2명에게 전하가 저절로 쌓인다.' },
  // ✦ 영창
  { id:'c1', branch:'cast', name:'2중 영창',     cost:1, req:null,   mods:{ chainLevel:2 },                  desc:'마법 2개를 이어 복합 마법(2단)을 만든다.' },
  { id:'c2', branch:'cast', name:'속성 연계',    cost:1, req:'c1',   mods:{ linkEffects:1, chainWindowAdd:0.2 }, desc:'복합 마법이 재료 마법의 상태이상도 함께 건다. 연속 영창 시간 +0.2초.' },
  { id:'c3', branch:'cast', name:'3중 영창',     cost:2, req:'c2',   mods:{ chainLevel:1 },                  desc:'마법 3개를 이어 3단 복합 마법을 만든다.' },
  { id:'c4', branch:'cast', name:'빠른 영창',    cost:1, req:null,   mods:{ windowMul:0.15, castTimeMul:-0.15 }, desc:'입력 허용 시간 +15%, 영창 시간 -15%.' },
  { id:'c5', branch:'cast', name:'마나 순환',    cost:1, req:'c4',   mods:{ manaCostMul:-0.15 },             desc:'마나 소모 -15%.' },
  { id:'c6', branch:'cast', name:'복합 마법 강화', cost:2, req:'c3', mods:{ comboDmgMul:0.3 },               desc:'복합 마법 피해 +30%.' },
  { id:'c7', branch:'cast', name:'고급 다중 영창', cost:3, req:'c6', mods:{ advCombos:1, chainWindowAdd:0.3 }, desc:'고급 3단 복합 마법 3종 해금. 연속 영창 시간 +0.3초.' },
  // ❤ 생존
  { id:'s1', branch:'surv', name:'단련된 몸',    cost:1, req:null,   mods:{ maxHpAdd:20 },                   desc:'최대 체력 +20.' },
  { id:'s2', branch:'surv', name:'날랜 발',      cost:1, req:'s1',   mods:{ dodgeCdMul:-0.25 },              desc:'대쉬 재사용 -25%.' },
  { id:'s3', branch:'surv', name:'영창 자세',    cost:2, req:'s1',   mods:{ castDmgReduce:0.3 },             desc:'영창 중 받는 피해 -30%.' },
  { id:'s4', branch:'surv', name:'단단한 마법진', cost:2, req:'s3',  mods:{ breakChanceMul:-0.25 },          desc:'마법진이 깨질 확률 -25%.' },
  { id:'s5', branch:'surv', name:'마나 샘',      cost:1, req:null,   mods:{ manaRegenMul:0.3 },              desc:'마나 회복 +30%.' },
];
const TREE_BRANCHES = {
  fire:     { name:'화염', icon:'🔥', color:'#ff6a3d' },
  water:    { name:'수속성', icon:'💧', color:'#3da5ff' },
  electric: { name:'전기', icon:'⚡', color:'#ffe04a' },
  cast:     { name:'영창', icon:'✦', color:'#c9b8ff' },
  surv:     { name:'생존', icon:'❤', color:'#ff8a9a' },
};

/* ---------------------------------------------------------
 * 계정 영구 특성 (판이 끝나도 남음)
 *  unlock : 해금에 드는 영혼 결정
 *  cost   : 장착 코스트 (기본1 / 고급2 / 희귀3 / 전설5)
 * 장착 한도 = 6 + 밴시 처치 횟수 (최대 10)
 * --------------------------------------------------------- */
const TRAITS = [
  // 공격
  { id:'t_atk',   group:'공격', name:'날카로운 마력', cost:1, unlock:20,  mods:{ dmgMul:0.05 },        desc:'모든 피해 +5%.' },
  { id:'t_fire',  group:'공격', name:'불의 친화',     cost:2, unlock:40,  mods:{ elemFire:0.12 },      desc:'불 피해 +12%.' },
  { id:'t_water', group:'공격', name:'물의 친화',     cost:2, unlock:40,  mods:{ elemWater:0.12 },     desc:'물 피해 +12%.' },
  { id:'t_wind',  group:'공격', name:'바람의 친화',   cost:2, unlock:40,  mods:{ elemWind:0.12 },      desc:'바람 피해 +12%.' },
  { id:'t_elec',  group:'공격', name:'번개의 친화',   cost:2, unlock:40,  mods:{ elemElectric:0.12 },  desc:'전기 피해 +12%.' },
  { id:'t_status',group:'공격', name:'저주받은 손끝', cost:3, unlock:80,  mods:{ statusDmgMul:0.2 },   desc:'화상·전하 폭발 피해 +20%.' },
  // 영창
  { id:'t_window',group:'영창', name:'느긋한 영창',   cost:1, unlock:20,  mods:{ windowMul:0.1 },      desc:'입력 허용 시간 +10%.' },
  { id:'t_mana',  group:'영창', name:'깊은 마나',     cost:1, unlock:25,  mods:{ maxManaAdd:20 },      desc:'최대 마나 +20.' },
  { id:'t_steady',group:'영창', name:'흔들림 없는 손', cost:2, unlock:50, mods:{ hitstunMul:-0.4 },    desc:'영창 중 맞았을 때 경직 -40%.' },
  { id:'t_legacy',group:'영창', name:'유산의 마법',   cost:3, unlock:90,  mods:{ startSpell:1 },       desc:'고급 마법 1개를 가지고 시작.' },
  { id:'t_chain', group:'영창', name:'연계 본능',     cost:5, unlock:150, mods:{ startChain:1 },       desc:'"2중 영창"을 배운 채로 시작.' },
  // 생존
  { id:'t_hp',    group:'생존', name:'튼튼함',        cost:1, unlock:20,  mods:{ maxHpAdd:10 },        desc:'최대 체력 +10.' },
  { id:'t_dodge', group:'생존', name:'구르기 달인',   cost:2, unlock:45,  mods:{ dodgeCdMul:-0.15 },   desc:'대쉬 재사용 -15%.' },
  { id:'t_circle',group:'생존', name:'견고한 마법진', cost:2, unlock:50,  mods:{ breakChanceMul:-0.1 }, desc:'마법진이 깨질 확률 -10%.' },
  // 탐험
  { id:'t_treasure',group:'탐험', name:'보물 냄새',   cost:2, unlock:60,  mods:{ extraTreasure:1 },    desc:'보물방이 하나 더 생긴다.' },
  { id:'t_shop',  group:'탐험', name:'단골 손님',     cost:1, unlock:30,  mods:{ shopDiscount:0.15 },  desc:'상점 15% 할인.' },
  { id:'t_choice',group:'탐험', name:'넓은 선택',     cost:3, unlock:100, mods:{ rewardChoicesAdd:1 }, desc:'보상 선택지 3개 → 4개.' },
];
const TRAIT_LIMIT = { base: 6, perBossWin: 1, max: 10 };

// 플레이어 기본 수치
const PLAYER_BASE = {
  maxHp: 100, maxMana: 100, manaRegen: 9, speed: 250, r: 14,
  dodgeTime: 0.26, dodgeCd: 0.8, dodgeSpeed: 720,
  hitInvuln: 0.9,          // 맞은 뒤 무적 시간 (연속으로 억울하게 맞지 않게)
  vulnerableMul: 1.3,      // 마법진 파괴 페널티: 받는 피해 +30%
  chainWindow: 1.3,        // 연속 영창 허용 시간(초)
  lastInputGrace: 300,     // 마지막 방향을 뗀 뒤 Space 를 눌러도 되는 시간(ms)
  baseNoise: 1,            // 커맨드 사이 허용되는 잘못된 방향 수
};

/* ---------------------------------------------------------
 * 일반 적 (위에서 내려다본 방에서 움직임)
 *  r: 몸 반지름  fly: 떠 있음(땅을 타는 물결·회오리가 닿지 않음)
 *  coin: 죽을 때 떨어뜨리는 코인 [최소, 최대]
 * --------------------------------------------------------- */
const ENEMIES = {
  slime:   { name:'슬라임',      hp:40,  speed:80,  r:20, dmg:10, fly:false, color:'#6fdc8c', weak:'electric', resist:'water', coin:[0,2] },
  bat:     { name:'박쥐 정령',   hp:26,  speed:150, r:16, dmg:8,  fly:true,  color:'#a685e2', weak:'wind',     resist:'fire',  coin:[0,2] },
  imp:     { name:'불 도깨비',   hp:34,  speed:110, r:16, dmg:8,  fly:false, color:'#ff6a4a', weak:'water',    resist:'fire',  coin:[1,2] },
  goblin:  { name:'고블린 술사', hp:50,  speed:70,  r:18, dmg:12, fly:false, color:'#e0a548', weak:'fire',     resist:'electric', coin:[1,3] },
  cultist: { name:'두건 사제',   hp:60,  speed:60,  r:18, dmg:10, fly:false, color:'#8a5ad8', weak:'wind',     resist:'none',  coin:[1,3] },
  golem:   { name:'돌 골렘',     hp:140, speed:42,  r:30, dmg:18, fly:false, color:'#9a9a9a', weak:'water',    resist:'wind',  coin:[2,4] },
  dummy:   { name:'허수아비',    hp:999999, speed:0, r:24, dmg:0, fly:false, color:'#c8a46e', coin:[0,0] },
};
// 정예: 체력·크기·공격 속도가 오르고 금빛으로 빛남
const ELITE = { hpMul: 2.6, rMul: 1.3, atkSpeedMul: 1.35, dmgMul: 1.2, coinMul: 3 };

/* ---------------------------------------------------------
 * 보스: 밴시
 *  보호막에는 "속성"이 있다. 그 속성의 상극 속성에 크게 깎인다.
 *    불 보호막 ← 물  /  물 보호막 ← 전기  /  전기 보호막 ← 바람  /  바람 보호막 ← 불
 * --------------------------------------------------------- */
const BANSHEE = {
  name: '밴시', hp: 1500, shield: 320, r: 44,
  shieldReduce: 0.15,     // 보호막이 있을 때 본체가 받는 피해 비율
  counterMul: 2.2,        // 상극 속성 → 보호막 ×2.2
  sameMul: 0.4,           // 같은 속성 → 보호막 ×0.4
  comboShieldMul: 2.0,    // 복합 마법 → 보호막 ×2 (상극과 곱해짐)
  basicShieldMul: 0.4,    // 기본 마력탄 → 보호막 ×0.4
  fortifyMul: 0.5,        // 보호막 강화 중 보호막이 받는 피해 ×0.5
  exposeTime: 8,          // 마법진 노출 시간
  exposedMul: 1.5,        // 노출 중 받는 피해 배율
  staggerTime: 2.5,       // 보호막이 깨진 직후 휘청이는 시간
  restoreTime: 2.5,       // 마법진 복구(보호막 재생성) 영창 시간
  restoreInterrupt: 120,  // 복구 중 이만큼 때리면 복구 실패
};
const SHIELD_COUNTER = { fire:'water', water:'electric', electric:'wind', wind:'fire' };

/* ---------------------------------------------------------
 * 층과 방 생성 (map.js)
 *  rooms   : 방 개수 (시작방·보스방 포함)
 *  pools   : 일반 전투방 적 구성 후보
 *  weights : 남은 방을 채울 때의 확률(%)
 * --------------------------------------------------------- */
const FLOORS = [
  {
    name: '1층 · 잊힌 지하 묘지',
    rooms: 12,
    pools: [
      ['slime','slime','slime'], ['slime','bat','bat'], ['imp','imp','slime'], ['goblin','slime','slime'],
      ['bat','bat','bat','slime'], ['imp','goblin','bat'], ['cultist','slime','slime'], ['golem','slime'],
      ['golem','imp','bat'], ['cultist','goblin','bat'],
    ],
    elitePool: ['golem', 'cultist', 'goblin', 'imp'],
    boss: 'banshee',
  },
];
// 꼭 만드는 방: 시작 1, 보물 1, 상점 1, 휴식 1, 정예 1, 보스 1
// 나머지 방 확률: 전투 60%, 정예 12%, 이벤트 18%, 휴식 10%
const ROOM_WEIGHTS = { combat: 60, elite: 12, event: 18, rest: 10 };
const ROOM_TYPES = {
  start:    { name:'시작방',   color:'#8a93c8' },
  combat:   { name:'전투방',   color:'#6d7399' },
  elite:    { name:'정예방',   color:'#ffb627' },
  treasure: { name:'보물방',   color:'#ffe04a' },
  shop:     { name:'상점',     color:'#6dffa8' },
  event:    { name:'이벤트방', color:'#c9b8ff' },
  rest:     { name:'휴식방',   color:'#ff9a9a' },
  boss:     { name:'보스방',   color:'#ff4a6a' },
};
// 방 클리어 보상
const ROOM_REWARD = {
  combatPoints: 1,       // 전투방 클리어 → 스킬 포인트 1
  elitePoints: 2,        // 정예방 → 2 + 희귀 이상 마법 선택
  dropChance: 0.3,       // 전투방 클리어 시 체력/마나 구슬이 떨어질 확률
};
// 영구 성장 재화 (영혼 결정)
const SHARDS = { perRoom: 2, perElite: 5, perBoss: 30, perKill: 0.1 };
