// 잡혀서 죽을 때 나는 소리. H 패널 '사망 소리'에서 들어 보고 고른다 (목소리, 숨, 뼈 소리는 sounds/ 폴더의 녹음)
//   grab: 손이 뻗기 시작할 때부터 dur초 동안. 손은 TOUCH초에 얼굴에 닿는다. hidden = 숨어 있다 잡힘 (이미 조용하므로 첫 소리는 작게, 숨은 가까이)
//   end:  화면이 끊기는 순간부터
import { sample } from './samples.js';

const TOUCH = 0.13;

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
  if (sample(a, t, out, 'hit', { gain: 1.6 * k })) { thump(a, t, out, { from: 150, to: 48, dur: 0.2, gain: 0.45 * k }); return; }
  thump(a, t, out, { from: 170, to: 48, dur: 0.24, gain: 0.9 * k });
  air(a, t, out, { freq: 620, q: 0.7, gain: 1.7 * k, dur: 0.09 });
  air(a, t, out, { freq: 2100, q: 0.8, gain: 0.5 * k, dur: 0.035 });
}
// 팔이 공기를 가르는 '훅'
const whoosh = (a, t, out, k) => air(a, t, out, { freq: [[0, 300], [TOUCH, 1500]], q: 0.8, gain: [[0, 0], [TOUCH * 0.9, 0.8 * k], [TOUCH + 0.02, 0]], dur: TOUCH + 0.03 });
const gainOf = (a, v) => { const g = a.createGain(); g.gain.value = v; return g; };
// 화면이 끊기는 '쿵'
function cutoff(a, t, out, k) {
  if (sample(a, t, out, 'boom', { gain: 1.5 * k })) thump(a, t, out, { from: 95, to: 34, dur: 0.6, gain: 0.45 * k });
  else thump(a, t, out, { from: 95, to: 34, dur: 0.6, gain: k });
}

const KINDS = {
  // 숨이 턱: '헉' 들이쉬던 숨이 '턱' 막히고, 입이 틀어막힌 채 컥컥거리다 심장 소리만 남는다
  choke: {
    grab(a, t, out, dur, hidden) {
      sample(a, t, out, 'gasp', { from: 0.02, rate: 1.1, gain: 1.1, dur: TOUCH + 0.02, fade: 0.02 });
      whoosh(a, t, out, 0.5);
      slap(a, t + TOUCH, out, hidden ? 0.7 : 1.15);
      const k = hidden ? 1.25 : 1;
      sample(a, t + TOUCH + 0.07, out, 'choke', { gain: 1.5 * k, low: 1500, dur: dur - TOUCH - 0.07 });
      heart(a, t + 0.2, out, 0.4); heart(a, t + 0.52, out, 0.55);
    },
    end(a, t, out) {
      cutoff(a, t, out, 0.9);
      sample(a, t + 0.35, out, 'choke3', { gain: [[0, 0.9], [1, 0.35]], low: 800, rate: 0.92, fade: 0.3 });
      heart(a, t + 0.6, out, 0.7); heart(a, t + 1.35, out, 0.5); heart(a, t + 2.35, out, 0.28);     // 점점 느려지다 멎는다
    },
  },
  // 그 사람 소리: 귀 옆에서 목이 끓는 소리
  throat: {
    grab(a, t, out, dur, hidden) {
      const ear = a.createStereoPanner(); ear.pan.value = 0.4; ear.connect(out);
      whoosh(a, t, out, 0.8);
      slap(a, t + TOUCH, out, hidden ? 0.5 : 0.85);
      sample(a, t, ear, 'rattle', { rate: 0.8, gain: [[0, 0.35], [0.25, 0.8], [dur - 0.05, 1.5]], dur, fade: 0.02 });
      sample(a, t + 0.2, out, 'choke2', { gain: 0.5, low: 900, dur: dur - 0.2 });
    },
    end(a, t, out) {
      const ear = a.createStereoPanner(); ear.pan.value = 0.4; ear.connect(out);
      cutoff(a, t, out, 1);
      sample(a, t + 0.75, ear, 'breath', { rate: 0.72, gain: 0.45, fade: 0.35 });      // 어둠 속, 귀 옆의 숨
    },
  },
  // 뼈와 살: 손가락이 우드득 감기며 조인다
  bone: {
    grab(a, t, out, dur, hidden) {
      whoosh(a, t, out, 0.8);
      slap(a, t + TOUCH, out, hidden ? 0.65 : 1.1);
      sample(a, t + TOUCH + 0.05, out, 'crunch', { gain: [[0, 0.8], [0.5, 1.4]], rate: 0.95, dur: dur - TOUCH - 0.05 });
      sample(a, t + 0.3, out, 'choke2', { gain: 0.6, low: 1000, dur: dur - 0.3 });
    },
    end(a, t, out) {
      sample(a, t, out, 'crunch2', { from: 0.1, gain: 1.7, rate: 0.9 });
      cutoff(a, t + 0.02, out, 1.1);
      sample(a, t + 0.8, out, 'snap', { gain: 0.3, rate: 0.85 });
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
