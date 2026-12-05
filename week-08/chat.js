// chat.js — Firebase 와 주고받는 코드는 모두 이 파일에만 둔다.
// 화면(app.js)은 여기서 넘겨주는 값, 곧 서버가 받아 준 값만 그린다.

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getDatabase, ref, get, set, push, remove, onValue, onChildAdded, onChildChanged, onChildRemoved,
  onDisconnect, serverTimestamp, query, limitToLast, goOffline, goOnline, runTransaction,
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

// 방 안의 state 칸 생김새
//   state/round        : 지금 문제 { id, drawer, drawerName, hash, len, startedAt, winner?, winnerName?, answer?, wonAt? }
//   state/draw/{문제id}/{조각id} : 그림 조각 { c: 색, w: 굵기, p: "x,y x,y …" }
//   state/scores/{uid} : 점수

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

let myUid = null;
let room = null; // 지금 들어가 있는 방의 연결 정보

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

// handlers: {
//   onMembers(list), onMessage(msg), onMessageChange(msg), onMessageRemove(id),
//   onRound(round|null), onScores(obj), onChunk(id, chunk), onChunkRemove(id), onDrawReset(), onError(err)
// }
export async function joinRoom(code, name, handlers) {
  if (!(await roomExists(code))) throw new Error(`"${code}" 방이 없어요. 방 코드를 다시 확인해 주세요.`);
  await set(ref(db, `${ROOMS}/${code}/members/${myUid}`), { name });

  leaveRoom();
  const base = `${ROOMS}/${code}`;
  const r = {
    code, name, base, stops: [], connRef: null, confirmed: false, members: {}, online: {},
    pending: new Set(), handlers, round: null, drawStops: [], drawRid: null, clearing: false,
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

  // 대화: 최근 100개
  const msgsQ = query(ref(db, `${base}/messages`), limitToLast(100));
  const toMsg = (s) => ({ id: s.key, ...s.val() });
  r.stops.push(onChildAdded(msgsQ, (s) => {
    if (r.pending.has(s.key)) return; // 내가 보낸 것은 서버가 받아 준 뒤에 보인다
    handlers.onMessage(toMsg(s));
  }, fail));
  r.stops.push(onChildChanged(msgsQ, (s) => {
    if (!r.pending.has(s.key)) handlers.onMessageChange(toMsg(s));
  }, fail));
  r.stops.push(onChildRemoved(msgsQ, (s) => handlers.onMessageRemove(s.key), fail));

  // 지금 문제
  r.stops.push(onValue(ref(db, `${base}/state/round`), (s) => {
    const round = s.val();
    r.round = round;
    watchDrawing(r, round?.id ?? null);
    handlers.onRound(round);
  }, fail));

  // 점수
  r.stops.push(onValue(ref(db, `${base}/state/scores`), (s) => handlers.onScores(s.val() || {}), fail));
}

// 문제가 바뀌면 그 문제의 그림 조각만 듣는다.
function watchDrawing(r, rid) {
  if (r.drawRid === rid) return;
  r.drawStops.forEach((stop) => stop());
  r.drawStops = [];
  r.drawRid = rid;
  r.handlers.onDrawReset();
  if (!rid) return;
  const fail = (e) => r.handlers.onError(e);
  const drawRef = ref(db, `${r.base}/state/draw/${rid}`);
  r.drawStops.push(onChildAdded(drawRef, (s) => {
    if (r.pending.has(s.key)) return; // 내가 그린 조각도 서버가 받아 준 뒤에 보인다
    r.handlers.onChunk(s.key, s.val());
  }, fail));
  r.drawStops.push(onChildRemoved(drawRef, (s) => {
    if (r.clearing) return;
    r.handlers.onChunkRemove(s.key);
  }, fail));
}

/* ---------- 말 보내기 ---------- */

export async function sendMessage(text) {
  const r = room;
  if (!r) throw new Error("방에 들어가 있지 않아요.");
  const msgRef = push(ref(db, `${r.base}/messages`));
  r.pending.add(msgRef.key);
  try {
    await set(msgRef, { uid: myUid, name: r.name, text, at: serverTimestamp() });
    // 서버가 받아 준 값을 다시 읽어 와서 보여 준다 (보낸 시각도 서버 시각)
    const snap = await get(msgRef);
    r.pending.delete(msgRef.key);
    if (room === r && snap.exists()) r.handlers.onMessage({ id: snap.key, ...snap.val() });
  } catch (e) {
    r.pending.delete(msgRef.key);
    throw e;
  }
}

/* ---------- 문제 내기 ---------- */

// 새 문제 번호(서버에 쓰지 않고 번호만 만든다)
export function newRoundId() {
  if (!room) throw new Error("방에 들어가 있지 않아요.");
  return push(ref(db, `${room.base}/state/round`)).key;
}

// 문제를 낼 수 있는 때: 문제가 없을 때, 누가 맞혔을 때, 내 문제일 때, 그리는 사람이 나갔을 때
function canReplace(r, cur) {
  return !cur || !!cur.winner || cur.drawer === myUid || !r.online[cur.drawer];
}

export async function startRound(rid, hash, len) {
  const r = room;
  if (!r) throw new Error("방에 들어가 있지 않아요.");
  const roundRef = ref(db, `${r.base}/state/round`);
  const result = await runTransaction(roundRef, (cur) => {
    if (!canReplace(r, cur)) return; // 그만둔다
    return { id: rid, drawer: myUid, drawerName: r.name, hash, len, startedAt: serverTimestamp() };
  }, { applyLocally: false });
  if (!result.committed) throw new Error("다른 사람이 문제를 내고 있어요. 그 문제가 끝나면 낼 수 있어요.");
  // 지난 문제 그림은 지운다
  await remove(ref(db, `${r.base}/state/draw`));
}

/* ---------- 그림 그리기 ---------- */

export async function sendChunk(rid, chunk) {
  const r = room;
  if (!r) return;
  const chunkRef = push(ref(db, `${r.base}/state/draw/${rid}`));
  r.pending.add(chunkRef.key);
  try {
    await set(chunkRef, chunk);
    r.pending.delete(chunkRef.key);
    if (room === r && r.drawRid === rid) r.handlers.onChunk(chunkRef.key, chunk);
  } catch (e) {
    r.pending.delete(chunkRef.key);
    throw e;
  }
}

export async function clearDrawing(rid) {
  const r = room;
  if (!r) return;
  r.clearing = true;
  try {
    await remove(ref(db, `${r.base}/state/draw/${rid}`));
    if (room === r && r.drawRid === rid) r.handlers.onDrawReset();
  } finally {
    r.clearing = false;
  }
}

/* ---------- 맞히기 ---------- */

// 내 답이 맞으면 부른다. 먼저 맞힌 한 사람만 이긴다.
// 돌려주는 값: "won" (내가 맞힘) / "late" (다른 사람이 먼저 맞힘) / "own" (내 문제)
export async function claimWin(rid, hash, answerText) {
  const r = room;
  if (!r) throw new Error("방에 들어가 있지 않아요.");
  let why = "late";
  const roundRef = ref(db, `${r.base}/state/round`);
  const result = await runTransaction(roundRef, (cur) => {
    if (!cur) return cur; // 처음에 비어 보이면 서버 값을 받아 다시 시도한다
    if (cur.id !== rid || cur.hash !== hash || cur.winner) { why = "late"; return; }
    if (cur.drawer === myUid) { why = "own"; return; }
    return { ...cur, winner: myUid, winnerName: r.name, answer: answerText, wonAt: serverTimestamp() };
  }, { applyLocally: false });
  if (!result.committed || result.snapshot.val()?.winner !== myUid) return why;
  await runTransaction(ref(db, `${r.base}/state/scores/${myUid}`),
    (n) => (typeof n === "number" ? n : 0) + 1, { applyLocally: false });
  return "won";
}

/* ---------- 방 나가기 / 페이지 떠나기 ---------- */

export function leaveRoom() {
  const r = room;
  if (!r) return;
  room = null;
  r.stops.forEach((stop) => stop());
  r.drawStops.forEach((stop) => stop());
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
