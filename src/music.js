// 추격 음악 (sounds/chase.mp3). 한 파일에 인트로, 루프, 루프의 처음 0.8초가 이어져 있다
// 되풀이하는 자리(FROM → TO)를 인트로가 끝나고 조금 뒤, 타격음이 없는 데로 잡았다: 앞뒤가 똑같은 소리라, MP3로 바꾸며 앞에 빈 데가 조금 생겨도 끊기지 않는다
import { musicBus } from './audio.js';

const INTRO = 1213662 / 48000, LOOP = 1107692 / 48000, FROM = INTRO + 0.62, TO = FROM + LOOP;      // 초
export const HIT = 2.3;                    // 조용히 차오르다가 '쾅' 하고 시작하는 때
let buffer = null, volume = 0.5;
let now = null;                            // 나고 있는 음악 { src, gain, at: 시작한 자리, since: 시작한 때 (소리 시계) }
let tail = null;                           // 줄어들며 꺼지는 중인 음악 { …now, end: 다 꺼지는 때 }
let paused = null;                         // 일시정지한 자리

// 게임을 시작하는 데에는 필요 없어서, 다른 것을 다 받은 뒤에 따로 받는다
export async function loadMusic() {
  const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Off) return;
  try {
    const r = await fetch(new URL('../sounds/chase.mp3', import.meta.url));
    if (r.ok) buffer = await new Off(2, 1, 44100).decodeAudioData(await r.arrayBuffer());
  } catch { /* 못 받으면 음악만 안 난다 */ }
}

function cut(time) {      // 나던 것을 time초에 걸쳐 줄여 끈다. 이미 천천히 줄어들고 있으면 더 빨리 끈다
  const { src, gain } = tail = now || tail, t = src.context.currentTime; now = null; tail.end = t + time;
  gain.gain.cancelScheduledValues(t); gain.gain.setValueAtTime(gain.gain.value, t); gain.gain.linearRampToValueAtTime(0, t + time);
  src.stop(t + time + 0.02); setTimeout(() => gain.disconnect(), (time + 0.2) * 1000);
}

export const music = {
  get on() { return !!now || paused !== null; },
  // 지금 나는 자리 (초)
  get at() {
    if (!now) return paused ?? 0;
    const p = now.at + now.src.context.currentTime - now.since;
    return p < TO ? p : FROM + (p - FROM) % LOOP;
  },
  set volume(v) { volume = v; if (now) { const { gain, src } = now; gain.gain.cancelScheduledValues(0); gain.gain.setTargetAtTime(v, src.context.currentTime, 0.03); } },
  // at초부터 튼다. 이미 나고 있으면 그 자리로 옮긴다. fade: 커지는 데 걸리는 시간
  play(at = 0, fade = 0.03) {
    const b = buffer && musicBus(); if (!b) return;
    if (now) cut(fade);
    const { a, out } = b, t = a.currentTime, src = a.createBufferSource(), gain = a.createGain();
    src.buffer = buffer; src.loop = true; src.loopStart = FROM; src.loopEnd = TO;
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(volume, t + fade);
    src.connect(gain).connect(out); src.start(t, at);
    now = { src, gain, at, since: t }; paused = null;
  },
  stop(fade = 0.5) { paused = null; if (now || tail && tail.src.context.currentTime + fade < tail.end) cut(fade); },
  // 일시정지하면 멎고, 이어 하면 그 자리부터 다시 난다
  hold(v) {
    if (v && now) { paused = this.at; cut(0.12); }
    else if (!v && paused !== null) this.play(paused, 0.25);
  },
};
