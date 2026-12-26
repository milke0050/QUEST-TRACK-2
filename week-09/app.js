// app.js — 방 밖 화면(방 만들기 · 들어가기)과, 방 안에서 게임을 이어 주는 일을 맡는다.
// 서버와 주고받는 일은 room.js, 3D 화면은 play.js, 괴물 계산은 host.js 가 한다.
import {
  login, createRoom, joinRoom, isMember, leaveRoom, takeSeat, releaseSeat, commitGame, clearRound,
  sendPose, sendShot, removeShots, setHostMode, lastMonsters, writeMonsters, addScore, voteAgain, serverNow,
} from "./room.js";
import { Game } from "./play.js";
import { HostSim, DURATION, ACCUSE_COST } from "./host.js";

const $ = (id) => document.getElementById(id);
const LAST_ROOM = "week09-last-room";
const LAST_NAME = "week09-last-name";

/* ---------- 오류 보여 주기 ---------- */

function explain(e) {
  const code = e?.code || "";
  const msg = String(e?.message || e);
  if (code === "auth/operation-not-allowed") return "익명 로그인이 꺼져 있어요. 선생님께 알려 주세요.";
  if (code === "auth/network-request-failed") return "인터넷에 연결되지 않았어요. 연결을 확인하고 새로고침해 주세요.";
  if (code.startsWith("auth/")) return `로그인하지 못했어요. (${code})`;
  if (/permission[_ ]denied/i.test(code + msg)) return "서버가 허락하지 않았어요. (보안 규칙에 맞지 않는 요청 · PERMISSION_DENIED)";
  return msg;
}
function showError(e) {
  console.error(e);
  $("error").textContent = "⚠ " + explain(e);
  $("error").hidden = false;
}
function clearError() { $("error").hidden = true; }
$("error").addEventListener("click", clearError);

function store(key, value) { try { localStorage.setItem(key, value); } catch {} }
function load(key) { try { return localStorage.getItem(key) || ""; } catch { return ""; } }
function forget(key) { try { localStorage.removeItem(key); } catch {} }

/* ---------- 지금 상태 (모두 서버가 준 값) ---------- */

let myUid = "";
let roomCode = "";
let members = [];  // [{ uid, name, here, me }]
let seats = {};    // { "0": uid, "1": uid }
let match = null;  // state/game
let again = {};
let hostOn = false;
const busy = { seat: false, start: false };

/* ---------- 3D 게임과 호스트 계산 ---------- */

let view = null;
function getView() {
  if (view) return view;
  view = new Game($("gameRoot"), {
    now: serverNow,
    pose: sendPose,
    shoot: sendShot,
    accuse,
    again: () => (match ? voteAgain(match.round) : null),
  });
  return view;
}

const host = new HostSim({
  now: serverNow,
  writeMonsters,
  commitGame,
  addScore,
  removeShots,
  error: showError,
});

/* ---------- 자리 · 호스트 · 시작을 정하는 곳 ---------- */
// 서버 값이 바뀔 때마다 부른다. 두 화면이 같은 서버 값으로 같은 결정을 내린다.
function coordinate() {
  if (!roomCode) return;
  const here = (uid) => members.some((m) => m.uid === uid && m.here);
  const s0 = seats["0"], s1 = seats["1"];
  const playing = !!match && !match.result;
  const mine = s0 === myUid || s1 === myUid;

  // 1) 빈 대원 자리가 있으면 앉는다 (판이 진행 중이면 기다린다 → 세 번째 사람은 구경)
  if (!mine && !playing && here(myUid) && !busy.seat) {
    if (!s0 || !s1 || !here(s0) || !here(s1)) {
      busy.seat = true;
      takeSeat((uid) => !uid || !here(uid)).catch(showError).finally(() => { busy.seat = false; });
    }
  }

  // 2) 호스트: 1번 자리 사람 (없으면 2번 자리 사람)
  const hostUid = s0 && here(s0) ? s0 : s1 && here(s1) ? s1 : null;
  const amHost = hostUid === myUid;
  if (amHost !== hostOn) {
    hostOn = amHost;
    setHostMode(amHost);
    getView().setHost(amHost);
    if (amHost) { host.setGame(match); host.start(lastMonsters()); } else host.stop();
  }

  // 3) 두 사람이 모이면 시작. 끝난 뒤에는 둘 다 "한 판 더"를 눌러야 새로 시작.
  if (amHost && s0 && s1 && here(s0) && here(s1) && !busy.start) {
    const ready = !match || (match.result && again[s0] === match.round && again[s1] === match.round);
    if (ready) {
      busy.start = true;
      startNew(s0, s1).catch(showError).finally(() => { busy.start = false; });
    }
  }
}

async function startNew(s0, s1) {
  const seed = 100000 + Math.floor(Math.random() * 900000);
  // 반반 확률로 한 명이 외계인. 대원은 외계인이 있는지 없는지 모른다.
  const alien = Math.random() < 0.5 ? (Math.random() < 0.5 ? s0 : s1) : "";
  const prevRound = match?.round || 0;
  const res = await commitGame((cur) => {
    if (cur && !cur.result) return;
    if ((cur?.round || 0) !== prevRound) return;
    return {
      round: prevRound + 1, seed, startAt: serverNow() + 5000, duration: DURATION,
      alien, base: 100, wave: 0, p: { 0: s0, 1: s1 },
    };
  });
  if (res?.committed) await clearRound();
}

// 외계인 지목: 맞으면 대원 승리, 틀리면 기지 -30%
function accuse() {
  const g = match;
  if (!g || g.result || !g.p) return Promise.resolve({ committed: false });
  const target = g.p["0"] === myUid ? g.p["1"] : g.p["0"];
  return commitGame((cur) => {
    if (!cur) return cur;
    if (cur.round !== g.round || cur.result || cur.accused?.[myUid]) return;
    const n = { ...cur, accused: { ...(cur.accused || {}), [myUid]: target } };
    const t = serverNow();
    if (cur.alien && cur.alien === target) n.result = { team: "humans", why: "found", by: myUid, at: t };
    else {
      n.base = Math.max(0, Math.round((cur.base - ACCUSE_COST) * 10) / 10);
      if (n.base <= 0) n.result = { team: cur.alien ? "alien" : "monsters", why: "base", at: t };
    }
    return n;
  });
}

/* ---------- 화면 바꾸기 ---------- */

function showLobby() {
  document.body.classList.remove("in-room");
  $("roomView").hidden = true;
  $("lobby").hidden = false;
  $("status").textContent = "방을 만들거나, 방 코드로 들어가세요.";
  view?.stop();
}
function showRoom(code, name) {
  document.body.classList.add("in-room");
  $("lobby").hidden = true;
  $("roomView").hidden = false;
  $("status").textContent = `"${name}" 별명으로 들어와 있어요.`;
  getView().start();
}

/* ---------- 방에 들어가기 ---------- */

async function enter(code, name) {
  clearError();
  $("status").textContent = "들어가는 중…";
  members = []; seats = {}; match = null; again = {}; roomCode = code;
  hostOn = false; host.stop(); host.setGame(null);
  const v = getView();
  v.reset(code, myUid);
  await joinRoom(code, name, {
    onMembers: (list) => { members = list; v.setPeople(list); coordinate(); },
    onSeats: (obj) => { seats = obj; v.setSeats(obj); coordinate(); },
    onGame: (g) => {
      match = g;
      v.setGame(g);
      if (hostOn) { const fresh = !host.game; host.setGame(g); if (fresh) host.adopt(lastMonsters()); }
      coordinate();
    },
    onPlayers: (obj) => v.setPlayers(obj),
    onMonsters: (obj) => v.setMonsters(obj),
    onShot: (s) => { v.addShot(s); if (hostOn) host.shot(s); },
    onScores: (obj) => v.setScores(obj),
    onAgain: (obj) => { again = obj; v.setAgain(obj); coordinate(); },
    onError: showError,
  });
  store(LAST_ROOM, code);
  store(LAST_NAME, name);
  showRoom(code, name);
}

/* ---------- 단추 ---------- */

$("createBtn").addEventListener("click", async () => {
  clearError();
  const btn = $("createBtn");
  btn.disabled = true;
  try {
    const code = await createRoom();
    $("newCode").innerHTML = `방 코드: <strong>${code}</strong> — 친구에게 알려 주고, 아래에서 들어가세요.`;
    $("newCode").hidden = false;
    $("codeInput").value = code;
    $("nameInput").focus();
  } catch (e) { showError(e); }
  btn.disabled = false;
});

$("codeInput").addEventListener("input", (e) => {
  e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
});

$("joinForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = $("codeInput").value.trim().toUpperCase();
  const name = $("nameInput").value.trim();
  if (!/^[A-Z0-9]{4}$/.test(code)) return showError("방 코드는 영어 대문자와 숫자 네 글자예요.");
  if (name.length < 1 || name.length > 10) return showError("별명은 1~10글자로 적어 주세요.");
  const btn = e.submitter;
  if (btn) btn.disabled = true;
  try { await enter(code, name); } catch (err) { showError(err); showLobby(); }
  if (btn) btn.disabled = false;
});

$("leaveBtn").addEventListener("click", async () => {
  host.stop(); hostOn = false;
  try { await releaseSeat(); } catch {}
  leaveRoom();
  roomCode = "";
  forget(LAST_ROOM);
  clearError();
  showLobby();
});

/* ---------- 시작 ---------- */

(async () => {
  try {
    myUid = await login();
  } catch (e) {
    $("status").textContent = "로그인하지 못했어요.";
    return showError(e);
  }
  $("nameInput").value = load(LAST_NAME);
  // 같은 브라우저로 돌아오면, 들어가 있던 방에 저절로 다시 들어간다.
  const last = load(LAST_ROOM);
  if (last) {
    $("codeInput").value = last;
    const name = await isMember(last);
    if (name) {
      try { return await enter(last, load(LAST_NAME) || name); }
      catch (e) { showError(e); }
    }
  }
  showLobby();
})();
