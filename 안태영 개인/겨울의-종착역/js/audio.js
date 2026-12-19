// 소리: 파일 없이 브라우저가 직접 만드는 효과음
'use strict';
const Snd = (() => {
  let ac = null, master = null, muted = false, nbuf = null;
  let ambNodes = [], ambTimer = null, ambKind = null;

  function ensure() {
    if (!ac) {
      try {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        master = ac.createGain();
        master.gain.value = muted ? 0 : 0.5;
        master.connect(ac.destination);
      } catch (e) { return null; }
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  function noiseBuffer() {
    if (nbuf) return nbuf;
    nbuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = nbuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return nbuf;
  }
  function tone(freq, dur, o = {}) {
    if (!ensure()) return;
    const t = ac.currentTime + (o.delay || 0);
    const osc = ac.createOscillator(), g = ac.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, t + dur);
    const v = o.vol == null ? 0.25 : o.vol;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + (o.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(o.dest || master);
    osc.start(t); osc.stop(t + dur + 0.05);
  }
  function noise(dur, o = {}) {
    if (!ensure()) return;
    const t = ac.currentTime + (o.delay || 0);
    const src = ac.createBufferSource(); src.buffer = noiseBuffer();
    const f = ac.createBiquadFilter();
    f.type = o.filter || 'bandpass';
    f.frequency.setValueAtTime(o.f || 1000, t);
    if (o.fTo) f.frequency.exponentialRampToValueAtTime(o.fTo, t + dur);
    f.Q.value = o.q || 1;
    const g = ac.createGain();
    const v = o.vol == null ? 0.2 : o.vol;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + (o.attack || 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }

  const SFX = {
    click() { tone(660, 0.06, { type: 'square', vol: 0.06 }); },
    select() { tone(520, 0.05, { type: 'square', vol: 0.07 }); tone(780, 0.07, { type: 'square', vol: 0.07, delay: 0.05 }); },
    ding(vol = 0.18) { tone(1046, 0.6, { vol }); tone(1568, 0.4, { vol: vol * 0.4 }); },
    rise() { noise(0.35, { f: 300, fTo: 2400, q: 3, vol: 0.25 }); tone(180, 0.25, { type: 'triangle', slideTo: 420, vol: 0.12 }); },
    blind() { for (let i = 0; i < 6; i++) noise(0.05, { f: 2500, q: 2, vol: 0.12, delay: i * 0.045 }); tone(140, 0.12, { type: 'square', vol: 0.05, delay: 0.28 }); },
    wrong() { tone(110, 0.9, { type: 'sawtooth', vol: 0.12 }); tone(116, 0.9, { type: 'sawtooth', vol: 0.12 }); },
    rewind() { tone(900, 0.8, { type: 'triangle', slideTo: 120, vol: 0.12 }); tone(120, 0.6, { type: 'triangle', slideTo: 900, vol: 0.1, delay: 0.7 }); for (let i = 0; i < 10; i++) tone(2000, 0.03, { type: 'square', vol: 0.04, delay: i * 0.12 }); },
    stamp() { tone(70, 0.3, { type: 'sine', vol: 0.5 }); noise(0.12, { f: 400, vol: 0.3 }); },
    brake() { noise(1.6, { f: 3200, fTo: 1800, q: 12, vol: 0.18 }); noise(1.6, { filter: 'lowpass', f: 200, vol: 0.4 }); },
    steam() { noise(1.6, { f: 4000, fTo: 1500, q: 0.7, vol: 0.18, attack: 0.2 }); },
    zap() { for (let i = 0; i < 8; i++) tone(80 + Math.random() * 900, 0.05, { type: 'square', vol: 0.08, delay: i * 0.06 }); },
    bell() { for (let i = 0; i < 14; i++) tone(1320, 0.09, { type: 'square', vol: 0.06, delay: i * 0.1 }); },
    hum() { tone(196, 1.4, { vol: 0.2, attack: 0.15 }); tone(392, 1.2, { vol: 0.05, attack: 0.2 }); },
    unlock() { tone(300, 0.06, { type: 'square', vol: 0.1 }); tone(200, 0.1, { type: 'square', vol: 0.1, delay: 0.12 }); noise(0.2, { f: 800, vol: 0.15, delay: 0.12 }); },
    pickup() { [523, 659, 784].forEach((f, i) => tone(f, 0.15, { type: 'triangle', vol: 0.12, delay: i * 0.07 })); },
    door() { noise(0.7, { filter: 'lowpass', f: 600, vol: 0.3 }); tone(90, 0.4, { type: 'square', vol: 0.08, delay: 0.5 }); },
    freeze() { for (let i = 0; i < 12; i++) tone(2400 + Math.random() * 1600, 0.08, { vol: 0.05, delay: i * 0.04 }); noise(0.4, { f: 6000, vol: 0.1 }); },
    ring() { for (let k = 0; k < 2; k++) for (let i = 0; i < 10; i++) { tone(440, 0.05, { type: 'sine', vol: 0.08, delay: k * 1.6 + i * 0.06 }); tone(480, 0.05, { type: 'sine', vol: 0.08, delay: k * 1.6 + i * 0.06 }); } },
    connect() { tone(1200, 0.04, { type: 'square', vol: 0.06 }); noise(0.15, { f: 3000, vol: 0.05, delay: 0.05 }); },
    creep() { noise(1.4, { f: 180, fTo: 900, q: 6, vol: 0.3, attack: 0.3 }); tone(70, 1.2, { type: 'sawtooth', slideTo: 45, vol: 0.12, attack: 0.2 }); for (let i = 0; i < 5; i++) noise(0.08, { f: 2200, q: 8, vol: 0.12, delay: 0.3 + i * 0.17 }); },
    hangup() { noise(0.06, { f: 1500, vol: 0.3 }); for (let i = 0; i < 3; i++) tone(480, 0.22, { type: 'sine', vol: 0.1, delay: 0.4 + i * 0.45 }); },
    error() { tone(880, 0.12, { type: 'square', vol: 0.07 }); tone(660, 0.2, { type: 'square', vol: 0.07, delay: 0.14 }); },
    shock() { tone(1600, 0.25, { type: 'sawtooth', slideTo: 400, vol: 0.1 }); noise(0.3, { f: 900, vol: 0.15 }); },
    whoosh() { noise(0.6, { f: 400, fTo: 3000, q: 1, vol: 0.15 }); },
  };

  function stopAmbient() {
    ambNodes.forEach(n => { try { n.stop(); } catch (e) {} });
    ambNodes = []; clearInterval(ambTimer); ambTimer = null; ambKind = null;
  }
  function loopNoise(filter, freq, vol) {
    const src = ac.createBufferSource(); src.buffer = noiseBuffer(); src.loop = true;
    const f = ac.createBiquadFilter(); f.type = filter; f.frequency.value = freq;
    const g = ac.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(master); src.start();
    ambNodes.push(src);
  }
  function ambient(kind) {
    if (kind === ambKind) return;
    if (!ensure()) return;
    stopAmbient(); ambKind = kind;
    if (kind === 'train') {
      loopNoise('lowpass', 110, 0.35);
      loopNoise('bandpass', 700, 0.02);
      ambTimer = setInterval(() => { // 덜컹-덜컹
        tone(55, 0.12, { type: 'square', vol: 0.05 });
        tone(50, 0.12, { type: 'square', vol: 0.05, delay: 0.18 });
      }, 1300);
    } else if (kind === 'wind') {
      loopNoise('bandpass', 450, 0.08);
      loopNoise('lowpass', 80, 0.12);
    }
  }
  function toggle() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.5;
    return !muted;
  }
  return {
    ensure, ambient, toggle,
    play(name, ...a) { if (SFX[name]) try { SFX[name](...a); } catch (e) {} },
  };
})();
