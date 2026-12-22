// 녹음된 효과음 (sounds/ 폴더). 미리 받아 풀어 두고, 원하는 시각에 재생한다. 출처와 허가 조건은 sounds/README.md
const NAMES = ['hit', 'boom', 'gasp', 'choke', 'choke2', 'choke3', 'rattle', 'breath', 'crunch', 'crunch2', 'snap'];
const buffers = new Map();

export async function loadSamples() {
  const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Off) return;
  const a = new Off(1, 1, 44100);          // 푸는 데에만 쓴다 (클릭하기 전에도 된다)
  await Promise.all(NAMES.map(async (name) => {
    try {
      const r = await fetch(new URL(`../sounds/${name}.mp3`, import.meta.url));
      if (r.ok) buffers.set(name, await a.decodeAudioData(await r.arrayBuffer()));
    } catch { /* 못 받으면 합성음만 난다 */ }
  }));
}

// from초부터 dur초 동안. gain은 숫자 또는 [[시각, 값], …]. 끝은 fade초에 걸쳐 줄인다. low = 이 주파수 위를 깎는다(틀어막힌 소리). 아직 못 받았으면 false
export function sample(a, t, out, name, { gain = 1, rate = 1, from = 0, dur = Infinity, fade = 0.03, low = 0 } = {}) {
  const buffer = buffers.get(name);
  if (!buffer) return false;
  const src = a.createBufferSource(), g = a.createGain(), len = Math.min(dur, (buffer.duration - from) / rate);
  src.buffer = buffer; src.playbackRate.value = rate;
  const keys = Array.isArray(gain) ? gain.filter(([at]) => at < len - fade) : [[0, gain]];
  g.gain.setValueAtTime(keys[0][1], t);
  for (const [at, v] of keys.slice(1)) g.gain.linearRampToValueAtTime(v, t + at);
  const last = keys.at(-1)[1], hold = Math.max(0, len - fade);
  if (hold > keys.at(-1)[0]) g.gain.linearRampToValueAtTime(last, t + hold);
  g.gain.linearRampToValueAtTime(0, t + len);
  let from1 = src;
  if (low) { const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = low; f.Q.value = 0.8; from1 = src.connect(f); }
  from1.connect(g).connect(out);
  src.start(t, from); src.stop(t + len + 0.01);
  return true;
}
