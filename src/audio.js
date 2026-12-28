// 소리 파일 없이 만드는 짧은 효과음 (손전등 딸깍, 형광등 켜지는 소리).
import { loadSamples, sample } from './samples.js';

export const samplesReady = loadSamples();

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
let master = null, out = null, volume = 1;
export function setVolume(v) { volume = v; if (out) out.gain.value = v; }      // 전체 소리 크기 (일시정지 화면)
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
  out = a.createGain(); out.gain.value = volume;
  master.connect(shape).connect(out).connect(a.destination);
  return master;
}

function noiseBurst(dur, freq, q, gain, out = null) {
  const a = ac();
  if (!a || a.state !== 'running') return;      // 첫 클릭 전에 밀린 소리가 한꺼번에 나지 않게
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
// pos에서 life초 동안 나는 소리를 넣을 곳. ref = 원래 크기로 들리는 거리(m), max = 더 가까울 때 커지는 한도, wall = 벽 너머일 때 남는 크기, open = 무엇에도 가리지 않는다(천장에서 나는 소리), fall = 이 소리만 다르게 줄어들 때, boom = 바닥과 벽이 낮게 울리는 정도 (0~1)
function place(a, pos, { ref, life, max = 1.25, wall = 0.6, fall = FALL, boom = 0, open = false }) {
  const input = a.createGain();
  if (!ear || !pos) { input.connect(stepBus(a)); return input; }
  const air = a.createBiquadFilter(), pan = a.createStereoPanner(), dry = a.createGain(), send = a.createGain();
  air.type = 'lowpass'; air.Q.value = 0.5;
  input.connect(air).connect(pan);
  pan.connect(dry).connect(speaker(a));
  stepBus(a);
  pan.connect(send).connect(echo);
  if (boom) { const g = a.createGain(); g.gain.value = boom; send.connect(g).connect(rumble(a)); }
  const s = { a, pos: pos.clone(), ref, max, wall, fall, open, air, pan, dry, send };
  hear(s, true);
  spots.add(s);
  setTimeout(() => { spots.delete(s); input.disconnect(); dry.disconnect(); send.disconnect(); }, (life + 0.5) * 1000);
  return input;
}
function hear(s, now = false) {
  const { pos } = s, e = ear.matrixWorld.elements, dx = pos.x - e[12], dy = pos.y - e[13], dz = pos.z - e[14];
  const d = Math.hypot(dx, dy, dz), far = Math.max(d, 0.3), walled = !s.open && isBlocked(pos);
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

// 잠긴 미닫이문을 당겨 볼 때 (녹음)
export function doorRattleSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  sample(a, a.currentTime + 0.01, place(a, pos, { ref: 2.6, max: 1, life: 0.8 }), 'locked', { gain: 0.5 });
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
let noiseBuf = null, bus = null, echo = null, stepVolume = 0.6;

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
  bus = input; echo = conv;
  return bus;
}

// 낮은 울림: 무거운 것이 내리찍을 때 바닥과 벽이 '우웅' 우는 잔향 (높은 소리는 빼고 1.9초)
let low = null;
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
  const g = a.createGain();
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
export function footstep({ run = false, crunch = false, at = null } = {}) {        // at: 내 발밑이 아니라 그 자리에서 난다
  if (stepVolume <= 0) return;
  const a = ac();
  if (!a || a.state !== 'running') return;
  const out = a.createGain();
  out.gain.value = stepVolume * (run ? 1.35 : 1) * (0.85 + Math.random() * 0.3);
  out.connect(at ? place(a, at, { ref: 3.6, max: 1.2, life: 0.9 }) : stepBus(a));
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
const WALK_GAIN = 0.68, RUN_GAIN = 0.68;
let stomps = 0;
export function distantStep(pos, run = 0) {      // run: 걷기 0 ~ 뛰기 1 (사이 값이면 두 소리를 섞는다)
  if (stepVolume <= 0) return;
  const a = ac();
  if (!a || a.state !== 'running') return;
  const r = Math.random, out = a.createGain();
  out.gain.value = stepVolume * 2.6 * (0.85 + r() * 0.3);
  const k = +run, mid = (n, d) => (WALK[n] ?? d) + ((RUN[n] ?? d) - (WALK[n] ?? d)) * k, at = a.currentTime + 0.005, n = 1 + stomps++ % 3, rate = 0.95 + r() * 0.1;
  out.connect(place(a, pos, { ref: mid('ref'), max: mid('max'), wall: mid('wall'), fall: mid('fall', FALL), boom: mid('boom'), life: 1.2 }));
  if (k < 1) sample(a, at, out, 'walk' + n, { gain: WALK_GAIN * (1 - k), rate });
  if (k > 0) sample(a, at, out, 'stomp' + n, { gain: RUN_GAIN * k, rate });
}

// 벽에 걸린 TV: 나사가 빠지며 '끼이익 드득'
// 거치대가 흔들리며 네 번 삐걱이는 녹음(4.8초)을 함께 튼다. TV가 떨어지면 끊는다
let creakOut = null;
export function tvCreakSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime, p = place(a, pos, { ref: 3.5, life: 5 });
  for (let i = 0; i < 12; i++) burst(a, t + i * 0.08 + Math.random() * 0.03, p, { dur: 0.05, type: 'bandpass', freq: 500 + i * 45 + Math.random() * 300, q: 7, gain: 0.4 });
  creakOut = a.createGain();
  creakOut.connect(p);
  sample(a, t, creakOut, 'tvcreak', { gain: 0.38 });
}
export function stopCreak() {
  if (creakOut) creakOut.gain.setTargetAtTime(0, creakOut.context.currentTime, 0.03);
  creakOut = null;
}

// 천장 타일이 틀에서 빠진다: '뜨득'
export function tileCrackSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.01, out = place(a, pos, { ref: 3, max: 1.4, life: 0.8 }), r = Math.random;
  for (const [at, k] of [[0, 0.7], [0.05, 0.5], [0.11, 1], [0.15, 0.8]]) {
    burst(a, t + at, out, { dur: 0.05, type: 'bandpass', freq: 900 + r() * 700, q: 1.5, gain: 1.1 * k });
    burst(a, t + at, out, { dur: 0.07, type: 'lowpass', freq: 380, gain: 0.8 * k });
  }
}
// 천장 타일이 바닥에 떨어져 깨진다 (녹음: 시작하자마자 부딪힌다)
export function tileCrashSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  sample(a, a.currentTime + 0.005, place(a, pos, { ref: 3.4, max: 1.5, life: 2, boom: 0.35 }), 'tilebreak', { gain: 0.8 });
}

// 복도가 무너진다 (녹음 셋): 우르릉거리며 천장 타일이 뜯겨 나가고 → 위층 바닥이 쏟아지고 → 교실 문이 부서진다
export function caveRumbleSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  sample(a, a.currentTime + 0.005, place(a, pos, { ref: 7, max: 1.3, life: 4 }), 'cave_rumble', { gain: 0.85 });
  tileCrackSound(pos);
  setTimeout(() => tileCrackSound(pos), 210); setTimeout(() => tileCrackSound(pos), 430);
}
export function caveCrashSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  sample(a, a.currentTime + 0.005, place(a, pos, { ref: 6, max: 1.3, life: 8, boom: 0.6 }), 'cave_crash', { gain: 0.7 });
}
// 뒷문의 구멍이 막힌다 (plug.js): 같은 소리를 짧고 작게
export function plugSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  sample(a, a.currentTime + 0.005, place(a, pos, { ref: 4.5, max: 1.2, life: 5, boom: 0.4 }), 'cave_crash', { gain: 0.42, rate: 1.18 });
}
export function doorBreakSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  sample(a, a.currentTime + 0.005, place(a, pos, { ref: 4, max: 1.3, life: 2.5, boom: 0.25 }), 'door_break', { gain: 0.65 });
}

// 기둥이 부러진다 (녹음 셋): 콘크리트가 '딱' 갈라지고 → 우르릉거리며 천장이 쏟아지고 → 넘어진 기둥이 바닥을 친다
export function pillarCrackSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.005;
  sample(a, t, place(a, pos, { ref: 6, max: 1.3, life: 3, boom: 0.3 }), 'pillar_crack', { gain: 0.46 });
  sample(a, t + 0.3, place(a, pos, { ref: 7, max: 1.3, life: 4 }), 'cave_rumble', { gain: 0.7 });
  setTimeout(() => tileCrackSound(pos), 260); setTimeout(() => tileCrackSound(pos), 470);
}
export function pillarFallSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  sample(a, a.currentTime + 0.005, place(a, pos, { ref: 5, max: 1.3, life: 4, boom: 0.5 }), 'pillar_fall', { gain: 0.4 });
}

// 홈베이스의 사물함이 벽과 같이 넘어진다: 벽에 금이 가며 사물함이 덜컹거리고, 맞은편을 치며 쏟아진다
export function lockerCrackSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.005, out = place(a, pos, { ref: 5, max: 1.3, life: 3, boom: 0.2 });
  sample(a, t, out, 'pillar_crack', { gain: 0.34, rate: 1.12 }); sample(a, t + 0.04, out, 'locker_rattle', { gain: 0.5 });
}
export function lockerFallSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  sample(a, a.currentTime + 0.005, place(a, pos, { ref: 5, max: 1.3, life: 6, boom: 0.45 }), 'locker_fall', { gain: 0.9 });
}

// ── 미술 교과실에서 ── 밖에서 문을 들이받는다: 몸이 나무 문을 치는 둔한 '쾅', 문틀의 떨림, 책상 다리가 바닥에 끌리는 소리. k: 세기
export function doorBangSound(pos, k = 1) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.005, out = place(a, pos, { ref: 6.5, max: 1.3, life: 2, boom: 0.5 }), r = Math.random;
  k *= 0.75;
  sample(a, t, out, 'door_hit', { gain: 0.8 * k, rate: 0.62 + r() * 0.08 }); sample(a, t, out, 'locked', { gain: 0.3 * k, rate: 0.8 + r() * 0.1 });
  burst(a, t, out, { dur: 0.3, type: 'lowpass', freq: 150, gain: 2.4 * k }); burst(a, t, out, { dur: 0.06, type: 'bandpass', freq: 700, q: 1.2, gain: 0.9 * k });
  for (let i = 0; i < 3; i++) burst(a, t + 0.03 + i * 0.05, out, { dur: 0.1, type: 'bandpass', freq: 300 + r() * 160, q: 2.4, gain: 0.5 * k, attack: 0.015 });
}
// 문을 박차고 들어온다: 걸쇠가 뜯기며 '콰앙' → dur초 뒤 젖혀진 문짝이 벽을 친다
export function doorBurstSound(dur, pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.005, out = place(a, pos, { ref: 7, max: 1.4, life: 2.4, boom: 0.9 });
  sample(a, t, out, 'door_break', { gain: 0.6, rate: 0.9 }); sample(a, t, out, 'door_hit', { gain: 0.8, rate: 0.6 }); sample(a, t, out, 'locked', { gain: 0.35, rate: 0.75 });
  burst(a, t, out, { dur: 0.35, type: 'lowpass', freq: 160, gain: 2.4 });
  sample(a, t + dur, out, 'door_hit', { gain: 0.9, rate: 0.85 }); burst(a, t + dur, out, { dur: 0.25, type: 'lowpass', freq: 220, gain: 1.6 }); sample(a, t + dur + 0.36, out, 'door_hit', { gain: 0.25, rate: 0.95 });
}
// 문 너머의 비명 (문에 막혀 먹먹하다)
export function farScreamSound(pos) {
  const a = ac();
  if (a?.state === 'running') sample(a, a.currentTime + 0.01, place(a, pos, { ref: 4, max: 1, life: 3.5, boom: 0.3 }), 'scream', { gain: 0.5, rate: 0.78 });
}
// 벽에 몸을 던진다. n번째: 처음 둘은 둔한 '퍽'에 벽돌이 갈라져 쏟아지고, 세 번째에는 벽이 터져 나간다
export function wallHitSound(pos, n) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.005, last = n > 2, out = place(a, pos, { ref: 4, max: 1.3, life: 4, boom: last ? 0.6 : 0.3 });
  burst(a, t, out, { dur: 0.22, type: 'lowpass', freq: 170, gain: 2.2 }); burst(a, t, out, { dur: 0.05, type: 'bandpass', freq: 420, q: 1, gain: 1.0 });
  sample(a, t, out, 'pillar_crack', { gain: last ? 0.42 : 0.2 + n * 0.06, rate: 1.25 - n * 0.05 });
  if (last) { sample(a, t, out, 'cave_crash', { gain: 0.5, rate: 1.3 }); return; }
  setTimeout(() => tileCrackSound(pos), 90); sample(a, t + 0.22, out, 'tilebreak', { gain: 0.22 + n * 0.1, rate: 0.8 });
}
// 떨어지는 동안 귀를 스치는 바람
export function fallWindSound(dur) {
  const a = ac();
  if (a?.state === 'running') burst(a, a.currentTime + 0.01, stepBus(a), { dur, type: 'bandpass', freq: 520, q: 0.7, gain: 0.7, attack: dur * 0.8 });
}
// 매트 위로 떨어진다: 둔한 '퍽', 뒤따라 떨어지는 벽돌들, 멍한 귀울림
export function landSound() {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.005, out = stepBus(a), o = a.createOscillator(), g = a.createGain();
  burst(a, t, out, { dur: 0.5, type: 'lowpass', freq: 150, gain: 3.6 }); burst(a, t, out, { dur: 0.22, type: 'lowpass', freq: 560, gain: 2.4 });
  sample(a, t, out, 'pillar_fall', { gain: 0.2, rate: 0.8 });
  for (const [d, gain, rate] of [[0.12, 0.42, 0.7], [0.34, 0.3, 0.85], [0.7, 0.17, 0.75]]) sample(a, t + d, out, 'tilebreak', { gain, rate });
  o.frequency.value = 3150; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.022, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.6); o.connect(g).connect(out); o.start(t); o.stop(t + 3.7);
}

// 천장 구멍으로 손이 끌려 들어간다: 마른 살이 타일을 '스윽' 스치고, 위에서 '톡, 드득' 하고 멀어진다
export function slipSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.13, out = place(a, pos, { ref: 3.6, max: 1.3, life: 2.2 }), r = Math.random;
  burst(a, t + 0.14, out, { dur: 0.75, type: 'bandpass', freq: 900, q: 0.6, gain: 0.55, attack: 0.3 });
  burst(a, t + 0.2, out, { dur: 0.6, type: 'bandpass', freq: 2600, q: 0.8, gain: 0.28, attack: 0.25 });
  for (let i = 0; i < 9; i++) burst(a, t + 0.3 + i * 0.05 + r() * 0.03, out, { dur: 0.03, type: 'bandpass', freq: 1500 + r() * 1800, q: 2, gain: 0.15 + r() * 0.3 });      // 손톱이 가장자리에 걸린다
  for (const [at, k] of [[0.92, 1], [1.12, 0.6], [1.2, 0.7], [1.55, 0.35]]) {
    burst(a, t + at, out, { dur: 0.09, type: 'lowpass', freq: 320, gain: 1.5 * k });
    burst(a, t + at, out, { dur: 0.04, type: 'bandpass', freq: 850 + r() * 300, q: 2, gain: 0.5 * k });
  }
}

// 떨어진 TV 화면이 '치지직' (dur초, k: 세기): 잘게 끊기는 잡음 + 전기가 떠는 '지지지'
export function tvFizzSound(dur, k, pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.005, out = place(a, pos, { ref: 2.6, max: 1, life: dur + 0.4 }), r = Math.random;
  for (let s = 0; s < dur; s += 0.012 + r() * 0.03) {
    if (r() < 0.15) s += 0.03 + r() * 0.05;                     // 뚝뚝 끊긴다
    burst(a, t + s, out, { dur: 0.02 + r() * 0.05, type: 'bandpass', freq: 2600 + r() * 4200, q: 0.7, gain: (0.45 + r() * 1.0) * k, attack: 0.001 });
  }
  const o = a.createOscillator(), f = a.createBiquadFilter(), g = a.createGain();
  o.type = 'sawtooth'; o.frequency.value = 120;
  f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 1.2;
  g.gain.setValueAtTime(0, t);
  for (let s = 0; s < dur; s += 0.03 + r() * 0.04) g.gain.setValueAtTime(r() < 0.3 ? 0 : (0.18 + r() * 0.4) * k, t + s);
  g.gain.setValueAtTime(0, t + dur);
  o.connect(f).connect(g).connect(out);
  o.start(t); o.stop(t + dur + 0.02);
}

// 떨어지던 TV의 모서리가 충전함(흰 철제 상자)에 부딪힐 때 (녹음)
export function tvSlamSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  sample(a, a.currentTime + 0.005, place(a, pos, { ref: 4, life: 2 }), 'tvslam', { gain: 0.5 });
}

// 바닥에 닿은 TV가 몇 번 덜컹거리는 '텅' (k: 세기)
export function tvHitSound(k, pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.005, out = place(a, pos, { ref: 3, life: 0.4 });
  burst(a, t, out, { dur: 0.22, type: 'bandpass', freq: 240, q: 2.5, gain: 1.3 * k });
  burst(a, t, out, { dur: 0.3, type: 'bandpass', freq: 610, q: 9, gain: 0.8 * k });
  burst(a, t, out, { dur: 0.05, type: 'bandpass', freq: 2100, q: 1, gain: 0.5 * k });
}

// 넘어간 TV가 바닥에 부딪힐 때 (녹음)
export function tvCrashSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  sample(a, a.currentTime + 0.005, place(a, pos, { ref: 4, life: 2.4 }), 'tvfall', { gain: 0.65 });
}

let deathOut = null;
const MAUL_GAIN = 0.6, BITE_GAIN = 0.55;      // 덮칠 때와 삼킬 때의 크기
// ── 괴물이 얼굴을 들이밀 때 ── 비명 녹음에, 한 옥타브 가까이 낮춘 같은 비명과 바닥을 치는 낮은 '쿵'을 겹친다
export function maulSound() {
  const a = ac();
  if (!a) return;
  stopDeathSound();
  const t = a.currentTime; deathOut = a.createGain(); deathOut.gain.value = MAUL_GAIN; deathOut.connect(speaker(a));
  sample(a, t, deathOut, 'scream', { gain: 0.85 }); sample(a, t, deathOut, 'scream', { gain: 0.5, rate: 0.6 });
  // 쇠 긁는 소리: 달려들 때, 그리고 불이 깜빡이며 입이 벌어질 때 더 높게 한 번 더
  for (const [at, gain, rate] of [[0.06, 0.48, 1], [0.06, 0.22, 0.5], [0.86, 0.43, 1.16]]) sample(a, t + at, deathOut, 'scrape', { gain, rate });
  const o = a.createOscillator(), g = a.createGain();
  o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(32, t + 0.6);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
  o.connect(g).connect(deathOut); o.start(t); o.stop(t + 1);
}
// 삼키는 순간: 비명이 뚝 끊기고 뼈가 으스러진다
export function biteSound() {
  const a = ac();
  if (!a) return;
  stopDeathSound(0.012);
  const t = a.currentTime + 0.01; deathOut = a.createGain(); deathOut.gain.value = BITE_GAIN; deathOut.connect(speaker(a));
  burst(a, t, deathOut, { dur: 0.16, type: 'lowpass', freq: 190, gain: 2.2 });
  for (const [d, f, k] of [[0, 1500, 1], [0.028, 2300, 0.7], [0.05, 900, 1.1], [0.09, 3100, 0.5], [0.13, 1250, 0.8], [0.2, 1900, 0.4], [0.27, 760, 0.5]]) burst(a, t + d, deathOut, { dur: 0.035, type: 'bandpass', freq: f, q: 1.6, gain: 1.5 * k, attack: 0.001 });
}
const fadeOut = (out, time) => {
  out.gain.cancelScheduledValues(0);
  out.gain.setTargetAtTime(0, out.context.currentTime, time);
  setTimeout(() => out.disconnect(), time * 8000);
};
// 나던 소리를 얼른 줄여 끈다 (다시 시작할 때)
export function stopDeathSound(time = 0.04) {
  if (deathOut) fadeOut(deathOut, time);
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
// quick: 플레이어가 열쇠 하나로 풀 때. 짤그랑거림 없이 꽂고 돌리는 부분만
export function unlockSound(pos, quick = false) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + (quick ? -1.2 : 0.01), out = place(a, pos, { ref: 4, life: 2.6 }), r = Math.random;
  if (!quick) for (let i = 0; i < 16; i++) metal(a, t + i * 0.055 + r() * 0.05, out, 3200 + r() * 3200, 0.12 + r() * 0.2);
  for (let i = 0; i < 7; i++) burst(a, t + 1.25 + i * 0.035, out, { dur: 0.02, type: 'bandpass', freq: 2300 + r() * 600, q: 5, gain: 0.45, attack: 0.001 });
  for (let i = 0; i < 4; i++) metal(a, t + 1.6 + r() * 0.5, out, 3600 + r() * 2500, 0.1);
  burst(a, t + 2.15, out, { dur: 0.04, type: 'bandpass', freq: 1100, q: 3, gain: 0.5, attack: 0.001 });
  clunk(a, t + 2.35, out);
}
// 무거운 가구를 바닥에 끌어 미는 소리: 낮게 긁히는 마찰음이 끊기듯 이어지고, 멈출 때 쿵
export function dragSound(dur, pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.01, out = place(a, pos, { ref: 4, life: dur + 0.8 }), r = Math.random;
  for (let s = 0; s < dur; s += 0.055 + r() * 0.05) {
    const k = Math.sin(Math.min(1, s / dur) * Math.PI) * 0.6 + 0.4;
    burst(a, t + s, out, { dur: 0.13, type: 'bandpass', freq: 240 + r() * 160, q: 2.2, gain: 0.9 * k, attack: 0.02 });
    if (r() < 0.55) burst(a, t + s, out, { dur: 0.09, type: 'bandpass', freq: 1500 + r() * 900, q: 7, gain: 0.35 * k, attack: 0.012 });
  }
  burst(a, t + dur, out, { dur: 0.22, type: 'lowpass', freq: 220, gain: 1.5 });
  clunk(a, t + dur + 0.01, out, 0.8);
}
// ── 손전등이 꺼진 동안 (blackout.js) ──
export function echoStep(pos) { footstep({ at: pos, run: true }); }                   // 내 것과 똑같은 발소리가 뒤에서
let drips = 0;
export function dripSound(pos) {                                                      // 화장실의 물방울 (녹음 셋을 바꿔 가며)
  const a = ac();
  if (!a || a.state !== 'running') return;
  drips = (drips + 1 + Math.floor(Math.random() * 2)) % 3;
  sample(a, a.currentTime + 0.01, place(a, pos, { ref: 5, max: 1.2, fall: 1.1, life: 1.4 }), `drip${drips + 1}`, { gain: 0.44, rate: 0.93 + Math.random() * 0.1 });
}
export function farCreakSound(pos) {                                                  // 지나온 쪽 멀리서 문이 천천히 삐걱인다
  const a = ac();
  if (a?.state === 'running') sample(a, a.currentTime + 0.01, place(a, pos, { ref: 5, max: 1, life: 4.5 }), 'closet_open', { gain: 0.6, rate: 0.8 });
}
export function flickerSound() { noiseBurst(0.02, 4200, 2.5, 0.22); }                 // 손전등이 깜빡일 때 접점이 튀는 '틱'
// 불빛 속에 괴물이 서 있다: 바닥에서 치고 올라오는 낮은 '쿵'과, 그 위로 어긋난 높은 음들이 떨며 남는다
export function revealSound() {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.01, out = stepBus(a), tone = (type, f0, f1, gain, rise, dur, wob = 0) => {
    const o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + rise); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (wob) { const l = a.createOscillator(), d = a.createGain(); l.frequency.value = wob; d.gain.value = f0 * 0.012; l.connect(d).connect(o.frequency); l.start(t); l.stop(t + dur); }
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
  };
  tone('sine', 78, 34, 1.0, 0.012, 1.7); burst(a, t, out, { dur: 0.35, type: 'lowpass', freq: 260, gain: 1.4 });
  for (const [f, g, w] of [[587, 0.05, 6.1], [623, 0.05, 7.3], [661, 0.045, 5.2], [932, 0.03, 8.4], [988, 0.028, 6.7]]) tone('sawtooth', f, f * 0.97, g, 0.05, 2.4, w);
}
// 교무실의 괴물이 몸을 일으킬 때 (때와 자리는 rise.js의 CUES). 사람 같은 숨소리나 옷 스치는 소리는 없다
//   hand_lift: 들러붙은 손바닥이 떨어지고 손가락이 겉을 쓸며 내려간다 / body_up: 무거운 몸이 낮게 울며 끌려 올라간다
const RISE_GAIN = { hand_lift1: 0.38, hand_lift2: 0.38, body_up1: 0.5, body_up2: 0.52 };
export function riseSound(name, pos, rate = 1) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  sample(a, a.currentTime + 0.005, place(a, pos, { ref: 2.2, max: 1.2, life: 3, boom: 0.3 }), name, { gain: RISE_GAIN[name], rate });
}
// 벌떡 일어난다: 짚고 있던 책상을 밀치는 쿵, 책상 다리와 의자가 밀려 덜컹거린다
export function boltSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.005, out = place(a, pos, { ref: 8, max: 1.3, life: 3, boom: 0.5 });
  sample(a, t, out, 'door_hit', { gain: 0.9, rate: 0.6 }); burst(a, t, out, { dur: 0.25, type: 'lowpass', freq: 160, gain: 2.6 });
  sample(a, t + 0.05, out, 'locker_rattle', { gain: 0.5, rate: 0.8 }); sample(a, t, out, 'body_up1', { gain: 0.7, rate: 2 });
}
// 문틀을 붙잡는다: 손바닥이 스테인리스 틀을 치는 '턱', 틀에 끼운 유리가 떤다. k: 세기
export function gripSound(pos, k = 1) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.005, out = place(a, pos, { ref: 4, max: 1.2, life: 1, boom: 0.4 }), r = Math.random;
  sample(a, t, out, 'door_hit', { gain: 0.42 * k, rate: 0.85 + r() * 0.15 });
  burst(a, t, out, { dur: 0.16, type: 'lowpass', freq: 190, gain: 1.3 * k }); burst(a, t, out, { dur: 0.05, type: 'bandpass', freq: 850 + r() * 200, q: 1.5, gain: 0.7 * k });
  for (let i = 0; i < 4; i++) burst(a, t + 0.03 + i * 0.035, out, { dur: 0.06, type: 'bandpass', freq: 2500 + r() * 900, q: 6, gain: 0.22 * k * (1 - i * 0.2) });
}
export function gripOffSound(pos) { riseSound('hand_lift1', pos, 1.8); }      // 쥐었던 손이 틀을 쓸며 떨어진다
// 건전지 갈기: 뚜껑을 돌려 열고, 다 쓴 것을 빼고, 새것 둘을 넣고, 다시 잠근다
export function batterySound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.05, out = place(a, pos, { ref: 2, max: 1, life: 3 }), r = Math.random;
  const twist = (at) => { for (let i = 0; i < 3; i++) burst(a, t + at + i * 0.13, out, { dur: 0.11, type: 'bandpass', freq: 2100 + r() * 700, q: 2, gain: 0.3, attack: 0.03 }); };
  twist(0.1);
  for (const at of [0.72, 0.84, 0.93]) burst(a, t + at, out, { dur: 0.035, type: 'bandpass', freq: 1700 + r() * 900, q: 4, gain: 0.6 });
  for (const at of [1.3, 1.62]) { clunk(a, t + at, out, 0.5); burst(a, t + at, out, { dur: 0.03, type: 'bandpass', freq: 2600, q: 4, gain: 0.5 }); }
  twist(1.95); clunk(a, t + 2.38, out, 0.35);
}
// 도어락 전자음: 숫자 누름 / 틀림(크게 세 번) / 맞음(올라가는 세 음, 빗장이 빠진다)
export function keypadSound(kind, pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.01, out = place(a, pos, { ref: kind === 'wrong' ? 6 : 3, life: 1.6 });
  const beep = (at, freq, dur, gain) => {
    const o = a.createOscillator(), g = a.createGain();
    o.type = 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.004); g.gain.setValueAtTime(gain, at + dur - 0.012); g.gain.linearRampToValueAtTime(0, at + dur);
    o.connect(g).connect(out); o.start(at); o.stop(at + dur + 0.02);
  };
  if (kind === 'key') beep(t, 2350, 0.065, 0.2);
  if (kind === 'wrong') for (let i = 0; i < 3; i++) beep(t + i * 0.17, 1900, 0.11, 0.42);
  if (kind === 'ok') { [1319, 1760, 2637].forEach((f, i) => beep(t + i * 0.11, f, 0.1, 0.26)); clunk(a, t + 0.5, out); }
}
// 미닫이문 (녹음). 그 사람이 여닫을 때는 녹음 빠르기를 움직임(dur초)에 맞춘다
// 플레이어가 여닫을 때는 거꾸로: 녹음은 원래 빠르기 그대로 두고, 문이 녹음에 맞춰 이 시간(초) 동안 움직인다
export const DOOR_OPEN = 0.85, DOOR_SHUT = 1.14;       // 다 구를 때까지 / 문틀에 부딪힐 때까지
export function doorSound(opening, pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.01, out = place(a, pos, { ...DOOR, life: 2.4 });
  sample(a, t, out, opening ? 'door_fast' : 'door_roll', { gain: opening ? 0.55 : 0.65 });
  sample(a, t + (opening ? DOOR_OPEN - 0.03 : DOOR_SHUT), out, 'door_hit', { gain: opening ? BUMP : BANG });
}
const DOOR = { ref: 3.6, max: 1 };
const BUMP = 0.42, BANG = 0.95;       // '쿵'의 크기: 다 열린 문짝이 벽에 닿을 때는 약하게, 닫힌 문짝이 문틀에 부딪힐 때는 녹음 원본만큼 크게
// 문을 열어젖힌다: 짧게 긁히고 문틀에 '쾅' (녹음의 닫히는 소리 끝부분 + 낮은 울림)
export function doorSlamSound(dur, pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.01, out = place(a, pos, { ref: 6, max: 1.6, life: dur + 1.2, boom: 1 });
  sample(a, t + dur - 0.2, out, 'door_slam', { gain: 0.65 });       // 녹음에서는 0.2초에 부딪힌다
  burst(a, t + dur, out, { dur: 0.3, type: 'lowpass', freq: 240, gain: 1.8 });
}
export function doorOpenSound(dur, pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.01, out = place(a, pos, { ...DOOR, life: dur + 1.4 });
  sample(a, t, out, 'door_open', { gain: 0.55, rate: 1.55 / dur });
  sample(a, t + dur - 0.04, out, 'door_hit', { gain: BUMP });
}
// 닫힌다: 미끄러지다가 문틀에 '쾅', 유리가 덜덜 떤다
export function doorCloseSound(dur, pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.01, out = place(a, pos, { ...DOOR, life: dur + 1.4 });
  sample(a, t, out, 'door_roll_slow', { gain: 0.65, rate: 1.4 / dur });
  sample(a, t + dur, out, 'door_hit', { gain: BANG });
}
// 교무실 유리문: 손잡이 '철컥' → 경첩이 '끼익' (녹음 셋 중 하나, 작게) → 닫힐 때는 유리가 떨며 '텅'
let creak = 0;
const CREAK_GAIN = [0.4, 0.36, 0.24];       // 녹음마다 크기가 달라 비슷하게 맞춘다
export function doorSwingSound(dur, opening, pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.01, out = place(a, pos, { ref: 2.6, max: 1, life: dur + 0.6 }), r = Math.random;
  if (opening) clunk(a, t, out, 0.5);
  creak = (creak + 1 + Math.floor(r() * 2)) % 3;             // 바로 앞에 난 것은 빼고 고른다
  sample(a, t + 0.1, out, `creak${creak + 1}`, { gain: CREAK_GAIN[creak], rate: 0.88 + r() * 0.1 });
  if (opening) return;
  burst(a, t + dur, out, { dur: 0.18, type: 'lowpass', freq: 260, gain: 1.2 });
  clunk(a, t + dur + 0.01, out, 0.7);
  for (let i = 1; i < 5; i++) burst(a, t + dur + i * 0.04 + r() * 0.01, out, { dur: 0.03, type: 'bandpass', freq: 1900 + r() * 800, q: 4, gain: 0.3 / i });
}

// 교무실의 나무 장 문: 열 때와 닫을 때의 긴 '끼이익' (녹음). 문이 이 길이에 맞춰 움직인다 (office.js)
export function closetSound(opening, pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  sample(a, a.currentTime + 0.01, place(a, pos, { ref: 2.6, max: 1, life: 3.4 }), opening ? 'closet_open' : 'closet_close', { gain: opening ? 0.6 : 0.36 });
}

// 전자레인지 문: 걸쇠가 풀리는 '철컥' / 닫히며 걸리는 '텅, 철컥' (문이 다 닫히는 sec초 뒤)
export function ovenSound(opening, sec, pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.01, out = place(a, pos, { ref: 3, max: 1.6, life: 1.4 }), r = Math.random;
  if (opening) {
    burst(a, t, out, { dur: 0.03, type: 'bandpass', freq: 2300 + r() * 300, q: 3, gain: 0.7 });
    clunk(a, t + 0.055, out, 0.6);
    burst(a, t + 0.06, out, { dur: 0.09, type: 'lowpass', freq: 420, gain: 0.6 });
    for (let i = 1; i < 4; i++) burst(a, t + 0.09 + i * 0.045, out, { dur: 0.03, type: 'bandpass', freq: 3000 + r() * 500, q: 8, gain: 0.16 / i });      // 용수철이 떠는 여운
  } else {
    burst(a, t + sec - 0.03, out, { dur: 0.12, type: 'lowpass', freq: 320, gain: 1 });
    clunk(a, t + sec, out, 0.6);
    burst(a, t + sec + 0.05, out, { dur: 0.03, type: 'bandpass', freq: 2000 + r() * 300, q: 3, gain: 0.5 });
  }
}

// ── 추격 (hunt.js) ── 잔해를 손발로 짚고 오른다: 콘크리트를 치는 둔한 '턱', 밀려 떨어지는 조각들. k: 세기
export function rubbleHitSound(pos, k = 1) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.02, out = place(a, pos, { ref: 4.5, max: 1.2, life: 1.6, boom: 0.35 }), r = Math.random; k *= 2.2;
  burst(a, t, out, { dur: 0.16, type: 'lowpass', freq: 210, gain: 1.5 * k }); burst(a, t, out, { dur: 0.05, type: 'bandpass', freq: 620 + r() * 260, q: 1.2, gain: 0.8 * k });
  sample(a, t + 0.03, out, 'tilebreak', { gain: 0.2 * k, rate: 0.62 + r() * 0.2 });
  for (let i = 0; i < 5; i++) burst(a, t + 0.08 + i * 0.06 + r() * 0.05, out, { dur: 0.04, type: 'bandpass', freq: 1200 + r() * 1500, q: 2, gain: 0.22 * k * (1 - i * 0.15) });
}
// 천장 위를 기어간다: 판 너머의 먹먹한 '쿵', 천장틀이 덜그럭거린다. k: 세기
export function overheadSound(pos, k = 1) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.02, out = place(a, pos, { ref: 4, max: 1.3, life: 1.6, boom: 0.6, open: true }), r = Math.random; k *= 1.9;
  burst(a, t, out, { dur: 0.2, type: 'lowpass', freq: 130 + r() * 40, gain: 2.6 * k }); burst(a, t, out, { dur: 0.09, type: 'bandpass', freq: 330 + r() * 120, q: 1.6, gain: 1.1 * k });
  for (let i = 0; i < 3; i++) burst(a, t + 0.02 + i * 0.04 + r() * 0.02, out, { dur: 0.035, type: 'bandpass', freq: 1500 + r() * 900, q: 3, gain: 0.2 * k });
}
// 천장이 터지며 손이 나온다
export function ceilingBurstSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.02, out = place(a, pos, { ref: 4.5, max: 1.2, life: 3, boom: 0.5, open: true });
  sample(a, t, out, 'tilebreak', { gain: 0.85, rate: 0.85 }); sample(a, t + 0.05, out, 'pillar_crack', { gain: 0.22, rate: 1.3 }); burst(a, t, out, { dur: 0.25, type: 'lowpass', freq: 170, gain: 2 });
  tileCrackSound(pos);
}
// 거꾸로 매달린 채 내지르는 비명
export function screechSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.02, out = place(a, pos, { ref: 3, max: 1, life: 3.5, boom: 0.3, open: true });
  sample(a, t, out, 'scream', { gain: 1.25, rate: 0.95 }); sample(a, t + 0.02, out, 'scream', { gain: 0.7, rate: 0.6 });
}
// 머리부터 떨어져 두 손으로 바닥을 친다
export function slamDownSound(pos) {
  const a = ac();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime + 0.02, out = place(a, pos, { ref: 4.5, max: 1.3, life: 2.5, boom: 0.8 });
  burst(a, t, out, { dur: 0.32, type: 'lowpass', freq: 120, gain: 3.2 }); burst(a, t, out, { dur: 0.07, type: 'bandpass', freq: 480, q: 1, gain: 1.1 });
  sample(a, t, out, 'door_hit', { gain: 0.6, rate: 0.55 }); sample(a, t + 0.02, out, 'tilebreak', { gain: 0.22, rate: 0.7 }); sample(a, t + 0.24, out, 'door_hit', { gain: 0.3, rate: 0.7 });
}
