// app.js — 화면만 맡는다. 서버와 주고받는 일은 chat.js 가 한다.
import {
  login, createRoom, joinRoom, isMember, sendMessage, leaveRoom,
  newRoundId, startRound, sendChunk, clearDrawing, claimWin,
} from "./chat.js";
import { normalize, answerHash, ANSWER_MAX } from "./game.js";
import { Board } from "./draw.js";

const $ = (id) => document.getElementById(id);
const LAST_ROOM = "week08-last-room";
const LAST_NAME = "week08-last-name";
const answerKey = (code, rid) => `week08-answer-${code}-${rid}`;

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

function store(key, value) { try { localStorage.setItem(key, value); } catch {} }
function load(key) { try { return localStorage.getItem(key) || ""; } catch { return ""; } }
function forget(key) { try { localStorage.removeItem(key); } catch {} }

/* ---------- 지금 상태 (모두 서버가 준 값) ---------- */

let myUid = "";
let roomCode = "";
let members = [];   // [{ uid, name, here, me }]
let scores = {};    // { uid: 점수 }
let round = null;   // 지금 문제

const board = new Board($("canvas"));

/* ---------- 화면 바꾸기 ---------- */

function showLobby() {
  $("roomView").hidden = true;
  $("lobby").hidden = false;
  $("status").textContent = "방을 만들거나, 방 코드로 들어가세요.";
}
function showRoom(code, name) {
  $("lobby").hidden = true;
  $("roomView").hidden = false;
  $("roomCode").textContent = code;
  $("status").textContent = `"${name}" 별명으로 들어와 있어요.`;
  $("textInput").focus();
}

/* ---------- 사람과 점수 ---------- */

function drawerHere() {
  if (!round) return false;
  if (round.drawer === myUid) return true;
  return !!members.find((m) => m.uid === round.drawer)?.here;
}

function renderPeople() {
  const list = members.map((m) => ({ ...m, score: scores[m.uid] || 0 }));
  list.sort((a, b) => (b.score - a.score) || (b.here - a.here) || a.name.localeCompare(b.name, "ko"));
  $("people").replaceChildren(...list.map((p) => {
    const li = document.createElement("li");
    li.className = p.here ? "here" : "away";
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.title = p.here ? "들어와 있음" : "나가 있음";
    const name = document.createElement("span");
    name.className = "pname";
    const drawing = round && !round.winner && round.drawer === p.uid ? " ✏️" : "";
    name.textContent = p.name + (p.me ? " (나)" : "") + drawing;
    const state = document.createElement("span");
    state.className = "state";
    state.textContent = p.here ? "들어와 있음" : "나가 있음";
    const score = document.createElement("span");
    score.className = "score";
    score.textContent = `${p.score}점`;
    li.append(dot, name, state, score);
    return li;
  }));
}

/* ---------- 문제와 그림판 ---------- */

function canAsk() {
  return !round || !!round.winner || round.drawer === myUid || !drawerHere();
}

function renderRound() {
  const info = $("roundInfo");
  const banner = $("banner");
  const mine = round && round.drawer === myUid;

  if (!round) {
    info.textContent = "아직 문제가 없어요. 누구나 문제를 낼 수 있어요.";
  } else if (round.winner) {
    info.textContent = `${round.winnerName} 님이 맞혔습니다! 정답: ${round.answer} · 누구나 새 문제를 낼 수 있어요.`;
  } else if (mine) {
    const answer = load(answerKey(roomCode, round.id));
    info.textContent = answer
      ? `내 문제: "${answer}" — 그림으로 알려 주세요. (${round.len}글자)`
      : `내 문제를 그리는 중이에요. (이 브라우저에는 정답이 남아 있지 않아요)`;
  } else if (!drawerHere()) {
    info.textContent = `${round.drawerName} 님이 나갔어요. 누구나 새 문제를 낼 수 있어요.`;
  } else {
    info.textContent = `${round.drawerName} 님이 그리는 중 · ${round.len}글자 · 대화창에 답을 쓰세요.`;
  }

  if (round?.winner) {
    banner.textContent = `${round.winnerName} 님이 맞혔습니다`;
    banner.hidden = false;
    addWinLine(round);
  } else {
    banner.hidden = true;
  }

  const ask = $("askBtn");
  ask.disabled = !canAsk();
  ask.textContent = mine && !round.winner ? "문제 바꾸기" : "문제 내기";
  if (ask.disabled) $("askForm").hidden = true;

  const drawing = !!(mine && !round.winner);
  board.setEnabled(drawing);
  $("tools").hidden = !drawing;
  renderPeople();
}

// 그림판 도구
const COLORS = ["#222222", "#e5383b", "#ff8c1a", "#f2c200", "#2fa84f", "#2f6fed", "#8a4fd8", "#8b5a2b", "#ffffff"];
const WIDTHS = [4, 10, 24];
function buildTools() {
  $("colors").replaceChildren(...COLORS.map((c) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch" + (c === board.color ? " on" : "");
    b.style.background = c;
    b.title = c === "#ffffff" ? "지우개(흰색)" : c;
    b.addEventListener("click", () => { board.color = c; buildTools(); });
    return b;
  }));
  $("widths").replaceChildren(...WIDTHS.map((w) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "width" + (w === board.width ? " on" : "");
    const dot = document.createElement("span");
    dot.style.width = dot.style.height = `${Math.max(4, w)}px`;
    b.append(dot);
    b.title = `굵기 ${w}`;
    b.addEventListener("click", () => { board.width = w; buildTools(); });
    return b;
  }));
}
board.width = 10;
buildTools();

board.onChunkReady = (chunk) => {
  if (!round || round.drawer !== myUid || round.winner) return;
  sendChunk(round.id, chunk).catch(showError);
};

/* ---------- 대화 ---------- */

const timeFmt = new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit" });

function insertByTime(el, at) {
  const ol = $("messages");
  const atBottom = ol.scrollHeight - ol.scrollTop - ol.clientHeight < 40;
  el.dataset.at = at;
  const after = [...ol.children].find((c) => Number(c.dataset.at) > at);
  ol.insertBefore(el, after || null);
  if (atBottom || el.classList.contains("mine")) ol.scrollTop = ol.scrollHeight;
}

function messageEl(m) {
  const li = document.createElement("li");
  li.dataset.id = m.id;
  li.dataset.at = m.at;
  if (m.mine) li.className = "mine";
  const head = document.createElement("div");
  head.className = "meta";
  const who = document.createElement("b");
  who.textContent = m.name;
  const when = document.createElement("time");
  when.textContent = typeof m.at === "number" ? timeFmt.format(new Date(m.at)) : "";
  head.append(who, when);
  const body = document.createElement("p");
  body.textContent = m.text;
  li.append(head, body);
  return li;
}

function addMessage(m) {
  if ($("messages").querySelector(`[data-id="${m.id}"]`)) return changeMessage(m);
  insertByTime(messageEl(m), m.at);
}
function changeMessage(m) {
  const old = $("messages").querySelector(`[data-id="${m.id}"]`);
  if (old) old.replaceWith(messageEl(m));
}
function removeMessage(id) {
  $("messages").querySelector(`[data-id="${id}"]`)?.remove();
}

// "(별명) 님이 맞혔습니다" 줄 — 문제마다 한 번
function addWinLine(r) {
  const id = `win-${r.id}`;
  if ($("messages").querySelector(`[data-id="${id}"]`)) return;
  const li = document.createElement("li");
  li.className = "system";
  li.dataset.id = id;
  const when = typeof r.wonAt === "number" ? ` · ${timeFmt.format(new Date(r.wonAt))}` : "";
  li.textContent = `🎉 ${r.winnerName} 님이 맞혔습니다 (정답: ${r.answer})${when}`;
  insertByTime(li, typeof r.wonAt === "number" ? r.wonAt : Date.now());
}

/* ---------- 방에 들어가기 ---------- */

async function enter(code, name) {
  clearError();
  $("status").textContent = "들어가는 중…";
  members = []; scores = {}; round = null; roomCode = code;
  $("people").replaceChildren();
  $("messages").replaceChildren();
  board.reset();
  const mark = (m) => ({ ...m, mine: m.uid === myUid });
  await joinRoom(code, name, {
    onMembers: (list) => { members = list; renderRound(); },
    onMessage: (m) => addMessage(mark(m)),
    onMessageChange: (m) => changeMessage(mark(m)),
    onMessageRemove: removeMessage,
    onRound: (r) => { round = r; renderRound(); },
    onScores: (s) => { scores = s; renderPeople(); },
    onChunk: (id, chunk) => board.addChunk(id, chunk),
    onChunkRemove: (id) => board.removeChunk(id),
    onDrawReset: () => board.reset(),
    onError: showError,
  });
  store(LAST_ROOM, code);
  store(LAST_NAME, name);
  showRoom(code, name);
  renderRound();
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

// 문제 내기
$("askBtn").addEventListener("click", () => {
  $("askForm").hidden = false;
  $("answerInput").value = "";
  $("answerInput").focus();
});
$("askCancel").addEventListener("click", () => { $("askForm").hidden = true; });
$("askForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const answer = $("answerInput").value.trim();
  const norm = normalize(answer);
  if (!norm) return showError("정답을 적어 주세요.");
  if (answer.length > ANSWER_MAX) return showError(`정답은 ${ANSWER_MAX}글자까지 적을 수 있어요.`);
  clearError();
  const btn = e.submitter;
  if (btn) btn.disabled = true;
  try {
    const rid = newRoundId();
    store(answerKey(roomCode, rid), answer); // 정답은 내 브라우저에만 둔다
    const hash = await answerHash(rid, norm);
    await startRound(rid, hash, [...norm].length);
    $("askForm").hidden = true;
  } catch (err) { showError(err); }
  if (btn) btn.disabled = false;
});

$("clearBtn").addEventListener("click", () => {
  if (!round || round.drawer !== myUid) return;
  clearDrawing(round.id).catch(showError);
});

// 대화 · 답 쓰기
$("sendForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("textInput");
  const text = input.value.trim();
  if (!text) return;
  if (text.length > 200) return showError("한 번에 200글자까지 보낼 수 있어요.");
  clearError();
  input.value = "";
  try {
    // 문제가 진행 중이면 먼저 정답인지 본다
    const r = round;
    const norm = normalize(text);
    if (r && !r.winner && norm && [...norm].length <= ANSWER_MAX) {
      const hash = await answerHash(r.id, norm);
      if (hash === r.hash) {
        if (r.drawer === myUid) {
          input.value = text;
          return showError("문제를 낸 사람은 정답을 대화창에 쓸 수 없어요.");
        }
        const result = await claimWin(r.id, hash, text);
        if (result === "late") showError("아쉬워요! 다른 사람이 먼저 맞혔어요.");
        if (result === "own") showError("문제를 낸 사람은 자기 문제를 맞힐 수 없어요.");
        return; // 정답은 대화창에 올리지 않는다 (다른 사람이 보고 따라 쓰지 않게)
      }
    }
    await sendMessage(text);
  } catch (err) { input.value = text; showError(err); }
});

$("leaveBtn").addEventListener("click", () => {
  leaveRoom();
  forget(LAST_ROOM);
  clearError();
  round = null;
  board.setEnabled(false);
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
