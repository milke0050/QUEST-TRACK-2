// chat.js — Firebase 와 주고받는 코드는 모두 이 파일에만 둔다.
// 화면(app.js)은 여기서 넘겨주는 값, 곧 서버가 받아 준 값만 그린다.

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getDatabase, ref, get, set, push, remove, onValue, onChildAdded, onChildChanged, onChildRemoved,
  onDisconnect, serverTimestamp, query, limitToLast, goOffline, goOnline,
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

// handlers: { onMembers(list), onMessage(msg), onMessageChange(msg), onMessageRemove(id), onError(err) }
export async function joinRoom(code, name, handlers) {
  if (!(await roomExists(code))) throw new Error(`"${code}" 방이 없어요. 방 코드를 다시 확인해 주세요.`);
  await set(ref(db, `${ROOMS}/${code}/members/${myUid}`), { name });

  leaveRoom();
  const base = `${ROOMS}/${code}`;
  const r = { code, name, base, stops: [], connRef: null, confirmed: false, members: {}, online: {}, pending: new Set(), handlers };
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
  r.emitMembers = emitMembers;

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
  r.msgsQ = msgsQ;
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
