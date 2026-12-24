import * as THREE from 'three';
import { CeilingLamps } from './lamps.js';
import { Player } from './player.js';
import { PostFX } from './post.js';
import { flashlightCookie } from './textures.js';
import { SLIDERS, DEFAULTS, sanitize, loadInitialSettings, downloadSettings } from './settings.js';
import { maulSound, biteSound, clickSound, switchSound, setEar, updateSpots, lampSound, sparkSound, footstep, distantStep, hushSteps, setStepVolume, pickupSound, equipSound, doorRattleSound, fuseSound, tvCreakSound, stopCreak, tvFizzSound, slipSound, tileCrackSound, tileCrashSound, tvSlamSound, tvHitSound, tvCrashSound, unlockSound, doorOpenSound, doorCloseSound, doorSound, DOOR_OPEN, DOOR_SHUT, doorSwingSound, keypadSound, dragSound, revealSound, closetSound, ovenSound, doorSlamSound, grabSound, stopDeathSound, heartbeat, stopHeartbeat, setHeartVolume } from './audio.js';
import { Dust } from './dust.js';
import { mergeStatic, mergeInstanced, dedupeMaterials, stabilizeShadowShaders } from './optimize.js';
import { loadSchoolMap, buildFloor } from './school.js';
import { viewModel, ITEMS } from './items.js';
import { CloseUp, keypadView, pictureView } from './closeup.js';
import { FESTIVAL } from './festival.js';
import { WakeUpIntro, Objective, Quickbar, RoomCutscene } from './story.js';
import { TV } from './hideout.js';
import { Intruder, DWELL, SHUT, LURE, LURE_LATE } from './intruder.js';
import { CeilingHand } from './ceilinghand.js';
import { FallTile } from './falltile.js';
import { Blackout } from './blackout.js';
import { Lurker } from './lurker.js';
import { Rise } from './rise.js';
import { Maul, MAUL } from './maul.js';
import { makeStranger } from './stranger.js';
import { GrabHand, Arm, ARM_LENGTH, WRIST } from './figure.js';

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

// ── 맵: 학교 맵 파일의 한 층. 기본은 4층, 주소 뒤에 ?floor=1~5 로 다른 층 ──
const params = new URLSearchParams(location.search);
let room;
try {
  room = buildFloor(scene, await loadSchoolMap('maps/school-map.json'), Number(params.get('floor') ?? 4));
} catch (e) {
  document.querySelector('#overlay h1').textContent = '맵을 불러오지 못했습니다';
  document.querySelector('#overlay .hint').textContent = e.message;
  throw e;
}
// 괴물의 몸 (교무실이 있는 층만). 셰이더를 미리 컴파일할 때 같이 그려지게 먼저 장면에 넣어 둔다 (lurker.js가 가져간다)
const stranger = (room.interactables || []).some((it) => it.kind === 'battery') ? await makeStranger().catch((e) => { console.warn('괴물을 불러오지 못했다', e); return null; }) : null;
if (stranger) { stranger.body.userData.dynamic = true; scene.add(stranger.body); }
document.querySelector('#overlay h1').textContent = room.title;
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
  if (!regret) flashRig.quaternion.slerp(camera.quaternion, k);      // 손전등을 보는 동안 손은 그대로 있다
  // 벽에 바짝 붙으면 렌즈가 벽 속에 들어가 빛이 사라진다 → 손을 뒤로 거두고, 가까울수록 눈부시지 않게 빛을 줄인다
  if (hide.on) { handPull = 0; lensZ = LENS.z; flashDim = HIDE_FLASH; return; }
  _lens.set(LENS.x, 0, 0).applyQuaternion(flashRig.quaternion);
  _ahead.set(0, 0, -1).applyQuaternion(flashRig.quaternion);
  const flat = Math.max(0.3, Math.hypot(_ahead.x, _ahead.z)), far = -LENS.z * flat + 0.9;
  const gap = player.clearance(flashRig.position.x + _lens.x, flashRig.position.z + _lens.z, _ahead.x / flat, _ahead.z / flat, far) / flat + LENS.z;   // 렌즈에서 벽까지
  // 코앞의 괴물을 볼 때: 손전등은 눈보다 오른쪽 아래, 앞쪽에 있어서 똑바로 비추면 얼굴 밑으로 지나간다. 손을 뒤로 당기고 빛을 넓혀 얼굴과 양팔을 다 비춘다
  _lens.copy(stare.at).sub(camera.position); const away = _lens.length(), off = _lens.angleTo(_ahead);
  const want = stare.on ? (1 - THREE.MathUtils.smoothstep(away, 1.0, 1.9)) * (1 - THREE.MathUtils.smoothstep(off, 0.35, 0.8)) : 0;
  stare.k = want || stare.k > 0.001 ? stare.k + (want - stare.k) * (1 - Math.exp(-dt * 9)) : 0;
  const wide = stare.k; if (wide || stare.was) flash.angle = THREE.MathUtils.degToRad(settings.flashAngle) * (1 + STARE.wide * wide); stare.was = wide;
  const pull = Math.max(0, 0.38 - gap, 0.4 * stare.k);
  handPull += (pull - handPull) * k;
  lensZ = LENS.z + pull;
  if (!intruder.active) flash.position.set(mix(LENS.x, STARE.at[0], wide), mix(LENS.y, STARE.at[1], wide), mix(lensZ, STARE.at[2], wide));      // 복도의 사람이 이 빛을 쓰는 동안은 lendMoon이 대신한다
  flashDim = mix(Math.min(1, (gap + pull) / 0.9) ** 1.5, STARE.dim, wide);
}

// ── 교실 천장 등 ──
const sparkEnv = { gain: 1, px: 500, sound: sparkSound };   // 교무실 도어락 스파크 (officefront.js)
const lamps = new CeilingLamps(scene, room.lampUnits, { onSwitch: (s, pos) => lampSound(s === 'on', pos || nearestLamp()), onSpark: sparkSound });
const nearestLamp = () => lamps.lamps.map((l) => l.light.position).sort((a, b) => a.distanceTo(camera.position) - b.distanceTo(camera.position))[0];

// ── 컷신: 손전등을 들고 복도를 걸어오는 사람 (평소에는 숨김) ──
const doorSpot = (it) => it.frame.localToWorld(it.box.getCenter(new THREE.Vector3()));      // 문소리가 나는 자리
const frontDoor = (room.interactables || []).find((it) => it.kind === 'door' && it.which === 'front' && it.lit);
const wallSwitch = (room.interactables || []).find((it) => it.kind === 'lightSwitch' && it.lit);
let leaving = false;        // 목표 '교실에서 나가기'가 떠 있는 동안
let searching = false;      // 목표 '교무실 수색하기'가 떠 있는 동안 (학생자치실 열쇠를 찾으면 끝)
let escapeIn = 0;           // 목표를 이룬 뒤 '4층을 빠져나갈 방법을 찾아보기'가 뜨기까지 남은 초 (0 = 기다리지 않음)
const ESCAPE_AFTER = 2.2;   // 줄이 그어진 것을 볼 틈
const intruder = new Intruder(scene, flash, {
  onStep(p, run) {
    distantStep(p.setY(room.groundY + 0.1), run);
  },
  onDoor(k) { frontDoor.slide(k); frontDoor.enabled = k === 0; },      // 열려 있는 동안은 '문 열기'가 뜨지 않는다
  findPath(from, to) {                     // 교실 지역 좌표 ↔ 세계 좌표
    const { frame } = frontDoor, world = (p) => frame.localToWorld(new THREE.Vector3(p.x, 0, p.z));
    return player.findPath(world(from), world(to), 0.24)?.map((p) => frame.worldToLocal(new THREE.Vector3(p.x, 0, p.z)));
  },
  // 플레이어가 숨은 뒤 들어왔다 나가는 동안 일어나는 일
  onEvent(name) {
    if (name === 'unlock') unlockSound(doorSpot(frontDoor));
    else if (name === 'open') doorOpenSound(1.7, doorSpot(frontDoor));
    else if (name === 'hush') hushSteps();
    else if (name === 'slam') doorSlamSound(0.2, doorSpot(frontDoor));
    else if (name === 'close') doorCloseSound(1.4, doorSpot(frontDoor));
    else if (name === 'switch') { switchSound(wallSwitch?.position); if (lamps.anyOn) lamps.toggleSequence(); }
    else if (name === 'catch') startGrab();
    else if (name === 'gone') {        // 다 멀어졌다: 손전등 빛을 돌려받고, 이제 나올 수 있다. 앞문은 잠그지 않고 갔다
      intruder.stop();
      frontDoor.unlocked = true;
      officeDoor?.set(true);          // 그 사람이 지나가며 열어 둔 교무실 문: 복도로 나오면 이미 열려 있다
      objective.set('교실에서 나가기');
      leaving = true;
    }
  },
});

// ── 잡힐 때 화면을 덮치는 손 (평소에는 숨김) ──
const grabMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.55 });
grabMat.userData.unique = true;
const grabHand = new GrabHand(grabMat);
grabHand.root.userData.dynamic = true;
// 그 사람의 왼쪽 어깨에서 손목까지 이어지는 팔. 팔꿈치를 펴면서 뻗고, 끌어당길 때 다시 굽는다
const grabArm = new Arm(1, grabMat);
const grabRig = new THREE.Group();
grabRig.add(grabArm.mesh, grabHand.root);
grabRig.userData.dynamic = true;
scene.add(grabRig);
// 코앞의 물건(충전함, TV)에 팔이 파묻히거나 눈부심에 덮이지 않게, 손에 든 물건처럼 맨 마지막에 깊이를 비우고 그린다
grabMat.transparent = true;
for (const m of grabHand.root.children) m.renderOrder = 1101;
grabArm.mesh.renderOrder = 1100;
grabArm.mesh.frustumCulled = false;
grabArm.mesh.onBeforeRender = (renderer) => renderer.clearDepth();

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
    const show = inZone ? i === activeZone : d < reach;
    for (const o of clusters[i] || []) o.visible = show;
  });
  for (const e of room.extras) {
    const show = Math.hypot(Math.max(e.x0 - p.x, 0, p.x - e.x1), Math.max(e.z0 - p.z, 0, p.z - e.z1)) < reach && (!e.show || e.show());
    for (const o of clusters[e.cluster] || []) o.visible = show;
  }
}
// 천장 등은 꺼져 있을 때 빛 계산에서 빠진다(lamps.js). 켤 때 멈칫하지 않게 두 상태를 모두 컴파일해 둔다.
// (그림자 맵용 깊이 셰이더는 compile()로 안 잡혀서 한 번씩 실제로 그려 본다)
// 그림자 맵 셰이더도 종류별로 고정하고(optimize.js), 시작할 때 화면 밖 물체까지 전부 그림자에 그려 미리 만든다
stabilizeShadowShaders(scene);
const culled = [];
scene.traverse((o) => { if (o.isMesh && o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
for (const m of Object.values(held)) m.visible = true;    // 손에 드는 물건도 미리 컴파일
intruder.setVisible(true);                                 // 컷신에 나오는 사람도
grabRig.visible = true;
for (const v of [true, false]) {
  lamps.setLightsVisible(v);
  moon.shadow.needsUpdate = true;
  post.compile(scene, camera);
  post.render(scene, camera, 0);
}
for (const o of culled) o.frustumCulled = true;
for (const m of Object.values(held)) m.visible = false;
intruder.setVisible(false);
grabRig.visible = false;
if (stranger) stranger.body.visible = stranger.throat.visible = false;
// 달빛 그림자 맵은 위에서 (모든 교실이 보이는 상태로) 그린 것을 계속 쓴다

// ── 설정값 적용 ──
let settings = { ...DEFAULTS };
let workLight = room.plain;   // G키 '밝게 보기' (흰 상자 층은 켠 채로 시작)
function apply(s) {
  settings = s;
  const pr = Math.min(s.renderScale, window.devicePixelRatio);
  if (pr !== renderer.getPixelRatio()) {
    renderer.setPixelRatio(pr);
    post.setSize();
  }
  renderer.toneMappingExposure = s.exposure;
  if (!moonLent) moon.intensity = s.moon;
  lamps.brightness = s.lampBrightness;
  lamps.sparkGain = 1 / Math.max(s.exposure, 0.2);   // 화면을 어둡게 맞춰도 스파크는 눈에 띄게
  player.eye = s.height - 0.11;   // 정수리에서 눈까지 약 11 cm
  player.radius = s.bodyWidth / 2;
  setStepVolume(s.stepVolume);
  setHeartVolume(s.heartVolume);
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

// ── 시작 화면과 포인터 잠금 ──
const overlay = document.getElementById('overlay');
const panel = document.getElementById('panel');
overlay.addEventListener('click', () => player.lock());
renderer.domElement.addEventListener('click', () => player.lock());
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === renderer.domElement;
  overlay.classList.toggle('hidden', locked);
  if (locked) intro.start();      // 처음 클릭하면 시작 컷신이 흐른다 (마우스를 풀면 멈춘다)
});
const closeup = new CloseUp(document.getElementById('closeup'), player);      // 포스터, 도어락을 크게 띄워 본다
// 좌클릭: 손전등을 들고 있으면 켜고 끈다
document.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || document.pointerLockElement !== renderer.domElement || intro.active || roomCut.active) return;
  if (dead || grab || regret) return;
  if (closeup.on) { closeup.click(); return; }
  if (quickbar.held === 'flashlight') {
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
      escapeIn = 0;
      objective.set(state === 'flat' ? '손전등 건전지 갈기' : dud ? '교무실에서 다른 건전지 찾기' : '교무실에서 건전지 찾기');
      if (state === 'flat') cellHint();
    },
    changed() {                                      // 두 번째(done)에는 불을 켜는 순간 괴물이 보인다 (updateLurker)
      player.frozen = false; flashOn = false;
      toast('건전지를 갈았다 — 좌클릭으로 켠다', 3000);
      objective.complete();
      escapeIn = ESCAPE_AFTER;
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
// 방 조사가 끝나는 조건: 교실 불이 켜져 있는 상태(퓨즈를 끼워야 켜짐)에서, 앞문과 뒷문을 둘 다 열어 봤다
// (light는 매 프레임 지금 불이 켜져 있는지로 바뀐다. 한번 켠 불은 스위치로 끌 수 없다)
const searched = { light: false, front: false, back: false };
let roomSearched = false;
function checkObjective() {
  if (roomSearched || intro.active || !Object.values(searched).every(Boolean)) return;
  roomSearched = true;
  objective.complete();
  tvTimer = setTimeout(loosenTv, 1200);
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
    checkpoint = { pos: player.pos.clone(), yaw: player.yaw, pitch: player.pitch };
    beginHiding();
  },
});
// 목표 '숨기'가 뜬 때부터. 죽고 다시 할 때도 여기서 시작한다
let checkpoint = null, seenFor = 0, cameOut = false;
function beginHiding() {
  seenFor = 0; cameOut = false; wallLit = false; lureWait = 0;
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
function toggleHide() {
  if (hide.busy || dead || grab) return;
  hide.busy = true;
  fadeEl.classList.add('show');
  equipSound();
  hideTimer = setTimeout(() => {           // 까매진 사이에 자리를 옮긴다
    hide.busy = false;
    fadeEl.classList.remove('show');
    if (!dead) setHidden(!hide.on);
  }, 330);
}
let hideTimer = 0;
// 손에 든 물건은 그대로 들고 있다. 손전등을 켠 채로 숨었으면 켜진 채다 (안 끄면 들킨다)
function setHidden(on) {
  const { it } = hide, f = it.frame;
  hide.on = on;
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
    cameOut = false;
  } else {
    cameOut = intruder.active;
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
  const hunted = intruder.active && intruder.mode === 'hunt';
  player.pitch = clamp(player.pitch, hide.pitch - 0.12, hide.pitch + (hunted ? 0.5 : 0.12));   // 다가오면 올려다볼 수 있다
  // 앞문이 열리면 숨죽이고 들여다보듯 서서히 당겨 본다
  const near = intruder.active && intruder.mode === 'visit' && intruder.v > 5 && intruder.v < SHUT + 2.2;
  setFov(camera.fov + ((near || (hunted && intruder.h.t < intruder.h.stare) ? HIDE_ZOOM : HIDE_FOV) - camera.fov) * (1 - Math.exp(-dt * 0.7)));
  camera.position.copy(hide.eye);
  camera.position.y += Math.sin(elapsed * 1.5) * 0.004;
  camera.rotation.set(player.pitch, player.yaw, -HIDE_ROLL + Math.sin(elapsed * 0.75) * 0.006, 'YXZ');
  updateRegret(hunted ? intruder.h : null);
}

// ── 심장 소리 ── 숨어 있는 동안 뛴다. 느리고 작게 시작해, 그 사람이 가까울수록 빨라지면서 커진다. 가고 나면 천천히 가라앉다가 멎는다
// 들켜서 불이 다 꺼진 동안에도 뛰다가, 손이 뻗어 오는 순간 끊긴다
let fear = 0;
function updateHeart(dt) {
  if (!hide.on || dead || !player.locked || (grab && grab.k > 0)) { stopHeartbeat(); if (!hide.on || dead) fear = 0; return; }
  let to = 0;
  // 문을 닫고 나간 뒤에는 (멀어지는 발소리가 남아 있어도) 무서울 것이 없다
  if (intruder.active && !(intruder.mode === 'visit' && intruder.v >= SHUT)) {
    intruder.root.localToWorld(_heart.set(intruder.x, 0, intruder.z));
    const d = Math.hypot(_heart.x - camera.position.x, _heart.z - camera.position.z);
    const inside = intruder.mode === 'visit' && intruder.v > 3 && intruder.v < SHUT, low = inside ? 0.55 : 0.25;      // 자물쇠 소리부터 문이 닫힐 때까지는 특히
    to = grab || intruder.mode === 'hunt' ? 1 : low + (0.95 - low) * THREE.MathUtils.clamp((7 - d) / 5, 0, 1);
  }
  fear += (to - fear) * (1 - Math.exp(-dt * (to <= fear ? 0.22 : to === 1 ? 1.2 : 0.35)));
  if (to === 0 && fear < 0.06) stopHeartbeat(); else heartbeat(fear);      // 다 가라앉으면 멎는다. 떠난 뒤 다시 숨으면 처음부터 안 뛴다
}
const _heart = new THREE.Vector3();

// ── 손전등 때문에 들켰다 ── 그 사람이 코앞에 멈춰 서면, 눈길만 돌려 켜져 있는 손전등을 보고 → 다시 틈새를 본다
// (그 뒤 손전등까지 불이 모두 꺼지고 잡힌다: startGrab). 시각은 그 사람이 멈춰 선 뒤로 흐른 시간
const REGRET = { down: 0.6, seen: 1.4, up: 2.4, back: 3.1, end: 3.5 };
let regret = null;                         // { from: 시작한 시각, yaw, pitch, see: 눈길이 손전등에 간 정도 }
const _torch = new THREE.Vector3(), _seeQ = new THREE.Quaternion();
function updateRegret(h) {
  if (!regret) {
    if (!h || h.speed > 1 || !(h.there > 0) || h.caught || !lightOn) return;
    regret = { from: h.there, yaw: player.yaw, pitch: player.pitch, see: 0 };
    h.loom = h.there + REGRET.end;
  }
  const t = h ? h.there - regret.from : 0, step = (a, b) => THREE.MathUtils.smootherstep(t, a, b);
  player.yaw = regret.yaw; player.pitch = regret.pitch;
  regret.see = step(REGRET.down, REGRET.seen) * (1 - step(REGRET.up, REGRET.back));
  // 눈길이 손전등으로 떨어진다 (손은 그대로, 고개만)
  held.flashlight.getWorldPosition(_torch);
  _look.lookAt(camera.position, _torch, _off.set(0, 1, 0).applyQuaternion(camera.quaternion));
  camera.quaternion.slerp(_seeQ.setFromRotationMatrix(_look), regret.see * 0.85);
}

// ── 들키기: 사람이 교실에 들어온 뒤 무엇을 알아채는지 (움직임은 intruder.js의 HUNT) ──
//   숨지 않았다            훑는 빛이 닿으면 바로 달려든다 (책상 뒤에 앉아도 들킨다. 숨을 곳은 TV 뒤뿐이다)
//   숨어 있다 나왔다        숨은 자리를 비출 때(그 뒤에 나왔으면 곧바로) 멈춰서 비추다가 달려든다
//   숨은 채 손전등을 켰다   숨은 자리를 비출 때 멈춰서 비추다가 천천히 다가온다. 그 전에 끄면 모른다
const _prey = new THREE.Vector3();
function updateDetection(dt) {
  const { it } = hide, { prey } = intruder;
  it.frame.worldToLocal(_prey.copy(player.pos));
  prey.x = _prey.x; prey.z = _prey.z; prey.y = camera.position.y - room.groundY;
  prey.hidden = hide.on ? it.front : null;
  if (intruder.mode === 'hunt') { it.enabled = false; return; }     // 이제 숨어도 소용없다
  if (intruder.mode !== 'visit' || hide.busy) return;
  const { v } = intruder, inRoom = it.inside(player.pos.x, player.pos.z);
  const was = wallLit;
  wallLit = lightOn && onDoorWall(it.frame);
  if (v >= LURE[0] && v < LURE[1] && inRoom) {                      // 멀어지는 중인데 문 쪽 벽에 불빛이 비친다
    lureWait -= dt;
    if (wallLit && lureWait <= 0 && (!was || v >= LURE_LATE)) intruder.notice('lured');
    return;
  }
  if (v < 6.9 || (v > SHUT && inRoom)) return;                      // 문이 닫혀 있다
  if (hide.on) {
    if (lightOn && v >= DWELL[0]) intruder.notice('light');
    return;
  }
  // 숨은 자리 앞에 나와 있으면 그쪽을 비출 때 알아챈다
  const nearHide = cameOut && Math.hypot(prey.x - it.front.x, prey.z - it.front.z) < 2;
  if (nearHide && v > DWELL[1]) { intruder.notice('cameOut'); return; }
  // 빛이 안 닿는 구석에 있었어도, 다 훑고 나면 숨지 않은 사람은 반드시 들킨다
  const seen = (inRoom && v >= DWELL[0]) || !(nearHide && v < DWELL[0]) && intruder.notices(prey.x, prey.z)
    && (inRoom || !player.blocked(it.frame.localToWorld(_eye.copy(intruder.eye)).setY(intruder.eye.y), _seenAt.copy(player.pos).setY(prey.y * 0.8)));      // 교실 밖이면 벽에 가린다
  seenFor = seen ? seenFor + dt : 0;
  if (seenFor > 0.2) intruder.notice(cameOut ? 'cameOut' : 'spotted');
}
// 손전등이 복도 쪽 벽(앞문·뒷문이 있는 칸막이, 교실 지역 좌표 x 4.5)을 향하는지. 빛 가장자리가 걸치는 것까지 조금 넉넉하게
let wallLit = false, lureWait = 0;         // lureWait: 이만큼(초)은 봐준다 (장면 보기용)
function onDoorWall(frame) {
  const from = frame.worldToLocal(_eye.copy(camera.position)), to = frame.worldToLocal(camera.getWorldDirection(_seenAt).add(camera.position)).sub(from);
  if (to.x < 0.05) return false;
  const k = (4.5 - from.x) / to.x, y = from.y + to.y * k, z = from.z + to.z * k;
  return k > 0 && y > -0.4 && y < 3.1 && Math.abs(z) < 4.9;
}
const _eye = new THREE.Vector3(), _seenAt = new THREE.Vector3();

// ── 사람이 와 있을 때 켠 손전등 ── 손전등 빛은 그 사람이 쓰고 있어서, 그동안만 달빛을 빌려 손전등으로 쓴다
// (빛을 하나 더 두면 셰이더 종류가 늘어난다. 달빛은 판자 틈으로 새는 정도라 잠깐 없어도 티가 안 난다)
let moonLent = null, moonTick = 0;
function lendMoon(on) {
  if (on && !moonLent) {
    const { angle, penumbra, decay, distance } = moon;
    moonLent = { angle, penumbra, decay, distance, pos: moon.position.clone(), target: moon.target.position.clone(), color: moon.color.clone(), near: moon.shadow.camera.near };
    Object.assign(moon, { angle: flash.angle, penumbra: flash.penumbra, decay: 2, distance: 28 });
    moon.color.copy(flash.color);
    moon.shadow.camera.near = 0.03;
    moonTick = 0;
  } else if (!on && moonLent) {
    const { angle, penumbra, decay, distance } = moonLent;
    Object.assign(moon, { angle, penumbra, decay, distance });
    moon.position.copy(moonLent.pos); moon.target.position.copy(moonLent.target);
    moon.color.copy(moonLent.color);
    moon.shadow.camera.near = moonLent.near;
    moon.intensity = settings.moon;
    moon.shadow.needsUpdate = true;
    moonLent = null;
  }
  if (!moonLent) return;
  moonTick++;
  if (grab) {                                // 덮치는 손을 옆에서 비스듬히 비춘다 (뼈마디가 드러나게)
    moon.intensity = grab.k > 0 ? 3 : 0;
    moon.angle = 1.1; moon.penumbra = 1;
    moon.position.copy(_lens.set(0.4, 0.26, 0.16).applyQuaternion(camera.quaternion)).add(camera.position);
    moon.target.position.copy(_ahead.set(0, 0, -0.3).applyQuaternion(camera.quaternion)).add(camera.position);
    moon.shadow.needsUpdate = true;
    return;
  }
  moon.intensity = settings.flashIntensity * flashDim;
  if (hide.on) {
    flashRig.localToWorld(moon.position.set(0.05, -0.06, 0));
    flashRig.localToWorld(moon.target.position.set(0, 0, -4));
  } else {
    flashRig.localToWorld(moon.position.set(LENS.x, LENS.y, lensZ));
    flashRig.localToWorld(moon.target.position.set(0.02, -0.04, -4));
  }
  if (moonTick % 2 === 1) moon.shadow.needsUpdate = true;          // 그림자가 커서 두 프레임에 한 번만 그린다
}
const HIDE_FLASH = 0.1;                  // 코앞의 TV가 하얗게 타지 않게 줄인 비율

// ── 잡히는 순간 ── 긴 손가락이 얼굴을 덮쳐 움켜쥐고 끌어당긴다. 얼굴은 아직 보여 주지 않는다 (손이 가린다)
// 숨은 채 천천히 다가왔을 때는 그 전에 불이 모두 꺼지고 잠깐 조용하다
const GRAB = { dark: 1.1, reach: 0.15, end: 0.72 };
let grab = null;                           // { t, wait, k: 손이 나온 뒤 흐른 시간, from: 카메라 자세 }
const _look = new THREE.Matrix4(), _chest = new THREE.Vector3(), _off = new THREE.Vector3();
function startGrab() {
  const slow = hide.on && intruder.h.speed < 1;
  regret = null;
  player.keys.clear();
  grab = { t: 0, wait: slow ? GRAB.dark : 0, k: -1, pos: camera.position.clone(), rot: camera.quaternion.clone(), to: null };
  // 가슴께를 보게 돌린다 (머리는 화면 위로 나간다). 숨어 있으면 보던 틈새 그대로
  intruder.root.localToWorld(_chest.set(intruder.x, 1.45, intruder.z));
  grab.dir = _chest.clone().sub(camera.position).normalize();
  if (!hide.on) grab.to = new THREE.Quaternion().setFromRotationMatrix(_look.lookAt(camera.position, _chest, camera.up));
  flashOn = false;
  quickbar.putAway();
  if (slow) {
    clickSound();
    intruder.power = 0;
    if (lamps.anyOn) lamps.toggleSequence();
  }
}
// ── 교무실 앞 천장의 손 ── 교무실에서 열쇠를 챙겨 나와서 오른쪽을 보면, 천장 구멍에 늘어져 있던 손이 쓱 들어간다 (한 번만)
const PEEK = { x: 98.6, z: 58.6, near: 8, angle: 0.5 };      // x, z: 그 구멍 근처의 좌표 (패널에 뜨는 좌표), angle: 화면 가운데에서 이 각도(라디안) 안에 들어오면
const peekHole = (room.ceilingHoles || []).find((h) => Math.hypot(h.x - PEEK.x, h.z - PEEK.z) < 1);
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
  route: (a, b) => { const body = lurker.blocks[1], was = body.hx; body.hx = -1; const path = player.findPath(offOffice(a), offOffice(b), 0.27); body.hx = was; return path && path.map(inOffice); },
  step: (p) => distantStep(offOffice(p).setY(room.groundY + 0.1)),      // 1-11에 걸어 들어올 때와 같은 발소리
}) : null;
const DOORWAY = officeDoor && lurker ? inOffice(officeDoor.position).add(new THREE.Vector3(0.1, 0, -0.75)) : null;      // 플레이어가 나가면 문 앞까지 온다
const POST = { x: 0.2, z: 4.2, aisle: 3.4 };
let revealDark = 0, lastZ = 0;
const stepUp = { on: false, x: 0, z: 0, yaw: 0, pitch: 0 };      // 건전지를 가는 동안 상자 앞으로 다가선다
const mix = (a, b, k) => a + (b - a) * k, turnTo = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k, ease = (t, a, b) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
// 자리에 선 눈에서 괴물의 얼굴을 보는 방향. 불을 켜기 전에 미리 여기를 보고 있어야 켜는 순간 소리와 얼굴이 같이 나온다
function gaze() {
  const e = _view.set(lurker.spot.x, room.groundY + player.eye, lurker.spot.z); lurker.update(0, e, true);
  const f = lurker.face; return { yaw: Math.atan2(e.x - f.x, e.z - f.z), pitch: Math.atan2(f.y - e.y, Math.hypot(e.x - f.x, e.z - f.z)) + AIM };
}
function updateLurker(dt) {
  const s = blackout.state, waiting = (s === 'dark' || s === 'changing' || s === 'done') && !lurker.seen;
  if (waiting !== lurker.shade.visible) { if (waiting) lurker.hide(); else if (!lurker.seen) lurker.reset(); }
  const at = waiting || s === 'done' ? lurker.inside(player.pos) : null;
  revealDark = Math.max(0, revealDark - dt);
  if (waiting && at && at.z < lurker.edge + 0.34 && Math.abs(at.z - lastZ) < 0.003 && player.keys.size && !revealDark && !blackout.changing) { revealDark = 5; toast('(너무 어두워서 더 들어갈 수 없다)', 2000); }
  lastZ = at ? at.z : 0;
  if (waiting && at && s === 'changing') {
    const c = cellBox.frame.localToWorld(cellBox.box.getCenter(_view)), e = lurker.spot;
    if (!stepUp.on) Object.assign(stepUp, { on: true, x: player.pos.x, z: player.pos.z, yaw: player.yaw, pitch: player.pitch });
    const q = ease(blackout.t, 0, 1), up = ease(blackout.t, 0.8, 2.45), yaw = Math.atan2(e.x - c.x, e.z - c.z), pitch = Math.atan2(c.y - room.groundY - player.eye, Math.hypot(e.x - c.x, e.z - c.z)) * 0.7, g = gaze();      // 다가서서 상자를 내려다보다가, 천천히 고개를 든다
    player.pos.x = mix(stepUp.x, e.x, q); player.pos.z = mix(stepUp.z, e.z, q); player.crouch = false;
    player.yaw = turnTo(turnTo(stepUp.yaw, yaw, q), g.yaw, up); player.pitch = mix(mix(stepUp.pitch, pitch, q), g.pitch, up);
  } else stepUp.on = false;
  player.rooted = !!at && waiting && s === 'done';      // 불을 켜기 전에는 그 자리에서 움직이지 않고, 시선도 조금만 움직인다
  player.leash = player.rooted ? { ...gaze(), x: 0.12, y: 0.07 } : null; player.tether(); if (player.rooted) player.crouch = false;
  if (player.rooted && !revealDark && ['KeyW', 'KeyA', 'KeyS', 'KeyD'].some((c) => player.keys.has(c))) { revealDark = 4; toast('(손전등부터 켜 보자)', 1800); }
  if (waiting && s === 'done' && lightOn && at) {
    lurker.show(); revealSound();
    rise.start(camera.position); rise.update(0, inOffice(player.pos)); lurker.update(0, camera.position, true); stare.k = 1;
    player.rooted = false; player.leash = null;
  }
  if (lurker.seen && !lurker.standing) {      // 책상 사이 통로까지는 따라 들어가지 않고 문 쪽에서 기다린다 (길을 막아 버리면 나올 수가 없다)
    const me = inOffice(player.pos), post = !lurker.inside(player.pos) ? DOORWAY : me.z < POST.aisle ? POST : null;
    if (post) rise.update(dt, post, 0.1, me); else rise.update(dt, me);
  }
  lurker.update(dt, camera.position);
  stare.on = lurker.seen; if (stare.on) stare.at.copy(lurker.face);
}
const officeKey = (room.interactables || []).find((it) => it.item === 'councilKey');
const ceilingHand = peekHole && officeDoor && officeKey
  ? new CeilingHand(scene, new THREE.Vector3(peekHole.x, peekHole.y, peekHole.z), officeDoor.position.x > peekHole.x ? 0 : Math.PI, { hole: peekHole, onSlip: () => slipSound(ceilingHand.at) }) : null;
let peeked = false, seenHand = 0;      // 이미 봤는지, 손이 눈에 들어온 시간
const _hand = new THREE.Vector3(), _view = new THREE.Vector3();
function updatePeek(dt) {
  const hand = ceilingHand, p = player.pos;
  hand.update(dt);
  if (peeked || !officeKey.taken || intruder.active || hide.on) return;
  const to = _hand.copy(hand.at).sub(camera.position), far = Math.hypot(to.x, to.z), off = to.angleTo(camera.getWorldDirection(_view));
  // 열쇠를 챙기면 바로 늘어뜨려 둔다. 눈앞에서 갑자기 나타나지 않게, 화면 밖이거나 벽에 가려 있을 때만
  if (!hand.hanging) { if (off > 0.98 || player.blocked(camera.position, hand.at)) hand.hang(); return; }
  const outside = p.z > officeDoor.position.z + 0.15;
  const raised = _view.y > -0.05;                        // 손전등이 수평이거나 그보다 위를 향할 때만 (3도까지는 수평으로 친다) (바닥 쪽을 비추고 있으면 기다린다)
  seenHand = outside && lightOn && raised && far < PEEK.near && off < PEEK.angle && !player.blocked(camera.position, hand.at) ? seenHand + dt : 0;
  if (seenHand > 0.12) { peeked = true; hand.slip(); }
}
function resetPeek() { seenHand = 0; peeked = false; ceilingHand?.off(); }

// ── 복도 천장에서 떨어지는 타일 ── 바로 앞 타일쯤 다가가면 떨어지고, 전선이 늘어지며 스파크가 튄다 (한 번만)
const fallTile = room.fallTile ? new FallTile(scene, room.fallTile.at, room.fallTile.height, room.fallTile.ceiling, { onCrack: tileCrackSound, onCrash: tileCrashSound }) : null;
function updateTile(dt) {      // 손전등이 꺼진 뒤 교무실로 돌아가는 길에 떨어진다. 그 전에는 지나가도 그대로 있다
  const { pos, vel } = player;
  if (!hide.on && (blackout.dark || blackout.state === 'done')) fallTile.approach(pos, Math.hypot(vel.x, vel.y));
  fallTile.update(dt, sparkEnv, Math.hypot(pos.x - fallTile.at.x, pos.z - fallTile.at.z));
}

const _wrist = new THREE.Vector3(), _pole = new THREE.Vector3();
function updateGrab(dt) {
  if (grab.maul) { updateMaul(dt); return; }
  const g = grab, clamp01 = (t) => Math.min(1, Math.max(0, t));
  g.t += dt;
  const before = g.k;
  g.k = g.t - g.wait;
  if (g.k <= 0) return;
  if (before <= 0) {
    // 팔이 나오는 곳: 그 사람의 어깨. 숨어 있을 때는 어깨가 TV에 가리므로 틈새 저편
    g.from = hide.on ? _off.set(-0.1, 0.3, 0.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(1.3).add(camera.position).clone() : null;
    g.size = 0;
  }
  if (before <= 0) { intruder.power = 1; grabRig.visible = true; grabSound(); }
  if (g.k >= GRAB.end) { die(); return; }
  const near = clamp01(g.k / GRAB.reach) ** 1.6, grip = clamp01((g.k - GRAB.reach * 0.6) / 0.16), pull = clamp01((g.k - 0.26) / (GRAB.end - 0.26)) ** 2;
  const shake = grip * (0.35 + 0.65 * (1 - clamp01((g.k - 0.2) / 0.3)));
  // 잡히는 순간 고개가 뒤로 밀렸다가, 앞으로 끌려간다
  camera.quaternion.copy(g.rot);
  if (g.to) camera.quaternion.slerp(g.to, clamp01(g.k / 0.12));
  camera.rotateX(0.16 * grip * (1 - pull) - 0.1 * pull + Math.sin(g.k * 95) * 0.012 * shake);
  camera.rotateZ(-0.1 * grip - 0.35 * pull + Math.sin(g.k * 71) * 0.02 * shake);
  camera.position.copy(g.pos).addScaledVector(g.dir, -0.05 * grip * (1 - pull) + (hide.on ? 0.1 : 0.3) * pull);
  camera.position.y += 0.08 * pull;
  grabHand.close(grip);
  intruder.veil = 0.96 * clamp01(g.k / 0.1);
  // 손: 어깨 앞에서 정면으로 곧장 뻗어 와 얼굴을 움켜쥔다. 처음엔 손가락이 이쪽을 향하고, 닿으면서 손바닥이 얼굴을 덮는다
  const shoulder = g.from || intruder.armL.mesh.getWorldPosition(g.at ||= new THREE.Vector3());
  _off.set(0.01, -0.055 + 0.04 * pull, -0.21 - 0.03 * (1 - grip) + 0.012 * pull).applyQuaternion(camera.quaternion).add(camera.position);
  grabHand.root.position.lerpVectors(shoulder, _off, 0.42 + 0.58 * near);
  grabHand.root.position.y -= 0.12 * Math.sin(Math.PI * near);
  grabHand.root.quaternion.copy(camera.quaternion);
  grabHand.root.rotateZ(0.28 + Math.sin(g.k * 83) * 0.015 * shake);
  grabHand.root.rotateX(1.05 - 0.6 * near);
  grabRig.updateMatrixWorld(true);
  // 팔: 어깨에서 손목까지. 다 뻗었을 때 팔꿈치가 거의 펴지는 크기로
  const { mesh } = grabArm, wrist = grabHand.root.localToWorld(_wrist.set(0, WRIST, 0)).sub(shoulder);
  g.size = Math.max(g.size, _off.distanceTo(shoulder) / ARM_LENGTH, wrist.length() / (ARM_LENGTH - 0.0055));
  mesh.position.copy(shoulder);
  mesh.scale.setScalar(g.size);
  grabArm.reach(wrist.divideScalar(g.size), _pole.set(0.35, -0.95, 0).applyQuaternion(camera.quaternion));
}

// ── 괴물에게 잡혔을 때 ── 얼굴이 코앞까지 달려든다. from: 괴물이 있던 자리 (없으면 등 뒤에서)
let maulIn = 0;                            // 장면 보기: 등 뒤에서 덮치기까지 남은 초
function startMaul(from = null) {
  if (!maul || grab || dead) return;
  closeup.close(); player.keys.clear(); player.leash = null; player.rooted = player.frozen = false; rise.stop(); stare.on = false; stare.k = 0; regret = null; maulIn = 0;
  camera.near = 0.015; camera.updateProjectionMatrix();
  grab = { maul: true, light: 0 }; maul.start(camera, from);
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

// ── 죽음 ── 잡히면 화면이 끊기고, 목표 '숨기'가 뜬 때로 돌아가 다시 한다
const deathEl = document.getElementById('death');
const againEl = deathEl.querySelector('.again');
let dead = false, deadFor = 0, onRetry = null;      // onRetry: 다시 할 때 숨는 대목이 아닌 다른 데로 갈 때
function die() {
  dead = true; deadFor = 0;
  regret = null;
  const mauled = !!grab?.maul;
  againEl.textContent = mauled ? '클릭 또는 Enter — 다시 보기' : '클릭 또는 Enter — 다시 숨기';
  onRetry = mauled ? SCENES.maul : null;      // 추격이 생기면 추격이 시작되는 때로 돌아간다
  grab = null; endMaul();
  grabRig.visible = false;
  intruder.stop();
  flashOn = false;
  lendMoon(false);
  player.keys.clear();
  promptEl.classList.remove('show');
  toastEl.classList.remove('show');
  deathEl.classList.add('show');
}
function retry() {
  if (!dead || deadFor < 1.2) return;
  if (onRetry) { onRetry(); return; }
  dead = false;
  stopDeathSound();
  deathEl.classList.remove('show');
  hide.on = hide.busy = false;
  fadeEl.classList.remove('show');
  camera.near = 0.05;
  setFov(CUT_FOV);
  frontDoor.shut();
  if (!lamps.anyOn) lamps.toggleSequence();
  quickbar.putAway();
  player.pos.copy(checkpoint.pos);
  player.vel.set(0, 0);
  player.yaw = checkpoint.yaw; player.pitch = checkpoint.pitch;
  player.crouch = false;
  player.update(0);
  intruder.start(frontDoor.frame);
  beginHiding();
}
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
  grab = null; endMaul(); maulIn = 0; regret = null; grabRig.visible = false;
  stopDeathSound();
  dead = false; deathEl.classList.remove('show');
  intruder.stop();
  flashOn = lightOn = false;
  lendMoon(false);
  closeup.close();
  hide.on = hide.busy = false; hide.it.enabled = false;
  fadeEl.classList.remove('show');
  camera.near = 0.05; camera.fov = baseFov; camera.updateProjectionMatrix();
  stopCreak(); tvDrop = null;
  resetPeek(); fallTile?.reset(); blackout.reset(); player.frozen = player.rooted = false; player.leash = null; gotCell = shutOffice = false; rise?.stop(); lurker?.reset(); stare.on = false;
  leaving = tvWaiting = searching = false; escapeIn = 0; tvSeen = 0; seenFor = 0; cameOut = false;
  player.keys.clear(); player.noclip = false;
  frontDoor.shut();
  // 물건, 퓨즈, 불
  roomSearched = !first;
  searched.front = searched.back = !first;
  quickbar.putAway(); quickbar.remove('fuse'); quickbar.remove('flashlight'); quickbar.remove('councilKey'); quickbar.remove('artKey'); quickbar.remove('battery');
  shownItem = null; handLift = 0;
  for (const m of Object.values(held)) m.visible = false;
  for (const it of interactables) {
    if (it.kind === 'pickup') { it.taken = !first && !it.later; it.object.visible = !it.taken; it.scatter?.(); }      // later: 뒤에 얻는 물건은 늘 다시 놓는다
    if (it.kind === 'swing') { it.set(false); it.locked = it.lock; }
    if (it.kind === 'open' || it.kind === 'push') it.set();
    if (it.kind === 'fuseBox' && it.lit) it.powered = !first;
    if (it.kind === 'battery') it.object.visible = true;
  }
  if (!first) quickbar.add('flashlight');
  if (lamps.anyOn === first) lamps.toggleSequence();
  if (stage === 'hide') hideout.settle(); else hideout.hang();
  blockTv(stage === 'hide');
  placeAt(1.4, -2.6, -3.2, 1.2, -4.4);                    // 교탁 앞에서 TV 쪽을 본다
  checkpoint = { pos: player.pos.clone(), yaw: player.yaw, pitch: player.pitch };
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
    if (lamps.anyOn) lamps.toggleSequence();
    placeAt(-2.2, -2.4, 4.5, 1.3, -3.4); intruder.skipTo(57.1);         // 비춰도 되돌아오지 않는 때 (LURE 뒤)
    sceneLight();
  },
  ceiling() {                                             // 교무실에서 막 나온 참: 오른쪽을 보면 된다
    SCENES.gone();
    if (!ceilingHand) return;
    const { x, z } = officeDoor.position;
    player.pos.set(x, 0, z + 0.75);
    player.yaw = Math.PI; player.pitch = 0;
    officeKey.taken = true; officeKey.object.visible = false; quickbar.add('councilKey'); takeCell();      // 열쇠와 건전지를 챙긴 다음이다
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
  art() {                                                 // 미술실의 잠긴 문 앞(열쇠를 들고)과 준비실 안을 오간다
    const locked = SCENES.art.locked = !SCENES.art.locked;
    SCENES.gone();
    const it = interactables.find((i) => i.kind === 'swing' && i.room === (locked ? '미술실1' : '미술준비실'));
    if (!it) return;
    const at = it.frame.localToWorld(it.box.getCenter(new THREE.Vector3()));
    player.pos.set(at.x + (locked ? -1.1 : 0.3), 0, at.z + (locked ? 0 : 2.0)); player.yaw = locked ? -Math.PI / 2 : -2.1; player.pitch = -0.05;
    if (locked) { const k = interactables.find((i) => i.item === 'artKey'); k.taken = true; k.object.visible = false; quickbar.add('artKey'); } else for (const d of interactables) if (d.lock === 'artKey') d.locked = false;
    takeCell();
  },
  flashDies() {                                           // 준비실의 금 간 벽 앞에서 손전등이 깜빡이다 꺼진다
    SCENES.gone(); holdLight();
    const w = blackout.wall;
    if (!w) return;
    player.pos.set(w.x - 1.9, 0, w.z); player.yaw = -Math.PI / 2; player.pitch = -0.06;
    blackout.start(); openWay();
  },
  darkWalk() {                                            // 손전등이 꺼진 채 미술실 앞 복도에 선다. 교무실까지 걸어가며 소리를 듣는다
    SCENES.gone(); holdLight();
    quickbar.remove('battery'); blackout.start(); blackout.dud = true; blackout.kill(); openWay();
    player.pos.set(55.4, 0, 13.2); player.yaw = Math.PI; player.pitch = -0.02;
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
  model() {                                               // 괴물의 선 모습: 불 켠 채 복도에서 둘러본다
    SCENES.gone(); holdLight(); openWay(); objective.el.className = '';
    player.pos.set(55.4, 0, 13.2); player.yaw = Math.PI; player.pitch = 0.08;
    lurker?.stand(new THREE.Vector3(55.4, room.groundY, 16.4), Math.PI);
  },
  maul() {                                                // 괴물에게 잡혔을 때: 미술실 앞 복도에 서 있으면 곧 등 뒤에서 덮친다
    SCENES.gone(); holdLight(); openWay(); objective.el.className = '';
    player.pos.set(55.4, 0, 13.2); player.yaw = Math.PI; player.pitch = -0.02;
    maulIn = 1.6;
  },
  late() { sceneIn(); placeAt(0, 3.6, 4.5, 1.3, -3.6); intruder.skipTo(9.5); },
  cameOut() { sceneHide(); setHidden(false); placeAt(-3.1, -3.15, 3, 1.5, -3.76); intruder.skipTo(25.1); },
  light() { sceneHide(); sceneLight(); intruder.skipTo(25.1); },
  lured() {
    sceneHide(); setHidden(false); sceneLight();
    if (lamps.anyOn) lamps.toggleSequence();             // 불은 그 사람이 끄고 나갔다
    placeAt(-2.2, -2.4, 4.5, 1.3, -3.4); intruder.skipTo(LURE_LATE);
    lureWait = 3.7;                                      // 발소리가 몇 번 들린 뒤에 걸리게
  },
  opened() {
    sceneHide(); setHidden(false);
    if (lamps.anyOn) lamps.toggleSequence();
    placeAt(3.6, -3.6, 4.5, 1.3, -3.6); intruder.skipTo(LURE_LATE);      // E로 문을 연다
  },
  grab() { sceneIn(); placeAt(-1.6, -2.75, 3, 1.4, -2.75); updateDetection(0); intruder.charge('spotted', 2.8, -2.75); },
  grabHidden() { sceneHide(); sceneLight(); updateDetection(0); intruder.charge('light', hide.it.front.x + 0.9, hide.it.front.z); },
};
function sceneIn() { resetStory('hide'); intruder.start(frontDoor.frame); beginHiding(); }
function sceneHide() { sceneIn(); setHidden(true); updateHidden(0); }
function takeCell() { gotCell = true; for (const it of interactables) if (it.kind === 'battery') it.object.visible = false; return quickbar.add('battery'); }
function holdLight() { takeCell(); if (officeKey) { officeKey.taken = true; officeKey.object.visible = false; } if (quickbar.held !== 'flashlight') quickbar.select(quickbar.items.indexOf('flashlight')); flashOn = true; }
function openWay() { for (const it of interactables) if (it.kind === 'swing' && (it.room === '미술실1' || it.room === '미술준비실')) { it.locked = false; it.set(true); } }      // 준비실에서 복도까지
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
  const text = !aimed ? '' : aimed.kind === 'pickup' ? `<b>E</b> ${aimed.label} 줍기`
    : aimed.kind === 'swing' && aimed.locked && quickbar.has(aimed.locked) ? '<b>E</b> 열쇠로 열기'
    : ['door', 'swing', 'hide', 'open', 'stuck', 'read', 'push'].includes(aimed.kind) ? `<b>E</b> ${aimed.label}`
    : aimed.kind === 'battery' ? `<b>E</b> ${blackout.dark ? '다른 건전지로 갈기' : gotCell ? '건전지 상자 살펴보기' : '건전지 챙기기'}`
    : aimed.kind === 'fuseBox' ? (aimed.powered ? '' : quickbar.held === 'fuse' ? '<b>E</b> 퓨즈 끼우기' : '<b>E</b> 살펴보기')
    : `<b>E</b> ${aimed.on ? '불 끄기' : '불 켜기'}`;
  if (!text) aimed = null;
  if (promptEl.innerHTML !== text) promptEl.innerHTML = text;
  promptEl.classList.toggle('show', !!text);
}
function interact() {
  if (hide.on) {
    if (!(intruder.active && intruder.mode === 'hunt')) toggleHide();     // 들킨 뒤에는 이미 늦었다
    return;
  }
  if (!aimed) return;
  if (aimed.kind === 'hide') { toggleHide(); return; }
  if (aimed.kind === 'pickup') {
    const it = aimed;
    it.taken = true;
    it.object.visible = false;
    const slot = quickbar.add(it.item);
    pickupSound();
    if (it === officeKey) shutOffice = true;      // 집자마자 교무실 문이 저절로 닫힌다 (잠기지는 않는다)
    if (it === officeKey && searching && gotCell) { searching = false; objective.complete(); escapeIn = ESCAPE_AFTER; }      // 건전지까지 챙겨야 수색이 끝난다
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
  if (aimed.kind === 'push') {                        // 미술준비실 캐비닛
    if (aimed.refuse) toast(aimed.refuse, 1800); else if (aimed.toggle(player.pos)) dragSound(1.5, doorSpot(aimed));
    return;
  }
  if (aimed === officeDoor && !aimed.opened && officeKey?.taken && !gotCell) { toast('(조금 더 수색해보자)', 2000); return; }      // 건전지를 두고 나가려 한다. 소리는 내지 않는다
  if (aimed === officeDoor && !aimed.opened && lurker && blackout.state === 'done' && !lurker.seen) { toast('(손전등부터 켜 보자)', 2000); return; }
  if (aimed.kind === 'swing' && aimed.blocked) { aimed.rattle(); doorRattleSound(doorSpot(aimed)); toast(aimed.blocked, 1800); return; }
  if (aimed.kind === 'swing' && aimed.slide) { if (aimed.toggle(aimed.opened ? DOOR_SHUT : DOOR_OPEN)) doorSound(aimed.opened, doorSpot(aimed)); return; }     // 미술실의 나무 미닫이문
  if (aimed.kind === 'swing') { if (aimed.toggle(1.1)) doorSwingSound(1.1, aimed.opened, doorSpot(aimed)); return; }     // 교무실, 학생자치실, 1학년부의 유리문
  if (aimed.kind === 'open') {                        // 교무실의 장, 서랍, 전자레인지
    if (aimed.locked) { aimed.rattle(); doorRattleSound(doorSpot(aimed)); return; }
    const sec = aimed.toggle();
    if (sec && aimed.what === 'closet') closetSound(aimed.opened, doorSpot(aimed));
    if (sec && aimed.what === 'oven') ovenSound(aimed.opened, sec, doorSpot(aimed));
    return;
  }
  if (aimed.kind === 'stuck') { toast(aimed.message, 2400); if (aimed.cue === 'blackout') blackout.notice(); return; }     // 방화문, 셔터 (소리는 나중에), 금 간 벽
  if (aimed.kind === 'battery') {                     // 교무실의 건전지 상자
    if (blackout.dark) { shutOffice = true; changeCells(aimed.position); return; }      // 건전지를 가는 사이 뒤에서 문이 닫힌다
    if (gotCell) { toast(blackout.flat ? '(챙겨 둔 건전지부터 갈아 보자)' : '(하나면 충분하다)', 2000); return; }
    const slot = takeCell();
    pickupSound();
    toast(`건전지를 얻었다 — ${slot + 1}번 칸`, 3000);
    if (searching && officeKey?.taken) { searching = false; objective.complete(); escapeIn = ESCAPE_AFTER; }
    return;
  }
  if (aimed.kind === 'door' && aimed.unlocked) {      // 그 사람이 나간 뒤: 마음대로 여닫는다
    if (aimed.opened) { aimed.close(DOOR_SHUT); doorSound(false, doorSpot(aimed)); }
    else { aimed.open(DOOR_OPEN); doorSound(true, doorSpot(aimed)); }
    return;
  }
  if (aimed === frontDoor && intruder.outside) {      // 잠그지 않고 나갔다. 하지만 아직 바로 밖에 있다
    aimed.open(DOOR_OPEN);
    doorSound(true, doorSpot(aimed));
    intruder.doorOpened();
    return;
  }
  if (aimed.kind === 'door') {          // 잠긴 문: 덜컹거리기만 한다
    aimed.rattle();
    doorRattleSound(doorSpot(aimed));
    toast(aimed.message, 1800);
    if (aimed.lit) { searched[aimed.which] = true; checkObjective(); }
    return;
  }
  if (aimed.kind === 'fuseBox') {       // 스위치 위 퓨즈 상자
    if (quickbar.held !== 'fuse') { toast('(퓨즈가 하나 빠져 있다)', 1800); return; }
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
    if (aimed.lit && lamps.lamps.length && (!aimed.fuseBox || aimed.fuseBox.powered)) {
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
  if (grab) { if (e.code === 'KeyF') toggleFullscreen(); return; }
  if (dead) { if (['Enter', 'NumpadEnter', 'KeyE', 'Space'].includes(e.code)) retry(); if (e.code !== 'KeyF') return; }
  if (e.code === 'KeyF') { toggleFullscreen(); return; }   // 전체화면은 컷신 중에도
  if (intro.active || roomCut.active) {   // 컷신 중에는 건너뛰기와 패널 키만
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { if (intro.active) intro.skip(); else roomCut.finish(); }
    if (e.code === 'KeyH') panel.classList.toggle('hidden');
    return;
  }
  if (closeup.on && e.code !== 'KeyH') { closeup.key(e.code); return; }
  const slot = /^(Digit|Numpad)([1-9])$/.exec(e.code);
  if (slot && regret) return;
  if (slot) {                         // 퀵바: 그 칸 물건을 꺼내거나 넣는다
    quickbar.select(Number(slot[2]) - 1);
    return;
  }
  switch (e.code) {
    case 'KeyE':
      interact();
      break;
    case 'KeyC':                       // 앉기 / 일어서기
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
    if (player.locked) updateGrab(dt);
  } else if (hide.on) {
    updateHidden(dt);
  } else {
    player.update(dt);
    if (hide.it) setFov(camera.fov + (baseFov - camera.fov) * (1 - Math.exp(-dt * 4)));   // 컷신에서 당겨진 시야각을 서서히 되돌린다
  }
  if (intruder.active) {                   // 복도의 사람: 컷신 때부터 숨은 뒤까지 (마우스를 풀면 멈춤)
    camera.updateMatrixWorld();
    if (hide.it && !roomCut.active && player.locked) updateDetection(dt);
    intruder.update(player.locked ? dt : 0, camera, settings.exposure);
  }
  if (hide.it) updateHeart(dt);
  if (fallTile && player.locked) updateTile(dt);
  if (maulIn > 0 && player.locked && !dead && !grab && (maulIn -= dt) <= 0) startMaul();
  if (lurker && player.locked && !dead && !grab) updateLurker(dt);
  if (ceilingHand && player.locked && !dead && !grab) updatePeek(dt);
  camera.updateMatrixWorld();
  updateSpots();
  document.body.classList.toggle('cinema', intro.active || roomCut.active);     // 컷신 동안 목표·퀵바·안내를 숨긴다
  // 컷신 조건: 지금 교실 불이 켜져 있는가
  if (!roomSearched) {
    searched.light = lamps.lamps.some((l) => l.power);
    checkObjective();
  }
  if (tvWaiting && player.locked) watchTv(dt);
  if (tvDrop && player.locked) updateDrop(dt);
  updateZone();
  updateVisibility();
  document.body.classList.toggle('hiding', hide.on);
  document.body.classList.toggle('grabbed', !!grab || dead);
  if (closeup.on && (dead || grab || hide.on || pose || roomCut.active)) closeup.close();
  if (dead || grab || closeup.on || blackout.changing) { aimed = null; promptEl.classList.remove('show'); }
  else if (hide.on) {
    aimed = null;
    promptEl.innerHTML = '<b>E</b> 나오기';
    promptEl.classList.toggle('show', !hide.busy && !(intruder.active && intruder.mode === 'hunt'));   // 언제든 나올 수 있지만, 사람이 있을 때 나오면 들킨다
  } else if (pose || roomCut.active || hide.busy) { aimed = null; promptEl.classList.remove('show'); } else updateAim();
  updateFlashRig(dt);
  if (grab?.maul) { flashRig.quaternion.copy(camera.quaternion); maul.aimLight(flash); }
  updateHand(dt, blackout.changing ? null : quickbar.held);
  if (player.locked && !dead && !grab && !closeup.on && !hide.on && !roomCut.active) {
    camera.getWorldDirection(_fwd);
    blackout.update(dt, { eye: camera.position, look: _fwd, lit: lightOn, speed: player.speed });
  }
  if (leaving && !frontDoor.inside(player.pos.x, player.pos.z)) { leaving = false; objective.complete(); escapeIn = ESCAPE_AFTER; }   // 복도로 나왔다
  else if (officeKey && !searching && !officeKey.taken && frontDoor.unlocked && officeKey.inside(player.pos.x, player.pos.z)) { searching = true; escapeIn = 0; objective.set('교무실 수색하기'); }      // 교무실에 처음 들어섰다
  if (shutOffice) { if (!officeDoor?.opened) shutOffice = false; else if (officeDoor.toggle(1.1)) { shutOffice = false; doorSwingSound(1.1, false, doorSpot(officeDoor)); } }      // 움직이던 중이면 멈춘 뒤에
  if (escapeIn > 0 && player.locked && !dead && !grab && (escapeIn -= dt) <= 0) { escapeIn = 0; objective.set('4층을 빠져나갈 방법을 찾아보기'); }
  lendMoon(!dead && ((!!grab && !grab.maul) || (intruder.active && lightOn)));
  const heldDecay = hide.on || grab ? 2 : mix(HELD, 2 + (HELD - 2) * STARE.near / NEAR, stare.k);
  flash.decay = intruder.active ? 2 : heldDecay;
  if (moonLent) moon.decay = heldDecay;
  if (!intruder.active) flash.intensity = lightOn ? settings.flashIntensity * flashDim * blackout.power : 0;
  if (grab?.maul) { flash.decay = 2; flash.intensity = grab.light; }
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
  dust.update(elapsed, moonLent ? moon : flash, lightOn && !grab, lamps.bounce, pxScale, settings.exposure);
  room.mirror?.update(renderer, scene, camera, flash, [hand, dust.points]);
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
window.__test = { closeup, blackout, lurker, stare, FESTIVAL, SCENES, room, get regret() { return regret; }, get grab() { return grab; }, startGrab, updateGrab, startMaul, maul, rise, grabHand, get dead() { return dead; }, get cameOut() { return cameOut; }, frontDoor, moon, searched, intro, roomCut, intruder, hide, get tvWaiting() { return tvWaiting; }, get tvDrop() { return tvDrop; }, quickbar, objective, ceilingHand, fallTile, get officeKey() { return officeKey; }, get peeked() { return peeked; }, get handLift() { return handLift; }, get lightOn() { return lightOn; }, interactables, scene, camera, player, lamps, flash, renderer, post, apply, zones, get activeZone() { return activeZone; }, get settings() { return settings; } };
