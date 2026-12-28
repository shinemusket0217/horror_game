import * as THREE from 'three';
import { CeilingLamps } from './lamps.js';
import { Player } from './player.js';
import { PostFX } from './post.js';
import { flashlightCookie } from './textures.js';
import { SLIDERS, DEFAULTS, sanitize, loadInitialSettings, downloadSettings } from './settings.js';
import { riseSound, boltSound, gripSound, gripOffSound, doorBangSound, doorBurstSound, farScreamSound, wallHitSound, fallWindSound, landSound, maulSound, biteSound, clickSound, switchSound, setEar, setVolume, samplesReady, updateSpots, lampSound, sparkSound, footstep, distantStep, setStepVolume, pickupSound, equipSound, doorRattleSound, fuseSound, tvCreakSound, stopCreak, tvFizzSound, tileCrackSound, caveRumbleSound, plugSound, caveCrashSound, pillarCrackSound, lockerCrackSound, lockerFallSound, pillarFallSound, doorBreakSound, tileCrashSound, tvSlamSound, tvHitSound, tvCrashSound, unlockSound, doorOpenSound, doorCloseSound, doorSound, DOOR_OPEN, DOOR_SHUT, doorSwingSound, keypadSound, dragSound, revealSound, closetSound, ovenSound, stopDeathSound, heartbeat, stopHeartbeat, setHeartVolume, rubbleHitSound, overheadSound, ceilingBurstSound, screechSound, slamDownSound } from './audio.js';
import { music, loadMusic, HIT } from './music.js';
import { Dust } from './dust.js';
import { mergeStatic, mergeInstanced, dedupeMaterials, stabilizeShadowShaders } from './optimize.js';
import { loadSchoolMap, buildFloor } from './school.js';
import { viewModel, ITEMS } from './items.js';
import { CloseUp, keypadView, pictureView } from './closeup.js';
import { FESTIVAL } from './festival.js';
import { DEV, params, fresh } from './dev.js';
import { prefs, buildPrefs } from './prefs.js';
import { WakeUpIntro, Objective, Quickbar, RoomCutscene } from './story.js';
import { TV } from './hideout.js';
import { Intruder, SHUT, AWAY } from './intruder.js';
import { FallTile } from './falltile.js';
import { Blackout } from './blackout.js';
import { Lurker } from './lurker.js';
import { Rise } from './rise.js';
import { Doorway, POST as GATE_POST } from './doorway.js';
import { PillarFall } from './pillarfall.js';
import { CaveIn } from './cavein.js';
import { Plug } from './plug.js';
import { WallFall } from './wallfall.js';
import { Breakout, RAM, ramPose } from './breakout.js';
import { Maul, MAUL } from './maul.js';
import { Crawl } from './crawl.js';
import { Hunt } from './hunt.js';
import { thread, pinch } from './squeeze.js';
import { Spill } from './spill.js';
import { makeStranger } from './stranger.js';
import { Nudge } from './nudge.js';
import { BOX } from './fusebox.js';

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

// ── 불러오는 동안: 도는 표시와 '로딩중' (index.html). 다 되면 검은 화면에 '클릭하면 시작' ──
const loadingEl = document.getElementById('loading');
function loadingText(cls, text) { loadingEl.className = cls; loadingEl.querySelector('p').textContent = text; }

// ── 맵: 학교 맵 파일의 한 층. 기본은 4층, 주소 뒤에 ?floor=1~5 로 다른 층 (주소 뒤에 붙이는 것은 모두 개발자 모드에서만: dev.js) ──
let room;
try {
  room = buildFloor(scene, await loadSchoolMap('maps/school-map.json'), Number(params.get('floor') ?? 4));
} catch (e) {
  loadingText('failed', '불러오지 못했습니다. 새로고침해 주세요');
  throw e;
}
// 괴물의 몸 (교무실이 있는 층만). 셰이더를 미리 컴파일할 때 같이 그려지게 먼저 장면에 넣어 둔다 (lurker.js가 가져간다)
const stranger = (room.interactables || []).some((it) => it.kind === 'battery') ? await makeStranger().catch((e) => { console.warn('괴물을 불러오지 못했다', e); return null; }) : null;
if (stranger) { stranger.body.userData.dynamic = true; scene.add(stranger.body); }
// 시작 위치: ?team=left 처럼 고를 수 있다. 기본은 오른쪽 팀(1-11 = 이야기가 시작되는 교실)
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
// 흰 상자뿐인 층은 처음부터 밝게 보기로 연다. 고른 빛만으로는 벽 모서리가 안 보여서, 비스듬한 빛을 하나 더 둔다
const workSun = room.plain ? new THREE.DirectionalLight(0xffffff, 0) : null;
if (workSun) { workSun.position.set(0.45, 1, 0.8); scene.add(workSun); }

// ── 달빛: 창가 쪽 바깥 높은 곳에서 비스듬히 들어와 창틀·안전봉·의자 그림자를 바닥에 드리운다 ──
let moon;
if (room.moonSpot) {
  // 달빛은 1-11 한 교실에만. 방향광은 층 전체를 비춰 버리므로, 멀리서 그 교실만 비추는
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
  moon = new THREE.DirectionalLight(0x9fb6e0, 2);   // 1-11이 없는 층: 달빛 없음 (아래에서 꺼 둔다)
}
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.bias = -0.0004;
moon.shadow.normalBias = 0.03;
moon.shadow.radius = 3;
moon.shadow.camera.updateProjectionMatrix();
// 1-11이 없는 층에서는 달빛을 뺀다
if (!room.outdoorLight) { moon.visible = false; moon.castShadow = false; }
// 달도 교실도 움직이지 않으므로 달빛 그림자 맵은 처음 한 번만 그린다 (매 프레임 2048² 렌더 절약)
moon.shadow.autoUpdate = false;
moon.shadow.needsUpdate = true;
scene.add(moon, moon.target);

// ── 손전등 ──
// 카메라를 그대로 따라가지 않고 손에 든 것처럼 약간 늦게 따라온다.
// 들고 다니는 손전등은 NEAR(m)보다 가까우면 더 세지지 않는다. 거리 제곱에 반비례하는 대로 두면
// 코앞의 흰색·아이보리색이 하얗게 날아가 글씨와 무늬가 안 보인다. 그보다 멀면 밝기는 그대로다.
// 셰이더에서는 감쇠 값이 2보다 얼마나 큰지로 정한다: HELD면 NEAR, 2면 0(제한 없음), 그 사이면 그만큼.
// 숨어서 켤 때와 손이 덮칠 때, 복도의 사람이 비추는 빛은 밝기를 따로 맞춰 두었다
const NEAR = 2.2, HELD = 2.002;
{
  const k = 'lights_pars_begin', call = 'getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay )';
  if (!THREE.ShaderChunk[k].includes(call)) console.warn('three.js가 바뀌어 손전등 근거리 밝기를 줄이지 못했습니다');
  THREE.ShaderChunk[k] = THREE.ShaderChunk[k].replace(call, `${call} * pow( 1.0 + pow( ${(NEAR / (HELD - 2)).toFixed(1)} * max( spotLight.decay - 2.0, 0.0 ) / max( lightDistance, 0.1 ), 8.0 ), -0.25 )`);
}
const flashRig = new THREE.Object3D();
scene.add(flashRig);
const flash = new THREE.SpotLight(0xfff0dc, 45, 28, THREE.MathUtils.degToRad(26), 0.55, 2);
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
const AHEAD = new THREE.Vector3(0.02, -0.04, -4);
flash.target.position.copy(AHEAD);
let flashOn = false;     // 손전등 스위치 (꺼내 들었을 때 좌클릭으로)
let lightOn = false;     // 실제로 빛이 나는지 (꺼내 들고 있고 스위치가 켜짐)

// ── 손에 든 물건: 퀵바에서 꺼내면 오른손 아래에서 올라온다 ──
const hand = new THREE.Object3D();
flashRig.add(hand);
const held = {};
for (const item of Object.keys(ITEMS)) {
  const m = viewModel(item);
  hand.add(m);
  held[item] = m;
}
// 손전등은 빛이 나가는 쪽(flash.target)을 향해 들고, 빛은 렌즈에서 나온다
held.flashlight.position.set(0.2, -0.15, -0.44);
held.flashlight.lookAt(flash.target.position);
held.flashlight.updateMatrixWorld(true);
flash.position.copy(held.flashlight.localToWorld(new THREE.Vector3(0, 0, 0.13)));
const LENS = flash.position.clone();
held.fuse.position.set(0.2, -0.15, -0.42);
held.fuse.rotation.set(0.25, -1.25, 0.15);
held.battery.position.set(0.17, -0.13, -0.36);
held.battery.rotation.set(0.35, 0.3, -0.5);
for (const k of [held.councilKey, held.artKey]) {
  k.position.set(0.13, -0.105, -0.29);
  k.rotation.set(-1.05, 0.25, 2.75, 'YXZ');      // 납작한 면을 이쪽으로
}
let shownItem = null;    // 지금 손에 보이는 물건
let handLift = 0;        // 0 = 화면 아래로 내림, 1 = 들어 올림
function updateHand(dt, want) {
  if (shownItem !== want) {
    handLift = Math.max(0, handLift - dt * 6);
    if (handLift === 0) {
      shownItem = want;
      for (const [k, m] of Object.entries(held)) m.visible = k === shownItem;
      if (shownItem) equipSound();
    }
  } else if (shownItem) {
    handLift = Math.min(1, handLift + dt * 4);
  }
  const k = 1 - (1 - handLift) ** 3;
  hand.position.y = -(1 - k) * 0.28 - handPull * 0.25;
  hand.position.z = handPull;
  hand.rotation.x = -(1 - k) * 0.6;
  lightOn = shownItem === 'flashlight' && flashOn && handLift > 0.5 && !blackout.dead;
  held.flashlight.userData.lens.emissiveIntensity = lightOn ? 2.5 * blackout.power : 0;
}

const _lens = new THREE.Vector3(), _ahead = new THREE.Vector3();
let handPull = 0, flashDim = 1, lensZ = LENS.z;      // 벽 앞에서 손을 거둔 거리, 빛을 줄인 비율, 렌즈 자리
const stare = { on: false, at: new THREE.Vector3(), k: 0, was: 0 }, STARE = { wide: 0.6, at: [0.1, -0.1, 0.4], near: 0.8, dim: 0.2 };      // 빛을 넓히는 비율, 빛의 자리, 덜 세지는 거리(NEAR 대신), 밝기: 가까운 몸은 밝고 뒷벽은 가라앉는다      // 코앞의 얼굴 (updateLurker가 채운다), 손전등을 거기 겨눈 정도
function updateFlashRig(dt) {
  flashRig.position.copy(camera.position);
  // 회전은 부드럽게 따라가기 → 빠르게 돌면 빛이 살짝 뒤처진다
  const k = 1 - Math.exp(-dt * 14);
  flashRig.quaternion.slerp(camera.quaternion, k);
  // 벽에 바짝 붙으면 렌즈가 벽 속에 들어가 빛이 사라진다 → 손을 뒤로 거두고, 가까울수록 눈부시지 않게 빛을 줄인다
  if (hide.on) { handPull = 0; lensZ = LENS.z; flashDim = HIDE_FLASH; return; }
  const base = THREE.MathUtils.degToRad(settings.flashAngle);
  if (ram.fly) { handPull = 0; lensZ = LENS.z; flashDim = 2.2; flash.position.copy(LENS); flash.angle = base * 2.1; stare.was = 1; return; }      // 떨어지는 동안: 바닥이 넓게 보이게
  _lens.set(LENS.x, 0, 0).applyQuaternion(flashRig.quaternion);
  _ahead.set(0, 0, -1).applyQuaternion(flashRig.quaternion);
  const flat = Math.max(0.3, Math.hypot(_ahead.x, _ahead.z)), far = -LENS.z * flat + 0.9;
  const gap = player.clearance(flashRig.position.x + _lens.x, flashRig.position.z + _lens.z, _ahead.x / flat, _ahead.z / flat, far) / flat + LENS.z;   // 렌즈에서 벽까지
  // 코앞의 괴물을 볼 때: 손전등은 눈보다 오른쪽 아래, 앞쪽에 있어서 똑바로 비추면 얼굴 밑으로 지나간다. 손을 뒤로 당기고 빛을 넓혀 얼굴과 양팔을 다 비춘다
  _lens.copy(stare.at).sub(camera.position); const away = _lens.length(), off = _lens.angleTo(_ahead);
  const want = stare.on ? (1 - THREE.MathUtils.smoothstep(away, 1.0, 1.9)) * (1 - THREE.MathUtils.smoothstep(off, 0.35, 0.8)) : 0;
  stare.k = want || stare.k > 0.001 ? stare.k + (want - stare.k) * (1 - Math.exp(-dt * 9)) : 0;
  const ramming = ram.on || breakout?.n && !breakout.broken && breakout.x0 - camera.position.x < 1.7 ? 1 : 0; ram.k = ramming || ram.k > 0.001 ? ram.k + (ramming - ram.k) * (1 - Math.exp(-dt * 7)) : 0;      // 벽을 부수는 동안에도 빛을 넓힌다
  const back = ram.on ? ram.back : 0, near = ram.k * (1 - back);      // back: 벽에 부딪히고 뒤를 돌아본 정도. 그동안은 빛을 모아 멀리 있는 문을 비춘다
  const wide = stare.k; if (wide || ram.k || stare.was) flash.angle = base * (1 + STARE.wide * wide + 0.9 * near + 0.3 * back); stare.was = wide || ram.k;
  const pull = Math.max(0, 0.38 - gap, 0.4 * stare.k);
  handPull += (pull - handPull) * k;
  lensZ = LENS.z + pull;
  if (!intruder.active) flash.position.set(mix(LENS.x, STARE.at[0], wide), mix(LENS.y, STARE.at[1], wide), mix(mix(lensZ, STARE.at[2], wide), 0.45, near));      // 그동안은 복도의 사람이 이 빛을 쓴다
  flashDim = mix(Math.min(1, (gap + pull) / 0.9) ** 1.5, STARE.dim, wide); if (ram.k) flashDim = mix(mix(flashDim, 0.6, ram.k), 2.8, back);
}

// ── 교실 천장 등 ──
const sparkEnv = { gain: 1, px: 500, sound: sparkSound };   // 교무실 도어락 스파크 (officefront.js)
const lamps = new CeilingLamps(scene, room.lampUnits, { onSwitch: (s, pos) => lampSound(s === 'on', pos || nearestLamp()), onSpark: sparkSound });
const nearestLamp = () => lamps.lamps.map((l) => l.light.position).sort((a, b) => a.distanceTo(camera.position) - b.distanceTo(camera.position))[0];

// ── 컷신: 손전등을 들고 복도를 걸어오는 사람 (평소에는 숨김) ──
const doorSpot = (it) => it.frame.localToWorld(it.box.getCenter(new THREE.Vector3()));      // 문소리가 나는 자리
const frontDoor = (room.interactables || []).find((it) => it.kind === 'door' && it.which === 'front' && it.lit);
const wallSwitch = (room.interactables || []).find((it) => it.kind === 'lightSwitch' && it.lit);
let lampsDead = false;      // 1-11에 온 사람이 불을 끄고 나면, 그 뒤로는 스위치를 눌러도 켜지지 않는다
function killLamps() { lampsDead = true; if (lamps.anyOn) lamps.toggleSequence(); }
let leaving = false;        // 목표 '교실에서 나가기'가 떠 있는 동안
let searching = false;      // 목표 '교무실 수색하기'가 떠 있는 동안 (학생자치실 열쇠를 찾으면 끝)
let escapeIn = 0;           // 목표를 이룬 뒤 '4층을 빠져나갈 방법을 찾아보기'가 뜨기까지 남은 초 (0 = 기다리지 않음)
const ESCAPE_AFTER = 2.2;   // 줄이 그어진 것을 볼 틈
const intruder = new Intruder(scene, flash, {
  figure: stranger && await makeStranger({ ink: true }),      // 교무실의 괴물과 같은 몸, 색만 검다
  onStep(p) { distantStep(p.setY(room.groundY + 0.1)); },
  onDoor(k) { frontDoor.slide(k); frontDoor.enabled = k === 0; },      // 열려 있는 동안은 '문 열기'가 뜨지 않는다
  // 플레이어가 숨은 뒤 들어왔다 나가는 동안 일어나는 일
  onEvent(name) {
    if (name === 'unlock') unlockSound(doorSpot(frontDoor));
    else if (name === 'open') doorOpenSound(1.7, doorSpot(frontDoor));
    else if (name === 'close') doorCloseSound(1.4, doorSpot(frontDoor));
    else if (name === 'switch') { switchSound(wallSwitch?.position); killLamps(); }
    else if (name === 'gone') {        // 다 멀어졌다: 손전등 빛을 돌려받고, 이제 나올 수 있다. 앞문은 잠그지 않고 갔다
      intruder.stop();
      frontDoor.unlocked = true;
      officeDoor?.set(true);          // 그 사람이 지나가며 열어 둔 교무실 문: 복도로 나오면 이미 열려 있다
      objective.set('교실에서 나가기');
      leaving = true;
    }
  },
});

// ── 떠다니는 먼지 (손전등 빛 안에서만 보인다) ──
const dust = new Dust(scene, room.dustBounds(room.spawns[spawnIndex]), 2400);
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

// 플레이어가 있는 교실(복도면 가장 가까운 교실). 어느 교실을 그릴지 정하는 데 쓴다.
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
// 소리가 벽에 가리는지: 내 귀와 소리 나는 곳 사이에 벽이나 닫힌 문이 있는가 (양 끝은 조금 빼서, 벽에 붙은 스위치나 문 자체의 소리는 안 가린다)
// 넘어진 TV는 소리를 막지 않는다 (옆으로 돌아 들어온다)
const _earA = new THREE.Vector3(), _earB = new THREE.Vector3();
setEar(camera, (pos) => {
  const d = pos.distanceTo(camera.position);
  if (d < 1.5) return false;
  _earA.lerpVectors(camera.position, pos, 0.5 / d); _earB.lerpVectors(camera.position, pos, 1 - 0.6 / d);
  _earA.y = Math.max(_earA.y - room.groundY, 1); _earB.y = Math.max(_earB.y - room.groundY, 1);      // 바닥에서 높이. 책상 위로는 넘어온다
  const hx = tvBlock?.hx;
  if (tvBlock) tvBlock.hx = -1;
  const wall = player.blocked(_earA, _earB);
  if (tvBlock) tvBlock.hx = hx;
  return wall;
});
// 발소리: 유리 파편이 흩어진 곳을 밟으면 유리 밟는 소리가 섞인다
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
    const show = inZone ? i === activeZone || i === zones[activeZone].link : d < reach;
    for (const o of clusters[i] || []) o.visible = show;
  });
  for (const e of room.extras) {
    const show = Math.hypot(Math.max(e.x0 - p.x, 0, p.x - e.x1), Math.max(e.z0 - p.z, 0, p.z - e.z1)) < reach && (!e.show || e.show());
    for (const o of clusters[e.cluster] || []) o.visible = show;
  }
}
// ── 처음 교실에서 막혔을 때의 힌트 (nudge.js): 찾을 것마다 테두리를 만들어 둔다 ──
const find = (kind, item) => (room.interactables || []).find((it) => it.lit && it.kind === kind && it.item === item);
const goal = { flashlight: find('pickup', 'flashlight'), fuse: find('pickup', 'fuse'), box: find('fuseBox'), switch: wallSwitch, door: frontDoor };
const nudge = goal.box && frontDoor ? new Nudge() : null;
if (nudge) {
  const g = frontDoor.frame, local = (it) => g.worldToLocal(it.position.clone()), b = frontDoor.box, size = b.getSize(new THREE.Vector3()), mid = b.getCenter(new THREE.Vector3());
  nudge.object('flashlight', goal.flashlight.object); nudge.object('fuse', goal.fuse.object);
  nudge.frame('box', g, { at: local(goal.box).add(new THREE.Vector3(0, 0, 0.004)), w: BOX.w, h: BOX.h, line: 0.007, soft: 0.03 });
  nudge.frame('switch', g, { at: local(wallSwitch), w: 0.17, h: 0.2, line: 0.006, soft: 0.026 });
  nudge.frame('door', g, { at: mid.setX(b.min.x - 0.02), w: size.z - 0.04, h: size.y - 0.02, line: 0.012, soft: 0.05, turn: -Math.PI / 2 });
}
// 천장 등은 꺼져 있을 때 빛 계산에서 빠진다(lamps.js). 켤 때 멈칫하지 않게 두 상태를 모두 컴파일해 둔다.
// (그림자 맵용 깊이 셰이더는 compile()로 안 잡혀서 한 번씩 실제로 그려 본다)
// 그림자 맵 셰이더도 종류별로 고정하고(optimize.js), 시작할 때 화면 밖 물체까지 전부 그림자에 그려 미리 만든다
stabilizeShadowShaders(scene);
const culled = [];
scene.traverse((o) => { if (o.isMesh && o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
for (const m of Object.values(held)) m.visible = true;    // 손에 드는 물건도 미리 컴파일
intruder.setVisible(true);                                 // 컷신에 나오는 사람도
if (nudge) for (const m of Object.values(nudge.marks)) m.visible = true;
for (const v of [true, false]) {
  lamps.setLightsVisible(v);
  moon.shadow.needsUpdate = true;
  post.compile(scene, camera);
  post.render(scene, camera, 0);
}
for (const o of culled) o.frustumCulled = true;
for (const m of Object.values(held)) m.visible = false;
intruder.setVisible(false);
if (nudge) for (const m of Object.values(nudge.marks)) m.visible = false;
if (stranger) stranger.body.visible = stranger.throat.visible = false;
// 달빛 그림자 맵은 위에서 (모든 교실이 보이는 상태로) 그린 것을 계속 쓴다

// ── 설정값 적용 ──
let settings = { ...DEFAULTS };
let workLight = room.plain;   // G키 '밝게 보기' (흰 상자 층은 켠 채로 시작)
function apply(s) {
  settings = s;
  const pr = Math.min(s.renderScale, window.devicePixelRatio) * prefs.scale;
  if (pr !== renderer.getPixelRatio()) {
    renderer.setPixelRatio(pr);
    post.setSize();
  }
  renderer.toneMappingExposure = s.exposure * prefs.bright;
  player.sens = prefs.sens; setVolume(prefs.volume);
  moon.intensity = s.moon;
  lamps.brightness = s.lampBrightness;
  lamps.sparkGain = 1 / Math.max(s.exposure, 0.2);   // 화면을 어둡게 맞춰도 스파크는 눈에 띄게
  player.eye = s.height - 0.11;   // 정수리에서 눈까지 약 11 cm
  player.radius = s.bodyWidth / 2;
  setStepVolume(s.stepVolume);
  setHeartVolume(s.heartVolume); music.volume = s.musicVolume;
  flash.angle = THREE.MathUtils.degToRad(s.flashAngle);
  flash.penumbra = s.flashSoftness;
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
function toast(msg, ms = 1400) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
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

// ── 전체화면 (F키 또는 패널 버튼). 나갈 때는 F 또는 Esc ──
const fsBtn = document.getElementById('btn-fullscreen');
const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;
function toggleFullscreen() {
  if (fsElement()) {
    (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
    return;
  }
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req) { toast('이 브라우저는 전체화면을 지원하지 않습니다'); return; }
  const wasLocked = document.pointerLockElement === renderer.domElement;
  Promise.resolve(req.call(el, { navigationUI: 'hide' }))
    .then(() => { if (wasLocked && document.pointerLockElement !== renderer.domElement) player.lock(); })
    .catch(() => toast('전체화면으로 바꾸지 못했습니다'));
}
fsBtn.addEventListener('click', toggleFullscreen);
const onFsChange = () => { fsBtn.textContent = fsElement() ? '전체화면 끄기' : '전체화면'; };
document.addEventListener('fullscreenchange', onFsChange);
document.addEventListener('webkitfullscreenchange', onFsChange);

const statusEl = document.getElementById('status');
function updateStatus() {
  const on = (b) => `<span class="${b ? 'on' : 'off'}">${b ? 'ON' : 'OFF'}</span>`;
  const ls = lamps.state;
  statusEl.innerHTML =
    `손전등   ${!quickbar.has('flashlight') ? '<span class="off">없음</span>' : shownItem === 'flashlight' ? on(flashOn) : '<span class="off">넣어 둠</span>'}\n` +
    `교실 등  <span class="${ls === 'OFF' ? 'off' : 'on'}">${ls}</span>\n` +
    `깜빡임   ${on(lamps.flicker)}\n` +
    `이동     ${player.crouch ? '앉음 ' : ''}${player.running ? '달리기' : player.speed > 0.2 ? '걷기' : '정지'}${player.noclip ? ' (벽 통과)' : ''}\n` +
    `좌표     x ${player.pos.x.toFixed(1)}  z ${player.pos.z.toFixed(1)}`;
}

// ── 시작(클릭)과 일시정지(Esc), 포인터 잠금 ──
const overlay = document.getElementById('overlay');
const panel = document.getElementById('panel');
let begun = false;      // 처음 클릭해서 시작했는가
loadingEl.addEventListener('click', () => { if (loadingEl.className === 'ready') player.lock(); });
overlay.addEventListener('click', (e) => { if (!e.target.closest('#prefs, #credits')) player.lock(); });
buildPrefs(document.getElementById('prefs'), () => apply(settings));
renderer.domElement.addEventListener('click', () => player.lock());
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === renderer.domElement;
  if (locked) { begun = true; loadingText('done', ''); }
  overlay.classList.toggle('hidden', locked || !begun);
  if (locked) intro.start();      // 클릭하면 시작 컷신이 흐른다 (마우스를 풀면 멈춘다)
});
const closeup = new CloseUp(document.getElementById('closeup'), player);      // 포스터, 도어락을 크게 띄워 본다
// 좌클릭: 손전등을 들고 있으면 켜고 끈다
document.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || document.pointerLockElement !== renderer.domElement || intro.active || roomCut.active) return;
  if (dead || grab) return;
  if (closeup.on) { closeup.click(); return; }
  if (quickbar.held === 'flashlight') {
    if (!flashOn && intruder.active) { toast(intruder.outside ? '(아직 복도에 있다. 불빛이 보일 것이다)' : '(불빛이 새어 나갈 것이다)', 1800); return; }      // 발소리가 다 사라질 때까지
    clickSound();
    if (blackout.flat) { cellHint(); return; }
    if (blackout.dead) { if (blackout.dark) toast('(켜지지 않는다)', 1200); return; }
    flashOn = !flashOn;
  } else if (quickbar.held === 'battery') {           // 챙겨 둔 건전지를 손전등에 끼운다
    if (!blackout.flat) { toast('(손전등에 들어가는 건전지다. 아직은 필요 없다)', 2000); return; }
    quickbar.remove('battery');
    changeCells(camera.position);
  }
});

// ── 이야기: 시작 컷신 → 목표 '교실 조사하기' → 손전등과 퓨즈를 찾으면 다음 컷신 ──
const quickbar = new Quickbar(document.getElementById('quickbar'), {
  labels: Object.fromEntries(Object.entries(ITEMS).map(([k, v]) => [k, v.short || v.label])),
});
const objective = new Objective(document.getElementById('objective'));
// 손전등이 꺼지고, 교무실에서 건전지를 갈 때까지 (blackout.js)
let gotCell = false;       // 교무실 상자에서 건전지를 하나 챙겼는가
function cellHint() { toast(`${quickbar.items.indexOf('battery') + 1}번으로 건전지를 꺼내고, 좌클릭으로 갈아 끼운다`, 3600); }
function changeCells(pos) {
  if (quickbar.held !== 'flashlight') quickbar.select(quickbar.items.indexOf('flashlight'));
  shownItem = null; handLift = 0;                      // 손을 내리고 간다
  for (const m of Object.values(held)) m.visible = false;
  player.frozen = true;
  blackout.change(pos);
}
const artDoor = (room.interactables || []).find((i) => i.lock === 'artKey');      // 미술 교과실의 복도 쪽 문
const artGate = artDoor ? artDoor.frame.localToWorld(artDoor.box.getCenter(new THREE.Vector3())) : null, artZ = artGate?.z || 0;      // 그 문간의 한가운데 (열리면 box가 문짝을 따라 돌아가므로 닫혀 있을 때 재어 둔다)
const artBack = (room.interactables || []).find((i) => i.kind === 'swing' && i.room === '미술 교과실' && i !== artDoor);      // 거기서 미술실로 가는 안쪽 문. 챕터 1 동안에는 잠겨 있다
let artSearch = '';       // 목표 '미술 교과실 조사하기': '' 아직 안 들어갔다 → 'on' 떠 있다 → 'done' 금 간 벽을 살펴봤다
const crackedWall = (room.interactables || []).find((i) => i.cue === 'blackout');
const blackout = new Blackout({
  drips: room.drips || [], wall: crackedWall?.position, rooms: room.art || [],
  on: {
    spare: () => quickbar.has('battery'),
    died(state, dud) {
      flashOn = lightOn = false;
      toast(dud ? '(또 꺼졌다. 이 건전지도 다 된 것 같다)' : state === 'flat' ? '(손전등이 꺼졌다. 챙겨 둔 건전지가 있다)' : '(손전등이 꺼졌다. 건전지가 다 된 것 같다)', 2700);
    },
    goal(state, dud) {
      if (state === 'flat') { cellHint(); return; }      // 챙겨 둔 건전지로 갈면 된다: 목표는 그대로 두고 방법만 알려 준다
      escapeIn = 0;
      objective.set(dud ? '교무실에서 다른 건전지 찾기' : '교무실에서 건전지 찾기');
    },
    changed(state) {                                 // 두 번째(done)에는 불을 켜는 순간 괴물이 보인다 (updateLurker)
      player.frozen = false; flashOn = false;
      toast('건전지를 갈았다 — 좌클릭으로 켠다', 3000);
      if (state !== 'done') return;
      objective.complete();
      if (!lurker) escapeIn = ESCAPE_AFTER;      // 곧 괴물이 나타난다: 얼굴 위로 새 목표가 뜨지 않게, 교무실을 나설 때까지 비워 둔다
    },
  },
});
const intro = new WakeUpIntro({
  eyesEl: document.getElementById('eyes'),
  skipEl: document.getElementById('skip'),
  canvas: renderer.domElement,
});
intro.onDone = () => {
  if (room.plain) return;                 // 흰 상자 층에는 이야기가 없다
  const sp = room.spawns[spawnIndex];
  player.yaw = sp.yaw;
  player.pitch = 0;
  quickbar.el.classList.add('show');      // 빈 퀵바: 아무것도 가진 게 없다
  objective.set('교실 조사하기');
};
if (params.get('intro') === '0' || room.plain) { intro.start(); intro.finish(); }   // 주소 뒤 ?intro=0 이면 컷신 없이 시작
// 방 조사가 끝나는 조건: 교실 불이 켜져 있는 상태(퓨즈를 끼워야 켜짐)에서, 앞문이나 뒷문을 하나라도 열어 봤다 (불을 켜기 전에 열어 본 것도 친다)
// (light는 매 프레임 지금 불이 켜져 있는지로 바뀐다. 한번 켠 불은 스위치로 끌 수 없다)
const searched = { light: false, front: false, back: false };
let roomSearched = false;
function checkObjective(byLight = false) {
  if (roomSearched || intro.active || !searched.light || !(searched.front || searched.back)) return;
  roomSearched = true;
  objective.complete();
  tvTimer = setTimeout(loosenTv, byLight ? 4000 : 1200);      // 불을 켠 것이 마지막이면 환해진 교실을 둘러볼 틈을 준다
}
// 다음에 할 것과, 진전이 없을 때 몇 초 뒤에 테두리로 알려 줄지
function nextStep() {
  if (roomSearched || touring || intro.active || roomCut.active || hide.on) return null;
  if (!goal.flashlight.taken) return { name: 'flashlight', after: 60 };
  if (goal.box.powered) return !searched.light ? { name: 'switch', after: 40 } : { name: 'door', after: 40 };
  return goal.fuse.taken ? { name: 'box', after: 60 } : { name: 'fuse', after: 90 };
}
function updateNudge(dt) {
  const { flashlight: l, fuse: f, box } = goal, c = renderer.domElement;
  nudge.update(player.locked && !closeup.on ? dt : 0, nextStep(), [l.taken, f.taken, box.powered, searched.light, searched.front || searched.back].join(), { gain: lamps.sparkGain, w: c.width, h: c.height });
}
// 방 조사가 끝나면 앞벽의 TV가 삐걱거리고, 그 가까이에서 TV가 시야에 들어오는 순간 떨어진다. 그동안은 그대로 움직일 수 있고,
// 바닥에 떨어지고 나서 잠깐 뒤에 그쪽을 바라보면서 컷신이 시작된다
const TV_NEAR = 2.4;                      // TV에서 이만큼(m) 안으로 다가와야 떨어진다
const TV_PAUSE = 0.7;                     // 바닥에 부딪힌 뒤 컷신까지 (초)
let tvDrop = null;                        // 떨어지는 중 { after: 바닥에 부딪힌 뒤 흐른 시간, 그 전에는 -1 }
let tvWaiting = false, tvSeen = 0, tvTimer = 0;
const TV_CREAK = 1;                       // 이미 TV를 보고 있었어도 삐걱거리는 소리는 이만큼(초) 들려준다
const _tv = new THREE.Vector3();
function readyTv() {                       // 1-11의 TV를 찾아 소리를 잇는다
  hide.it = interactables.find((it) => it.kind === 'hide' && it.lit);
  if (!hide.it) return null;
  const { hideout } = hide.it;
  const at = () => hideout.group.getWorldPosition(new THREE.Vector3());
  hideout.onCreak = () => tvCreakSound(at());
  hideout.onFizz = (dur, k) => tvFizzSound(dur, k, at());
  hideout.onSlam = () => tvSlamSound(at());
  hideout.onHit = (k) => tvHitSound(k, at());
  hideout.onCrash = () => { tvCrashSound(at()); if (tvDrop) tvDrop.after = 0; };
  return hideout;
}
function loosenTv() {
  const hideout = readyTv();
  if (!hideout) return;
  hideout.loosen();
  tvWaiting = true; tvSeen = 0;
}
// 가까이 와서 화면에 TV가 걸치기만 하면 (가로든 세로든 1/5쯤 들어오면) 바로 떨어진다
function watchTv(dt) {
  tvSeen += dt;                            // 삐걱거리기 시작한 뒤 흐른 시간
  if (tvSeen < TV_CREAK || !lamps.lamps.some((l) => l.power)) return;
  const { hideout, frame } = hide.it, g = hideout.group;
  g.getWorldPosition(_tv).sub(camera.position);
  if (Math.hypot(_tv.x, _tv.z) > TV_NEAR) return;
  if (_tv.dot(_to.set(0, 0, 1).transformDirection(frame.matrixWorld)) > 0) return;      // 화면이 안 보이는 뒤쪽
  let n = 0;
  for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) {
    g.localToWorld(_tv.set(i * TV.w * 0.3, k * TV.h * 0.3, 0)).project(camera);
    if (Math.abs(_tv.x) < 1 && Math.abs(_tv.y) < 1 && _tv.z < 1) n++;
  }
  if (n >= 3 && !underTv()) dropTv();
}
// 떨어질 자리에 서 있으면 비켜설 때까지 떨어지지 않는다
function underTv() {
  const { hideout, frame } = hide.it, c = hideout.collider;
  frame.worldToLocal(_tv.copy(player.pos));
  return Math.abs(_tv.x - c.x) < c.hx + 0.35 && _tv.z < c.z + c.hz + 0.35;
}
function dropTv() {
  tvWaiting = false;
  tvDrop = { after: -1 };
  stopCreak();
  hide.it.hideout.fall();
  blockTv(true);                           // 떨어질 자리는 이제 지나갈 수 없다
}
function updateDrop(dt) {
  if (tvDrop.after < 0 || (tvDrop.after += dt) < TV_PAUSE) return;
  tvDrop = null;
  startRoomCutscene();
}
// 이어지는 컷신: 떨어진 TV를 보고 있는데, 그 소리에 복도 멀리서 누군가 다가온다.
// 제자리에서 앞문 쪽을 보다가 사람이 창으로 보이기 직전에 끝나고 목표가 '숨기'로 바뀐다
const TV_FOV = 52;                        // TV를 볼 때
const CUT_FOV = 60;                       // 컷신 동안 천천히 당기는 시야각
const HIDE_FOV = 60;                      // 숨어서 내다볼 때
const HIDE_ZOOM = 38;                     // 사람이 들어왔을 때
const HIDE_ROLL = 0.2;                    // 숨어 있는 동안 고개를 오른쪽으로 기울인 각도 (라디안)
const baseFov = camera.fov;
function setFov(v) { if (Math.abs(camera.fov - v) > 0.01) { camera.fov = v; camera.updateProjectionMatrix(); } }
const skipEl = document.getElementById('skip');
const roomCut = new RoomCutscene({
  onDone() {
    skipEl.classList.remove('show');
    player.keys.clear();
    hide.it.hideout.crackle(null);
    hide.it.hideout.settle();              // 건너뛰었어도 TV는 떨어진 상태로
    hide.it.enabled = true;
    beginHiding();
  },
});
// 목표 '숨기'가 뜬 때부터
function beginHiding() {
  hide.it.enabled = true;
  intruder.linger();
  objective.set('숨기');
}
let tvBlock = null;                        // 떨어진 TV가 막는 자리
const tvGlass = { x: 0, z: 0, r: 0.85 };    // 그 앞에 튄 유리 파편 (밟으면 소리가 난다)
function blockTv(on) {
  const i = room.colliders.indexOf(tvBlock);
  if (i >= 0) room.colliders.splice(i, 1);
  tvBlock = null;
  const k = room.shards.indexOf(tvGlass);
  if (k >= 0) room.shards.splice(k, 1);
  if (!on) return;
  const { hideout, frame } = hide.it, c = hideout.collider, at = frame.localToWorld(new THREE.Vector3(c.x, 0, c.z));
  room.colliders.push(tvBlock = { x: at.x, z: at.z, hx: c.hx, hz: c.hz, rot: c.rot + frame.rotation.y });
  frame.localToWorld(at.set(c.x, 0, c.z + 1.0));
  tvGlass.x = at.x; tvGlass.z = at.z;
  room.shards.push(tvGlass);
}
const tvAim = new THREE.Vector3();         // 떨어진 TV에서 바라보는 점
function startRoomCutscene() {
  const door = interactables.find((it) => it.kind === 'door' && it.which === 'front' && it.lit);
  if (!door) return;
  // 문 가운데보다 조금 위(문 유리창 높이)를 본다
  const target = door.position.clone(); target.y += 0.35;
  player.keys.clear();
  player.vel.set(0, 0);
  player.crouch = false;
  hide.it.hideout.group.getWorldPosition(tvAim);
  roomCut.start({
    yaw: player.yaw, pitch: player.pitch, door: target, tv: tvAim, at: { x: player.pos.x, z: player.pos.z },
  });
  // 인기척에 손전등을 끄고 집어넣는다 (이 빛은 이제 복도의 사람이 쓴다)
  if (lightOn) clickSound();
  flashOn = false;
  quickbar.putAway();
  intruder.start(door.frame, RoomCutscene.STEPS_AT);
  skipEl.classList.add('show');
}

// ── 숨기: 떨어진 TV 뒤에 웅크려, 고개를 오른쪽으로 기울인 채 틈새로 앞문을 본다 ──
const fadeEl = document.getElementById('fade');
const hide = { it: null, on: false, busy: false, yaw: 0, pitch: 0, eye: new THREE.Vector3() };
// 그 사람이 앞문 앞에 온 때부터 문을 닫고 나갈 때까지는 나올 수 없다
const trapped = () => intruder.active && intruder.mode === 'visit' && intruder.v < AWAY[0];
function toggleHide() {
  if (hide.busy || dead || grab) return;
  if (hide.on && trapped()) { toast('(지금 나가면 들킨다)', 1800); return; }
  hide.busy = true;
  fadeEl.classList.add('show');
  equipSound();
  hideTimer = setTimeout(() => {           // 까매진 사이에 자리를 옮긴다
    hide.busy = false;
    fadeEl.classList.remove('show');
    if (!dead) setHidden(!hide.on);
  }, 330);
}
// 문이 열리기 직전(RUSH초)까지 안 숨었으면: 화면이 어두워지고, 급한 발소리와 함께 스스로 TV 뒤로 들어간다
const RUSH = 3.7, RUSH_STEPS = [300, 180, 170, 170, 190, 230];      // 발소리 사이의 간격 (ms)
function rushHide() {
  hide.busy = player.frozen = true;
  closeup.close(); player.keys.clear(); player.vel.set(0, 0);
  fadeEl.classList.add('show');
  let i = 0;
  const next = () => {
    if (i < RUSH_STEPS.length - 1) footstep({ run: true, crunch: i > 2 }); else if (i < RUSH_STEPS.length) equipSound();      // TV 앞에는 유리 파편이 있다
    else { hide.busy = player.frozen = false; fadeEl.classList.remove('show'); setHidden(true); return; }
    hideTimer = setTimeout(next, RUSH_STEPS[++i] ?? 260);
  };
  hideTimer = setTimeout(next, RUSH_STEPS[0]);
}
let hideTimer = 0;
// 손에 든 물건은 그대로 들고 있다. 그 사람이 와 있으면 손전등은 숨으면서 끈다
function setHidden(on) {
  const { it } = hide, f = it.frame;
  hide.on = on;
  it.hideout.shade(on);
  if (on && flashOn && intruder.active) { clickSound(); flashOn = false; }
  player.keys.clear();
  player.vel.set(0, 0);
  if (hide.on) {
    hide.eye.copy(f.localToWorld(it.eye.clone()));
    const d = f.localToWorld(it.look.clone()).sub(hide.eye);
    player.yaw = hide.yaw = Math.atan2(-d.x, -d.z);
    player.pitch = hide.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    player.pos.set(hide.eye.x, 0, hide.eye.z);
    camera.near = 0.02;                  // 코앞의 TV가 잘려 뚫려 보이지 않게
    setFov(HIDE_FOV);
    objective.complete();
  } else {
    const e = f.localToWorld(it.exit.clone());
    player.pos.set(e.x, 0, e.z);
    camera.near = 0.05;
    setFov(baseFov);
  }
}
// 숨어 있는 동안의 카메라: 고개만 조금 돌릴 수 있고, 숨 쉬는 만큼 살짝 흔들린다
function updateHidden(dt) {
  const clamp = THREE.MathUtils.clamp;
  player.keys.clear();
  player.yaw = clamp(player.yaw, hide.yaw - 0.16, hide.yaw + 0.16);
  player.pitch = clamp(player.pitch, hide.pitch - 0.12, hide.pitch + 0.12);
  hide.it.hideout.follow(intruder.active ? intruder.torch.position : null, dt);
  // 앞문이 열리면 숨죽이고 들여다보듯 서서히 당겨 본다
  const near = intruder.active && intruder.mode === 'visit' && intruder.v > 5 && intruder.v < SHUT + 2.2;
  setFov(camera.fov + ((near ? HIDE_ZOOM : HIDE_FOV) - camera.fov) * (1 - Math.exp(-dt * 0.7)));
  camera.position.copy(hide.eye);
  camera.position.y += Math.sin(elapsed * 1.5) * 0.004;
  camera.rotation.set(player.pitch, player.yaw, -HIDE_ROLL + Math.sin(elapsed * 0.75) * 0.006, 'YXZ');
}

// ── 심장 소리 ── 숨어 있는 동안 뛴다. 느리고 작게 시작해, 그 사람이 가까울수록 빨라지면서 커진다. 가고 나면 천천히 가라앉다가 멎는다
let fear = 0;
function updateHeart(dt) {
  if (!hide.on || dead || !player.locked) { stopHeartbeat(); if (!hide.on || dead) fear = 0; return; }
  let to = 0;
  // 문을 닫고 나간 뒤에는 (멀어지는 발소리가 남아 있어도) 무서울 것이 없다
  if (intruder.active && !(intruder.mode === 'visit' && intruder.v >= SHUT)) {
    intruder.root.localToWorld(_heart.set(intruder.x, 0, intruder.z));
    const d = Math.hypot(_heart.x - camera.position.x, _heart.z - camera.position.z);
    const inside = intruder.mode === 'visit' && intruder.v > 3 && intruder.v < SHUT, low = inside ? 0.55 : 0.25;      // 자물쇠 소리부터 문이 닫힐 때까지는 특히
    to = low + (0.95 - low) * THREE.MathUtils.clamp((7 - d) / 5, 0, 1);
  }
  fear += (to - fear) * (1 - Math.exp(-dt * (to <= fear ? 0.22 : to === 1 ? 1.2 : 0.35)));
  if (to === 0 && fear < 0.06) stopHeartbeat(); else heartbeat(fear);      // 다 가라앉으면 멎는다. 떠난 뒤 다시 숨으면 처음부터 안 뛴다
}
const _heart = new THREE.Vector3();

// ── 사람이 와 있는 동안 ── 들켜서 잡히는 일은 없다. 숨지 않았으면 문이 열리기 전에 스스로 숨고, 그 뒤로는 나갈 때까지 못 나온다.
// 나간 뒤에도 멀어지는 발소리가 사라질 때까지는 손전등을 켤 수 없다
function updateHiding(dt) {
  if (intruder.mode !== 'visit') return;
  const { v } = intruder;
  if (v >= RUSH && v < SHUT && !hide.on && !hide.busy) rushHide();
}

const HIDE_FLASH = 0.1;                  // 코앞의 TV가 하얗게 타지 않게 줄인 비율

let grab = null;                           // 괴물에게 잡혀 있는 동안 { light } (startMaul)
const officeDoor = (room.interactables || []).find((it) => it.kind === 'swing' && it.room === '2교무실');
let shutOffice = false;      // 교무실 문을 닫아야 한다
const cellBox = (room.interactables || []).find((it) => it.kind === 'battery');
// ── 교무실의 괴물 (lurker.js) ── 손전등이 꺼져 있는 동안 안쪽은 새까맣고, 새 건전지로 불을 켜면 코앞에서 들여다보고 있다
const lurker = cellBox && stranger ? new Lurker(cellBox.frame, cellBox.space, stranger) : null;
if (lurker) player.colliders.push(...lurker.blocks);
const maul = lurker ? new Maul(lurker) : null;      // 괴물에게 잡혔을 때 (maul.js)
const AIM = 0.02;                                  // 불을 켜기 전, 얼굴에서 이만큼 위를 본다 (양팔이 다 들어오게)
const inOffice = (v) => cellBox.frame.worldToLocal(new THREE.Vector3(v.x, 0, v.z)), offOffice = (v) => cellBox.frame.localToWorld(new THREE.Vector3(v.x, 0, v.z));
// 불이 켜지면 몸을 일으켜 걸어 나온다 (rise.js). 시선도 걸음도 붙들지 않는다
const rise = lurker ? new Rise(lurker, {
  route: (a, b) => { const body = lurker.blocks[1], was = body.hx; body.hx = -1; const path = player.findPath(offOffice(a), offOffice(b), 0.27); const bare = !path && hunt?.on && (hunt.ghost > 0 || player.sweep(offOffice(a), 0.03, 9)(offOffice(b))); body.hx = was; const way = path || (bare ? [offOffice(a), offOffice(b)] : null); if (!way) return null; const line = hunt?.on ? thread(way) : way; return Object.assign(line.map(inOffice), { tight: line.tight }); },      // 추격 중에는 플레이어가 지나온 자취를 밟으므로, 벽이나 닫힌 문만 없으면 좁아도 지나간다
  gap: (p, yaw) => { if (!hunt?.on) return null; const at = offOffice(p), to = offOffice({ x: p.x + Math.sin(yaw), z: p.z + Math.cos(yaw) }); const q = pinch(at, { x: to.x - at.x, z: to.z - at.z }); if (q.face) { const f = inOffice({ x: at.x + q.face.x, z: at.z + q.face.z }); q.face = { x: f.x - p.x, z: f.z - p.z }; } return q; },      // 좁은 데서는 몸을 숙이고 팔을 모은다 (squeeze.js)
  step: (p, pace) => distantStep(offOffice(p).setY(room.groundY + 0.1), pace),      // 1-11에 걸어 들어올 때와 같은 발소리. 걸음이 빨라질수록 무거워진다
  cue: (name, p) => (name === 'bolt' ? boltSound(p) : riseSound(name, p)),
  land: (p) => {
    if (hunt?.on) return hunt.land(p);
    // 달려오다가 문 앞에 닿으면 멈추지 않고 그대로 문틀을 붙잡는다
    if (!doorway || doorway.on || doorway.out || Math.hypot(p.x - DOORWAY.x, p.z - DOORWAY.z) > 1.15) return false;
    officeDoor.enabled = false; doorway.start(rise, inOffice(player.pos).x < gateMid.x ? -1 : 1, !officeDoor.opened); return true;
  },
}) : null;
// 플레이어가 나가면 문 앞까지 와서, 문틀을 붙잡고 복도로 빠져나온다 (doorway.js)
const gateMid = officeDoor && lurker ? inOffice(officeDoor.position) : null, DOORWAY = gateMid && { x: gateMid.x + 0.06, z: GATE_POST };
const doorway = gateMid ? new Doorway({
  cx: gateMid.x, half: 0.5, D: gateMid.z - 0.05,
  open: (s) => { if (!officeDoor.opened && officeDoor.toggle(s)) { doorSwingSound(s, true, doorSpot(officeDoor)); setTimeout(() => gripSound(doorSpot(officeDoor), 1.2), s * 1000); } },
  grab: (p, k) => gripSound(offOffice(p).setY(room.groundY + p.y), k), free: (p) => gripOffSound(offOffice(p).setY(room.groundY + p.y)), pull: (p) => riseSound('body_up2', offOffice(p).setY(room.groundY + p.y), 1.7),
}) : null;
if (rise) rise.gate = doorway;
let hunt = null;      // 복도로 나온 다음의 추격 (hunt.js). 무너지는 복도(cavein)를 만든 뒤에 채운다
const POST = { x: 0.2, z: 4.2, aisle: 3.4 };
let nagged = 0, boltIn = 0;      // nagged: '손전등부터 켜 보자'를 다시 띄우기까지 (초), boltIn: 장면 다시 보기에서 벌떡 일어나기 전에 잠깐 (초)
const stepUp = { on: false, x: 0, z: 0, yaw: 0, pitch: 0 };      // 건전지를 가는 동안 상자 앞으로 다가선다
const mix = (a, b, k) => a + (b - a) * k, turnTo = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k, ease = (t, a, b) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
// 자리에 선 눈에서 괴물의 얼굴을 보는 방향. 불을 켜기 전에 미리 여기를 보고 있어야 켜는 순간 소리와 얼굴이 같이 나온다
function gaze() {
  const e = _view.set(lurker.spot.x, room.groundY + player.eye, lurker.spot.z); lurker.update(0, e, true);
  const f = lurker.face; return { yaw: Math.atan2(e.x - f.x, e.z - f.z), pitch: Math.atan2(f.y - e.y, Math.hypot(e.x - f.x, e.z - f.z)) + AIM };
}
let fleeing = false;      // 목표 '도망치기'를 띄웠는가: 괴물을 보고 교무실을 나선 순간부터 미술 교과실에 들어갈 때까지
function fleeGoal() { if (fleeing) return; fleeing = true; escapeIn = 0; objective.set('도망치기'); }
// ── 추격 음악 ── 교무실을 나서서 괴물이 달려들기 시작하면 틀고, 인트로의 '쾅'을 괴물이 문턱을 넘어 튀어나오는 때에 맞춘다. 미술 교과실에 들어오면 서서히 줄이고, 잡히면 뚝 끊는다
const BURST = 1.7;      // 나선 뒤 괴물이 문턱을 넘기까지 (초, 대략). 문 앞에 닿으면 남은 시간을 알게 되어 다시 맞춘다
let score = '';         // '' 아직, 'on' 나는 중, 'done' 미술 교과실에 들어와서 껐다
function updateMusic() {
  music.hold(!player.locked);
  if (!player.locked) return;
  if (dead || grab) { music.stop(0.03); return; }
  if (!fleeing || boltIn || score === 'done') return;
  if (inArt(player.pos)) { score = 'done'; music.stop(3); return; }
  const coming = lurker?.seen && !hunt.on && !doorway.out && !caveReady;      // 아직 교무실에서 나오지 않았다. 체크포인트에서 다시 시작했으면 '쾅'부터 바로
  if (!score) { music.play(coming ? HIT - BURST : HIT - 0.08); if (music.on) score = 'on'; }
  else if (coming && doorway.on && doorway.t < -0.1 && music.at < HIT && Math.abs(HIT + doorway.t - music.at) > 0.04) music.play(HIT + doorway.t);
}
function updateLurker(dt) {
  const s = blackout.state, waiting = (s === 'dark' || s === 'changing' || s === 'done') && !lurker.seen;
  if (waiting !== lurker.shade.visible) { if (waiting) lurker.hide(); else if (!lurker.seen) lurker.reset(); }
  const at = waiting || s === 'done' ? lurker.inside(player.pos) : null;
  nagged = Math.max(0, nagged - dt);
  if (waiting && at && s === 'changing') {
    const c = cellBox.frame.localToWorld(cellBox.box.getCenter(_view)), e = lurker.spot;
    if (!stepUp.on) Object.assign(stepUp, { on: true, x: player.pos.x, z: player.pos.z, yaw: player.yaw, pitch: player.pitch });
    const q = ease(blackout.t, 0, 1), up = ease(blackout.t, 0.8, 2.45), yaw = Math.atan2(e.x - c.x, e.z - c.z), pitch = Math.atan2(c.y - room.groundY - player.eye, Math.hypot(e.x - c.x, e.z - c.z)) * 0.7, g = gaze();      // 다가서서 상자를 내려다보다가, 천천히 고개를 든다
    player.pos.x = mix(stepUp.x, e.x, q); player.pos.z = mix(stepUp.z, e.z, q); player.crouch = false;
    player.yaw = turnTo(turnTo(stepUp.yaw, yaw, q), g.yaw, up); player.pitch = mix(mix(stepUp.pitch, pitch, q), g.pitch, up);
  } else stepUp.on = false;
  player.rooted = !!at && waiting && s === 'done';      // 불을 켜기 전에는 그 자리에서 움직이지 않고, 시선도 조금만 움직인다
  player.leash = player.rooted ? { ...gaze(), x: 0.12, y: 0.07 } : null; player.tether(); if (player.rooted) player.crouch = false;
  if (player.rooted && !nagged && ['KeyW', 'KeyA', 'KeyS', 'KeyD'].some((c) => player.keys.has(c))) { nagged = 4; toast('(손전등부터 켜 보자)', 1800); }
  if (waiting && s === 'done' && lightOn && at) {
    lurker.show(); revealSound(); toastEl.classList.remove('show');      // '좌클릭으로 켠다' 안내가 얼굴을 가리지 않게
    rise.start(camera.position); rise.update(0, inOffice(player.pos)); lurker.update(0, camera.position, true); stare.k = 1;
    player.rooted = false; player.leash = null;
  }
  if (hunt.on) hunt.update(dt, camera.position);
  else if (lurker.seen && !lurker.standing) {      // 책상 사이 통로까지는 따라 들어가지 않고 문 쪽에서 기다린다 (길을 막아 버리면 나올 수가 없다)
    const me = inOffice(player.pos), inside = !!lurker.inside(player.pos), side = me.x < gateMid.x ? -1 : 1;
    const post = !inside || doorway.on ? DOORWAY : me.z < POST.aisle ? POST : null;
    boltIn = Math.max(0, boltIn - dt);
    if (!inside) { hunt.mark(); fleeGoal(); }
    if (!inside && !doorway.on && !boltIn) rise.bolt(); else rise.calm();      // 나가 버리면 벌떡 일어나 달려온다
    if (!inside && !doorway.on && rise.arrived(DOORWAY)) { officeDoor.enabled = false; doorway.start(rise, side, !officeDoor.opened); }
    if (post) rise.update(dt, post, 0.1, post === DOORWAY ? { x: DOORWAY.x, z: 99 } : me); else rise.update(dt, me);
    lurker.quick = doorway.on ? 9 : rise.rush ? 8 : mix(1.6, 5, rise.pose);      // 빨리 걸을 때는 고개도 얼른 따라온다
    if (doorway.on && doorway.t > -0.1) hunt.grab(player.pos);      // 문 앞에 서 있으면 나오면서 잡는다
    if (doorway.out) hunt.run();      // 다 빠져나왔다. 이제부터 쫓아온다
  }
  lurker.update(dt, camera.position);
  stare.on = lurker.seen && lurker.root.visible; if (stare.on) stare.at.copy(lurker.face);
}
const officeKey = (room.interactables || []).find((it) => it.item === 'councilKey');
const _view = new THREE.Vector3();

// ── 복도 천장에서 떨어지는 타일 ── 바로 앞 타일쯤 다가가면 떨어지고, 전선이 늘어지며 스파크가 튄다 (한 번만)
const fallTile = room.fallTile ? new FallTile(scene, room.fallTile.at, room.fallTile.height, room.fallTile.ceiling, { onCrack: tileCrackSound, onCrash: tileCrashSound }) : null;
function updateTile(dt) {      // 손전등이 꺼진 뒤 교무실로 돌아가는 길에 떨어진다. 그 전에는 지나가도 그대로 있다
  const { pos, vel } = player;
  if (!hide.on && (blackout.dark || blackout.state === 'done')) fallTile.approach(pos, Math.hypot(vel.x, vel.y));
  fallTile.update(dt, sparkEnv, Math.hypot(pos.x - fallTile.at.x, pos.z - fallTile.at.z));
}

// ── 1-7 앞 복도가 무너진다 ── 괴물을 보고 달아나는 길에, 눈앞에서 천장이 내려앉아 앞을 막고 1-7의 뒷문에 구멍이 뚫린다 (한 번만)
const cavein = room.caveIn ? new CaveIn(scene, { ...room.caveIn, door: (room.interactables || []).find((it) => it.kind === 'door' && it.which === 'back' && it.room === room.caveIn.room),
  exit: (room.interactables || []).find((it) => it.kind === 'door' && it.which === 'front' && it.room === room.caveIn.exit) },
  { onStart: caveRumbleSound, onCrash: caveCrashSound, onSmash: doorBreakSound }) : null;
if (cavein) { for (const t of cavein.textures) renderer.initTexture(t); cavein.reset(); }      // 무너지는 순간 멈칫하지 않게 질감을 미리 올린다
// 뒷문의 구멍으로 다 넘어오고 나면, 남은 잔해가 마저 쏟아져 구멍이 막힌다 (plug.js)
const plug = cavein ? new Plug(scene, cavein, player.colliders, { onStart: tileCrackSound, onCrash: plugSound }) : null; plug?.reset();
// ── 1-6 앞 기둥이 부러진다 ── 1-7과 1-6을 지나 앞문으로 막 나서면, 눈앞의 기둥이 비스듬히 갈라져 미끄러지고 양옆 천장이 내려앉아 북쪽으로 가는 길이 막힌다 (한 번만)
const topple = room.pillarFall && cavein?.exit ? new PillarFall(scene, { ...room.pillarFall, gate: { x: cavein.exit.position.x - 0.45, z: cavein.exit.position.z } },
  { onCrack: pillarCrackSound, onFall: pillarFallSound, onCrash: caveCrashSound }) : null;
topple?.reset();
// ── 홈베이스 서쪽 통로의 사물함이 벽과 같이 넘어진다 ── 기둥을 피해 돌아 올라가는 길이 막히고, 벽이 있던 자리로 넘어간다 (한 번만)
const tipped = room.wallFall && topple ? new WallFall(scene, room.wallFall, { onCrack: lockerCrackSound, onHit: lockerFallSound }) : null;
if (tipped) { (clusters.home ||= []).push(tipped.root); player.rise = (x, z) => tipped.rise(x, z); tipped.reset(); }
// ── 추격 ── 괴물이 교무실을 빠져나온 뒤부터 (hunt.js)
hunt = lurker ? new Hunt({ lurker, rise, player, cave: cavein, spill: cavein ? new Spill(scene, { Y: room.groundY, M: cavein.M, puff: cavein.puffMap }) : null,
  crawl: new Crawl(lurker, rise.wob, { hit: (p, k, what, where) => (where === 'climb' ? rubbleHitSound(p, k * (what === 'foot' ? 0.8 : 1)) : what === 'foot' ? distantStep(p, 0.6) : p.y > room.groundY + 2 ? gripSound(p, k) : null) }) },
{ caught: (p) => { if (!spared()) startMaul(p); }, spare: () => spared(), thump: overheadSound, burst: ceilingBurstSound, scream: screechSound, slam: slamDownSound,
  // 닫힌 문을 열어젖힌다 (교실의 미닫이문, 유리문)
  door: (p) => {
    const it = interactables.find((d) => (d === frontDoor || d.kind === 'swing' || d === cavein?.exit) && d !== artDoor && d !== artBack && !d.opened && Math.hypot(p.x - doorSpot(d).x, p.z - doorSpot(d).z) < 2.2); if (!it) return false;
    if (it.kind === 'swing') { it.locked = false; it.toggle(0.35); } else { it.unlocked = true; it.open(0.3); }
    doorBangSound(doorSpot(it), 0.9); doorOpenSound(0.35, doorSpot(it)); return true;
  },
  // 미술 교과실로 들어가 문을 닫으면 밖에서 들이받는다. 버티는 동안 들이받는 것은 updateSiege가 맡는다. 문이 열려 있으면 그냥 들어온다
  shut: (me, p) => { if (!artDoor || artDoor.opened || !inArt(p) && !ram.fly) return null; return me.x < artGate.x + 0.2 ? { x: artGate.x - 0.85, z: artGate.z } : null; },
  // 두 팔을 뻗고 달려오다가 플레이어가 미술 교과실로 꺾어 들어가면, 문 앞을 지나친 데까지 달린다
  slip: (me, p) => (inArt(p) && me.x < artGate.x - 0.4 && me.z > artGate.z - 1.1 ? { x: artGate.x - 2.1, z: artGate.z - 1.7 } : null),
  knock: (hit, open) => {
    if (!BARRICADE || artDoor.blocked) return;
    if (open) { if (artDoor.toggle(0.35)) doorBangSound(doorSpot(artDoor), 1.1); } else if (hit) { artDoor.bang(0.8); doorBangSound(doorSpot(artDoor), 0.8); }
  } }) : null;
const BARRICADE = false;                   // 미술 교과실 문을 책상으로도 막아야 하는가. 지금은 빼 두었다: 책상은 밀 수 없고, 문만 닫으면 괴물이 들어오지 못한다
const inArt = (p) => (room.art || []).some((r) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1);      // 미술 교과실이나 미술실 안인가
let caveReady = false;                     // 장면 보기: 괴물을 보지 않았어도 무너진다
const hunted = () => caveReady || !!lurker?.seen && !lurker.standing;      // 괴물에게 쫓기는 중

// ── 미술 교과실: 문을 막고, 금 간 벽을 몸으로 부수고 떨어진다 ── 달아나는 길의 끝. 쫓기기 전에는 '벽 살펴보기'만 된다
const breakout = room.crackWall ? new Breakout(scene, room.crackWall) : null;
const artDesk = (room.interactables || []).find((i) => i.kind === 'push');               // 문을 막는 긴 책상
if (artDesk) artDesk.enabled = BARRICADE;
const holding = () => (BARRICADE ? artDesk.done : !artDoor.opened && inArt(player.pos));      // 괴물이 못 들어오게 해 두었는가
if (breakout) {
  for (const t of breakout.textures) renderer.initTexture(t);
  (clusters['room:미술 교과실'] ||= []).push(breakout.root); breakout.reset();
  Object.defineProperty(crackedWall, 'label', { get: () => (hunted() ? '벽에 몸 부딪히기' : '벽 살펴보기') });
}
// 문을 막고 나면 괴물이 밖에서 들이받는다. 박자는 그때그때 정해진다: 한 번에 몇 번 연달아 칠지 (combo: [번, 그럴 비율], 바로 앞과는 다르게), 연달아 칠 때의 간격, 다음까지 쉬는 시간 (초), 세기
const BANG = { first: 0.6, combo: [[1, 0.3], [2, 0.4], [3, 0.3]], quick: [0.23, 0.43], rest: [0.78, 1.56], force: [0.6, 0.95], cry: [2.2, 5.4], loud: 2 };      // loud: 소리의 크기, cry: 문 너머에서 비명을 지르는 때
// 문이 버티는 시간 (초, 괴물이 문 앞에 와서 들이받기 시작한 뒤부터): weak가 지나면 부딪힐 때마다 틈이 벌어지고, 끝나기 hush초 전부터 조용해졌다가, hold에 문을 박차고 들어온다 (open)
// 그 전에 벽을 두 번 부딪히면, 뒤를 돌아본 순간 (RAM.look, breach) 문을 박차고 들어온다. 이때는 spare초 뒤에 닿으므로 (고개를 다시 돌리는 데 1초), 곧바로 E를 눌러 마지막으로 몸을 던지면 잡히지 않는다
const HOLD = { hold: 8, weak: 3.7, hush: 1.2, swing: 0.065, spare: 2.5 };
const siege = { n: 0, wait: 0, since: 9, k: 0, told: false, time: 0, open: false, breach: false, left: 0, combo: 0, cry: 0 };
const between = ([a, b]) => a + (b - a) * Math.random();
function updateSiege(dt) {
  if (!breakout) return;
  siege.since += dt;
  if (!hunted() || ram.fly || siege.open || dead || grab) return;
  if (!siege.told && (BARRICADE ? siege.n > 1 : inArt(player.pos))) { siege.told = true; escapeIn = 0; objective.set('빠져나갈 곳 찾기'); }
  if (!holding() || !BARRICADE && hunt?.on && !hunt.held) return;      // 문 앞에 와 있어야 들이받는다
  siege.time += dt;
  if (siege.breach) { storm(HOLD.spare); return; }
  if (breakout.n > 1 || siege.time > HOLD.hold && ram.on && breakout.n && !ram.hit) return;      // 두 번째로 부딪히면 돌아볼 때까지 조용하다
  if (siege.time > HOLD.hold) { storm(); return; }
  if (siege.time > HOLD.hold - HOLD.hush) return;
  if (!siege.n && !siege.wait) siege.wait = BANG.first;
  if ((siege.wait -= dt) > 0) return;
  if (!siege.left) {      // 이번에 연달아 칠 번수
    const was = siege.combo, odds = BANG.combo.filter(([n]) => n !== was); let r = Math.random() * odds.reduce((a, [, w]) => a + w, 0);
    siege.left = siege.combo = (odds.find(([, w]) => (r -= w) < 0) || odds[0])[0];
  }
  const late = siege.time / HOLD.hold, last = --siege.left === 0, k = between(BANG.force) + 0.15 * late + (last ? 0.15 : 0), pos = doorSpot(artDoor); pos.x += 0.25;      // 갈수록, 그리고 연달아 칠 때는 마지막이 세다. 소리는 떨리는 문짝의 안쪽 면에서 난다 (바깥에 두면 벽에 막혀 먹먹해진다)
  if (BARRICADE) { artDesk.siege = true; artDesk.bang(k); } else artDoor.bang(k, 0.09 * THREE.MathUtils.clamp((siege.time - HOLD.weak) / (HOLD.hold - HOLD.weak), 0, 1)); doorBangSound(pos, k * BANG.loud); siege.since = 0; siege.k = k;
  if (siege.time > BANG.cry[siege.cry]) { siege.cry++; pos.x -= 0.65; farScreamSound(pos); }
  siege.n++; siege.wait = last ? between(BANG.rest) * (1 - 0.25 * late) : between(BANG.quick);
}
// 문이 벌컥 젖혀지고 괴물이 뛰어든다 (시간이 다 됐거나, 벽을 두 번 부딪혔을 때). 문은 다시 닫을 수 없지만, 잡히기 전에 마지막으로 몸을 던지면 빠져나간다
function storm(arrive) {
  if (!hunt) return;
  if (!hunt.on) { intruder.stop(); lurker.show(); hunt.run({ x: artGate.x - 0.85, z: artGate.z }, Math.PI / 2); }
  siege.open = true; hunt.storm(arrive); artDoor.burst(HOLD.swing); artDoor.enabled = false; doorBurstSound(HOLD.swing, doorSpot(artDoor)); siege.since = 0; siege.k = 1.8;
}
// 벽으로 몸을 던진다. 두 번은 튕겨 나오고 세 번째에 뚫고 떨어진다
const ram = { on: false, fly: false, next: false, back: 0, t: 0, k: 0, hit: false, x: 0, z: 0, yaw: 0, pitch: 0 };
const spared = () => ram.on && breakout.n > 1;      // 마지막으로 몸을 던졌다: 이제는 잡히지 않는다
function startRam() {
  if (ram.on || dead || grab || !breakout || breakout.broken) return;
  Object.assign(ram, { on: true, fly: false, next: false, back: 0, t: 0, hit: false, x: player.pos.x, z: player.pos.z, yaw: Math.atan2(Math.sin(player.yaw), Math.cos(player.yaw)), pitch: player.pitch });
  player.frozen = true; player.vel.set(0, 0); player.crouch = false;
  objective.complete();
}
function stopRam() { ram.on = ram.fly = false; player.frozen = false; }
function updateRam(dt) {
  const was = ram.t, east = -Math.PI / 2, last = breakout.n >= (ram.hit ? 3 : 2); ram.t += dt;
  if (!ram.hit && ram.t >= RAM.hit) {
    ram.hit = true; breakout.hit(); wallHitSound(blackout.wall, breakout.n);
    if (last) fallWindSound(1.5);
  }
  if (breakout.n === 2 && was < RAM.look && ram.t >= RAM.look) siege.breach = true;
  const t = ram.t - (breakout.n === 2 && siege.open ? THREE.MathUtils.clamp(ram.t - RAM.turn, 0, RAM.stay) : 0), p = ramPose(t, last, player.eye), k = THREE.MathUtils.smoothstep(ram.t, 0, RAM.ready);      // 처음에는 서 있던 자리에서 벽 앞으로
  for (const at of [0.08, 0.3, 0.6]) if (was < at && ram.t >= at) footstep({ run: at > 0.5 });
  ram.fly = !!p.fly;
  const x = breakout.x0 - p.d, turn = Math.atan2(Math.sin(east - ram.yaw), Math.cos(east - ram.yaw));
  player.crouchK *= Math.exp(-dt * 9);
  player.pos.set(mix(ram.x, x, k), 0, mix(ram.z, breakout.z, k)); player.yaw = ram.yaw + turn * k; player.pitch = mix(ram.pitch, p.pitch, k);
  camera.position.set(player.pos.x, room.groundY + player.eye * (1 - 0.42 * player.crouchK) + p.y * k, player.pos.z);
  camera.rotation.set(player.pitch, player.yaw + p.yaw * k, p.roll * k, 'YXZ');
  ram.back = THREE.MathUtils.smoothstep(p.yaw, 1.9, 2.8);
  if (p.over) landed();
  else if (!last && t >= RAM.end) { stopRam(); if (ram.next) startRam(); }
}
// 체육관 바닥. 아직 짓지 않아서 여기서 끊긴다
function landed() {
  stopRam(); player.pos.x = breakout.x0 - 1; landSound();
  dead = true; deadFor = 0; onRetry = SCENES.tour; againEl.textContent = '클릭 또는 Enter — 맵 둘러보기';
  flashOn = false; player.keys.clear(); promptEl.classList.remove('show'); toastEl.classList.remove('show');
  deathEl.classList.add('show', 'fell');
}
// ── 체크포인트 ── 달아나다 잡히면 지나온 데 가운데 가장 뒤의 것부터 다시 시작한다. 이름은 SCENES의 장면
//   chase 교무실을 뛰쳐나온 자리 → drop 1-7에 들어왔다 → dash 홈베이스에서 복도로 나왔다 → shut 미술 교과실에 들어가 문을 닫았다
const POINTS = ['chase', 'drop', 'dash', 'shut'];
let reached = 0;
function updateReached() {
  if (!hunt || !hunted() || dead || grab) return;
  reached = Math.max(reached, breakout && holding() ? 3 : hunt.out ? 2 : hunt.deep ? 1 : 0);
}
function updateCave(dt) {
  if (!hide.on && hunted()) cavein.approach(player.pos, -player.vel.x);
  cavein.update(dt, camera.position);
  if (cavein.smashed && !hide.on) plug.approach(player.pos, hunt ? hunt.inside(player.pos) : true, dt);
  plug.update(dt, camera.position);
  if (topple) {
    if (!hide.on && cavein.fallen) topple.approach(player.pos, Math.hypot(player.vel.x, player.vel.y));
    topple.update(dt, camera.position);
  }
  updateReached();
  if (breakout) { updateSiege(dt); breakout.update(dt, camera.position); }
  if (tipped) {
    if (!hide.on && topple.fallen) tipped.approach(player.pos, Math.max(0, -player.vel.y));
    tipped.update(dt, camera.position);
  }
  const bang = 0.3 * siege.k * Math.exp(-siege.since * 7), k = Math.max(cavein.shake, plug.shake, topple?.shake || 0, tipped?.shake || 0, breakout?.shake || 0, hunt?.shake || 0, bang); if (!k || dead || grab) return;      // 땅이 울린다
  const s = (a, b) => (Math.sin(elapsed * a) + Math.sin(elapsed * b + 1.3)) / 2 * k;
  camera.position.y += s(61, 43) * 0.022; camera.position.x += s(53, 37) * 0.012;
  camera.rotation.x += s(47, 71) * 0.017; camera.rotation.y += s(39, 58) * 0.011; camera.rotation.z += s(33, 51) * 0.02;
}

// ── 괴물에게 잡혔을 때 ── 얼굴이 코앞까지 달려든다. from: 괴물이 있던 자리 (없으면 등 뒤에서)
let maulIn = 0;                            // 장면 보기: 등 뒤에서 덮치기까지 남은 초
function startMaul(from = null) {
  if (!maul || grab || dead) return;
  closeup.close(); player.keys.clear(); player.leash = null; player.rooted = player.frozen = false; rise.stop(); stare.on = false; stare.k = 0; maulIn = 0;
  camera.near = 0.015; camera.updateProjectionMatrix();
  grab = { light: 0 }; maul.start(camera, from);
  flashOn = false; quickbar.putAway(); held.flashlight.visible = false;
  maulSound();
}
function updateMaul(dt) {
  maul.t += dt;
  if (maul.t >= MAUL.end) { biteSound(); die(); return; }
  const { fov, light } = maul.pose(maul.t, camera);
  setFov(fov); grab.light = light;
}
function endMaul() {      // 빌려 쓴 것들을 돌려놓는다
  if (!maul?.on) return;
  maul.stop(); camera.near = 0.05; camera.updateProjectionMatrix();
  flash.target.position.copy(AHEAD); flash.angle = THREE.MathUtils.degToRad(settings.flashAngle); flash.position.copy(LENS);
}

// ── 죽음 ── 잡히면 화면이 끊기고, onRetry가 다시 시작할 데로 데려간다
const deathEl = document.getElementById('death'), againEl = deathEl.querySelector('.again');
let touring = false;      // 챕터 1을 마치고 맵을 둘러보는 중 (SCENES.tour): 괴물도, 이야기도 없다
let dead = false, deadFor = 0, onRetry = null;
function die() {
  dead = true; deadFor = 0;
  onRetry = hunt?.on || doorway?.on ? SCENES[POINTS[reached]] : SCENES.maul;      // 마지막 체크포인트로 돌아간다
  grab = null; endMaul();
  intruder.stop();
  flashOn = false;
  player.keys.clear();
  promptEl.classList.remove('show');
  toastEl.classList.remove('show');
  againEl.textContent = '클릭 또는 Enter — 다시 하기';
  deathEl.classList.add('show');
}
function retry() { if (dead && deadFor >= (deathEl.classList.contains('fell') ? 3.6 : 1.2)) onRetry(); }
document.addEventListener('mousedown', retry);

// ── 장면 보기 (패널) ── 지금 어디까지 했든 그 장면에 필요한 상태로 맞추고 바로 시작한다. 끝나면 거기서부터 그대로 이어진다
const placeAt = (x, z, tx, ty, tz) => {     // 교실 지역 좌표: (x, z)에 서서 (tx, ty, tz)를 본다
  const { frame } = hide.it, p = frame.localToWorld(new THREE.Vector3(x, 0, z));
  player.pos.set(p.x, 0, p.z);
  player.vel.set(0, 0);
  player.crouch = false; player.crouchK = 0;
  player.update(0);
  const d = frame.localToWorld(new THREE.Vector3(tx, ty, tz)).sub(camera.position);
  player.yaw = Math.atan2(-d.x, -d.z);
  player.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  player.update(0);
};
// stage: 'start' = 게임 맨 처음, 'tv' = 방 조사를 마친 뒤, 'hide' = TV가 떨어지고 숨을 차례
function resetStory(stage) {
  clearTimeout(tvTimer); clearTimeout(hideTimer);
  const first = stage === 'start', hideout = readyTv();
  // 하던 것을 모두 멈춘다
  if (intro.active) { intro.start(); intro.finish(); }
  roomCut.active = false;
  skipEl.classList.remove('show');
  grab = null; endMaul(); maulIn = 0;
  stopDeathSound(); music.stop(0.1); score = '';
  dead = false; deathEl.classList.remove('show', 'fell');
  stopRam(); breakout?.reset(); Object.assign(siege, { n: 0, wait: 0, since: 9, told: false, time: 0, open: false, breach: false, left: 0, combo: 0, cry: 0 });
  intruder.stop();
  flashOn = lightOn = false;
  closeup.close();
  hide.on = hide.busy = false; hide.it.enabled = false; hideout.shade(false);
  fadeEl.classList.remove('show');
  camera.near = 0.05; camera.fov = baseFov; camera.updateProjectionMatrix();
  stopCreak(); tvDrop = null;
  fallTile?.reset(); cavein?.reset(); plug?.reset(); topple?.reset(); tipped?.reset(); caveReady = false; blackout.reset(); player.frozen = player.rooted = false; player.leash = null; gotCell = shutOffice = false; doorway?.reset(); rise?.stop(); lurker?.reset(); hunt?.reset(); stare.on = false;
  leaving = tvWaiting = searching = fleeing = false; reached = 0; artSearch = ''; escapeIn = 0; tvSeen = 0;
  player.keys.clear(); player.noclip = false;
  frontDoor.shut(); if (touring) for (const it of interactables) if (it.kind === 'door') it.shut?.();
  touring = false; room.rubble?.clear(false);
  // 물건, 퓨즈, 불
  roomSearched = !first;
  searched.front = searched.back = !first;
  quickbar.putAway(); quickbar.remove('fuse'); quickbar.remove('flashlight'); quickbar.remove('councilKey'); quickbar.remove('artKey'); quickbar.remove('battery');
  shownItem = null; handLift = 0;
  for (const m of Object.values(held)) m.visible = false;
  for (const it of interactables) {
    if (it.kind === 'pickup') { it.taken = !first && !it.later; it.object.visible = !it.taken; it.scatter?.(); }      // later: 뒤에 얻는 물건은 늘 다시 놓는다
    if (it.kind === 'swing') { it.set(false); it.locked = it.lock; if (it === officeDoor || it === artDoor) it.enabled = true; }
    if (it.kind === 'open' || it.kind === 'push') it.set();
    if (it.kind === 'fuseBox' && it.lit) it.powered = !first;
    if (it.kind === 'battery') it.object.visible = true;
  }
  if (!first) quickbar.add('flashlight');
  lampsDead = false;
  if (lamps.anyOn === first) lamps.toggleSequence();
  if (stage === 'hide') hideout.settle(); else hideout.hang();
  blockTv(stage === 'hide');
  placeAt(1.4, -2.6, -3.2, 1.2, -4.4);                    // 교탁 앞에서 TV 쪽을 본다
}
const SCENES = {
  intro() {
    resetStory('start');
    objective.el.className = '';
    quickbar.el.classList.remove('show');
    goToSpawn(spawnIndex = Math.max(0, room.spawns.findIndex((s) => s.team === 'right')));
    intro.rewind();
  },
  tv() { resetStory('tv'); objective.el.className = ''; placeAt(-1.5, -2.9, -3.2, 1.5, -4.4); dropTv(); },
  visit() { sceneHide(); intruder.approach(3); },        // 앞문으로 걸어오는 데부터
  gone() {                                                // 다 멀어지고 난 뒤: 앞문이 열리고 '교실에서 나가기'가 뜬다
    sceneHide(); setHidden(false);
    killLamps();
    placeAt(-2.2, -2.4, 4.5, 1.3, -3.4); intruder.skipTo(AWAY[1] + 0.1);
    sceneLight();
  },
  keys() {                                                // 교무실 열쇠가 든 서랍(장) 앞. 누를 때마다 바뀐다
    SCENES.gone();
    const it = officeKey;
    if (!it) return;
    const { stand, look } = it.stand(player.eye);
    player.pos.set(stand.x, 0, stand.z);
    player.yaw = Math.atan2(stand.x - look.x, stand.z - look.z);
    player.pitch = Math.atan2(look.y - stand.y, Math.hypot(stand.x - look.x, stand.z - look.z));
  },
  tile() {                                                // 손전등이 꺼진 채 교무실로 가는 길: 앞으로 걸어가면 떨어진다
    SCENES.gone(); holdLight();
    if (!fallTile) return;
    quickbar.remove('battery'); blackout.start(); blackout.dud = true; blackout.kill(); openWay();
    player.pos.set(fallTile.at.x - 3.6, 0, fallTile.at.z + 0.1);
    player.yaw = -Math.PI / 2; player.pitch = 0.05;
  },
  shutter() {                                             // 중앙 계단 앞. 누를 때마다 방화 셔터를 올리고 내린다
    if (!SCENES.shutter.on) SCENES.gone();
    SCENES.shutter.on = true;
    room.shutter.set(!room.shutter.open);
    moon.shadow.needsUpdate = true;
    player.pos.set(55.4, 0, 51.6); player.yaw = -Math.PI / 2; player.pitch = -0.05;
  },
  grade() {                                               // 1학년부 앞. 누를 때마다 게시판과 도어락을 오간다
    const at = SCENES.grade.at = SCENES.grade.at === 'swing' ? 'read' : 'swing';
    SCENES.gone();
    const it = interactables.find((i) => i.kind === at && i.room === (at === 'read' ? '게시판' : '1학년부'));
    if (!it) return;
    const u = at === 'read' ? it.box.min.x * 0.5 + it.box.max.x * 0.5 : it.box.min.x + 0.12;      // 포스터 가운데 / 문과 도어락 사이
    const p = it.frame.localToWorld(new THREE.Vector3(u, 0, at === 'read' ? 1.1 : 0.9)), q = it.frame.localToWorld(new THREE.Vector3(u, 0, 0));
    player.pos.set(p.x, 0, p.z); player.yaw = Math.atan2(p.x - q.x, p.z - q.z); player.pitch = at === 'read' ? 0.2 : -0.12;
  },
  council() {                                             // 학생자치실 컴퓨터 앞과 1학년부 열쇠 앞을 오간다
    const at = SCENES.council.at = SCENES.council.at === 'read' ? 'pickup' : 'read';
    SCENES.gone();
    const it = interactables.find((i) => i.kind === at && i.room === (at === 'read' ? '학생자치실' : '1학년부')), east = at === 'pickup';
    if (!it) return;
    player.pos.set(it.position.x + (east ? 0.85 : 0), 0, it.position.z + (east ? 0 : -1.0));      // 컴퓨터는 남쪽 벽, 열쇠는 문 쪽(동쪽)에서
    player.yaw = east ? Math.PI / 2 : Math.PI; player.pitch = Math.atan2(it.position.y - room.groundY - player.eye, east ? 0.85 : 1.0);
  },
  art() {                                                 // 미술 교과실의 잠긴 문 앞(열쇠를 들고)과 방 안을 오간다
    const locked = SCENES.art.locked = !SCENES.art.locked;
    SCENES.gone();
    if (!artDoor) return;
    const at = artDoor.frame.localToWorld(artDoor.box.getCenter(new THREE.Vector3()));
    player.pos.set(at.x + (locked ? -1.3 : 1.6), 0, at.z); player.yaw = -Math.PI / 2; player.pitch = -0.05;
    if (locked) { const k = interactables.find((i) => i.item === 'artKey'); k.taken = true; k.object.visible = false; quickbar.add('artKey'); } else artDoor.locked = false;
    takeCell(); officeKey.taken = true; officeKey.object.visible = false;      // 교무실은 이미 다 뒤졌다
  },
  studio() {                                              // 미술실: 미술 교과실에서 들어오는 문 앞과 북쪽 창가를 오간다
    const far = SCENES.studio.far = SCENES.studio.far === false;
    SCENES.gone(); holdLight(); objective.el.className = '';
    const door = artBack;
    if (!door) return;
    door.locked = false; artSearch = 'done';
    const at = door.frame.localToWorld(door.box.getCenter(new THREE.Vector3()));
    player.pos.set(at.x + (far ? 6.6 : 0.3), 0, at.z - (far ? 13.0 : 1.1)); player.yaw = far ? Math.PI * 0.86 : -0.42; player.pitch = -0.08;
    openWay(); takeCell();
  },
  rest() {                                                // 교직원 화장실 앞과 1-7 맞은편 화장실 앞을 오간다
    const staff = SCENES.rest.staff = !SCENES.rest.staff;
    SCENES.gone(); holdLight(); objective.el.className = '';
    const it = interactables.find((i) => i.kind === 'door' && i.room === (staff ? '교직원 화장실' : '화장실(여)'));
    if (!it) return;
    player.pos.set(it.position.x + (staff ? 2.9 : 1.2), 0, it.position.z + (staff ? 0.4 : 2.4)); player.pitch = -0.04;
    player.yaw = Math.atan2(player.pos.x - it.position.x + (staff ? 0 : 1.6), player.pos.z - it.position.z);
  },
  flashDies() {                                           // 미술 교과실의 금 간 벽 앞에서 손전등이 깜빡이다 꺼진다
    SCENES.gone(); holdLight();
    const w = blackout.wall;
    if (!w) return;
    player.pos.set(w.x - 1.9, 0, w.z); player.yaw = -Math.PI / 2; player.pitch = -0.06;
    blackout.start(); openWay();
  },
  darkWalk() {                                            // 손전등이 꺼진 채 미술 교과실 앞 복도에 선다. 교무실까지 걸어가며 소리를 듣는다
    SCENES.gone(); holdLight();
    quickbar.remove('battery'); blackout.start(); blackout.dud = true; blackout.kill(); openWay();
    player.pos.set(55.4, 0, artZ); player.yaw = Math.PI; player.pitch = -0.02;
  },
  battery() {                                             // 교무실 건전지 상자 앞 (손전등이 꺼진 채)
    SCENES.gone(); holdLight();
    const it = interactables.find((i) => i.kind === 'battery');
    if (!it) return;
    quickbar.remove('battery'); blackout.start(); blackout.dud = true; blackout.kill(); openWay();
    const at = it.frame.localToWorld(it.box.getCenter(new THREE.Vector3())), p = lurker ? lurker.spot : at.clone().setZ(at.z + 0.85);
    player.pos.set(p.x, 0, p.z); player.yaw = Math.atan2(p.x - at.x, p.z - at.z); player.pitch = Math.atan2(at.y - room.groundY - player.eye, 0.85);
  },
  reveal() {                                              // 건전지를 막 갈고 난 참: 불이 켜지면 코앞에 괴물의 얼굴이 있다
    SCENES.battery();
    blackout.state = 'done'; blackout.power = 1; blackout.goalIn = 0; flashOn = true;
    objective.el.className = '';
  },
  exit() {                                                // 막 뛰쳐나와 복도에서 교무실을 돌아본다: 괴물이 벌떡 일어나 달려와서 문틀을 붙잡고 빠져나온다. 누를 때마다 열린 문과 닫힌 문을 오간다
    const shut = SCENES.exit.shut = SCENES.exit.shut === false;
    SCENES.gone(); holdLight(); openWay(); fleeGoal();
    if (!doorway) return;
    intruder.stop();      // 그 사람이 지나가며 교무실 문을 다시 열어 두지 않게
    officeDoor.set(!shut); lurker.show(); rise.start(new THREE.Vector3(lurker.spot.x, room.groundY + player.eye, lurker.spot.z)); rise.t = 1; boltIn = 0.9;
    const p = offOffice({ x: gateMid.x - 1.6, z: gateMid.z + 2.7 }), d = officeDoor.position; player.pos.set(p.x, 0, p.z); player.yaw = Math.atan2(p.x - d.x, p.z - d.z); player.pitch = 0;
  },
  chase() {                                               // 막 뛰쳐나와 서쪽을 본다: 괴물이 뒤에서 벌떡 일어나 쫓아온다. 잡히면 여기서 다시 시작한다
    SCENES.exit.shut = true; SCENES.exit(); if (!doorway) return;
    const p = offOffice({ x: gateMid.x - 1.5, z: gateMid.z + 1.8 }); player.pos.set(p.x, 0, p.z); player.yaw = Math.PI / 2; player.pitch = -0.03; boltIn = 0.1;
  },
  climb() {                                               // 무너진 복도 앞에 비켜서서 본다: 괴물이 뒤에서 달려와 잔해를 타고 천장으로 들어간다
    SCENES.collapse(); if (!cavein || !hunt) return;
    intruder.stop(); cavein.finish(camera.position); player.pos.set(cavein.area.x1 + 4.6, 0, cavein.side[1] - 0.75); player.yaw = 1.26; player.pitch = 0.04;
    lurker.show(); hunt.run({ x: cavein.area.x1 + 11.5, z: cavein.side[0] + 1.6 }, -Math.PI / 2); hunt.forced = true;
  },
  drop() {                                                // 1-7에 막 들어온 자리: 괴물이 천장 위에 있다. 잠시 뒤 (hunt.js의 DELAY) 벽 구멍 앞의 천장을 뚫고 내려온다
    SCENES.ruin(); if (!cavein || !hunt) return;
    intruder.stop(); lurker.show(); hunt.hide(0.5);
  },
  collapse() {                                            // 달아나는 길: 불 켠 채 1-9 앞에서 서쪽을 본다. 앞으로 달리면 1-7 앞이 무너진다
    SCENES.gone(); holdLight(); openWay(); intruder.stop(); fleeGoal();
    if (!cavein) return;
    player.pos.set(cavein.area.x1 + 12.5, 0, (cavein.side[0] + cavein.side[1]) / 2); player.yaw = Math.PI / 2; player.pitch = -0.03;
    caveReady = true;
  },
  hole() {                                                // 무너진 복도 쪽, 1-7 뒷문의 구멍 앞: 앉아서 넘어가고 나면 등 뒤에서 구멍이 막힌다
    SCENES.collapse(); if (!cavein) return;
    cavein.finish(camera.position); player.pos.set(cavein.gate + 0.6, 0, cavein.side[1] - 1.3); player.yaw = Math.PI; player.pitch = -0.3;
  },
  ruin() {                                                // 1-7 안: 다 무너진 뒤, 뒷문 구멍으로 막 들어온 자리
    SCENES.collapse(); if (!cavein) return;
    cavein.finish(camera.position); plug.finish(camera.position); player.pos.set(cavein.gate + 0.85, 0, cavein.side[1] + 1.1); player.yaw = Math.PI; player.pitch = -0.05;
  },
  pillar() {                                              // 1-6 앞문 안쪽: 복도로 나서면 기둥이 부러지고 양옆 천장이 무너진다
    SCENES.collapse(); if (!topple) return;
    cavein.finish(camera.position); plug.finish(camera.position); player.pos.set(topple.gate.x + 0.25, 0, topple.gate.z + 2.3); player.yaw = 0.18; player.pitch = -0.03;
  },
  locker() {                                              // 홈베이스 서쪽 통로 앞: 올라가면 사물함이 벽과 같이 넘어진다
    SCENES.pillar(); if (!tipped) return;
    topple.finish(camera.position); player.pos.set(45.35, 0, 59.3); player.yaw = 0.04; player.pitch = -0.03;
  },
  dash() {                                                // 홈베이스를 막 빠져나온 복도: 괴물이 뒤에서 두 팔을 앞으로 뻗고 점점 빨리 달려온다
    SCENES.siege(); if (!hunt) return;
    intruder.stop(); player.pos.set(55.4, 0, 47.6); player.yaw = 0; player.pitch = -0.03;
    lurker.show(); hunt.run({ x: 45.35, z: 52.6 }, Math.PI); hunt.second = hunt.past = true;      // 모퉁이 뒤에서 돌아 나온다: 다시 시작하고 바로 못 움직여도 틈이 있게
    hunt.trail = [[45.35, 51.4], [45.6, 49.8], [47, 49.2]].map(([x, z]) => ({ x, z }));
  },
  siege() {                                               // 미술 교과실 앞 복도: 들어가서 문을 닫고 책상으로 막으면 괴물이 문을 들이받는다. 벽을 부수고 나간다
    SCENES.locker(); if (!breakout) return;
    tipped.finish(camera.position); openWay();
    player.pos.set(55.4, 0, artZ + 3.4); player.yaw = -0.12; player.pitch = -0.04;
  },
  shut() {                                                // 미술 교과실에 막 들어가 문을 닫은 자리: 곧 괴물이 문 앞에 와서 들이받는다
    SCENES.siege(); if (!breakout || !hunt) return;
    artDoor.set(false); player.pos.set(artGate.x + 1.2, 0, artGate.z); player.yaw = -Math.PI / 2; player.pitch = -0.03;
    lurker.show(); hunt.run({ x: artGate.x - 1.5, z: artGate.z + 3.4 }, Math.PI); hunt.second = hunt.past = true;
  },
  breakWall() {                                           // 문을 막은 뒤, 금 간 벽 앞: E를 세 번 누르면 뚫고 떨어진다
    SCENES.siege(); if (!breakout) return;
    artDoor.set(false); artDesk.set(BARRICADE);
    player.pos.set(breakout.x0 - 1.5, 0, breakout.z); player.yaw = -Math.PI / 2; player.pitch = -0.1;
  },
  storm() {                                               // 문을 막고 버틴 끝: 벽 앞에서 문 쪽을 본다. 곧 문이 벌컥 열리고 괴물이 뛰어든다
    SCENES.breakWall(); if (!breakout) return;
    Object.assign(siege, { n: 8, wait: 0.5, told: true, time: HOLD.hold - 3.4 }); player.yaw = Math.PI / 2; player.pitch = -0.03;
  },
  model() {                                               // 괴물의 선 모습: 불 켠 채 복도에서 둘러본다
    SCENES.gone(); holdLight(); openWay(); objective.el.className = '';
    player.pos.set(55.4, 0, artZ); player.yaw = Math.PI; player.pitch = 0.08;
    lurker?.stand(new THREE.Vector3(55.4, room.groundY, artZ + 3.2), Math.PI);
  },
  maul() {                                                // 괴물에게 잡혔을 때: 미술 교과실 앞 복도에 서 있으면 곧 등 뒤에서 덮친다
    SCENES.gone(); holdLight(); openWay(); objective.el.className = '';
    player.pos.set(55.4, 0, artZ); player.yaw = Math.PI; player.pitch = -0.02;
    maulIn = 1.6;
  },
  tour() {                                                // 챕터 1이 끝난 뒤: 무너지기 전의 4층을 괴물 없이 마음대로 돌아다닌다. 안을 만들어 둔 방은 모두 열려 있다
    resetStory('tv'); touring = gotCell = true; room.rubble?.clear(true);      // 1-5 앞의 잔해도 치워서 1-1까지 걸어갈 수 있다
    for (const it of interactables) {
      if (it.kind === 'pickup') { it.taken = true; it.object.visible = false; }
      if (it.kind === 'door' && it.open && !it.message.includes('막혀')) it.unlocked = true;      // 1-7 앞문은 안쪽이 막혀 있다
      if (it.kind === 'swing') it.locked = false;
    }
    placeAt(-2.2, -2.4, 4.5, 1.3, -3.4); frontDoor.open(0.1); sceneLight();
    objective.set('맵 둘러보기');
  },
  rush() { sceneIn(); placeAt(0, 3.6, 4.5, 1.3, -3.6); intruder.skipTo(0.5); },                     // 안 숨고 버틴다
  tvFront() { sceneHide(); intruder.skipTo(26.5); },                                                  // 숨은 자리를 비추는 데부터
};
function sceneIn() { resetStory('hide'); intruder.start(frontDoor.frame); beginHiding(); }
function sceneHide() { sceneIn(); setHidden(true); updateHidden(0); }
function takeCell() { gotCell = true; for (const it of interactables) if (it.kind === 'battery') it.object.visible = false; return quickbar.add('battery'); }
function holdLight() { takeCell(); if (officeKey) { officeKey.taken = true; officeKey.object.visible = false; } if (quickbar.held !== 'flashlight') quickbar.select(quickbar.items.indexOf('flashlight')); flashOn = true; }
function openWay() { if (artDoor) { artDoor.locked = false; artDoor.set(true); } }      // 미술 교과실에서 복도로
function sceneLight() { quickbar.select(quickbar.items.indexOf('flashlight')); flashOn = true; }
// 층 고르기: 고른 층으로 다시 연다
const floorBox = document.getElementById('floors'), floorNow = params.get('floor') ?? '4';
for (const b of floorBox.querySelectorAll('button')) b.disabled = b.dataset.floor === floorNow;
floorBox.addEventListener('click', (e) => { const n = e.target.dataset?.floor; if (n) location.search = n === '4' ? '' : `?floor=${n}`; });
const sceneBox = document.getElementById('scenes');
sceneBox.hidden = !(room.interactables || []).some((it) => it.kind === 'hide' && it.lit);    // 1-11이 없는 층에서는 뺀다
sceneBox.addEventListener('click', (e) => {
  const run = SCENES[e.target.dataset?.scene];
  if (!run) return;
  e.target.blur();                         // 컷신을 건너뛰는 Enter가 버튼을 다시 누르지 않게
  run();
  player.lock();                           // 마우스가 잡혀야 장면이 흐른다 (브라우저가 거절하면 화면을 한 번 클릭)
});

// 주소 뒤 ?cut=1 이면 방 조사를 마친 것으로 치고 TV가 삐걱거리는 데부터 (컷신 만들 때 확인용)
if (params.get('cut') === '1') {
  const door = room.interactables.find((it) => it.kind === 'door' && it.which === 'front' && it.lit);
  if (door) {
    const p = door.frame.localToWorld(new THREE.Vector3(1.4, 0, -2.6));   // 교탁 앞
    intro.start(); intro.finish();
    player.pos.set(p.x, 0, p.z);
    for (const it of room.interactables) if (it.kind === 'fuseBox' && it.lit) it.powered = true;
    searched.front = searched.back = true;
    lamps.toggleSequence();
  }
}

// ── E키 상호작용: 화면 가운데로 바라보고 있는 가까운 물건 (지금은 교실 전등 스위치) ──
const interactables = room.interactables || [];
const promptEl = document.getElementById('prompt');
let aimed = null;
const _fwd = new THREE.Vector3(), _to = new THREE.Vector3(), _hit = new THREE.Vector3(), _ray = new THREE.Ray();
function updateAim() {
  aimed = null;
  let best = Infinity, near = Infinity;
  camera.getWorldDirection(_fwd);
  for (const it of interactables) {
    if (it.taken || it.enabled === false || (it.kind === 'fuseBox' && it.powered)) continue;
    if (it.kind === 'battery' && lurker?.seen) continue;                   // 괴물 앞에서 건전지 상자를 뒤적이지 않는다
    if (it.kind === 'lightSwitch' && it.lit && lamps.anyOn) continue;      // 한번 켠 불은 끌 수 없다
    if (it.box) {                      // 문처럼 넓은 것: 시선이 그 상자에 닿는지
      if (!(it.unlocked ? it.near : it.inside)(player.pos.x, player.pos.z)) continue;
      it.toLocal ||= it.frame.matrixWorld.clone().invert();
      _ray.set(camera.position, _fwd).applyMatrix4(it.toLocal);
      const far = it.reach ? it.reach(_ray, 1.7) : _ray.intersectBox(it.box, _hit) ? _hit.distanceTo(_ray.origin) : Infinity;
      if (far < 1.7 && (0.05 < best || far < near)) { best = 0.05; near = far; aimed = it; }      // 여럿이 겹쳐 보이면 가까운 것
      continue;
    }
    _to.copy(it.position).sub(camera.position);
    const dist = _to.length();
    if (dist > (it.kind === 'pickup' ? 2.0 : 1.7) || !it.inside(player.pos.x, player.pos.z) || (it.sees && !it.sees(camera.position))) continue;
    const along = _to.dot(_fwd);
    if (along <= 0) continue;
    const off = Math.sqrt(Math.max(0, dist * dist - along * along));   // 시선에서 벗어난 거리
    const score = it.kind === 'pickup' ? off * 0.4 : off;               // 열린 서랍 속 물건은 서랍보다 먼저 잡힌다
    if (off < 0.16 + dist * 0.06 && score < best) { best = score; near = 0; aimed = it; }
  }
  // 등이 있는 교실의 스위치는 등 상태를 따라간다 (1키로 켜고 꺼도 맞게)
  for (const it of interactables) if (it.kind === 'lightSwitch' && it.lit && it.on !== lamps.anyOn) it.set(lamps.anyOn);
  let text = !aimed ? '' : aimed.kind === 'pickup' ? `<b>E</b> ${aimed.label} 줍기`
    : aimed.kind === 'swing' && aimed.locked && quickbar.has(aimed.locked) ? '<b>E</b> 열쇠로 열기'
    : ['door', 'swing', 'hide', 'open', 'stuck', 'read', 'push'].includes(aimed.kind) ? `<b>E</b> ${aimed.label}`
    : aimed.kind === 'battery' ? `<b>E</b> ${blackout.dark ? '다른 건전지로 갈기' : gotCell ? '건전지 상자 살펴보기' : '건전지 챙기기'}`
    : aimed.kind === 'fuseBox' ? (aimed.powered ? '' : quickbar.held === 'fuse' ? '<b>E</b> 퓨즈 끼우기' : '<b>E</b> 살펴보기')
    : `<b>E</b> ${aimed.on ? '불 끄기' : '불 켜기'}`;
  if (!text) aimed = null;
  if (!text && !player.crouch && !plug?.fallen && cavein?.facing(player.pos, _fwd)) text = '<b>C</b> 앉기';      // 부서진 문의 구멍
  if (promptEl.innerHTML !== text) promptEl.innerHTML = text;
  promptEl.classList.toggle('show', !!text);
}
// 교무실에서 열쇠나 건전지를 챙겼다: 먼저 하나를 집으면 교무실 문이 저절로 닫히고 (잠기지는 않는다), 둘 다 챙기면 수색이 끝난다
const halfFound = () => !!officeKey && officeKey.taken !== gotCell;      // 둘 중 하나만 챙겼다
function officeFind() {
  if (halfFound()) shutOffice = true;
  else if (searching) { searching = false; objective.complete(); escapeIn = ESCAPE_AFTER; }
}
function interact() {
  if (hide.on) { toggleHide(); return; }
  if (ram.on) { if (ram.hit && breakout.n < 3 && ram.t > RAM.turn) ram.next = true; return; }      // 고개를 다시 돌리는 동안 누른 E는 이어서 부딪히는 것으로 친다
  if (!aimed) return;
  if (aimed.kind === 'hide') { toggleHide(); return; }
  if (aimed.kind === 'pickup') {
    const it = aimed;
    it.taken = true;
    it.object.visible = false;
    const slot = quickbar.add(it.item);
    pickupSound();
    if (it === officeKey) officeFind();
    toast(it.item === 'flashlight'
      ? `손전등을 얻었다 — ${slot + 1}번으로 꺼내고, 좌클릭으로 켠다`
      : `${it.label}를 얻었다 — ${slot + 1}번 칸`, 3000);
    return;
  }
  if (aimed.kind === 'read') { const seen = aimed.lit || lightOn || workLight; closeup.open(pictureView(aimed.image, seen)); if (!seen) toast('(어두워서 잘 보이지 않는다)', 1800); return; }
  if (aimed.kind === 'swing' && aimed.locked === 'code') {        // 1학년부 도어락
    const it = aimed, spot = doorSpot(it);
    closeup.open(keypadView(FESTIVAL.code, { sound: (k) => keypadSound(k, spot), done: () => { closeup.close(); it.locked = false; toast('잠금이 풀렸다', 1800); } }));
    return;
  }
  if (aimed.kind === 'swing' && aimed.locked) {        // 잠긴 유리문: 맞는 열쇠가 있으면 E로 풀고, 한 번 더 누르면 열린다
    if (!quickbar.has(aimed.locked)) { aimed.rattle(); doorRattleSound(doorSpot(aimed)); toast('(잠겨 있다)', 1800); return; }
    const key = aimed.locked;
    for (const it of interactables) if (it.kind === 'swing' && it.locked === key) it.locked = false;       // 같은 방의 다른 문도
    quickbar.remove(key);
    unlockSound(doorSpot(aimed), true);
    toast('열쇠로 잠금을 풀었다', 1800);
    return;
  }
  if (aimed.kind === 'push') {                        // 미술 교과실 책상
    if (aimed.refuse) toast(aimed.refuse, 1800); else if (aimed.toggle(player.pos)) dragSound(1.5, doorSpot(aimed));
    return;
  }
  if (aimed === officeDoor && !aimed.opened && halfFound() && officeKey.inside(player.pos.x, player.pos.z)) { toast('(조금 더 수색해보자)', 2000); return; }      // 열쇠나 건전지를 두고 나가려 한다. 소리는 내지 않는다. 밖에서는 언제든 열린다
  if (aimed === officeDoor && !aimed.opened && lurker && blackout.state === 'done' && !lurker.seen) { toast('(손전등부터 켜 보자)', 2000); return; }
  if (aimed.kind === 'swing' && aimed.blocked) { aimed.rattle(); doorRattleSound(doorSpot(aimed)); toast(aimed.blocked, 1800); return; }
  if (aimed.kind === 'swing') { if (aimed.toggle(1.1)) doorSwingSound(1.1, aimed.opened, doorSpot(aimed)); return; }     // 교무실, 학생자치실, 1학년부의 유리문, 미술 교과실의 나무문
  if (aimed.kind === 'open') {                        // 교무실의 장, 서랍, 전자레인지
    if (aimed.locked) { aimed.rattle(); doorRattleSound(doorSpot(aimed)); return; }
    const sec = aimed.toggle();
    if (sec && aimed.what === 'closet') closetSound(aimed.opened, doorSpot(aimed));
    if (sec && aimed.what === 'oven') ovenSound(aimed.opened, sec, doorSpot(aimed));
    return;
  }
  if (aimed === crackedWall && hunted()) { if (holding() || siege.open) startRam(); else toast(BARRICADE ? '(문부터 막아야 한다)' : '(문부터 닫아야 한다)', 1800); return; }
  if (aimed.kind === 'stuck') {                       // 방화문, 셔터 (소리는 나중에), 금 간 벽
    toast(aimed.message, 2400);
    if (aimed === crackedWall && !touring) {
      blackout.notice();
      if (artSearch === 'on') { objective.complete(); escapeIn = ESCAPE_AFTER; }
      artSearch = 'done';
    }
    return;
  }
  if (aimed.kind === 'battery') {                     // 교무실의 건전지 상자
    if (blackout.dark) { shutOffice = true; changeCells(aimed.position); return; }      // 건전지를 가는 사이 뒤에서 문이 닫힌다
    if (gotCell) { toast(blackout.flat ? '(챙겨 둔 건전지부터 갈아 보자)' : '(하나면 충분하다)', 2000); return; }
    const slot = takeCell();
    pickupSound();
    toast(`건전지를 얻었다 — ${slot + 1}번 칸`, 3000);
    officeFind();
    return;
  }
  if (aimed.kind === 'door' && aimed.unlocked) {      // 그 사람이 나간 뒤: 마음대로 여닫는다
    if (aimed.opened) { aimed.close(DOOR_SHUT); doorSound(false, doorSpot(aimed)); }
    else { aimed.open(DOOR_OPEN); doorSound(true, doorSpot(aimed)); }
    return;
  }
  if (aimed === frontDoor && intruder.outside) { toast('(아직 밖에 있다)', 1800); return; }      // 발소리가 사라질 때까지
  if (aimed.kind === 'door') {          // 잠긴 문: 덜컹거리기만 한다
    aimed.rattle();
    doorRattleSound(doorSpot(aimed));
    toast(aimed.message, 1800);
    if (aimed.lit) { searched[aimed.which] = true; checkObjective(); }
    return;
  }
  if (aimed.kind === 'fuseBox') {       // 스위치 위 퓨즈 상자
    if (quickbar.held !== 'fuse') { toast(quickbar.has('fuse') ? `(퓨즈가 하나 빠져 있다. ${quickbar.items.indexOf('fuse') + 1}번으로 꺼내 들고 끼우자)` : '(퓨즈가 하나 빠져 있다)', 2400); return; }
    aimed.powered = true;
    quickbar.remove('fuse');
    shownItem = null; handLift = 0;      // 손에 든 퓨즈는 상자 안으로
    for (const m of Object.values(held)) m.visible = false;
    fuseSound(aimed.position);
    toast('퓨즈를 끼웠다', 1800);
    return;
  }
  switchSound(aimed.position);
  if (aimed.kind === 'lightSwitch') {
    if (aimed.lit && !lampsDead && lamps.lamps.length && (!aimed.fuseBox || aimed.fuseBox.powered)) {
      lamps.toggleSequence();
      aimed.set(lamps.anyOn);
    } else {
      aimed.set(!aimed.on);                 // 등이 죽은 교실, 그 사람이 불을 끄고 간 뒤: 딸깍 소리만 나고 아무 일도 없다
      if (aimed.on) toast('...아무 반응이 없다');
    }
  }
}

// ── 키 입력 ──
const TEST_KEYS = new Set(['KeyH', 'KeyL', 'KeyK', 'KeyT', 'KeyG', 'KeyN']);      // 개발자 모드에서만 듣는 키
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement && e.target.type !== 'range') return;
  if (!DEV && !player.locked) {        // 시작 전이거나 일시정지: 엔터로 시작하거나 이어 가고, 나머지는 듣지 않는다
    if (e.code === 'KeyF') toggleFullscreen();
    else if (/^(Numpad)?Enter$|^Space$/.test(e.code) && !e.repeat && (begun || loadingEl.className === 'ready')) player.lock();
    return;
  }
  player.keyDown(e.code);
  if (e.repeat) return;
  if (grab) { if (e.code === 'KeyF') toggleFullscreen(); return; }
  if (dead) { if (['Enter', 'NumpadEnter', 'KeyE', 'Space'].includes(e.code)) retry(); if (e.code !== 'KeyF') return; }
  if (e.code === 'KeyF') { toggleFullscreen(); return; }   // 전체화면은 컷신 중에도
  if (intro.active || roomCut.active) {   // 컷신 중에는 건너뛰기와 패널 키만
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { if (intro.active) intro.skip(); else roomCut.finish(); }
    if (DEV && e.code === 'KeyH') panel.classList.toggle('hidden');
    return;
  }
  if (closeup.on && !(DEV && e.code === 'KeyH')) { closeup.key(e.code); return; }
  const slot = /^(Digit|Numpad)([1-9])$/.exec(e.code);
  if (slot) {                         // 퀵바: 그 칸 물건을 꺼내거나 넣는다
    quickbar.select(Number(slot[2]) - 1);
    return;
  }
  if (!DEV && TEST_KEYS.has(e.code)) return;
  switch (e.code) {
    case 'KeyE':
      interact();
      break;
    case 'KeyC':                       // 앉기 / 일어서기
      if (player.crouch && player.under()) { toast('(머리 위가 막혀 일어설 수 없다)', 1600); break; }
      player.crouch = !player.crouch;
      break;
    case 'KeyL':                       // (테스트) 천장 등 차례로 켜기 / 끄기
      if (!lamps.lamps.length) { toast('이 맵에는 천장 등이 없습니다'); break; }
      toast(lamps.toggleSequence() ? '교실 등 켜는 중' : '교실 등 끔');
      break;
    case 'KeyK':                       // (테스트) 깜빡임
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
  // 시작 컷신 중에는 카메라를 컷신이 움직인다 (마우스를 풀면 멈춤)
  const sp0 = room.spawns[spawnIndex];
  const pose = intro.active ? intro.update(player.locked ? dt : 0, player.eye) : null;
  if (pose) {
    const sp = sp0;
    // 의자에 앉은 자리(seat)에서 선 자리로 옮겨 가며, 의자 방향에서 칠판 정면으로 몸을 돌린다
    const seat = sp.seat || sp, m = pose.move;
    const turn = Math.atan2(Math.sin(sp.yaw - seat.yaw), Math.cos(sp.yaw - seat.yaw));
    camera.position.set(seat.x + (player.pos.x - seat.x) * m, room.groundY + pose.eye, seat.z + (player.pos.z - seat.z) * m);
    camera.rotation.set(pose.pitch, seat.yaw + turn * m + pose.yaw, pose.roll, 'YXZ');
    player.yaw = sp.yaw;
    player.pitch = 0;
  } else if (roomCut.active) {
    // 컷신: 걷기·마우스 시선은 막고 카메라는 컷신이 움직인다 (마우스를 풀면 멈춤)
    tvAim.lerp(hide.it.hideout.group.getWorldPosition(_tv), 1 - Math.exp(-dt * 9));
    const g = roomCut.update(player.locked ? dt : 0, camera.position.y);
    hide.it.hideout.crackle(roomCut.active ? roomCut.t : null);
    player.keys.clear();
    player.pos.set(g.x, 0, g.z);
    player.yaw = g.yaw;
    player.pitch = g.pitch;
    player.update(dt);
    setFov(baseFov + (TV_FOV - baseFov) * g.zoomTv + (CUT_FOV - baseFov) * g.zoom);
  } else if (dead) {
    deadFor += dt;
  } else if (grab) {
    if (player.locked) updateMaul(dt);
  } else if (ram.on) {
    if (player.locked) updateRam(dt);
  } else if (hide.on) {
    updateHidden(dt);
  } else {
    player.update(dt);
    if (hide.it) setFov(camera.fov + (baseFov - camera.fov) * (1 - Math.exp(-dt * 4)));   // 컷신에서 당겨진 시야각을 서서히 되돌린다
  }
  if (intruder.active) {                   // 복도의 사람: 컷신 때부터 숨은 뒤까지 (마우스를 풀면 멈춤)
    camera.updateMatrixWorld();
    if (hide.it && !roomCut.active && player.locked) updateHiding(dt);
    intruder.update(player.locked ? dt : 0, camera, settings.exposure);
  }
  if (hide.it) updateHeart(dt);
  if (fallTile && player.locked) updateTile(dt);
  if (cavein && player.locked) updateCave(dt);
  if (maulIn > 0 && player.locked && !dead && !grab && (maulIn -= dt) <= 0) startMaul();
  if (lurker && player.locked && !dead && !grab) updateLurker(dt);
  updateMusic();
  camera.updateMatrixWorld();
  updateSpots();
  document.body.classList.toggle('cinema', intro.active || roomCut.active);     // 컷신 동안 목표·퀵바·안내를 숨긴다
  // 컷신 조건: 지금 교실 불이 켜져 있는가
  if (!roomSearched) {
    searched.light = lamps.lamps.some((l) => l.power);
    checkObjective(true);
  }
  if (nudge) updateNudge(dt);
  if (tvWaiting && player.locked) watchTv(dt);
  if (tvDrop && player.locked) updateDrop(dt);
  updateZone();
  updateVisibility();
  document.body.classList.toggle('hiding', hide.on);
  document.body.classList.toggle('grabbed', !!grab || dead);
  if (closeup.on && (dead || grab || hide.on || pose || roomCut.active)) closeup.close();
  if (dead || grab || closeup.on || ram.on || blackout.changing) { aimed = null; promptEl.classList.remove('show'); }
  else if (hide.on) {
    aimed = null;
    promptEl.innerHTML = '<b>E</b> 나오기';
    promptEl.classList.toggle('show', !hide.busy && !trapped());
  } else if (pose || roomCut.active || hide.busy) { aimed = null; promptEl.classList.remove('show'); } else updateAim();
  updateFlashRig(dt);
  if (grab) { flashRig.quaternion.copy(camera.quaternion); maul.aimLight(flash); }
  updateHand(dt, blackout.changing ? null : quickbar.held);
  if (player.locked && !touring && !dead && !grab && !closeup.on && !hide.on && !roomCut.active) {
    camera.getWorldDirection(_fwd);
    blackout.update(dt, { eye: camera.position, lit: lightOn, speed: player.speed });
  }
  if (leaving && !frontDoor.inside(player.pos.x, player.pos.z)) { leaving = false; objective.complete(); escapeIn = ESCAPE_AFTER; }   // 복도로 나왔다
  else if (officeKey && !searching && !officeKey.taken && frontDoor.unlocked && officeKey.inside(player.pos.x, player.pos.z)) { searching = true; escapeIn = 0; objective.set('교무실 수색하기'); }      // 교무실에 처음 들어섰다
  if (artDoor && !artSearch && !touring && !leaving && !intruder.active && blackout.state === 'idle' && !hunted() && inArt(player.pos)) { artSearch = 'on'; escapeIn = 0; objective.set('미술 교과실 조사하기'); }      // 미술 교과실에 처음 들어섰다
  if (shutOffice) { if (!officeDoor?.opened) shutOffice = false; else if (officeDoor.toggle(1.1)) { shutOffice = false; doorSwingSound(1.1, false, doorSpot(officeDoor)); } }      // 움직이던 중이면 멈춘 뒤에
  if (escapeIn > 0 && player.locked && !dead && !grab && (escapeIn -= dt) <= 0) { escapeIn = 0; objective.set('4층을 빠져나갈 방법을 찾아보기'); }
  const heldDecay = hide.on || grab ? 2 : mix(HELD, 2 + (HELD - 2) * STARE.near / NEAR, stare.k);
  flash.decay = intruder.active ? 2 : heldDecay;
  if (!intruder.active) flash.intensity = lightOn ? settings.flashIntensity * flashDim * blackout.power : 0;
  if (grab) { flash.decay = 2; flash.intensity = grab.light; }
  // 먼지·불똥 크기: 거리 1m에서 1m가 몇 픽셀인지 (화면 높이와 시야각으로) — 화면이 작아도 같은 비율로 보이게
  const pxScale = renderer.domElement.height * 0.5 * camera.projectionMatrix.elements[5];
  lamps.pxScale = pxScale;
  lamps.update(dt);
  sparkEnv.gain = lamps.sparkGain; sparkEnv.px = pxScale;
  room.update((roomCut.active || tvDrop) && !player.locked ? 0 : dt, sparkEnv);
  // 등이 켜지면 벽·천장에서 튕긴 빛만큼 주변광을 올린다 (간접광 흉내)
  // (등이 있는 교실 1-11 안에서만)
  const bounceK = inZone && zones[activeZone]?.lit ? 0.7 : 0.1;
  ambient.intensity = settings.ambient + lamps.bounce * bounceK;
  workAmbient.intensity = workLight ? 3 : 0;
  if (workSun) workSun.intensity = workLight ? 7 : 0;
  floorLight.intensity = settings.minLight;
  dust.update(elapsed, flash, lightOn && !grab, lamps.bounce, pxScale, settings.exposure);
  room.mirror?.update(renderer, scene, camera, flash, [hand, dust.points]);
  post.render(scene, camera, elapsed);
  updateFps(dt);
  statusTimer += dt;
  if (statusTimer > 0.15) { statusTimer = 0; updateStatus(); }
}

// 시작 시 이 폴더의 settings.json을 읽어 온다. 소리까지 다 받고 (느리면 8초까지만 기다린다) 몇 장면 그려 본 뒤에 시작할 수 있다
Promise.all([loadInitialSettings(), Promise.race([samplesReady, new Promise((r) => setTimeout(r, 8000))])]).then(([{ values, from }]) => {
  apply(values);
  if (DEV) toast(fresh ? '개발자 모드: H로 패널 열기' : `설정: ${from}`, fresh ? 4000 : undefined);
  samplesReady.then(loadMusic);
  let drawn = 0;
  renderer.setAnimationLoop((t) => {
    frame(t);
    if (++drawn === 3 && !begun) loadingText('ready', '클릭하면 시작');
    if (drawn >= 3) renderer.setAnimationLoop(frame);
  });
});

// 지금 실행 중인 빌드 번호 (index.html의 도장) — 갱신이 됐는지 확인용
const build = document.querySelector('meta[name="build"]')?.content;
document.getElementById('build').textContent = build ? `빌드 ${build}` : '';

// 플레이어에게는 개발자용 것들이 아예 없다
if (!DEV) for (const el of document.querySelectorAll('#panel, .dev:not(body)')) el.remove();
// 개발/테스트용
if (DEV) window.__test = { nudge, searched, get touring() { return touring; }, interactables, objective, quickbar, hunt, doorway, breakout, siege, ram, startRam, artDesk, artDoor, cavein, plug, topple, tipped, closeup, blackout, lurker, stare, music, get reached() { return POINTS[reached]; }, HOLD, FESTIVAL, SCENES, room, get grab() { return grab; }, startMaul, maul, rise, get dead() { return dead; }, frontDoor, moon, searched, intro, roomCut, intruder, hide, get tvWaiting() { return tvWaiting; }, get tvDrop() { return tvDrop; }, quickbar, objective, fallTile, get officeKey() { return officeKey; }, get handLift() { return handLift; }, get lightOn() { return lightOn; }, interactables, scene, camera, player, lamps, flash, renderer, post, apply, zones, get activeZone() { return activeZone; }, get settings() { return settings; } };
