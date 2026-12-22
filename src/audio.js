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

// 물건 줍기: 둔하게 '툭' + 옷에 넣는 '슥'
export function pickupSound() {
  noiseBurst(0.05, 650, 1.2, 0.35);
  setTimeout(() => noiseBurst(0.12, 1500, 0.7, 0.12), 70);
}

// 닫힌 미닫이문을 당겨 볼 때: 레일에 걸려 '덜컥 덜컥'
export function doorRattleSound() {
  [0, 120, 230].forEach((t, i) => setTimeout(() => {
    noiseBurst(0.07, 260 + Math.random() * 60, 1.4, 0.55 - i * 0.12);
    noiseBurst(0.03, 1300 + Math.random() * 400, 2, 0.12);
  }, t));
}

// 퓨즈 끼우기: 금속이 맞물리는 '딸깍' 두 번
export function fuseSound() {
  noiseBurst(0.04, 2400, 2, 0.4);
  setTimeout(() => noiseBurst(0.05, 1700, 2.5, 0.45), 140);
}

// 퀵바에서 꺼내기: 짧게 '슥'
export function equipSound() {
  noiseBurst(0.09, 1100, 0.6, 0.12);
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
// 테라조 바닥을 운동화로 딛는 소리: '쿵'(뒤꿈치) + 둔한 '톡/슥'(밑창) + 빈 교실의 울림.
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

  // 뒤꿈치: 낮게 '쿵' — 음이 살짝 떨어지는 사인파 + 저역 잡음
  const o = a.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(150 + r() * 25, t);
  o.frequency.exponentialRampToValueAtTime(80, t + 0.07);
  const og = a.createGain();
  og.gain.setValueAtTime(0, t);
  og.gain.linearRampToValueAtTime(run ? 0.5 : 0.35, t + 0.004);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  o.connect(og).connect(out);
  o.start(t);
  o.stop(t + 0.12);
  burst(a, t, out, { dur: 0.08, type: 'lowpass', freq: 420 + r() * 120, gain: run ? 0.8 : 0.55 });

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

// 복도에서 들려오는 남의 발소리: 벽 너머라 둔하고, 가까워질수록 크고 또렷하다
// dist: 거리(m), pan: 왼쪽 -1 .. 오른쪽 1
export function distantStep(dist, pan = 0) {
  if (stepVolume <= 0) return;
  const a = ac();
  if (!a || a.state !== 'running') return;
  const near = Math.min(1, 4 / Math.max(dist, 1));
  const out = a.createGain();
  out.gain.value = stepVolume * 2.6 * near * (0.85 + Math.random() * 0.3);
  const wall = a.createBiquadFilter();
  wall.type = 'lowpass';
  wall.frequency.value = 300 + 900 * near;
  const p = a.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan)) * 0.8;
  out.connect(wall).connect(p).connect(stepBus(a));
  const t = a.currentTime + 0.005, r = Math.random;
  // 구두 뒤축 '뚜벅' + 뒤이어 닿는 앞축
  burst(a, t, out, { dur: 0.11, type: 'lowpass', freq: 380 + r() * 80, gain: 0.9 });
  burst(a, t, out, { dur: 0.05, type: 'bandpass', freq: 900 + r() * 200, q: 1.2, gain: 0.4 });
  burst(a, t + 0.11 + r() * 0.02, out, { dur: 0.06, type: 'bandpass', freq: 600 + r() * 150, q: 0.9, gain: 0.3 });
}

// 벽에 걸린 TV: 나사가 빠지며 '끼이익 드득' (pan: -1 왼쪽 ~ 1 오른쪽)
export function tvCreakSound(pan = 0) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime, p = a.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan)) * 0.8;
  p.connect(stepBus(a));
  for (let i = 0; i < 12; i++) burst(a, t + i * 0.08 + Math.random() * 0.03, p, { dur: 0.05, type: 'bandpass', freq: 500 + i * 45 + Math.random() * 300, q: 7, gain: 0.4 });
}

// TV 모서리가 충전함(속이 빈 철제 상자)에 부딪히는 '텅' (k: 세기)
export function tvHitSound(k = 1) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.005, out = stepBus(a);
  burst(a, t, out, { dur: 0.22, type: 'bandpass', freq: 240, q: 2.5, gain: 1.3 * k });
  burst(a, t, out, { dur: 0.3, type: 'bandpass', freq: 610, q: 9, gain: 0.8 * k });
  burst(a, t, out, { dur: 0.05, type: 'bandpass', freq: 2100, q: 1, gain: 0.5 * k });
}

// 넘어간 TV가 바닥에 부딪힐 때: '쾅' + 유리 깨지는 소리
export function tvCrashSound() {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.005, out = stepBus(a), r = Math.random;
  const o = a.createOscillator(), og = a.createGain();
  o.frequency.setValueAtTime(110, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.25);
  og.gain.setValueAtTime(0.9, t);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
  o.connect(og).connect(out);
  o.start(t);
  o.stop(t + 0.42);
  burst(a, t, out, { dur: 0.3, type: 'lowpass', freq: 700, gain: 1.1 });
  burst(a, t, out, { dur: 0.16, type: 'bandpass', freq: 1500, q: 0.7, gain: 0.7 });
  for (let i = 0; i < 26; i++) burst(a, t + 0.02 + r() * r() * 0.8, out, { dur: 0.02 + r() * 0.05, type: 'bandpass', freq: 3000 + r() * 5000, q: 4, gain: 0.12 + r() * 0.25, attack: 0.001 });
}

// 손이 덮치는 순간: 살이 '쩍' 부딪히는 소리 + 귀를 긁는 불협화음 (dur초 동안 커지다 뚝 끊긴다)
export function grabSound(dur) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.005, end = t + dur, out = a.createGain(), r = Math.random;
  out.gain.setValueAtTime(0.5, t);
  out.gain.linearRampToValueAtTime(1, end - 0.03);
  out.gain.linearRampToValueAtTime(0, end);
  out.connect(a.destination);
  const f = a.createBiquadFilter();
  f.type = 'bandpass'; f.Q.value = 0.6;
  f.frequency.setValueAtTime(900, t);
  f.frequency.exponentialRampToValueAtTime(2600, end);
  f.connect(out);
  for (const hz of [207, 293, 311, 622, 659, 932]) {
    const o = a.createOscillator(), g = a.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(hz * 0.8, t);
    o.frequency.exponentialRampToValueAtTime(hz * (1.25 + r() * 0.15), end);
    g.gain.value = 0.11;
    o.connect(g).connect(f);
    o.start(t); o.stop(end + 0.02);
  }
  burst(a, t, out, { dur: dur, type: 'highpass', freq: 1800, gain: 0.35, attack: 0.03 });
  burst(a, t + 0.12, out, { dur: 0.09, type: 'bandpass', freq: 950, q: 0.8, gain: 1.6, attack: 0.001 });
  burst(a, t + 0.12, out, { dur: 0.2, type: 'lowpass', freq: 260, gain: 1.6, attack: 0.001 });
}

// 화면이 끊길 때: 낮게 '쿵'
export function caughtSound() {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.005, out = stepBus(a), o = a.createOscillator(), og = a.createGain();
  o.frequency.setValueAtTime(90, t);
  o.frequency.exponentialRampToValueAtTime(32, t + 0.5);
  og.gain.setValueAtTime(1, t);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
  o.connect(og).connect(out);
  o.start(t);
  o.stop(t + 0.95);
  burst(a, t, out, { dur: 0.25, type: 'lowpass', freq: 500, gain: 1.3 });
  burst(a, t, out, { dur: 0.1, type: 'bandpass', freq: 1200, q: 0.7, gain: 0.8 });
}

// 앞문 자물쇠 (복도에서 여는 소리, 교실 안에서 듣는다)
const metal = (a, t, out, freq, gain, dur = 0.05) => {
  burst(a, t, out, { dur, type: 'bandpass', freq, q: 18, gain: gain * 2.2, attack: 0.001 });
  burst(a, t, out, { dur: dur * 0.7, type: 'bandpass', freq: freq * 1.62, q: 22, gain: gain * 1.3, attack: 0.001 });
};
const clunk = (a, t, out, gain = 1) => {
  burst(a, t, out, { dur: 0.07, type: 'bandpass', freq: 330, q: 1.4, gain: 1.1 * gain });
  burst(a, t, out, { dur: 0.03, type: 'bandpass', freq: 1500, q: 2, gain: 0.7 * gain, attack: 0.001 });
};
// 열쇠 꾸러미 '짤그랑' → 열쇠를 꽂으며 '드르륵' → 돌리는 '철컥'
export function unlockSound() {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.01, out = stepBus(a), r = Math.random;
  for (let i = 0; i < 16; i++) metal(a, t + i * 0.055 + r() * 0.05, out, 3200 + r() * 3200, 0.12 + r() * 0.2);
  for (let i = 0; i < 7; i++) burst(a, t + 1.25 + i * 0.035, out, { dur: 0.02, type: 'bandpass', freq: 2300 + r() * 600, q: 5, gain: 0.45, attack: 0.001 });
  for (let i = 0; i < 4; i++) metal(a, t + 1.6 + r() * 0.5, out, 3600 + r() * 2500, 0.1);
  burst(a, t + 2.15, out, { dur: 0.04, type: 'bandpass', freq: 1100, q: 3, gain: 0.5, attack: 0.001 });
  clunk(a, t + 2.35, out);
}
// 미닫이문이 레일을 구르는 '드르르륵' (dur초) + 끝에 부딪히는 '쿵'
export function doorSlideSound(dur = 1.6) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.01, out = stepBus(a), r = Math.random, n = Math.round(dur / 0.045);
  for (let i = 0; i < n; i++) {
    const k = Math.sin(Math.PI * (i + 0.5) / n);              // 천천히 움직이기 시작해서 천천히 멈춘다
    burst(a, t + i * 0.045 + r() * 0.012, out, { dur: 0.06, type: 'lowpass', freq: 260 + 260 * k, gain: 0.5 * k });
    burst(a, t + i * 0.045 + r() * 0.02, out, { dur: 0.03, type: 'bandpass', freq: 900 + r() * 500, q: 2, gain: 0.22 * k });
  }
  burst(a, t + dur, out, { dur: 0.16, type: 'lowpass', freq: 320, gain: 1.1 });
  burst(a, t + dur, out, { dur: 0.05, type: 'bandpass', freq: 800, q: 1, gain: 0.45 });
}
