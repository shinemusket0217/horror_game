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
