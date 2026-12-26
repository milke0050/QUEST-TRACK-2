// preview.js — 서버 없이 3D 화면을 혼자 확인하는 곳 (로그인하지 않는다).
// 진짜 게임의 room.js 대신, 같은 모양의 값을 이 파일 안에서 주고받는다. 친구 자리는 봇.
import { Game } from "./play.js";
import { HostSim, DURATION, ACCUSE_COST } from "./host.js";

const ME = "me", BOT = "bot";
const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed")) || 100000 + Math.floor(Math.random() * 900000);
const alienParam = params.get("alien"); // me | bot | none
const botShoots = params.get("bot") !== "off";
const now = () => Date.now();
const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
const later = (fn, ms = 40) => setTimeout(fn, ms);

let game = null;
let scores = {};
let again = {};
let shotN = 0;

const view = new Game(document.getElementById("gameRoot"), {
  now,
  pose: () => {},
  shoot: (s) => later(() => { const full = { ...s, id: `s${shotN++}`, u: ME, at: now() }; view.addShot(full); host.shot(full); }, 60),
  accuse: async () => commit((cur) => {
    if (!cur || cur.result || cur.accused?.[ME]) return;
    const n = { ...cur, accused: { ...(cur.accused || {}), [ME]: BOT } };
    if (cur.alien === BOT) n.result = { team: "humans", why: "found", by: ME, at: now() };
    else { n.base = Math.max(0, cur.base - ACCUSE_COST); if (n.base <= 0) n.result = { team: cur.alien ? "alien" : "monsters", why: "base", at: now() }; }
    return n;
  }),
  again: async () => { again = { [ME]: game.round, [BOT]: game.round }; view.setAgain(clone(again)); later(() => newRound(), 800); },
});

async function commit(fn) {
  const n = fn(clone(game));
  if (n === undefined) return { committed: false };
  game = n;
  later(() => { view.setGame(clone(game)); host.setGame(clone(game)); });
  return { committed: true };
}

const host = new HostSim({
  now,
  writeMonsters: (obj) => later(() => view.setMonsters(clone(obj)), 30),
  commitGame: commit,
  addScore: (uid, n) => { scores[uid] = (scores[uid] || 0) + n; later(() => view.setScores(clone(scores))); },
  removeShots: () => {},
  error: (e) => console.error(e),
});

function newRound(s = 100000 + Math.floor(Math.random() * 900000)) {
  const alien = alienParam === "me" ? ME : alienParam === "bot" ? BOT : alienParam === "none" ? "" : (Math.random() < 0.5 ? (Math.random() < 0.5 ? ME : BOT) : "");
  game = { round: (game?.round || 0) + 1, seed: s, startAt: now() + 3000, duration: DURATION, alien, base: 100, wave: 0, p: { 0: ME, 1: BOT } };
  scores = {};
  view.setScores({});
  view.setGame(clone(game));
  host.setGame(clone(game));
}

view.reset("TEST", ME);
view.setPeople([{ uid: ME, name: "나", here: true, me: true }, { uid: BOT, name: "봇", here: true, me: false }, { uid: "watch", name: "구경꾼", here: true, me: false }]);
view.setSeats(params.get("watch") ? { 0: BOT } : { 0: ME, 1: BOT }); // ?watch=1 → 구경꾼 시점
view.setHost(true);
view.start();
newRound(seed);
if (params.get("showcase")) {
  // ?showcase=1 → 괴물 세 종류를 눈앞에 세워 모양을 본다
  game.startAt = now() + 1e9;
  view.setGame(clone(game));
  const R = game.round;
  view.setMonsters({
    [`r${R}w1n0`]: { k: 2, c: 2, x: -6, z: 9, ry: 0.6, h: 40, mx: 40, s: 1, sp: 1, a: 0, w: 0, f: 0, g: 0 },
    [`r${R}w1n1`]: { k: 1, c: 1, x: -1.5, z: 9.5, ry: 0.2, h: 50, mx: 70, s: 1, sp: 1, a: 0, w: 0, f: 0, g: 0 },
    [`r${R}w1n2`]: { k: 0, c: 0, x: 3.5, z: 9, ry: -0.3, h: 170, mx: 140, s: 1, sp: 1, a: 1, w: 0, f: 0, g: 0 },
  });
} else host.start({});

// 봇: 기지 앞을 천천히 돌며, 가까운 괴물에게 (가끔은 틀린 모드로) 쏜다
let ang = 0, botMode = 0, botCd = 0;
const botPos = { x: 4, z: 12 };
setInterval(() => {
  ang += 0.02;
  const tx = Math.cos(ang) * 14, tz = Math.sin(ang) * 9 + 4;
  const dx = tx - botPos.x, dz = tz - botPos.z;
  botPos.x += dx * 0.08; botPos.z += dz * 0.08;
  const mons = Object.entries(host.mons);
  let target = null, bd = 40;
  for (const [id, m] of mons) { const d = Math.hypot(m.x - botPos.x, m.z - botPos.z); if (d < bd) { bd = d; target = [id, m]; } }
  let ry = Math.atan2(-dx, -dz);
  if (target) {
    ry = Math.atan2(-(target[1].x - botPos.x), -(target[1].z - botPos.z));
    botCd -= 1;
    if (botShoots && botCd <= 0 && game && !game.result && now() > game.startAt) {
      botCd = 4;
      const m = target[1];
      botMode = game.alien === BOT || Math.random() < 0.15 ? (m.c + 1) % 3 : m.c;
      const s = { id: `b${shotN++}`, r: game.round, m: botMode, ox: botPos.x, oy: 1.6, oz: botPos.z, tx: m.x, ty: 1, tz: m.z, hit: target[0], u: BOT, at: now() };
      later(() => { view.addShot(s); host.shot(s); }, 50);
    }
  }
  view.setPlayers({ [BOT]: { x: botPos.x, z: botPos.z, ry, p: 0, m: botMode, v: Math.hypot(dx, dz) * 0.08 * 15 } });
}, 66);
