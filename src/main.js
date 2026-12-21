import * as THREE from 'three';
import { buildClassroom, SPAWN, ROOM, MOON } from './classroom.js';
import { CeilingLamps } from './lamps.js';
import { Player } from './player.js';
import { PostFX } from './post.js';
import { flashlightCookie } from './textures.js';
import { SLIDERS, DEFAULTS, sanitize, loadInitialSettings, downloadSettings } from './settings.js';
import { clickSound, lampSound, sparkSound, footstep, setStepVolume } from './audio.js';
import { Dust } from './dust.js';
import { mergeStatic, mergeInstanced, dedupeMaterials, stabilizeShadowShaders } from './optimize.js';
import { loadSchoolMap, buildFloor } from './school.js';

// ── 렌더러 ──
const container = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, DEFAULTS.renderScale)); // 실제 값은 apply()에서 '렌더 해상도'로
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // shadow.radius로 그림자 가장자리를 부드럽게
renderer.toneMapping = THREE.ACESFilmicToneMapping;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.Fog(0x000000, 2, 14);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 100);
scene.add(camera);

// ── 맵 고르기: 주소 뒤에 ?floor=4 를 붙이면 학교 맵 파일의 그 층을 회색 상자로 세운다 ──
const params = new URLSearchParams(location.search);
function classroomLevel() {
  const r = buildClassroom(scene);
  for (const it of r.interactables) it.lit = true;
  return {
    ...r,
    title: '공포 분위기 테스트 — 밤의 교실',
    groundY: 0,
    spawns: [{ ...SPAWN, label: '교실' }],
    outdoorLight: true,
    dustBounds: () => ({ x0: -ROOM.hx + 0.05, x1: ROOM.hx - 0.05, z0: -ROOM.hz + 0.1, z1: ROOM.hz - 0.1 }),
  };
}
let room;
if (params.has('floor')) {
  try {
    room = buildFloor(scene, await loadSchoolMap('maps/school-map.json'), Number(params.get('floor')));
  } catch (e) {
    console.error(e);
    alert(`학교 맵을 불러오지 못해 교실로 시작합니다.\n${e.message}`);
  }
}
room ??= classroomLevel();
document.querySelector('#overlay h1').textContent = room.title;
// 시작 위치: ?team=left 처럼 고를 수 있다. 기본은 오른쪽 팀(1-11 = 지금까지 만든 교실)
let spawnIndex = Math.max(0, room.spawns.findIndex((s) => s.team === (params.get('team') || 'right')));

// ── 주변광: 완전한 검정이 아니라 '겨우 형체만' 보이는 정도 ──
const ambient = new THREE.HemisphereLight(0x8a96a8, 0x1c1610, 0.04);
scene.add(ambient);
// G키 '밝게 보기'용 고른 빛 (평소 0). 주변광 개수는 셰이더 종류를 바꾸지 않아 켜고 꺼도 멈칫하지 않는다.
const workAmbient = new THREE.AmbientLight(0xffffff, 0);
scene.add(workAmbient);
// '최저 밝기' 슬라이더: 빛이 전혀 안 닿는 곳도 보이게 하는, 사방에서 고르게 비추는 희미한 푸른 빛.
// 주변광(하늘빛)과 달리 천장·벽 아래쪽도 똑같이 밝아진다. 먼 곳은 여전히 안개에 묻힌다.
const floorLight = new THREE.AmbientLight(0xaab6cc, 0);
scene.add(floorLight);

// ── 달빛: 창가 쪽 바깥 높은 곳에서 비스듬히 들어와 창틀·안전봉·의자 그림자를 바닥에 드리운다 ──
let moon;
if (room.moonSpot) {
  // 학교 맵: 달빛은 1-11 한 교실에만. 방향광은 층 전체를 비춰 버리므로, 멀리서 그 교실만 비추는
  // 좁은 원뿔 빛(거리 감쇠 없음)으로. 빛이 닿는 거리 = 그림자 계산 거리로 맞춘다
  // (그림자 범위 밖까지 빛이 가면 거기서는 벽을 뚫고 비춘다)
  const m = room.moonSpot;
  const reach = m.position.distanceTo(m.target) * 2.5;
  moon = new THREE.SpotLight(0x9fb6e0, 2, reach, m.angle, 0.05, 0);
  moon.position.copy(m.position);
  moon.target.position.copy(m.target);
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = reach;
} else {
  moon = new THREE.DirectionalLight(0x9fb6e0, 2);
  moon.position.set(...MOON.position);
  moon.target.position.set(...MOON.target);
  Object.assign(moon.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
}
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.bias = -0.0004;
moon.shadow.normalBias = 0.03;
moon.shadow.radius = 3;
moon.shadow.camera.updateProjectionMatrix();
// 창이 없는 회색 상자 맵에서는 달빛을 뺀다
if (!room.outdoorLight) { moon.visible = false; moon.castShadow = false; }
// 달도 교실도 움직이지 않으므로 달빛 그림자 맵은 처음 한 번만 그린다 (매 프레임 2048² 렌더 절약)
moon.shadow.autoUpdate = false;
moon.shadow.needsUpdate = true;
scene.add(moon, moon.target);

// ── 손전등 ──
// 카메라를 그대로 따라가지 않고 손에 든 것처럼 약간 늦게 따라온다.
const flashRig = new THREE.Object3D();
scene.add(flashRig);
const flash = new THREE.SpotLight(0xfff0dc, 45, 28, THREE.MathUtils.degToRad(26), 0.55, 2);
flash.position.set(0.18, -0.22, 0.05);   // 오른손 위치(카메라 기준)
flash.castShadow = true;
flash.shadow.mapSize.set(1024, 1024);
flash.shadow.camera.near = 0.1;
flash.shadow.camera.far = 28;
flash.shadow.bias = -0.0004;
flash.shadow.normalBias = 0.02;
flash.shadow.radius = 4;
flash.map = flashlightCookie();
flashRig.add(flash);
flashRig.add(flash.target);
flash.target.position.set(0.02, -0.04, -4);
let flashOn = true;

function updateFlashRig(dt) {
  flashRig.position.copy(camera.position);
  // 회전은 부드럽게 따라가기 → 빠르게 돌면 빛이 살짝 뒤처진다
  const k = 1 - Math.exp(-dt * 14);
  flashRig.quaternion.slerp(camera.quaternion, k);
}

// ── 교실 천장 등 ──
const lamps = new CeilingLamps(scene, room.lampUnits, { onSwitch: (s) => lampSound(s === 'on'), onSpark: sparkSound });

// ── 떠다니는 먼지 (손전등 빛 안에서만 보인다) ──
const dust = new Dust(scene, room.dustBounds(room.spawns[spawnIndex]), 1700);
dust.points.position.y = room.groundY;

// ── 플레이어 ──
const player = new Player(camera, renderer.domElement, room.colliders);
player.groundY = room.groundY;
function goToSpawn(i) {
  const sp = room.spawns[i];
  player.pos.set(sp.x, 0, sp.z);
  player.vel.set(0, 0);
  player.yaw = sp.yaw;
  player.pitch = 0;
  player.update(0);
}
goToSpawn(spawnIndex);

// 학교 맵: 플레이어가 있는 교실(복도면 가장 가까운 교실). 어느 교실을 그릴지 정하는 데 쓴다.
// (천장 등과 달빛은 1-11에만 있다)
const zones = room.zones || [];
let activeZone = 0, inZone = true;
function updateZone() {
  if (!zones.length) return;
  const p = player.pos;
  let best = 0, bd = Infinity;
  zones.forEach((z, i) => {
    const d = Math.hypot(Math.max(z.x0 - p.x, 0, p.x - z.x1), Math.max(z.z0 - p.z, 0, p.z - z.z1));
    if (d < bd) { bd = d; best = i; }
  });
  inZone = bd === 0;
  if (best !== activeZone) setZone(best);
}
function setZone(i) {
  activeZone = i;
}
updateZone();
// 발소리: 유리 파편이 흩어진 곳을 밟으면 자글거리는 소리가 섞인다
player.onStep = ({ running }) => {
  const p = player.pos;
  const crunch = room.shards.some((s) => Math.hypot(p.x - s.x, p.z - s.z) < s.r + 0.1);
  footstep({ run: running, crunch });
};
flashRig.position.copy(camera.position);
flashRig.quaternion.copy(camera.quaternion);

// ── 후처리 ──
const post = new PostFX(renderer);

// ── 최적화: 움직이지 않는 메시를 재질별로 합치고, 셰이더를 미리 컴파일한다 ──
// (교실을 여러 개 넣으면 같은 재질·같은 책상이 교실마다 따로 생기므로 먼저 하나로 모은다.
//  천장 등 패널은 밝기가 따로 바뀌므로 그대로 둔다)
const dd = dedupeMaterials(scene, new Set(room.lampUnits.flatMap((u) => u.panels.map((p) => p.material))));
const mi = mergeInstanced(scene);
const merged = mergeStatic(scene);
console.info(`재질 ${dd.before} → ${dd.after}, 인스턴스 ${mi.before} → ${mi.after}, 정적 메시 병합: ${merged.before} → ${merged.after}`);
// 교실별로 숨길 것들 (합친 메시 + 합치지 않은 채 교실 그룹에 남은 것)
const clusters = [];
scene.traverse((o) => {
  const c = o.userData.cluster;
  if (c !== undefined && !(o.parent && o.parent.userData.cluster === c)) (clusters[c] ||= []).push(o);
});
// 교실 안이면 그 교실만, 복도면 안개에 묻히지 않을 거리 안의 교실만 그린다
// (교실 창은 바깥을 보고 있어서 교실 안에서는 다른 교실이 보일 일이 없다)
function updateVisibility() {
  if (!zones.length) return;
  const p = player.pos;
  const reach = workLight ? 60 : settings.fogDistance + 1;
  zones.forEach((z, i) => {
    const d = Math.hypot(Math.max(z.x0 - p.x, 0, p.x - z.x1), Math.max(z.z0 - p.z, 0, p.z - z.z1));
    const show = inZone ? i === activeZone : d < reach;
    for (const o of clusters[i] || []) o.visible = show;
  });
}
// 천장 등은 꺼져 있을 때 빛 계산에서 빠진다(lamps.js). 켤 때 멈칫하지 않게 두 상태를 모두 컴파일해 둔다.
// (그림자 맵용 깊이 셰이더는 compile()로 안 잡혀서 한 번씩 실제로 그려 본다)
// 그림자 맵 셰이더도 종류별로 고정하고(optimize.js), 시작할 때 화면 밖 물체까지 전부 그림자에 그려 미리 만든다
stabilizeShadowShaders(scene);
const culled = [];
scene.traverse((o) => { if (o.isMesh && o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
for (const v of [true, false]) {
  lamps.setLightsVisible(v);
  moon.shadow.needsUpdate = true;
  post.compile(scene, camera);
  post.render(scene, camera, 0);
}
for (const o of culled) o.frustumCulled = true;
// 달빛 그림자 맵은 위에서 (모든 교실이 보이는 상태로) 그린 것을 계속 쓴다

// ── 설정값 적용 ──
let settings = { ...DEFAULTS };
let workLight = false;   // G키 '밝게 보기'
function apply(s) {
  settings = s;
  const pr = Math.min(s.renderScale, window.devicePixelRatio);
  if (pr !== renderer.getPixelRatio()) {
    renderer.setPixelRatio(pr);
    post.setSize();
  }
  renderer.toneMappingExposure = s.exposure;
  moon.intensity = s.moon;
  player.eye = s.height - 0.11;   // 정수리에서 눈까지 약 11 cm
  player.radius = s.bodyWidth / 2;
  setStepVolume(s.stepVolume);
  flash.angle = THREE.MathUtils.degToRad(s.flashAngle);
  flash.penumbra = s.flashSoftness;
  flash.intensity = flashOn ? s.flashIntensity : 0;
  scene.fog.far = workLight ? 500 : s.fogDistance;
  scene.fog.near = workLight ? 400 : s.fogDistance * 0.15;
  post.material.uniforms.uNoise.value = s.noise;
  post.material.uniforms.uVignette.value = s.vignette;
  syncSliders();
}

// ── 패널 ──
const sliderBox = document.getElementById('sliders');
const sliderEls = {};
for (const def of SLIDERS) {
  const wrap = document.createElement('div');
  wrap.className = 'slider';
  wrap.innerHTML = `<div class="row"><label for="s-${def.key}">${def.label}</label><span class="val"></span></div>
    <input type="range" id="s-${def.key}" min="${def.min}" max="${def.max}" step="${def.step}">`;
  const input = wrap.querySelector('input');
  const val = wrap.querySelector('.val');
  input.addEventListener('input', () => {
    apply({ ...settings, [def.key]: Number(input.value) });
  });
  // 슬라이더에 포커스가 남아 있으면 방향키 등이 슬라이더를 움직이므로 놓아 준다
  input.addEventListener('change', () => input.blur());
  sliderEls[def.key] = { input, val, def };
  sliderBox.appendChild(wrap);
}
function fmt(def, v) {
  const decimals = def.step >= 1 ? 0 : def.step >= 0.1 ? 1 : def.step >= 0.01 ? 2 : 3;
  return v.toFixed(decimals) + def.unit;
}
function syncSliders() {
  for (const { input, val, def } of Object.values(sliderEls)) {
    input.value = settings[def.key];
    val.textContent = fmt(def, settings[def.key]);
  }
}

const toastEl = document.getElementById('toast');
let toastTimer = 0;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1400);
}

document.getElementById('btn-save').addEventListener('click', () => {
  downloadSettings(settings);
  toast('settings.json 저장');
});
const fileInput = document.getElementById('file-load');
document.getElementById('btn-load').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const f = fileInput.files[0];
  if (!f) return;
  try {
    apply(sanitize(JSON.parse(await f.text())));
    toast(`${f.name} 불러옴`);
  } catch {
    toast('설정 파일을 읽지 못했습니다');
  }
  fileInput.value = '';
});
document.getElementById('btn-reset').addEventListener('click', () => { apply({ ...DEFAULTS }); toast('기본값'); });

const statusEl = document.getElementById('status');
function updateStatus() {
  const on = (b) => `<span class="${b ? 'on' : 'off'}">${b ? 'ON' : 'OFF'}</span>`;
  const ls = lamps.state;
  statusEl.innerHTML =
    `손전등   ${on(flashOn)}\n` +
    `교실 등  <span class="${ls === 'OFF' ? 'off' : 'on'}">${ls}</span>\n` +
    `깜빡임   ${on(lamps.flicker)}\n` +
    `이동     ${player.running ? '달리기' : player.speed > 0.2 ? '걷기' : '정지'}${player.noclip ? ' (벽 통과)' : ''}\n` +
    `좌표     x ${player.pos.x.toFixed(1)}  z ${player.pos.z.toFixed(1)}`;
}

// ── 시작 화면과 포인터 잠금 ──
const overlay = document.getElementById('overlay');
const panel = document.getElementById('panel');
overlay.addEventListener('click', () => player.lock());
renderer.domElement.addEventListener('click', () => player.lock());
document.addEventListener('pointerlockchange', () => {
  overlay.classList.toggle('hidden', document.pointerLockElement === renderer.domElement);
});

// ── E키 상호작용: 화면 가운데로 바라보고 있는 가까운 물건 (지금은 교실 전등 스위치) ──
const interactables = room.interactables || [];
const promptEl = document.getElementById('prompt');
let aimed = null;
const _fwd = new THREE.Vector3(), _to = new THREE.Vector3();
function updateAim() {
  aimed = null;
  let best = Infinity;
  camera.getWorldDirection(_fwd);
  for (const it of interactables) {
    _to.copy(it.position).sub(camera.position);
    const dist = _to.length();
    if (dist > 1.7 || !it.inside(player.pos.x, player.pos.z)) continue;
    const along = _to.dot(_fwd);
    if (along <= 0) continue;
    const off = Math.sqrt(Math.max(0, dist * dist - along * along));   // 시선에서 벗어난 거리
    if (off < 0.16 + dist * 0.06 && off < best) { best = off; aimed = it; }
  }
  // 등이 있는 교실의 스위치는 등 상태를 따라간다 (1키로 켜고 꺼도 맞게)
  for (const it of interactables) if (it.kind === 'lightSwitch' && it.lit && it.on !== lamps.anyOn) it.set(lamps.anyOn);
  const text = aimed ? `<b>E</b> ${aimed.on ? '불 끄기' : '불 켜기'}` : '';
  if (promptEl.innerHTML !== text) promptEl.innerHTML = text;
  promptEl.classList.toggle('show', !!aimed);
}
function interact() {
  if (!aimed) return;
  clickSound();
  if (aimed.kind === 'lightSwitch') {
    if (aimed.lit && lamps.lamps.length) {
      lamps.toggleSequence();
      aimed.set(lamps.anyOn);
    } else {
      aimed.set(!aimed.on);                 // 등이 죽은 교실: 딸깍 소리만 나고 아무 일도 없다
      if (aimed.on) toast('...아무 반응이 없다');
    }
  }
}

// ── 키 입력 ──
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement && e.target.type !== 'range') return;
  player.keyDown(e.code);
  if (e.repeat) return;
  switch (e.code) {
    case 'KeyE':
      interact();
      break;
    case 'KeyF':
      flashOn = !flashOn;
      flash.intensity = flashOn ? settings.flashIntensity : 0;
      clickSound();
      break;
    case 'Digit1':
    case 'Numpad1':
      if (!lamps.lamps.length) { toast('이 맵에는 천장 등이 없습니다'); break; }
      toast(lamps.toggleSequence() ? '교실 등 켜는 중' : '교실 등 끔');
      break;
    case 'Digit2':
    case 'Numpad2':
      if (!lamps.lamps.length) { toast('이 맵에는 천장 등이 없습니다'); break; }
      lamps.setFlicker(!lamps.flicker);
      toast(lamps.flicker ? '깜빡임 켬' : '깜빡임 끔');
      break;
    case 'KeyH':
      panel.classList.toggle('hidden');
      break;
    case 'KeyT':                       // 시작 위치 바꾸기
      spawnIndex = (spawnIndex + 1) % room.spawns.length;
      goToSpawn(spawnIndex);
      toast(`시작 위치: ${room.spawns[spawnIndex].label}`);
      break;
    case 'KeyG':                       // 밝게 보기: 안개를 걷고 주변광을 크게 올려 맵 모양을 확인
      workLight = !workLight;
      scene.fog.far = workLight ? 500 : settings.fogDistance;
      scene.fog.near = workLight ? 400 : settings.fogDistance * 0.15;
      toast(workLight ? '밝게 보기 켬' : '밝게 보기 끔');
      break;
    case 'KeyN':                       // 벽 통과 (맵 둘러보기용)
      player.noclip = !player.noclip;
      toast(player.noclip ? '벽 통과 켬' : '벽 통과 끔');
      break;
  }
  if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => player.keyUp(e.code));
window.addEventListener('blur', () => player.keys.clear());

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  post.setSize();
});

// ── FPS 표시 ──
const fpsEl = document.getElementById('fps');
let fpsFrames = 0, fpsTime = 0, worst = 0;
function updateFps(dt) {
  fpsFrames++;
  fpsTime += dt;
  worst = Math.max(worst, dt);
  if (fpsTime >= 0.5) {
    const fps = fpsFrames / fpsTime;
    const c = renderer.domElement;
    fpsEl.textContent = `${fps.toFixed(0)} FPS  ${(1000 / fps).toFixed(1)} ms  (최대 ${(worst * 1000).toFixed(0)} ms)  ${c.width}×${c.height}`;
    fpsEl.style.color = fps >= 55 ? '#8f8' : fps >= 30 ? '#ff8' : '#f88';
    fpsFrames = 0; fpsTime = 0; worst = 0;
  }
}

// ── 루프 ──
const timer = new THREE.Timer();
timer.connect(document); // 탭이 가려졌다 돌아올 때 시간이 튀지 않게
let elapsed = 0, statusTimer = 0;
function frame(timestamp) {
  timer.update(timestamp);
  const dt = Math.min(timer.getDelta(), 0.1);
  elapsed += dt;
  player.update(dt);
  updateZone();
  updateVisibility();
  updateAim();
  updateFlashRig(dt);
  lamps.update(dt);
  room.update(dt);
  // 등이 켜지면 벽·천장에서 튕긴 빛만큼 주변광을 올린다 (간접광 흉내)
  // (학교 맵에서는 등이 있는 교실 안에서만)
  const bounceK = !zones.length ? 0.7 : inZone && zones[activeZone].lit ? 0.7 : 0.1;
  ambient.intensity = settings.ambient + lamps.bounce * bounceK;
  workAmbient.intensity = workLight ? 3 : 0;
  floorLight.intensity = settings.minLight;
  dust.update(elapsed, flash, flashOn, lamps.bounce, renderer.getPixelRatio());
  post.render(scene, camera, elapsed);
  updateFps(dt);
  statusTimer += dt;
  if (statusTimer > 0.15) { statusTimer = 0; updateStatus(); }
}

// 시작 시 이 폴더의 settings.json을 읽어 온다.
loadInitialSettings().then(({ values, from }) => {
  apply(values);
  toast(`설정: ${from}`);
  renderer.setAnimationLoop(frame);
});

// 지금 실행 중인 빌드 번호 (index.html의 도장) — 갱신이 됐는지 확인용
const build = document.querySelector('meta[name="build"]')?.content;
document.getElementById('build').textContent = build ? `빌드 ${build}` : '';

// 개발/테스트용
window.__test = { interactables, scene, camera, player, lamps, flash, moon, renderer, post, apply, zones, get activeZone() { return activeZone; }, get settings() { return settings; } };
