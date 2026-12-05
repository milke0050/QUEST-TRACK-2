// draw.js — 그림판 화면. 서버와 주고받지 않는다.
// 그리는 손의 움직임은 조각으로 묶어 바깥(app.js → chat.js)에 넘기고,
// 캔버스에는 서버가 받아 준 조각만 그린다.

export const W = 1000;
export const H = 700;
const FLUSH_MS = 50; // 이만큼마다 그린 점을 한 조각으로 보낸다

export class Board {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    canvas.width = W;
    canvas.height = H;
    this.chunks = new Map(); // id → 조각 (받은 순서대로)
    this.enabled = false;
    this.color = "#222222";
    this.width = 6;
    this.onChunkReady = null;
    this.stroke = null;
    this.clear();

    canvas.addEventListener("pointerdown", (e) => this.down(e));
    canvas.addEventListener("pointermove", (e) => this.move(e));
    canvas.addEventListener("pointerup", () => this.up());
    canvas.addEventListener("pointercancel", () => this.up());
    canvas.addEventListener("lostpointercapture", () => this.up());
  }

  /* --- 서버가 받아 준 조각 그리기 --- */

  clear() {
    this.ctx.fillStyle = "#ffffff";
    this.ctx.fillRect(0, 0, W, H);
  }

  reset() {
    this.chunks.clear();
    this.clear();
  }

  addChunk(id, chunk) {
    if (this.chunks.has(id)) return;
    this.chunks.set(id, chunk);
    this.paint(chunk);
  }

  removeChunk(id) {
    if (!this.chunks.delete(id)) return;
    this.clear();
    for (const c of this.chunks.values()) this.paint(c);
  }

  paint(chunk) {
    const pts = String(chunk?.p || "").trim().split(" ").filter(Boolean).map((s) => s.split(",").map(Number));
    if (!pts.length) return;
    const ctx = this.ctx;
    ctx.strokeStyle = ctx.fillStyle = chunk.c || "#222222";
    ctx.lineWidth = Number(chunk.w) || 6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0][0], pts[0][1], ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }

  /* --- 그리는 사람의 손 움직임 --- */

  setEnabled(on) {
    this.enabled = on;
    this.canvas.classList.toggle("can-draw", on);
    if (!on) this.up();
  }

  point(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * W);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * H);
    return [Math.max(0, Math.min(W, x)), Math.max(0, Math.min(H, y))];
  }

  down(e) {
    if (!this.enabled) return;
    e.preventDefault();
    this.canvas.setPointerCapture(e.pointerId);
    const p = this.point(e);
    this.stroke = { c: this.color, w: this.width, pts: [p], last: p, sentAny: false };
    this.timer = setInterval(() => this.flush(false), FLUSH_MS);
  }

  move(e) {
    const s = this.stroke;
    if (!s) return;
    const p = this.point(e);
    if (Math.hypot(p[0] - s.last[0], p[1] - s.last[1]) < 2) return;
    s.pts.push(p);
    s.last = p;
  }

  up() {
    if (!this.stroke) return;
    clearInterval(this.timer);
    this.flush(true);
    this.stroke = null;
  }

  // 모인 점을 한 조각으로 보낸다. 다음 조각은 이번 마지막 점에서 이어 그린다.
  flush(final) {
    const s = this.stroke;
    if (!s) return;
    const enough = s.pts.length >= 2 || (final && !s.sentAny);
    if (!enough) return;
    const chunk = { c: s.c, w: s.w, p: s.pts.map((p) => p.join(",")).join(" ") };
    s.sentAny = true;
    s.pts = [s.last];
    this.onChunkReady?.(chunk);
  }
}
