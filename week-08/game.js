// game.js — 그림 맞히기 규칙에 쓰는 작은 도우미. (서버와 주고받지 않는다)

// 답 비교용: 띄어쓰기를 없애고, 영어는 소문자로 바꾼다. "사 과" = "사과", "Apple" = "apple"
export function normalize(text) {
  return String(text).normalize("NFC").toLowerCase().replace(/\s+/g, "");
}

// 답은 그대로 두지 않고 "문제 번호 + 답"을 섞은 값(SHA-256)으로만 방에 둔다.
export async function answerHash(roundId, normalized) {
  const bytes = new TextEncoder().encode(`${roundId}:${normalized}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const ANSWER_MAX = 20;
