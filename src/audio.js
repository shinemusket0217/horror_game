// 소리 파일 없이 만드는 짧은 효과음 (손전등 딸깍, 형광등 켜지는 소리).
import { loadSamples, sample } from './samples.js';

loadSamples();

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

// 모든 소리가 나가는 곳. 0.7까지는 그대로 두고, 여러 소리가 겹쳐 그보다 커지면 부드럽게 눌러 찢어지지 않게 한다
let master = null;
function speaker(a) {
  if (master) return master;
  const RANGE = 8, N = 8193, curve = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = (i / (N - 1) * 2 - 1) * RANGE, m = Math.abs(x);
    curve[i] = m < 0.7 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh((m - 0.7) / 0.28));
  }
  const shape = a.createWaveShaper();
  shape.curve = curve;
  master = a.createGain();
  master.gain.value = 1 / RANGE;
  master.connect(shape).connect(a.destination);
  return master;
}

function noiseBurst(dur, freq, q, gain, out = null) {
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
  src.connect(f).connect(g).connect(out || speaker(a));
  src.start();
}

// ── 소리가 나는 자리 ── 멀수록 작고, 둔하고, 울림이 많이 섞인다. 좌우가 나뉘고, 벽 너머면 먹먹하다
// 내 손에서 나는 소리(손전등 딸깍, 줍기, 내 발소리)와 심장, 사망 소리는 자리가 없다: 늘 그대로 들린다
const FALL = 1.4;                          // 클수록 거리에 따라 빨리 작아진다
let ear = null, isBlocked = () => false;
const spots = new Set();
export function setEar(camera, blocked) { ear = camera; isBlocked = blocked; }
// pos에서 life초 동안 나는 소리를 넣을 곳. ref = 원래 크기로 들리는 거리(m), max = 더 가까울 때 커지는 한도, wall = 벽 너머일 때 남는 크기, fall = 이 소리만 다르게 줄어들 때, boom = 바닥과 벽이 낮게 울리는 정도 (0~1)
function place(a, pos, { ref, life, max = 1.25, wall = 0.6, fall = FALL, boom = 0 }) {
  const input = a.createGain();
  if (!ear || !pos) { input.connect(stepBus(a)); return input; }
  const air = a.createBiquadFilter(), pan = a.createStereoPanner(), dry = a.createGain(), send = a.createGain();
  air.type = 'lowpass'; air.Q.value = 0.5;
  input.connect(air).connect(pan);
  pan.connect(dry).connect(speaker(a));
  stepBus(a);
  pan.connect(send).connect(echo);
  if (boom) { const g = a.createGain(); g.gain.value = boom; send.connect(g).connect(rumble(a)); }
  const s = { a, pos: pos.clone(), ref, max, wall, fall, air, pan, dry, send };
  hear(s, true);
  spots.add(s);
  setTimeout(() => { spots.delete(s); input.disconnect(); dry.disconnect(); send.disconnect(); }, (life + 0.5) * 1000);
  return input;
}
function hear(s, now = false) {
  const { pos } = s, e = ear.matrixWorld.elements, dx = pos.x - e[12], dy = pos.y - e[13], dz = pos.z - e[14];
  const d = Math.hypot(dx, dy, dz), far = Math.max(d, 0.3), walled = isBlocked(pos);
  const g = Math.min(s.max, (s.ref / far) ** s.fall) * (walled ? s.wall : 1);
  const set = (param, v) => { if (now) param.value = v; else param.setTargetAtTime(v, s.a.currentTime, 0.06); };
  set(s.dry.gain, g);
  set(s.send.gain, g ** 0.75);
  set(s.air.frequency, walled ? 850 : 18000 / (1 + d / 4));
  set(s.pan.pan, Math.max(-1, Math.min(1, (dx * e[0] + dy * e[1] + dz * e[2]) / Math.max(d, 0.6))) * 0.85);
}
// 매 프레임: 나고 있는 소리들을 지금 내 자리와 고개 방향에 맞춘다
export function updateSpots() { for (const s of spots) hear(s); }

export function clickSound() {
  noiseBurst(0.035, 3200, 1.5, 0.5);
}

// 물건 줍기: 둔하게 '툭' + 옷에 넣는 '슥'
export function pickupSound() {
  noiseBurst(0.05, 650, 1.2, 0.35);
  setTimeout(() => noiseBurst(0.12, 1500, 0.7, 0.12), 70);
}

// 닫힌 미닫이문을 당겨 볼 때: 레일에 걸려 '덜컥 덜컥'
export function doorRattleSound(pos) {
  const a = ac();
  if (!a) return;
  const out = place(a, pos, { ref: 1.2, life: 0.5 });
  [0, 120, 230].forEach((t, i) => setTimeout(() => {
    noiseBurst(0.07, 260 + Math.random() * 60, 1.4, 0.55 - i * 0.12, out);
    noiseBurst(0.03, 1300 + Math.random() * 400, 2, 0.12, out);
  }, t));
}

// 퓨즈 끼우기: 금속이 맞물리는 '딸깍' 두 번
export function fuseSound(pos) {
  const a = ac();
  if (!a) return;
  const out = place(a, pos, { ref: 1, life: 0.4 });
  noiseBurst(0.04, 2400, 2, 0.4, out);
  setTimeout(() => noiseBurst(0.05, 1700, 2.5, 0.45, out), 140);
}

// 퀵바에서 꺼내기: 짧게 '슥'
export function equipSound() {
  noiseBurst(0.09, 1100, 0.6, 0.12);
}

// 벽 스위치 '딸깍'
export function switchSound(pos) {
  const a = ac();
  if (a) noiseBurst(0.035, 3200, 1.5, 0.5, place(a, pos, { ref: 2.4, max: 1, life: 0.1 }));
}

export function lampSound(on, pos) {
  const a = ac();
  if (!a) return;
  const out = place(a, pos, { ref: 2, life: 0.4 });
  if (on) {
    noiseBurst(0.06, 900, 2, 0.35, out);
    setTimeout(() => noiseBurst(0.04, 1400, 3, 0.2, out), 70 + Math.random() * 90);
  } else {
    noiseBurst(0.08, 600, 1.2, 0.4, out);
  }
}

// 전선 스파크: 아주 짧고 높은 '파직' 소리 여러 번
export function sparkSound(pos, vol = 1) {
  const a = ac();
  if (!a) return;
  const out = place(a, pos, { ref: 1.8, life: 0.6 });
  const n = 2 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    setTimeout(() => noiseBurst(0.015 + Math.random() * 0.03, 4000 + Math.random() * 3000, 0.8, 0.18 * vol, out), i * (20 + Math.random() * 60));
  }
}

// ── 발소리 ──
// 테라조 바닥을 운동화로 딛는 소리: '쿵'(뒤꿈치) + 둔한 '톡/슥'(밑창) + 빈 교실의 울림.
// 유리 파편 위를 밟으면 유리 밟는 소리(녹음)가 섞인다.
let noiseBuf = null, bus = null, echo = null, wetGain = null, stepVolume = 0.6;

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
  input.connect(dry).connect(speaker(a));
  input.connect(conv).connect(wet).connect(speaker(a));
  bus = input; echo = conv; wetGain = wet;
  return bus;
}

// 낮은 울림: 무거운 것이 내리찍을 때 바닥과 벽이 '우웅' 우는 잔향 (높은 소리는 빼고 1.9초)
let low = null, lowGain = null;
function rumble(a) {
  if (low) return low;
  const n = Math.floor(a.sampleRate * 1.9), ir = a.createBuffer(2, n, a.sampleRate), k = 1 - Math.exp(-2 * Math.PI * 420 / a.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let y = 0, z = 0, sum = 0;
    for (let i = 0; i < n; i++) {
      y += k * ((Math.random() * 2 - 1) * (1 - i / n) ** 2.6 - y); z += k * (y - z);
      d[i] = z; sum += z * z;
    }
    for (let i = 0; i < n; i++) d[i] /= Math.sqrt(sum);
  }
  low = a.createConvolver();
  low.normalize = false;
  low.buffer = ir;
  const g = lowGain = a.createGain();
  g.gain.value = 0.17;
  low.connect(g).connect(speaker(a));
  return low;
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

let glass = 0;
const GLASS_GAIN = [0.85, 0.8, 0.8, 0.6];      // 녹음마다 크기가 달라 비슷하게 맞춘다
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

  // 유리 파편: 녹음 네 개 중 하나 (바로 앞에 난 것은 빼고 고른다)
  if (crunch) {
    glass = (glass + 1 + Math.floor(r() * 3)) % 4;
    sample(a, t + 0.005, out, `glass${glass + 1}`, { gain: GLASS_GAIN[glass], rate: 0.94 + r() * 0.12 });
  }
}

// 그 사람의 발소리 (녹음): 복도에 있으면 벽 너머라 둔하고, 가까워질수록 크고 또렷하다
// 걸을 때는 먹먹하고 묵직한 '쿵'. 뛰어올 때(run)는 바닥이 울리는 '쿵쿵': 훨씬 크고, 다른 소리보다 가파르게 커진다
const WALK = { ref: 3.5, max: 1.8, wall: 0.7, boom: 0.5 };
const RUN = { ref: 5, max: 4, wall: 0.7, fall: 1.8, boom: 1 };
const WALK_GAIN = 0.45, RUN_GAIN = 0.45;
let stomps = 0, lastStep = null;
// 발소리를 뚝 끊는다: 나고 있던 소리와 방·바닥에 남은 울림까지 (울림 길은 다 비워진 뒤 되살린다)
export function hushSteps() {
  const a = ac();
  if (!a) return;
  const t = a.currentTime, cut = (g, back) => {
    if (!g) return;
    const v = g.gain.value;
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(v, t); g.gain.linearRampToValueAtTime(0, t + 0.04);
    if (back) g.gain.setValueAtTime(back, t + 1.95);
  };
  cut(lastStep); cut(wetGain, 0.32); cut(lowGain, 0.17);
}
export function distantStep(pos, run = false) {
  if (stepVolume <= 0) return;
  const a = ac();
  if (!a || a.state !== 'running') return;
  const r = Math.random, out = a.createGain();
  out.gain.value = stepVolume * 2.6 * (0.85 + r() * 0.3);
  out.connect(place(a, pos, { ...(run ? RUN : WALK), life: 1.2 }));
  lastStep = out;
  sample(a, a.currentTime + 0.005, out, (run ? 'stomp' : 'walk') + (1 + stomps++ % 3), { gain: run ? RUN_GAIN : WALK_GAIN, rate: 0.95 + r() * 0.1 });
}

// 벽에 걸린 TV: 나사가 빠지며 '끼이익 드득'
export function tvCreakSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime, p = place(a, pos, { ref: 3.5, life: 1.2 });
  for (let i = 0; i < 12; i++) burst(a, t + i * 0.08 + Math.random() * 0.03, p, { dur: 0.05, type: 'bandpass', freq: 500 + i * 45 + Math.random() * 300, q: 7, gain: 0.4 });
}

// TV 모서리가 충전함(속이 빈 철제 상자)에 부딪히는 '텅' (k: 세기)
export function tvHitSound(k, pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.005, out = place(a, pos, { ref: 3, life: 0.4 });
  burst(a, t, out, { dur: 0.22, type: 'bandpass', freq: 240, q: 2.5, gain: 1.3 * k });
  burst(a, t, out, { dur: 0.3, type: 'bandpass', freq: 610, q: 9, gain: 0.8 * k });
  burst(a, t, out, { dur: 0.05, type: 'bandpass', freq: 2100, q: 1, gain: 0.5 * k });
}

// 넘어간 TV가 바닥에 부딪힐 때: '쾅' + 유리 깨지는 소리
export function tvCrashSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.005, out = place(a, pos, { ref: 4, life: 1.2 }), r = Math.random;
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

// ── 잡혀서 죽을 때 ── 목이 끓는 녹음을 그대로 튼다. 앞에 0.1초쯤 비어 있어서, 손이 뻗기 시작할 때 틀면 얼굴에 닿는 순간 터진다
let deathOut = null;
export function grabSound() {
  const a = ac();
  if (!a) return;
  stopDeathSound();
  deathOut = a.createGain();
  deathOut.gain.value = 0.9;
  deathOut.connect(speaker(a));
  sample(a, a.currentTime, deathOut, 'throat');
}
const fadeOut = (out, time) => {
  out.gain.cancelScheduledValues(0);
  out.gain.setTargetAtTime(0, out.context.currentTime, time);
  setTimeout(() => out.disconnect(), time * 8000);
};
// 나던 소리를 얼른 줄여 끈다 (다시 시작할 때)
export function stopDeathSound() {
  if (deathOut) fadeOut(deathOut, 0.04);
  deathOut = null;
}

// ── 심장 소리 ── 숨어 있는 동안 매 프레임 부른다. fear 0~1: 원본(분당 60번)보다 느리고 작게 시작해, 빨라지는 만큼 커진다
// 박자는 소리 시계로 조금 앞서 예약한다 (화면이 느려도 박자가 흔들리지 않게)
let heartVolume = 0.8, heartOut = null, nextBeat = 0;
export function setHeartVolume(v) { heartVolume = v; }
export function heartbeat(fear) {
  if (!ctx || ctx.state !== 'running') return;
  const a = ctx, now = a.currentTime;
  if (!heartOut) {
    heartOut = a.createGain();
    heartOut.connect(speaker(a));
    nextBeat = now + 0.35;
  }
  heartOut.gain.value = heartVolume;
  if (nextBeat > now + 0.12) return;
  const t = Math.max(now, nextBeat), k = (0.1 + 0.9 * fear ** 1.3) * (0.94 + Math.random() * 0.12);
  sample(a, t, heartOut, 'lub', { gain: k });
  sample(a, t + 0.35 - 0.15 * fear, heartOut, 'dub', { gain: k });     // 쿵-쿵
  nextBeat = t + 60 / (44 + 106 * fear) * (0.98 + Math.random() * 0.04);
}
export function stopHeartbeat() {
  if (heartOut) fadeOut(heartOut, 0.05);
  heartOut = null;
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
export function unlockSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.01, out = place(a, pos, { ref: 4, life: 2.6 }), r = Math.random;
  for (let i = 0; i < 16; i++) metal(a, t + i * 0.055 + r() * 0.05, out, 3200 + r() * 3200, 0.12 + r() * 0.2);
  for (let i = 0; i < 7; i++) burst(a, t + 1.25 + i * 0.035, out, { dur: 0.02, type: 'bandpass', freq: 2300 + r() * 600, q: 5, gain: 0.45, attack: 0.001 });
  for (let i = 0; i < 4; i++) metal(a, t + 1.6 + r() * 0.5, out, 3600 + r() * 2500, 0.1);
  burst(a, t + 2.15, out, { dur: 0.04, type: 'bandpass', freq: 1100, q: 3, gain: 0.5, attack: 0.001 });
  clunk(a, t + 2.35, out);
}
// 미닫이문이 레일을 구르는 '드르르륵' (dur초) + 끝에 부딪히는 '쿵'
// 문을 열어젖힌다: 짧게 '드르륵' 긁히고 문틀에 '쾅'
export function doorSlamSound(dur, pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.01, out = place(a, pos, { ref: 6, max: 1.6, life: dur + 0.8, boom: 1 }), r = Math.random;
  for (let i = 0; i < 8; i++) {
    burst(a, t + dur * i / 8, out, { dur: 0.05, type: 'lowpass', freq: 500 + 60 * i, gain: 0.5 + 0.06 * i });
    burst(a, t + dur * i / 8 + r() * 0.01, out, { dur: 0.03, type: 'bandpass', freq: 1300 + r() * 700, q: 2, gain: 0.45 });
  }
  burst(a, t + dur, out, { dur: 0.3, type: 'lowpass', freq: 240, gain: 2.2 });
  burst(a, t + dur, out, { dur: 0.09, type: 'bandpass', freq: 700, q: 0.8, gain: 1.3 });
  for (let i = 1; i < 6; i++) burst(a, t + dur + i * 0.045 + r() * 0.01, out, { dur: 0.03, type: 'bandpass', freq: 1700 + r() * 900, q: 3, gain: 0.5 / i });   // 유리가 덜덜 떤다
}
export function doorSlideSound(dur, pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.01, out = place(a, pos, { ref: 3.6, max: 1, life: dur + 0.4 }), r = Math.random, n = Math.round(dur / 0.045);
  for (let i = 0; i < n; i++) {
    const k = Math.sin(Math.PI * (i + 0.5) / n);              // 천천히 움직이기 시작해서 천천히 멈춘다
    burst(a, t + i * 0.045 + r() * 0.012, out, { dur: 0.06, type: 'lowpass', freq: 260 + 260 * k, gain: 0.5 * k });
    burst(a, t + i * 0.045 + r() * 0.02, out, { dur: 0.03, type: 'bandpass', freq: 900 + r() * 500, q: 2, gain: 0.22 * k });
  }
  burst(a, t + dur, out, { dur: 0.16, type: 'lowpass', freq: 320, gain: 1.1 });
  burst(a, t + dur, out, { dur: 0.05, type: 'bandpass', freq: 800, q: 1, gain: 0.45 });
}
// 교무실 유리문: 손잡이 '철컥' → 경첩이 낮게 '끼이익' (dur초) → 닫힐 때는 유리가 떨며 '텅'
export function doorSwingSound(dur, opening, pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.01, out = place(a, pos, { ref: 2.6, max: 1, life: dur + 0.6 }), r = Math.random, n = Math.round(dur / 0.03);
  if (opening) clunk(a, t, out, 0.5);
  for (let i = 0; i < n; i++) {
    const k = Math.sin(Math.PI * (i + 0.5) / n);
    burst(a, t + 0.06 + i * 0.03 + r() * 0.006, out, { dur: 0.05, type: 'bandpass', freq: 420 + 170 * k + r() * 30, q: 14, gain: 0.5 * k, attack: 0.004 });
    if (i % 2) burst(a, t + 0.06 + i * 0.03, out, { dur: 0.07, type: 'lowpass', freq: 240, gain: 0.16 * k });
  }
  if (opening) return;
  burst(a, t + dur, out, { dur: 0.18, type: 'lowpass', freq: 260, gain: 1.2 });
  clunk(a, t + dur + 0.01, out, 0.7);
  for (let i = 1; i < 5; i++) burst(a, t + dur + i * 0.04 + r() * 0.01, out, { dur: 0.03, type: 'bandpass', freq: 1900 + r() * 800, q: 4, gain: 0.3 / i });
}
