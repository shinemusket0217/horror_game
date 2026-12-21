// 소리 파일 없이 만드는 짧은 효과음 (손전등 딸깍, 형광등 켜지는 소리).
let ctx = null;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function noiseBurst(dur, freq, q, gain) {
  const a = ac();
  if (!a) return;
  const n = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, n, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 4);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(a.destination);
  src.start();
}

export function clickSound() {
  noiseBurst(0.035, 3200, 1.5, 0.5);
}

export function lampSound(on) {
  if (on) {
    noiseBurst(0.06, 900, 2, 0.35);
    setTimeout(() => noiseBurst(0.04, 1400, 3, 0.2), 70 + Math.random() * 90);
  } else {
    noiseBurst(0.08, 600, 1.2, 0.4);
  }
}

// 전선 스파크: 아주 짧고 높은 '파직' 소리 여러 번
export function sparkSound() {
  const n = 2 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    setTimeout(() => noiseBurst(0.015 + Math.random() * 0.03, 4000 + Math.random() * 3000, 0.8, 0.18), i * (20 + Math.random() * 60));
  }
}

// ── 발소리 ──
// 테라조(돌) 바닥을 운동화로 딛는 소리: 짧고 단단한 '턱'(뒤꿈치) + 둔한 '톡/슥'(밑창) + 빈 교실의 울림.
// 유리 파편 위를 밟으면 '자글' 소리가 섞인다.
let noiseBuf = null, bus = null, stepVolume = 0.6;

function noise(a) {
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = a.createBufferSource();
  src.buffer = noiseBuf;
  return src;
}

// 빈 교실 울림: 소리 파일 대신 잘게 부서지며 사라지는 잡음으로 잔향을 만든다
function stepBus(a) {
  if (bus) return bus;
  const len = Math.floor(a.sampleRate * 1.4);
  const ir = a.createBuffer(2, len, a.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (i < a.sampleRate * 0.012 ? 0 : 1);
    }
  }
  const conv = a.createConvolver();
  conv.buffer = ir;
  const wet = a.createGain();
  wet.gain.value = 0.32;
  const dry = a.createGain();
  dry.gain.value = 1;
  const input = a.createGain();
  input.connect(dry).connect(a.destination);
  input.connect(conv).connect(wet).connect(a.destination);
  bus = input;
  return bus;
}

function burst(a, at, dest, { dur, type, freq, q = 1, gain, attack = 0.002 }) {
  const src = noise(a);
  const f = a.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(gain, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(dest);
  src.start(at, Math.random() * 0.8, dur + 0.02);
}

export function setStepVolume(v) { stepVolume = v; }

// run: 달리는 중인지 / crunch: 유리 파편 위인지
export function footstep({ run = false, crunch = false } = {}) {
  if (stepVolume <= 0) return;
  const a = ac();
  if (!a || a.state !== 'running') return;
  const out = a.createGain();
  out.gain.value = stepVolume * (run ? 1.35 : 1) * (0.85 + Math.random() * 0.3);
  out.connect(stepBus(a));
  const t = a.currentTime + 0.005;
  const r = Math.random;

  // 뒤꿈치: 돌바닥은 울림통이 없어서 음높이 있는 '둥' 소리가 아니라 짧고 단단한 '턱' 소리다.
  // (사인파로 만든 낮은 음은 속 빈 나무 바닥을 밟는 것처럼 들려서 뺐다)
  // 음 없는 잡음을 아주 짧게: 중저역의 '턱' + 무게감을 주는 아주 짧은 저역
  burst(a, t, out, { dur: 0.06, type: 'lowpass', freq: 1000 + r() * 400, q: 0.5, gain: run ? 0.95 : 0.7, attack: 0.001 });
  burst(a, t, out, { dur: 0.05, type: 'lowpass', freq: 260, q: 0.5, gain: run ? 0.9 : 0.65, attack: 0.001 });

  // 밑창: 바닥에 닿는 둔한 '톡', 이어서 아주 약하게 끌리는 '슥'
  // (높고 날카로우면 '찹찹' 소리처럼 들려서, 낮은 대역으로 부드럽게)
  const t2 = t + 0.02 + r() * 0.02;
  burst(a, t2, out, { dur: 0.045, type: 'bandpass', freq: 750 + r() * 350, q: 0.8, gain: run ? 0.14 : 0.09, attack: 0.005 });
  burst(a, t2 + 0.015, out, { dur: run ? 0.06 : 0.045, type: 'bandpass', freq: 1500, q: 0.7, gain: 0.012 + r() * 0.01, attack: 0.015 });

  // 유리 파편: 자글자글
  if (crunch) {
    const n = 4 + Math.floor(r() * 5);
    for (let i = 0; i < n; i++) {
      burst(a, t + 0.01 + r() * 0.09, out, { dur: 0.008 + r() * 0.02, type: 'bandpass', freq: 4500 + r() * 4000, q: 2, gain: 0.12 + r() * 0.18, attack: 0.001 });
    }
  }
}
