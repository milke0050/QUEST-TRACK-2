/* =========================================================
 * shop.js — 상점 화면
 *  상점방에 들어가면 방 대신 고블린 상점 그림이 나온다.
 *  그림 속 계산대의 네모 상자 5칸에 물건이 놓이고, 골라서 살 수 있다.
 *
 *  그림 (원본: assets/reference/shop-sheet-original.png, 2×2 칸 4장)
 *   - shop_bg.jpg     : 0번 칸 한 장을 고정 배경으로 (계산대·벽·횃불이 흔들리지 않게)      [A]
 *   - shop_goblin.png : 4칸에서 고블린만 오려 낸 4프레임. 고블린이 앉은 나무상자를 기준으로
 *                       위치를 맞춰서 몸통은 가만히 있고 팔·얼굴만 움직인다              [B]
 *   - shop_goblin_parts.png : 위 그림에서 배경과 같은 부분(벽)을 투명하게 지운 것 — 화면에는 이걸 쓴다.
 *                       프레임이 바뀌어도 벽은 배경 그림 그대로라서 일렁이지 않는다
 *   두 그림 모두 가로 1600px 기준으로 부드럽게 키우고 윤곽을 선명하게 했다.
 *   - shop_goblin_coin.png : 동전 던지기 16프레임 (원본: assets/reference/shop-goblin-coin-sheet-original.png, 4×4 칸).
 *                       칸마다 왼쪽(고블린·나무상자·통·횃불)만 잘라 오른쪽 끝을 부드럽게 투명하게 했다.
 *                       배경 위 왼쪽에 통째로 덮어서 몇 초마다 한 번 재생한다                  [E]
 *  움직임
 *   - 프레임은 겹치지 않고 딱 끊어 바꾸고, 가까운 자세끼리 잇는다                       [C]
 *   - 눈 깜빡임 · 횃불 불빛 깜빡임 · 떠다니는 먼지 (코드로 만든 작은 움직임)             [D]
 *
 *  조작: ← → (또는 1~5, 마우스) 고르기 · F / Enter 구매 · Esc 나가기 (들어온 방으로 돌아감)
 * ========================================================= */
const SHOP_SCENE = {
  bg: 'assets/images/shop_bg.jpg',
  // 배경 그림에 이미 앉은 고블린(0번 자세)이 그려져 있어서, 0번 프레임은 비어 있고
  // 1~3번 프레임은 배경과 달라진 부분(팔·얼굴 등)만 남기고 벽은 투명하게 지웠다
  goblin: 'assets/images/shop_goblin_parts.png',
  fw: 687, fh: 247,                            // 원래 그림 크기 — 아래 좌표는 모두 이 크기 기준
  gob: [45, 16, 217, 231],                     // 고블린 그림이 놓일 자리 (x, y, 너비, 높이)
  frames: 4,
  // 프레임: 0 앉아 있기 · 1 손 내밀며 말하기 · 2 찡그리며 손 들기 · 3 웃으며 손 들기
  // 가까운 자세끼리 잇는다 (앉기↔말하기, 손 들기 찡그림↔웃음) [프레임, 초]
  idle: [[0, 2.2], [1, 1.1], [0, 2.6], [2, 0.5], [3, 1.1], [2, 0.3]],
  // 눈 자리 (고블린 그림 안 좌표: x, y, 너비, 높이) — 프레임마다 [왼눈, 오른눈]
  eyes: [
    [[102, 67, 17, 11], [136, 69, 8, 8]],
    [[102, 66, 17, 11], [136, 69, 8, 8]],
    [[96, 59, 18, 11], [129, 62, 10, 8]],
    [[94, 59, 17, 10], [126, 61, 8, 8]],
  ],
  torches: [[16, 46], [270, 45]],              // 횃불 불꽃 가운데
  // 동전 던지기 [E]: 왼쪽 0 ~ w 까지 덮는다. every = 다음 던지기까지 [최소, 최대] 초, fade = 나타나고 사라지는 시간
  coin: { src: 'assets/images/shop_goblin_coin.png', frames: 16, fps: 10, w: 255.8, first: [3, 5], every: [8, 12], fade: 0.15 },
  // 계산대 상자 5칸 (x, y, 너비, 높이)
  boxes: [[318, 182, 45, 43], [386, 182, 45, 43], [454, 183, 45, 43], [524, 183, 45, 42], [593, 182, 45, 43]],
};

const Shop = {
  sel: 0, msg: '', msgColor: '#c9cbe0',
  seqI: 0, seqT: 0,       // idle 순서 어디쯤인지
  reaction: null,         // { f, t } 사거나 못 살 때 잠깐 보여 줄 표정
  shown: -1,              // 지금 보이는 프레임
  time: 0,
  blinkIn: 2, blinkT: 0,  // 다음 눈 깜빡임까지 남은 시간 / 감고 있는 시간
  flickerT: 0,
  dust: [],
  coinIn: 4, coinT: -1,   // 다음 동전 던지기까지 남은 시간 / 던지는 중이면 0부터 흐른 시간

  items() { return G.room.props.filter(p => p.kind === 'shop'); },
  pct(v, total) { return (v / total * 100).toFixed(3) + '%'; },

  open(G, fromDir) {
    G.state = 'shop';
    G.shopFrom = fromDir;
    G.banner = null;
    this.sel = 0; this.seqI = 0; this.seqT = 0; this.reaction = null; this.shown = -1;
    this.time = 0; this.blinkIn = 1.5 + Math.random() * 2; this.blinkT = 0;
    const C = SHOP_SCENE.coin;
    this.coinIn = C.first[0] + Math.random() * (C.first[1] - C.first[0]); this.coinT = -1;
    this.msg = '"어서 와, 마법사. 좋은 물건 많아."'; this.msgColor = '#b6f07a';
    Music.play('shop');   // 상점 BGM (Goblin Market Menu)
    this.build();
    this.render();
    this.tick(0);
  },

  // 장면(그림 층들)은 한 번만 만든다 — 다시 만들면 움직임이 끊기므로
  build() {
    const S = SHOP_SCENE, P = (v, t) => this.pct(v, t);
    const [gx, gy, gw, gh] = S.gob;
    // 횃불은 불빛(빛 번짐)만 겹쳐서 깜빡인다 — 배경 조각을 늘였다 줄이면 벽까지 일렁여서 쓰지 않는다
    const torches = S.torches.map(([x, y], i) => `
      <div class="shop-glow" id="shopGlow${i}" style="left:${P(x, S.fw)};top:${P(y, S.fh)}"></div>`).join('');
    Overlay.show(`
      <div class="shop-scene" id="shopScene" style="aspect-ratio:${S.fw}/${S.fh};background-image:url('${S.bg}')">
        ${torches}
        <div class="shop-goblin" id="shopGoblin" style="left:${P(gx, S.fw)};top:${P(gy, S.fh)};width:${P(gw, S.fw)};height:${P(gh, S.fh)};background-image:url('${S.goblin}')">
          <i class="shop-lid" id="shopLid0"></i><i class="shop-lid" id="shopLid1"></i>
        </div>
        <div class="shop-coin" id="shopCoin" style="width:${P(S.coin.w, S.fw)};background-image:url('${S.coin.src}');background-size:${S.coin.frames * 100}% 100%"></div>
        <div id="shopDust"></div>
        <div id="shopSlots"></div>
      </div>
      <div class="shop-info" id="shopInfo"></div>`);
    overlayEl.className = 'shop-mode';
    // 먼지: 횃불 빛 속에서 천천히 떠오르는 작은 점들
    const box = document.getElementById('shopDust');
    this.dust = [];
    for (let i = 0; i < 16; i++) {
      const el = document.createElement('i'); el.className = 'shop-dust'; box.appendChild(el);
      this.dust.push(this.newDust(el, true));
    }
  },
  newDust(el, anywhere) {
    const S = SHOP_SCENE;
    return { el, x: Math.random() * S.fw * 0.5, y: anywhere ? Math.random() * S.fh : S.fh * (0.75 + Math.random() * 0.25),
      vx: (Math.random() - 0.5) * 4, vy: -(3 + Math.random() * 6), life: 0, max: 4 + Math.random() * 5, size: 1 + Math.random() };
  },

  // 물건 칸과 아래 설명 칸만 다시 그린다 (구매·선택이 바뀔 때)
  render() {
    const S = SHOP_SCENE, items = this.items(), P = (v, t) => this.pct(v, t);
    document.getElementById('shopSlots').innerHTML = S.boxes.map(([x, y, w, h], i) => {
      const pr = items[i];
      const pos = `left:${P(x, S.fw)};top:${P(y, S.fh)};width:${P(w, S.fw)};height:${P(h, S.fh)}`;
      if (!pr) return `<div class="shop-slot empty" style="${pos}"></div>`;
      const it = pr.item, price = shopPrice(G, it);
      const cls = ['shop-slot', i === this.sel ? 'sel' : '', pr.sold ? 'sold' : '', !pr.sold && G.run.coins < price ? 'poor' : ''].join(' ');
      return `<button class="${cls}" style="${pos};--c:${it.color || '#fff'}" onmouseenter="Shop.select(${i})" onclick="Shop.select(${i}); Shop.buy()">
          <span class="icon">${shopIcon(it)}</span>
        </button>
        <div class="shop-price ${pr.sold ? 'sold' : ''}" style="left:${P(x - 6, S.fw)};top:${P(y + h + 1, S.fh)};width:${P(w + 12, S.fw)}">${pr.sold ? '판매됨' : '🪙' + price}</div>`;
    }).join('');

    const pr = items[this.sel];
    let detail = '<p class="small">빈 칸이에요.</p>';
    if (pr) {
      const it = pr.item, price = shopPrice(G, it);
      const owned = it.kind === 'spell' && G.player.spells.includes(it.id);
      detail = `
        <div class="shop-tag" style="color:${it.color || '#fff'}">${it.tag || ''}</div>
        <div class="shop-name">${it.title}${it.cmd ? ` <span class="shop-cmd">${it.cmd}</span>` : ''}</div>
        <div class="shop-desc">${it.desc}</div>
        <div class="shop-cost">${pr.sold ? '<span class="bad">판매됨</span>' : owned ? '<span class="bad">이미 가진 마법</span>'
          : `가격 <b style="color:${G.run.coins >= price ? '#ffe04a' : '#ff7d7d'}">🪙${price}</b>`}</div>`;
    }
    document.getElementById('shopInfo').innerHTML = `
        <div class="shop-left">
          <div class="shop-title">고블린 상점</div>
          <div class="shop-coins">🪙 <b>${G.run.coins}</b></div>
          <div class="shop-msg" style="color:${this.msgColor}">${this.msg}</div>
        </div>
        <div class="shop-detail">${detail}</div>
        <div class="shop-btns">
          <button onclick="Shop.buy()">구매 (F)</button>
          <button onclick="Shop.leave()">나가기 (Esc)</button>
          <p class="small">← → 또는 1~5 로 고르기</p>
        </div>`;
  },

  // 지금 보여야 할 프레임: 반응(표정)이 있으면 그것, 없으면 idle 순서
  targetFrame(dt) {
    if (this.reaction) {
      this.reaction.t -= dt;
      if (this.reaction.t > 0) return this.reaction.f;
      this.reaction = null;
      this.seqI = 0; this.seqT = 0;      // 반응이 끝나면 앉아 있기부터 다시
    }
    const seq = SHOP_SCENE.idle;
    this.seqT += dt;
    while (this.seqT >= seq[this.seqI][1]) { this.seqT -= seq[this.seqI][1]; this.seqI = (this.seqI + 1) % seq.length; }
    return seq[this.seqI][0];
  },

  // 매 프레임 (main.js 에서 부른다)
  tick(dt) {
    const S = SHOP_SCENE;
    const gob = document.getElementById('shopGoblin');
    if (!gob) return;
    this.time += dt;

    // [C] 프레임: 딱 끊어서 바꾼다
    const f = this.targetFrame(dt);
    if (f !== this.shown) {
      this.shown = f;
      gob.style.backgroundPosition = `${(f / (S.frames - 1) * 100).toFixed(3)}% 0`;
      // 눈꺼풀 자리도 이 프레임의 눈에 맞춘다
      S.eyes[f].forEach(([x, y, w, h], i) => {
        const lid = document.getElementById('shopLid' + i);
        lid.style.cssText = `left:${this.pct(x, S.gob[2])};top:${this.pct(y, S.gob[3])};width:${this.pct(w, S.gob[2])};height:${this.pct(h, S.gob[3])}`;
      });
    }

    // [D] 눈 깜빡임: 2~5초마다 0.13초 감기 (가끔 두 번 연달아)
    if (this.blinkT > 0) {
      this.blinkT -= dt;
      if (this.blinkT <= 0) gob.classList.remove('blink');
    } else if ((this.blinkIn -= dt) <= 0) {
      gob.classList.add('blink');
      this.blinkT = 0.13;
      this.blinkIn = Math.random() < 0.2 ? 0.25 : 2 + Math.random() * 3;
    }

    // [D] 횃불: 0.07초마다 불빛 세기를 조금씩 바꾼다 (벽 그림은 움직이지 않음)
    if ((this.flickerT -= dt) <= 0) {
      this.flickerT = 0.06 + Math.random() * 0.05;
      S.torches.forEach((_, i) => {
        document.getElementById('shopGlow' + i).style.opacity = (0.55 + Math.random() * 0.45).toFixed(2);
      });
    }

    // [E] 동전 던지기: 몇 초마다 한 번, 16프레임을 재생하고 다시 원래 고블린으로
    const C = S.coin, coin = document.getElementById('shopCoin');
    if (this.coinT < 0) {
      if ((this.coinIn -= dt) <= 0) this.coinT = 0;
    }
    if (this.coinT >= 0) {
      this.coinT += dt;
      const playT = this.coinT - C.fade, len = C.frames / C.fps;
      const cf = Math.max(0, Math.min(C.frames - 1, Math.floor(playT * C.fps)));
      const op = Math.min(1, this.coinT / C.fade, (len + 2 * C.fade - this.coinT) / C.fade);
      coin.style.opacity = Math.max(0, op).toFixed(2);
      coin.style.backgroundPosition = `${(cf / (C.frames - 1) * 100).toFixed(3)}% 0`;
      if (this.coinT >= len + 2 * C.fade) {
        coin.style.opacity = 0; this.coinT = -1;
        this.coinIn = C.every[0] + Math.random() * (C.every[1] - C.every[0]);
      }
    }

    // [D] 먼지
    for (const d of this.dust) {
      d.life += dt; d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.life > d.max || d.y < 0) Object.assign(d, this.newDust(d.el, false));
      const a = Math.min(1, d.life / 1, (d.max - d.life) / 1) * 0.7;
      d.el.style.cssText = `left:${this.pct(d.x, S.fw)};top:${this.pct(d.y, S.fh)};opacity:${a.toFixed(2)};transform:scale(${d.size.toFixed(2)})`;
    }
  },

  // 고블린 표정 반응: 3 = 웃음(구매), 2 = 찡그림(코인 부족)
  react(f, sec) { this.reaction = { f, t: sec }; },

  select(i) {
    if (i === this.sel || i < 0 || i >= SHOP_SCENE.boxes.length) return;
    this.sel = i;
    Sound.tick();
    this.render();
  },
  move(d) { this.select((this.sel + d + SHOP_SCENE.boxes.length) % SHOP_SCENE.boxes.length); },

  buy() {
    const pr = this.items()[this.sel];
    if (!pr || pr.sold) return;
    const it = pr.item, price = shopPrice(G, it);
    if (it.kind === 'spell' && G.player.spells.includes(it.id)) { this.react(2, 1.2); this.say('"그건 이미 가졌잖아."', '#ff9a9a'); Sound.fail(); return; }
    if (G.run.coins < price) { this.react(2, 1.2); this.say(`"코인이 모자라. ${price}개는 있어야 해."`, '#ff9a9a'); Sound.fail(); return; }
    G.run.coins -= price;
    it.apply();
    pr.sold = true;
    this.react(3, 1.4);
    Sound.combo();
    this.say(`${it.title} 구매! "고마워, 또 와."`, '#9dffb0');
  },
  say(text, color) { this.msg = text; this.msgColor = color; this.render(); },

  // 나가기: 들어온 문 쪽 방으로 돌아간다
  leave() {
    if (!G || G.state !== 'shop') return;
    Overlay.hide();
    Music.play('game');   // 상점을 나가면 상점 BGM 을 서서히 끄고 기본 BGM 으로
    G.state = 'play';
    const back = G.shopFrom && neighborRoom(G, G.room, G.shopFrom);
    if (back) enterRoom(G, back, OPP[G.shopFrom]);
  },

  // 키보드 (main.js 의 매 프레임에서 부른다)
  keys() {
    if (wasPressed('ArrowLeft') || wasPressed('KeyA')) this.move(-1);
    if (wasPressed('ArrowRight') || wasPressed('KeyD')) this.move(1);
    for (let i = 1; i <= 5; i++) if (wasPressed('Digit' + i)) this.select(i - 1);
    if (wasPressed('KeyF') || wasPressed('Enter') || wasPressed('Space')) this.buy();
  },
};

// 상자 안에 그릴 그림(아이콘)
function shopIcon(it) {
  if (it.kind === 'spell') return ELEMENTS[SPELL_MAP[it.id].element].icon;
  if (it.kind === 'passive') return PASSIVES[it.id].icon;
  if (it.kind === 'active') return ACTIVES[it.id].icon;
  return it.icon || (it.title || '?').split(' ')[0];
}

// 그림 미리 불러오기 (상점에 처음 들어갈 때 깜빡이지 않게)
new Image().src = SHOP_SCENE.bg;
new Image().src = SHOP_SCENE.goblin;
new Image().src = SHOP_SCENE.coin.src;
