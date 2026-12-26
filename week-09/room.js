// room.js — Firebase 와 주고받는 코드는 모두 이 파일에만 둔다.
// 화면(app.js · play.js)은 여기서 넘겨주는 값, 곧 서버가 받아 준 값만 그린다.

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getDatabase, ref, get, set, push, remove, update, onValue, onChildAdded, onDisconnect,
  goOffline, goOnline, runTransaction, serverTimestamp, query, limitToLast,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

// 선생님이 만들어 준 반 프로젝트의 이름표 (공개해도 되는 값)
const firebaseConfig = {
  apiKey: "AIzaSyBHAxOD0IbfXH7YK6uY4gI8bxf7dS3gszE",
  authDomain: "quest08-realtime-test.firebaseapp.com",
  databaseURL: "https://quest08-realtime-test-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "quest08-realtime-test",
  storageBucket: "quest08-realtime-test.firebasestorage.app",
  messagingSenderId: "318241573036",
  appId: "1:318241573036:web:ef37549ffaf0fe5adb7709",
};

// 반 친구들과 같이 쓰는 데이터베이스라서, 내 방은 모두 이 아래에만 만든다.
const APP_ID = "milke0050";
const ROOMS = `apps/${APP_ID}/rooms`;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 헷갈리는 O·0·I·1 은 뺐다

// 방 안의 칸
//   owner          : 방을 만든 사람 uid
//   members/{uid}  : { name: 별명 }
//   online/{uid}/{탭마다 하나} : 들어와 있음
//   state/...      : 두 사람이 함께 쓰는 게임 값은 모두 여기 (자세한 생김새는 CLAUDE.md)
//     seats/{0|1}      대원 자리
//     game             판 정보 (판 번호 · 시드 · 시작 시각 · 외계인 · 기지 · 차례 · 지목 · 결과)
//     players/{uid}    대원 위치와 총 모드
//     monsters/{id}    괴물
//     shots/{id}       쏜 총알
//     scores/{uid}     점수
//     again/{uid}      "한 판 더"를 누른 판 번호

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

let myUid = null;
let room = null; // 지금 들어가 있는 방의 연결 정보
let timeOffset = 0;
onValue(ref(db, ".info/serverTimeOffset"), (s) => { timeOffset = s.val() || 0; });

// 서버 시계 (두 화면이 같은 시각을 쓴다)
export function serverNow() { return Date.now() + timeOffset; }

/* ---------- 로그인 (익명, 저절로) ---------- */

// 같은 브라우저로 돌아오면 Firebase 가 저장해 둔 같은 익명 계정을 다시 쓴다.
export function login() {
  return new Promise((resolve, reject) => {
    const stop = onAuthStateChanged(auth, (user) => {
      if (user) {
        stop();
        myUid = user.uid;
        resolve(user.uid);
      }
    }, reject);
    auth.authStateReady().then(() => {
      if (!auth.currentUser) signInAnonymously(auth).catch((e) => { stop(); reject(e); });
    });
  });
}

/* ---------- 방 만들기 ---------- */

function randomCode() {
  let code = "";
  for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return code;
}

export async function createRoom() {
  for (let tries = 0; tries < 8; tries++) {
    const code = randomCode();
    const ownerRef = ref(db, `${ROOMS}/${code}/owner`);
    const taken = await get(ownerRef);
    if (taken.exists()) continue; // 누가 이미 쓰는 코드면 다른 코드로
    await set(ownerRef, myUid);    // 서버가 받아 줘야 방이 생긴다
    return code;
  }
  throw new Error("빈 방 코드를 찾지 못했어요. 다시 눌러 주세요.");
}

/* ---------- 방 들어가기 ---------- */

export async function roomExists(code) {
  const snap = await get(ref(db, `${ROOMS}/${code}/owner`));
  return snap.exists();
}

export async function isMember(code) {
  try {
    const snap = await get(ref(db, `${ROOMS}/${code}/members/${myUid}`));
    return snap.exists() ? snap.val().name : null;
  } catch {
    return null; // 아직 멤버가 아니면 읽을 수 없다
  }
}

// handlers: { onMembers(list), onSeats(obj), onGame(g), onPlayers(obj), onMonsters(obj),
//             onShot(shot), onScores(obj), onAgain(obj), onError(err) }
export async function joinRoom(code, name, handlers) {
  if (!(await roomExists(code))) throw new Error(`"${code}" 방이 없어요. 방 코드를 다시 확인해 주세요.`);
  await set(ref(db, `${ROOMS}/${code}/members/${myUid}`), { name });

  leaveRoom();
  const base = `${ROOMS}/${code}`;
  const r = {
    code, name, base, stops: [], connRef: null, confirmed: false, members: {}, online: {}, handlers,
    host: false, pending: new Set(),
  };
  room = r;

  const fail = (e) => handlers.onError(e);
  const emitMembers = () => {
    const list = Object.entries(r.members).map(([uid, m]) => {
      let here = !!r.online[uid];
      // 내 것은 서버가 "들어와 있음"을 받아 준 뒤에만 들어와 있다고 보인다
      if (uid === myUid) here = here && r.confirmed;
      return { uid, name: m?.name ?? "?", here, me: uid === myUid };
    });
    handlers.onMembers(list);
  };
  const st = (p) => ref(db, `${base}/state/${p}`);

  r.stops.push(onValue(ref(db, `${base}/members`), (s) => { r.members = s.val() || {}; emitMembers(); }, fail));
  r.stops.push(onValue(ref(db, `${base}/online`), (s) => {
    const all = s.val() || {};
    r.online = {};
    for (const [uid, conns] of Object.entries(all)) r.online[uid] = conns && Object.keys(conns).length > 0;
    emitMembers();
  }, fail));

  // 들어와 있음 표시: 탭 하나마다 연결 하나. 탭이 닫히면 서버가 그 연결만 지운다.
  r.stops.push(onValue(ref(db, ".info/connected"), async (s) => {
    if (s.val() !== true) { r.confirmed = false; emitMembers(); return; }
    try {
      const connRef = push(ref(db, `${base}/online/${myUid}`));
      r.connRef = connRef;
      await onDisconnect(connRef).remove();
      await set(connRef, true);
      if (room === r && r.connRef === connRef) { r.confirmed = true; emitMembers(); }
    } catch (e) { fail(e); }
  }, fail));

  // 게임 값 (state 칸). 자리 · 판 · 점수 · 한 판 더는 모두 트랜잭션(서버 확인 뒤 반영)으로만 쓴다.
  r.stops.push(onValue(st("seats"), (s) => handlers.onSeats(normSeats(s.val())), fail));
  r.stops.push(onValue(st("game"), (s) => handlers.onGame(s.val()), fail));
  r.stops.push(onValue(st("scores"), (s) => handlers.onScores(s.val() || {}), fail));
  r.stops.push(onValue(st("again"), (s) => handlers.onAgain(s.val() || {}), fail));
  r.stops.push(onValue(st("players"), (s) => handlers.onPlayers(s.val() || {}), fail));
  // 괴물: 호스트는 자기가 보낸 값을 서버가 받아 준 뒤에 그린다 (writeMonsters 참고)
  r.stops.push(onValue(st("monsters"), (s) => { r.lastMonsters = s.val() || {}; if (!r.host) handlers.onMonsters(r.lastMonsters); }, fail));
  // 총알: 내가 쏜 것은 서버가 받아 준 뒤에 보인다
  r.stops.push(onChildAdded(query(st("shots"), limitToLast(40)), (s) => {
    if (r.pending.has(s.key)) return;
    handlers.onShot({ id: s.key, ...s.val() });
  }, fail));
}

/* ---------- 대원 자리 ---------- */

// Firebase 는 0,1 번호 칸을 배열로 돌려줄 때가 있어서, 늘 { "0": uid, "1": uid } 모양으로 바꿔 쓴다
function normSeats(cur) {
  const n = {};
  for (const k of ["0", "1"]) if (cur && cur[k]) n[k] = cur[k];
  return n;
}

// isFree(uid): 그 자리를 비었다고 봐도 되는지 (비었거나 나간 사람)
export async function takeSeat(isFree) {
  const r = room;
  if (!r) return { committed: false };
  return runTransaction(ref(db, `${r.base}/state/seats`), (cur) => {
    const seats = normSeats(cur);
    if (Object.values(seats).includes(myUid)) return; // 이미 앉아 있음
    for (const k of ["0", "1"]) {
      if (!seats[k] || isFree(seats[k])) return { ...seats, [k]: myUid };
    }
    return; // 빈자리 없음 → 구경
  }, { applyLocally: false });
}

export async function releaseSeat() {
  const r = room;
  if (!r) return;
  await runTransaction(ref(db, `${r.base}/state/seats`), (cur) => {
    if (!cur) return cur;
    const n = normSeats(cur);
    for (const k of Object.keys(n)) if (n[k] === myUid) delete n[k];
    return n;
  }, { applyLocally: false });
}

/* ---------- 판 (game) ---------- */

// fn(cur) → 새 판 정보 / undefined(그만둠). 서버가 받아 준 뒤에만 화면에 보인다.
export function commitGame(fn) {
  const r = room;
  if (!r) return Promise.resolve({ committed: false });
  return runTransaction(ref(db, `${r.base}/state/game`), fn, { applyLocally: false });
}

// 새 판을 시작한 뒤, 지난 판의 괴물 · 총알 · 점수를 지운다
export async function clearRound() {
  const r = room;
  if (!r) return;
  await update(ref(db, `${r.base}/state`), { monsters: null, shots: null, scores: null });
}

/* ---------- 움직임 · 총 ---------- */

export function sendPose(p) {
  const r = room;
  if (!r) return;
  set(ref(db, `${r.base}/state/players/${myUid}`), { ...p, t: serverTimestamp() }).catch((e) => r.handlers.onError(e));
}

export async function sendShot(shot) {
  const r = room;
  if (!r) return;
  const shotRef = push(ref(db, `${r.base}/state/shots`));
  r.pending.add(shotRef.key);
  const data = { ...shot, u: myUid, at: serverTimestamp() };
  try {
    await set(shotRef, data);
    r.pending.delete(shotRef.key);
    if (room === r) r.handlers.onShot({ id: shotRef.key, ...shot, u: myUid, at: serverNow() });
  } catch (e) {
    r.pending.delete(shotRef.key);
    r.handlers.onError(e);
  }
}

export function removeShots(ids) {
  const r = room;
  if (!r || !ids.length) return;
  const del = {};
  for (const id of ids) del[id] = null;
  update(ref(db, `${r.base}/state/shots`), del).catch(() => {});
}

/* ---------- 호스트 ---------- */

export function setHostMode(on) {
  const r = room;
  if (!r) return;
  r.host = on;
  if (!on && r.lastMonsters) r.handlers.onMonsters(r.lastMonsters);
}
export function lastMonsters() { return room?.lastMonsters || {}; }

export function writeMonsters(obj) {
  const r = room;
  if (!r) return;
  set(ref(db, `${r.base}/state/monsters`), obj)
    .then(() => { if (room === r && r.host) r.handlers.onMonsters(obj); })
    .catch((e) => r.handlers.onError(e));
}

export function addScore(uid, n) {
  const r = room;
  if (!r) return;
  runTransaction(ref(db, `${r.base}/state/scores/${uid}`), (v) => (typeof v === "number" ? v : 0) + n, { applyLocally: false })
    .catch((e) => r.handlers.onError(e));
}

/* ---------- 한 판 더 ---------- */

export function voteAgain(round) {
  const r = room;
  if (!r) return Promise.resolve();
  return runTransaction(ref(db, `${r.base}/state/again/${myUid}`), () => round, { applyLocally: false });
}

/* ---------- 방 나가기 / 페이지 떠나기 ---------- */

export function leaveRoom() {
  const r = room;
  if (!r) return;
  room = null;
  r.stops.forEach((stop) => stop());
  if (r.connRef) {
    onDisconnect(r.connRef).cancel().catch(() => {});
    remove(r.connRef).catch(() => {});
  }
}

// 탭을 닫거나, 뒤로 가거나, 다른 주소로 가면 곧바로 나간 것으로 보이게 한다.
window.addEventListener("pagehide", () => {
  if (room?.connRef) remove(room.connRef).catch(() => {});
  if (room) { room.confirmed = false; room.connRef = null; }
  goOffline(db);
});
// 뒤로 가기로 다시 돌아오면 연결을 다시 열고, 위의 .info/connected 가 다시 "들어와 있음"을 적는다.
window.addEventListener("pageshow", (e) => {
  if (e.persisted) goOnline(db);
});

export function myId() { return myUid; }
