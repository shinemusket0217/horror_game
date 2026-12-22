// 잡혀서 죽을 때 나는 소리. H 패널 '사망 소리'에서 들어 보고 고른다 (소리 파일 없이 합성)
//   grab: 손이 뻗기 시작할 때부터 dur초 동안. 손은 TOUCH초에 얼굴에 닿는다. hidden = 숨어 있다 잡힘 (이미 조용하므로 첫 소리는 작게, 숨은 가까이)
//   end:  화면이 끊기는 순간부터
const TOUCH = 0.13;
const rnd = (lo, hi) => lo + Math.random() * (hi - lo);

let noiseBuf = null;
function noise(a) {
  if (!noiseBuf || noiseBuf.sampleRate !== a.sampleRate) {
    noiseBuf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = a.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  return src;
}
const filter = (a, type, freq, q = 1) => { const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; };
// [[시각, 값], …]을 잇는 곡선
function curve(param, t, keys) {
  param.setValueAtTime(keys[0][1], t + keys[0][0]);
  for (const [at, v] of keys.slice(1)) param.linearRampToValueAtTime(v, t + at);
}
// 잡음 한 줄기: freq와 gain은 숫자 또는 곡선
function air(a, t, out, { type = 'bandpass', freq, q = 1, gain, dur }) {
  const src = noise(a), f = filter(a, type, 1000, q), g = a.createGain();
  curve(f.frequency, t, Array.isArray(freq) ? freq : [[0, freq]]);
  curve(g.gain, t, Array.isArray(gain) ? gain : [[0, 0], [0.002, gain], [dur * 0.35, gain * 0.25], [dur, 0]]);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random()); src.stop(t + dur + 0.02);
}
// 낮게 떨어지는 '쿵'. 작은 스피커에서도 들리게 배음을 섞는다
function thump(a, t, out, { from = 120, to = 42, dur = 0.3, gain = 1, attack = 0.004 }) {
  for (const [k, amp] of [[1, 1], [2, 0.45], [3, 0.18]]) {
    const o = a.createOscillator(), g = a.createGain();
    o.frequency.setValueAtTime(from * k, t);
    o.frequency.exponentialRampToValueAtTime(to * k, t + dur * 0.6);
    curve(g.gain, t, [[0, 0], [attack, gain * amp], [dur * 0.4, gain * amp * 0.45], [dur, 0]]);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + dur + 0.02);
  }
}
// 심장: 쿵-쿵
function heart(a, t, out, gain) {
  thump(a, t, out, { from: 78, to: 46, dur: 0.17, gain, attack: 0.025 });
  thump(a, t + 0.17, out, { from: 66, to: 40, dur: 0.2, gain: gain * 0.7, attack: 0.025 });
}
// 살에 손이 닿는 '턱'
function slap(a, t, out, k) {
  thump(a, t, out, { from: 170, to: 48, dur: 0.24, gain: 0.9 * k });
  air(a, t, out, { freq: 620, q: 0.7, gain: 1.7 * k, dur: 0.09 });
  air(a, t, out, { freq: 2100, q: 0.8, gain: 0.5 * k, dur: 0.035 });
}
// 팔이 공기를 가르는 '훅'
const whoosh = (a, t, out, k) => air(a, t, out, { freq: [[0, 300], [TOUCH, 1500]], q: 0.8, gain: [[0, 0], [TOUCH * 0.9, 0.8 * k], [TOUCH + 0.02, 0]], dur: TOUCH + 0.03 });
// 뼈마디 '우드득'
function crack(a, t, out, k, n = 5) {
  for (let i = 0, at = t; i < n; i++, at += rnd(0.007, 0.026)) {
    const v = k * rnd(0.5, 1);
    air(a, at, out, { freq: rnd(900, 2600), q: 5, gain: 2.4 * v, dur: 0.018 });
    air(a, at, out, { freq: rnd(260, 420), q: 2.5, gain: 1.6 * v, dur: 0.03 });
  }
}
// 목 긁는 소리: 아주 느리게 떨리는 성대(초당 30~50번)가 목구멍과 입에서 울린다
function rattle(a, t, out, { dur, pitch, gain }) {
  const o = a.createOscillator(), wob = noise(a), wf = filter(a, 'lowpass', 14), wg = a.createGain(), env = a.createGain();
  o.type = 'sawtooth';
  curve(o.frequency, t, pitch);
  wg.gain.value = 60;                                  // 떨림의 빠르기가 제멋대로 흔들린다
  wob.connect(wf).connect(wg).connect(o.frequency);
  curve(env.gain, t, gain);
  for (const [f, q, amp] of [[480, 4, 2.6], [1080, 6, 2.2], [2450, 7, 1.3], [3500, 6, 0.5]]) o.connect(filter(a, 'highpass', 150)).connect(filter(a, 'bandpass', f, q)).connect(gainOf(a, amp)).connect(env);
  // 떨릴 때마다 새는 거친 숨
  const br = noise(a), bg = a.createGain(), depth = gainOf(a, 0.5);
  bg.gain.value = 0.35;
  o.connect(depth).connect(bg.gain);
  br.connect(filter(a, 'bandpass', 1700, 0.9)).connect(bg).connect(env);
  env.connect(out);
  for (const s of [o, wob, br]) { s.start(t); s.stop(t + dur + 0.02); }
}
const gainOf = (a, v) => { const g = a.createGain(); g.gain.value = v; return g; };
// 입이 틀어막힌 채 새는 소리 '읍'
function muffled(a, t, out, { dur, pitch, gain }) {
  const lp = filter(a, 'lowpass', 520, 0.8), env = a.createGain();
  curve(env.gain, t, [[0, 0], [dur * 0.2, gain], [dur * 0.7, gain * 0.7], [dur, 0]]);
  for (const [detune, amp] of [[-9, 0.35], [8, 0.35]]) {
    const o = a.createOscillator();
    o.type = 'sawtooth'; o.detune.value = detune;
    curve(o.frequency, t, [[0, pitch], [dur * 0.35, pitch * 1.22], [dur, pitch * 0.82]]);
    o.connect(gainOf(a, amp)).connect(lp);
    o.start(t); o.stop(t + dur + 0.02);
  }
  lp.connect(filter(a, 'peaking', 270, 2)).connect(env).connect(out);
  air(a, t, out, { freq: 750, q: 0.8, gain: [[0, 0], [dur * 0.3, gain * 0.55], [dur, 0]], dur });
}

const KINDS = {
  // 숨이 턱: '헉' 들이쉬던 숨이 '턱' 막히고, 귀까지 먹먹한 채 심장 소리만 남는다
  choke: {
    grab(a, t, out, dur, hidden) {
      air(a, t, out, { freq: [[0, 1000], [TOUCH, 2300]], q: 1.3, gain: [[0, 0], [0.03, 0.55], [TOUCH - 0.01, 1.1], [TOUCH, 0]], dur: TOUCH });
      whoosh(a, t, out, 0.6);
      slap(a, t + TOUCH, out, hidden ? 0.65 : 1.15);
      air(a, t + TOUCH, out, { type: 'lowpass', freq: 210, gain: [[0, 0], [0.05, 1.1], [dur - TOUCH, 1.5]], dur: dur - TOUCH });      // 먹먹함
      const k = hidden ? 1.25 : 1;
      muffled(a, t + 0.21, out, { dur: 0.2, pitch: 165, gain: 0.8 * k });
      muffled(a, t + 0.45, out, { dur: 0.24, pitch: 185, gain: 0.95 * k });
      crack(a, t + 0.3, out, 0.16, 3);
      heart(a, t + 0.2, out, 0.6); heart(a, t + 0.52, out, 0.8);
    },
    end(a, t, out) {
      thump(a, t, out, { from: 95, to: 34, dur: 0.6, gain: 0.9 });
      heart(a, t + 0.55, out, 0.8); heart(a, t + 1.3, out, 0.55); heart(a, t + 2.3, out, 0.3);     // 점점 느려지다 멎는다
      air(a, t + 0.75, out, { freq: [[0, 700], [1.2, 320]], q: 0.8, gain: [[0, 0], [0.25, 0.3], [1.3, 0]], dur: 1.3 });
    },
  },
  // 그 사람 소리: 귀 옆에서 목이 끓는 소리
  throat: {
    grab(a, t, out, dur, hidden) {
      whoosh(a, t, out, 0.8);
      slap(a, t + TOUCH, out, hidden ? 0.4 : 0.8);
      const ear = a.createStereoPanner(); ear.pan.value = 0.45; ear.connect(out);
      rattle(a, t, ear, { dur, pitch: [[0, 26], [0.2, 44], [0.5, 34], [dur, 62]], gain: [[0, 0], [0.08, 0.9], [0.3, 1.7], [dur - 0.01, 3], [dur, 0]] });
      air(a, t + 0.1, ear, { freq: [[0, 900], [dur - 0.1, 2700]], q: 1.6, gain: [[0, 0], [0.2, 0.35], [dur - 0.11, 1], [dur - 0.1, 0]], dur: dur - 0.1 });   // 거칠게 들이쉰다
    },
    end(a, t, out) {
      thump(a, t, out, { from: 90, to: 34, dur: 0.6, gain: 1 });
      const ear = a.createStereoPanner(); ear.pan.value = 0.45; ear.connect(out);
      rattle(a, t + 0.7, ear, { dur: 1.6, pitch: [[0, 34], [0.6, 24], [1.6, 13]], gain: [[0, 0], [0.15, 0.55], [0.9, 0.4], [1.6, 0]] });
    },
  },
  // 뼈와 살: 손가락이 우드득 감기며 조인다
  bone: {
    grab(a, t, out, dur, hidden) {
      whoosh(a, t, out, 0.8);
      slap(a, t + TOUCH, out, hidden ? 0.6 : 1.1);
      for (const [at, k, n] of [[0.03, 0.6, 3], [0.2, 1.1, 4], [0.29, 1.2, 4], [0.38, 1.5, 5], [0.5, 1.8, 6], [0.6, 2, 6]]) crack(a, t + at, out, k, n);
      // 살이 쥐어짜이며 끌리는 소리
      air(a, t + 0.18, out, { freq: [[0, 380], [dur - 0.18, 1100]], q: 3.5, gain: [[0, 0], [0.1, 0.45], [0.17, 0.15], [0.26, 0.6], [0.34, 0.2], [dur - 0.19, 0.8], [dur - 0.18, 0]], dur: dur - 0.18 });
    },
    end(a, t, out) {
      crack(a, t, out, 2.2, 8);
      thump(a, t + 0.02, out, { from: 110, to: 34, dur: 0.6, gain: 1.1 });
      crack(a, t + 0.75, out, 0.45, 4);
    },
  },
};

// 갑자기 커도 찢어지지 않게 눌러 주는 출구
export function deathBus(a, volume = 0.7) {
  const c = a.createDynamicsCompressor(), g = gainOf(a, volume);
  c.threshold.value = -14; c.knee.value = 8; c.ratio.value = 12; c.attack.value = 0.002; c.release.value = 0.12;
  g.connect(c).connect(a.destination);
  return g;
}
export const playGrab = (kind, a, t, out, dur, hidden) => KINDS[kind].grab(a, t, out, dur, hidden);
export const playEnd = (kind, a, t, out) => KINDS[kind].end(a, t, out);
export const isKind = (kind) => Object.hasOwn(KINDS, kind);
