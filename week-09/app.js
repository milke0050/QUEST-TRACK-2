// app.js — 화면만 맡는다. 서버와 주고받는 일은 room.js 가 한다.
import { login, createRoom, joinRoom, isMember, leaveRoom, addOne } from "./room.js";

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

function store(key, value) { try { localStorage.setItem(key, value); } catch {} }
function load(key) { try { return localStorage.getItem(key) || ""; } catch { return ""; } }
function forget(key) { try { localStorage.removeItem(key); } catch {} }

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
  $("plusBtn").focus();
}

/* ---------- 방 사람 ---------- */

function renderPeople(members) {
  const list = [...members].sort((a, b) => (b.here - a.here) || a.name.localeCompare(b.name, "ko"));
  $("people").replaceChildren(...list.map((p) => {
    const li = document.createElement("li");
    li.className = p.here ? "here" : "away";
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.title = p.here ? "들어와 있음" : "나가 있음";
    const name = document.createElement("span");
    name.className = "pname";
    name.textContent = p.name + (p.me ? " (나)" : "");
    const state = document.createElement("span");
    state.className = "state";
    state.textContent = p.here ? "들어와 있음" : "나가 있음";
    li.append(dot, name, state);
    return li;
  }));
}

/* ---------- 숫자 (서버가 준 값만 보인다) ---------- */

function renderCount(n) {
  const el = $("count");
  el.textContent = n;
  el.classList.remove("bump");
  void el.offsetWidth; // 애니메이션 다시 시작
  el.classList.add("bump");
}

/* ---------- 방에 들어가기 ---------- */

async function enter(code, name) {
  clearError();
  $("status").textContent = "들어가는 중…";
  $("people").replaceChildren();
  $("count").textContent = "…";
  await joinRoom(code, name, {
    onMembers: renderPeople,
    onCount: renderCount,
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

// +1 — 누른 뒤 숫자는 서버가 받아 준 값이 돌아와야 바뀐다
$("plusBtn").addEventListener("click", async () => {
  clearError();
  try { await addOne(); } catch (e) { showError(e); }
});

$("leaveBtn").addEventListener("click", () => {
  leaveRoom();
  forget(LAST_ROOM);
  clearError();
  showLobby();
});

/* ---------- 시작 ---------- */

(async () => {
  try {
    await login();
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
