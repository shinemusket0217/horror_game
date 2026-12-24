// 녹음된 효과음 (sounds/ 폴더). 미리 받아 풀어 두고, 원하는 시각에 재생한다. 출처와 허가 조건은 sounds/README.md
const NAMES = ['hand_off1', 'hand_off2', 'spine1', 'spine2', 'spine3', 'scream', 'scrape', 'lub', 'dub', 'stomp1', 'stomp2', 'stomp3', 'walk1', 'walk2', 'walk3', 'glass1', 'glass2', 'glass3', 'glass4',
  'door_open', 'door_fast', 'door_roll', 'door_roll_slow', 'door_hit', 'door_slam', 'creak1', 'creak2', 'creak3', 'locked', 'tvfall', 'tvcreak', 'tvslam', 'tilebreak', 'closet_open', 'closet_close', 'drip1', 'drip2', 'drip3', 'cave_rumble', 'cave_crash', 'door_break', 'pillar_crack', 'pillar_fall', 'locker_rattle', 'locker_fall'];
const buffers = new Map();

export async function loadSamples() {
  const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Off) return;
  const a = new Off(1, 1, 44100);          // 푸는 데에만 쓴다 (클릭하기 전에도 된다)
  await Promise.all(NAMES.map(async (name) => {
    try {
      const r = await fetch(new URL(`../sounds/${name}.mp3`, import.meta.url));
      if (r.ok) buffers.set(name, await a.decodeAudioData(await r.arrayBuffer()));
    } catch { /* 못 받으면 그 소리만 안 난다 */ }
  }));
}

// 아직 못 받았으면 false
export function sample(a, t, out, name, { gain = 1, rate = 1 } = {}) {
  const buffer = buffers.get(name);
  if (!buffer) return false;
  const src = a.createBufferSource(), g = a.createGain();
  src.buffer = buffer; src.playbackRate.value = rate;
  g.gain.value = gain;
  src.connect(g).connect(out);
  src.start(t);
  return true;
}
