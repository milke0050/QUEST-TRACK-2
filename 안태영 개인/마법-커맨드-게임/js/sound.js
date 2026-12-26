/* =========================================================
 * sound.js — 아주 간단한 효과음 (파일 없이 브라우저가 직접 소리를 만듦)
 * 브라우저 규칙상 키를 한 번 누른 뒤부터 소리가 납니다.
 * ========================================================= */
const Sound = {
  ctx: null,
  muted: false,

  init() {
    if (this.ctx) return;
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; }
    if (!this.hurtEl) { this.hurtEl = new Audio(this.HURT_FILE); this.hurtEl.preload = 'auto'; } // 첫 피격 때 늦지 않게 미리 불러 둔다
    if (!this.bansheeEl) { this.bansheeEl = new Audio(this.BANSHEE_FILE); this.bansheeEl.preload = 'auto'; }
    if (!this.fireEl) { this.fireEl = new Audio(this.FIRE_FILE); this.fireEl.preload = 'auto'; }
    if (!this.windEl) { this.windEl = new Audio(this.WIND_FILE); this.windEl.preload = 'auto'; }
    if (!this.boltEl) { this.boltEl = new Audio(this.BOLT_FILE); this.boltEl.preload = 'auto'; }
    if (!this.waterEl) { this.waterEl = new Audio(this.WATER_FILE); this.waterEl.preload = 'auto'; }
  },

  // freq: 높이, dur: 길이(초), type: 소리 모양, vol: 크기, slide: 끝으로 갈수록 바뀌는 높이
  beep(freq = 440, dur = 0.08, type = 'square', vol = 0.05, slide = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  },

  later(ms, fn) { setTimeout(fn, ms); },

  success() { this.beep(660, 0.06); this.later(55, () => this.beep(990, 0.07)); },
  perfect() { this.beep(880, 0.05, 'triangle', 0.06); this.later(50, () => this.beep(1320, 0.09, 'triangle', 0.06)); },
  fail()    { this.beep(180, 0.15, 'sawtooth', 0.05, -80); },
  basic()   { this.beep(520, 0.04, 'square', 0.025); },
  combo()   { [523, 659, 784, 1046].forEach((f, i) => this.later(i * 60, () => this.beep(f, 0.12, 'triangle', 0.07))); },
  hit()     { this.beep(140, 0.06, 'square', 0.03, -50); },
  // 주인공 피격음: assets/audio/player-hit.mp3. 파일을 못 틀면 예전 '삐' 소리로 대신한다.
  HURT_FILE: 'assets/audio/player-hit.mp3',
  HURT_VOLUME: 0.7,
  hurtEl: null,
  hurt() {
    if (this.muted) return;
    if (!this.hurtEl) { this.hurtEl = new Audio(this.HURT_FILE); this.hurtEl.preload = 'auto'; }
    const a = this.hurtEl.cloneNode();   // 연달아 맞아도 겹쳐서 날 수 있게 복사해서 튼다
    a.volume = this.HURT_VOLUME;
    a.play().catch(() => this.beep(90, 0.22, 'sawtooth', 0.07, -40));
  },
  // 화염구 · 불씨 쏘는 소리: assets/audio/fireball-cast.mp3. 연달아 쏘면 겹쳐서 난다.
  FIRE_FILE: 'assets/audio/fireball-cast.mp3',
  FIRE_VOLUME: 0.5,
  fireEl: null,
  fireball() {
    if (this.muted) return;
    if (!this.fireEl) { this.fireEl = new Audio(this.FIRE_FILE); this.fireEl.preload = 'auto'; }
    const a = this.fireEl.cloneNode();
    a.volume = this.FIRE_VOLUME;
    a.play().catch(() => {});
  },
  // 바람칼 · 질풍 베기(바람 돌진) 소리: assets/audio/wind-blade.mp3. 연달아 쓰면 겹쳐서 난다.
  WIND_FILE: 'assets/audio/wind-blade.mp3',
  WIND_VOLUME: 0.5,
  windEl: null,
  windBlade() {
    if (this.muted) return;
    if (!this.windEl) { this.windEl = new Audio(this.WIND_FILE); this.windEl.preload = 'auto'; }
    const a = this.windEl.cloneNode();
    a.volume = this.WIND_VOLUME;
    a.play().catch(() => {});
  },
  // 번개 기술 소리: assets/audio/lightning.mp3. 연달아 쓰면 겹쳐서 난다.
  BOLT_FILE: 'assets/audio/lightning.mp3',
  BOLT_VOLUME: 0.5,
  boltEl: null,
  lightning(vol = this.BOLT_VOLUME) {
    if (this.muted) return;
    if (!this.boltEl) { this.boltEl = new Audio(this.BOLT_FILE); this.boltEl.preload = 'auto'; }
    const a = this.boltEl.cloneNode();
    a.volume = vol;
    a.play().catch(() => {});
  },
  // 물방울 · 빙결 해일 소리: assets/audio/water.mp3. 연달아 쓰면 겹쳐서 난다.
  WATER_FILE: 'assets/audio/water.mp3',
  WATER_VOLUME: 0.5,
  waterEl: null,
  water() {
    if (this.muted) return;
    if (!this.waterEl) { this.waterEl = new Audio(this.WATER_FILE); this.waterEl.preload = 'auto'; }
    const a = this.waterEl.cloneNode();
    a.volume = this.WATER_VOLUME;
    a.play().catch(() => {});
  },
  // 밴시 비명 (통곡 · 비명파): assets/audio/banshee-skill.mp3 (5초).
  // 쓸 때마다 처음부터 다시 튼다 (겹쳐 틀면 소리가 쌓여서 시끄러움).
  BANSHEE_FILE: 'assets/audio/banshee-skill.mp3',
  BANSHEE_VOLUME: 0.6,
  bansheeEl: null,
  bansheeSkill() {
    if (this.muted) return;
    if (!this.bansheeEl) { this.bansheeEl = new Audio(this.BANSHEE_FILE); this.bansheeEl.preload = 'auto'; }
    const a = this.bansheeEl;
    a.volume = this.BANSHEE_VOLUME;
    a.currentTime = 0;
    a.play().catch(() => {});
  },
  shatter() { [1400, 900, 600, 300].forEach((f, i) => this.later(i * 40, () => this.beep(f, 0.08, 'sawtooth', 0.05))); },
  tick()    { this.beep(1500, 0.025, 'sine', 0.03); },
  tool()    { this.beep(700, 0.1, 'sine', 0.06, 300); },
  wail()    { this.beep(950, 0.7, 'sawtooth', 0.05, -650); },
  boom()    { this.beep(80, 0.3, 'sawtooth', 0.08, -40); },
  levelUp() { [660, 880, 1100].forEach((f, i) => this.later(i * 80, () => this.beep(f, 0.1, 'triangle', 0.06))); },
};

/* =========================================================
 * Music — 배경음악
 *  title : 타이틀(인트로)·능력 선택 화면  (assets/audio/title-bgm.mp3 : The Ancient Gate)
 *  boss  : 밴시 보스전                    (assets/audio/boss-bgm.mp3  : Crypt Annihilation)
 *  shop  : 고블린 상점 화면               (assets/audio/shop-bgm.mp3  : Goblin Market Menu)
 *  game  : 기본 BGM (던전 방·연습장)     (assets/audio/game-bgm.mp3  : Stone Vault Echoes)
 * 한 번에 한 곡만. 다른 곡을 틀면 앞 곡은 서서히 꺼진다.
 * 브라우저는 사용자가 클릭·키를 누르기 전엔 소리를 막아서, 막히면 첫 입력 때 틀어 준다.
 * ========================================================= */
const Music = {
  VOLUME: 0.5,
  TRACKS: { title: 'assets/audio/title-bgm.mp3', boss: 'assets/audio/boss-bgm.mp3', shop: 'assets/audio/shop-bgm.mp3', game: 'assets/audio/game-bgm.mp3' },
  els: {},
  current: null,    // 지금 나와야 하는 곡 이름 (없으면 null)
  fades: {},

  el(key) {
    if (!this.els[key]) { const a = new Audio(this.TRACKS[key]); a.loop = true; this.els[key] = a; }
    return this.els[key];
  },

  play(key) {
    if (this.current && this.current !== key) this.fadeOut(this.current, 0.6);
    this.current = key;
    const a = this.el(key);
    clearInterval(this.fades[key]);
    a.volume = this.VOLUME;
    if (!a.paused) return;
    a.currentTime = 0;
    a.play().catch(() => {
      // 자동 재생이 막힘 → 첫 클릭/키 입력 때 다시 시도
      const retry = () => {
        window.removeEventListener('pointerdown', retry);
        window.removeEventListener('keydown', retry);
        if (this.current === key && a.paused) a.play().catch(() => {});
      };
      window.addEventListener('pointerdown', retry);
      window.addEventListener('keydown', retry);
    });
  },
  playTitle() { this.play('title'); },

  // 지금 곡을 sec 초 동안 서서히 줄이고 멈춘다
  stop(sec = 0.6) {
    if (this.current) this.fadeOut(this.current, sec);
    this.current = null;
  },

  fadeOut(key, sec) {
    const a = this.els[key];
    if (!a || a.paused) return;
    clearInterval(this.fades[key]);
    const step = a.volume / Math.max(1, sec / 0.05);
    this.fades[key] = setInterval(() => {
      a.volume = Math.max(0, a.volume - step);
      if (a.volume <= 0) {
        clearInterval(this.fades[key]);
        a.pause(); a.currentTime = 0; a.volume = this.VOLUME;
      }
    }, 50);
  },
};