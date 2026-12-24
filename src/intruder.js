import * as THREE from 'three';
import { reachArm, bendLeg, handTurn, curlHand } from './limbs.js';

// 방 조사 뒤 컷신부터: 누군가 손전등을 들고 어두운 복도를 걸어온다.
// 좌표는 모두 교실 지역 좌표(classroom.js 머리말 참고)이고, place()로 어느 교실 앞에 둘지 정한다.
//   walk   앞문 쪽 복도 끝(-z)에서 걸어온다. 컷신 동안은 빛과 발소리만, 컷신이 끝나면(linger) 몸도 보인다.
//          숨었는지와 상관없이 같은 걸음으로 와서, 앞문 앞에서 둥글게 돌아 멈추고 그대로 visit으로 이어진다
//   visit  자물쇠를 열고, 허리를 숙여 들어와 손전등으로 교실을 훑고, 숨은 자리 앞까지 다가왔다가, 불을 끄고, 나가서 문을 닫고 떠난다
//          (잠그지는 않는다) (아래 VISIT, CLOSE). 플레이어는 이때 늘 숨어 있어서 (main.js) 들키는 일은 없다
// 앞문 쪽에서 오는 이유: 4층 1-11은 뒷문 쪽 복도가 막다른 벽이다.
//
// 빛은 새로 만들지 않고 플레이어 손전등의 SpotLight를 컷신 동안 빌려 쓴다 (그동안 플레이어는 손전등을 끄고 넣는다).
// 빛을 하나 더 두면 셰이더 종류가 1.5배로 늘어 크롬북에서 시작이 느려진다.

const PATH_X = 6.0;                 // 복도에서 걷는 줄 (칸막이는 4.6)
const FROM_Z = -11.4;               // 걷기 시작하는 곳
const DOOR = { x: 5.15, z: -3.38 }; // 숨은 뒤 멈춰 서는 앞문 앞 (손전등이 문짝 창 바로 앞에 오는 자리)
const PANE = { x: 4.62, y: 1.5, z: -3.62 };   // 안을 비추는 문짝 창
const SHOULDER = new THREE.Vector3(-0.25, 1.388, -0.024);
const SPEED = 0.48;                 // 걷는 속도 (m/s)
const STEP = 0.8;                   // 한 걸음 (m). 느리고 무겁게
// 걸어오는 길: 복도를 곧장 오다가, 앞문 앞에서 반지름 ARC로 둥글게 돌아 문을 마주 보고 선다 (s = 길을 따라 온 거리)
const ARC = PATH_X - DOOR.x, ARC_AT = DOOR.z - ARC - FROM_Z, WAY = ARC_AT + ARC * Math.PI / 2;
const CUT_WALK = 6.4;                // 컷신 동안 걸은 시간(초). 컷신을 건너뛰면 여기까지 온 것으로 친다
const STAND = 21.14 * Math.PI;       // 다 왔을 때의 걸음 위상: 두 발이 모이는 순간이라 그대로 멈춰 설 수 있다
const HAND = new THREE.Vector3(-0.2, 1.17, 0.36);   // 손전등 쥔 오른손 (+z를 보고 선 사람 기준)

// 자세를 재는 틀의 크기 배율 (틀은 키 1.8 m 사람 기준). 몸(stranger.js)은 키 약 2.45 m, 어깨 1.9 m라 문 앞에 서면 머리가 문틀 위로 가려진다
const SIZE = new THREE.Vector3(1.1, 1.42, 1.2);
// 손전등 든 팔을 내린 각도 (걸을 때, 문 앞에 섰을 때): 손전등이 문짝 창 높이에 오게
const ARM_WALK = 0.25, ARM_STAND = 0.3;
// ── 몸(stranger.js)의 치수 (m) ──
const LEG = 1.105, ANKLE = 0.105, HIP = 0.112, SOLE = -0.028;      // 엉덩이에서 발목까지, 발목 높이, 발목이 옆으로 벌어진 거리, 서 있을 때 발목의 앞뒤 자리
const TOE = 0.19, HEEL = 0.06;                                      // 발목에서 발끝, 뒤꿈치까지. 발은 여기를 딛고 들린다
const HUNCH = { waist: 0.1, chest: 0.24, neck: -0.2 };              // 서 있을 때도 조금 구부정하다
const fingers = (c) => [[c, c * 1.3, c * 0.9], [c * 1.05, c * 1.35, c], [c * 1.1, c * 1.35, c], [c * 1.15, c * 1.4, c], [c * 0.5, c * 0.8, c * 0.6]];
// 손목에서 (c만큼 굽힌) 검지 끝까지: [손가락 쪽, 손바닥 쪽]
const tipAt = (c) => [[0.09, 1], [0.061, 2.3], [0.08, 3.2]].reduce(([a, b], [len, k]) => [a + len * Math.cos(c * k), b + len * Math.sin(c * k)], [0.117, 0]);
const FIST = [[1.15, 1.45, 1.0], [1.2, 1.45, 1.0], [1.2, 1.5, 1.05], [1.25, 1.5, 1.05], [0.35, 0.7, 0.6]];      // 손전등을 감아쥔 손

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ease = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };

// ── 교실에 들어왔다 나가는 장면 ── 시각(초) = 문 창으로 안을 비추기 시작한 때부터. 값 사이는 부드럽게 잇는다
// 앞문은 앞벽 쪽 문짝(z -4.06 ~ -3.24)이 열린다. 몸 방향(yaw): 0 = +z(교실 뒤), -π/2 = -x(교실 안), -π = -z(앞벽), -3π/2 = +x(복도)
const Q = Math.PI / 2, GATE = -3.62;
const FACE = 0.95;                        // 둘러볼 때 몸이 향한 쪽 (교실 가운데)
const HEAD_LAG = 0.4;                     // 얼굴은 손전등보다 이만큼(초) 늦게 따라간다
const LOCK = new THREE.Vector3(4.63, 1.03, -3.3);         // 왼손으로 따는 자물쇠 (앞문 손잡이). 문이 열리면 +z로 밀려 간다
const SWITCH = new THREE.Vector3(4.15, 1.24, -4.475);   // 왼손 끝으로 누르는 전등 스위치
const LINTEL = { x: 4.55, y: 2.1 };       // 왼손으로 잡는 문틀 위 (가로대 밑면)
const BOW = 1.0;                          // 문틀을 지날 때 고개를 숙이는 각도
// 숨은 자리 앞까지 다녀오는 걸음 (초): 비추던 곳으로 다가가 → 그 앞에 서서 가만히 있다가 → 돌아서서 → 스위치로 간다
// 교탁과 앞줄 책상 사이로 돌아간다. 숨은 자리에서는 틈새 위쪽이 어두워서(hideout.js의 DARK) 코앞에 서면 다리만 보인다
const CLOSE = { go: [29.8, 39.8], turn: 43.4, back: [45.4, 55], x: -1.45, z: -3.78, away: 0.95 };
const line = (...p) => new THREE.CatmullRomCurve3(p.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
const GO = line([3.0, -3.76], [2.2, -2.95], [1.2, -2.68], [0.1, -2.7], [-0.55, -3.3], [CLOSE.x, CLOSE.z]);
const BACK = line([CLOSE.x, CLOSE.z], [-0.55, -3.25], [0.1, -2.7], [1.2, -2.68], [2.4, -2.95], [3.4, -3.5], [4.07, -3.78]);
const ride = (t) => { const a = 0.07, k = t < a ? t * t / (2 * a) : t > 1 - a ? 1 - a - (1 - t) ** 2 / (2 * a) : t - a / 2; return clamp01(k / (1 - a)); };      // 고른 빠르기로, 처음과 끝만 천천히
const VISIT = {
  at: [   // 몸의 자리 [시각, x, z]
    [0, DOOR.x, DOOR.z], [4.8, DOOR.x, DOOR.z], [6.9, 5.5, GATE], [7.4, 5.5, GATE], [8.9, 5.3, GATE], [10.4, 5.3, GATE], [15.6, 3.0, -3.76],   // 문 앞 → 문틀을 잡고 → 들어옴
    [CLOSE.go[0], 3.0, -3.76], [CLOSE.go[1], CLOSE.x, CLOSE.z], [CLOSE.back[0], CLOSE.x, CLOSE.z], [55, 4.07, -3.78], [57.3, 4.07, -3.78], [58.9, 3.72, GATE], [60, 3.72, GATE], [64.8, 5.8, GATE],   // 숨은 자리 앞 → 스위치 → 문틀을 잡고 → 나감
    [68.2, 5.7, GATE], [69.2, 5.9, -4.0], [79.2, 6.0, -9.2],
  ],
  // 둘러보는 동안 몸은 돌지 않는다 (손전등 든 팔과 얼굴만 돈다)
  // (숨은 자리 앞에서 왼쪽으로 돌아 나오므로 그 뒤로는 한 바퀴(4Q)를 더한 값이다)
  yaw: [[0, -Q], [13.29, -Q], [15.9, -FACE], [CLOSE.go[0], -FACE], [CLOSE.go[1], -Q], [CLOSE.turn, -Q], [CLOSE.back[0], CLOSE.away], [55, 2 * Q - 0.4],
    [57.3, 2 * Q - 0.4], [58.8, Q], [64.8, Q], [66, 3 * Q], [68, 3 * Q], [69, 2 * Q]],
  // 문틀(2.1 m)을 지날 때: 허리는 살짝만, 고개를 푹 숙이고(bow) 무릎을 굽힌다(crouch). 왼손은 문틀 위를 잡는다(grip)
  bend: [[0, 0], [9.2, 0], [10.4, 0.3], [13.29, 0.3], [15.31, 0], [54.18, 0], [55.7, 0.3], [56.8, 0.3], [58.2, 0], [59, 0], [60, 0.3], [63, 0.3], [64.65, 0]],
  crouch: [[0, 0], [9.4, 0], [10.69, 0.65], [13.29, 0.65], [15.31, 0], [59.1, 0], [60.15, 0.65], [63, 0.65], [64.65, 0]],
  bow: [[0, 0], [9.0, 0], [10.3, 1], [13.58, 1], [15.6, 0], [58.8, 0], [59.9, 1], [63.15, 1], [64.9, 0]],
  // 몸이 문틀 밑에 왔을 때 놓는다: 더 잡고 있으면 팔이 머리 뒤로 넘어가 한 바퀴 돈다
  grip: [[8.3, 0], [9.5, 1], [11.2, 1], [12.8, 0], [58.4, 0], [59.6, 1], [61, 1], [62.6, 0]],
  key: [[0.2, 0], [1.5, 1], [5.9, 1], [7.0, 0]],              // 왼손으로 자물쇠를 따고, 그대로 손잡이를 밀어 연다
  reach: [[54.73, 0], [55.9, 1], [56.4, 1], [57.4, 0]],       // 스위치로 뻗는 왼팔
  // 멈춰서 들여다볼 때 몸을 앞으로 내민다
  peer: [[15.9, 0], [16.5, 0.6], [16.9, 0.6], [17.5, 0], [19.3, 0], [20, 1], [20.4, 1], [21.2, 0], [22.3, 0], [22.8, 1], [23.4, 1], [24, 0], [27.1, 0], [28.1, 1], [29, 1], [29.8, 0], [40.2, 0], [41.6, 1], [43, 1], [44.2, 0]],
  aim: [   // 손전등이 비추는 곳
    [0, PANE.x, PANE.y, PANE.z], [5.2, PANE.x, PANE.y, PANE.z], [6.8, 2.6, 0.1, GATE], [9.6, 1.5, 0.3, -3.2], [14.73, 0.5, 0.4, -2.4],
    // 뭐가 있나 찾는다: 휙 돌렸다가 멈칫하고, 멈춘 자리에서 조금씩 더듬는다
    [16, 1.7, 0.9, 3.2], [16.8, 2.2, 0.5, 2.8],                                     // 왼쪽 책상들
    [17.6, -3.6, 1.0, -0.9], [18.4, -3.2, 0.6, -1.5],                                 // 휙 오른쪽 창가
    [19.4, 3.3, 1.1, 3.9], [20.3, 2.6, 0.4, 4.2],                                     // 다시 왼쪽 끝 구석
    [21.5, -1.2, 1.0, 4.3], [21.9, -1.4, 1.0, 4.2], [22.4, 0.7, 0.5, 3.6], [23.3, 0.4, 0.35, 3.2],   // 뒤쪽을 지나치다가 멈칫, 되돌아가 들여다본다
    [24.1, -4.2, 1.3, 1.6], [24.6, -4.2, 1.2, 1.3], [25.5, -3.9, 0.5, -0.6], [26.1, -3.8, 0.5, -0.9],   // 창가 위에서 아래로
    [27, -3.6, 0.75, -3.95],                                                        // 숨은 자리
    [29.4, -3.6, 0.7, -3.9], [36, -3.4, 0.7, -3.9], [39.6, -2.5, 0.8, -3.9],      // 비춘 채로 다가온다
    [40.8, -2.5, 0.8, -3.9], [42.2, -2.1, 0, -3.45], [43.4, -2.3, 0, -3.3], [45.2, 0.4, 0.2, -2.6], [52, 3.6, 0.6, -3.4], [54.73, 3.8, 1.2, -4.5], [57.2, 3.8, 1.1, -4.5], [58.8, 6.8, 0.5, GATE], [63.9, 6.8, 0.4, GATE],
    [65.8, 4.62, 1.0, -3.4], [68, 4.62, 1.0, -3.4], [69.2, 5.9, 0, -10], [79.2, 6, 0, -18],
  ],
  // 일어나는 일 (main.js onEvent)
  events: [[2.0, 'unlock'], [5.2, 'open'], [56, 'switch'], [66.4, 'close'], [79.2, 'gone']],
  door: [[5.2, 0], [6.9, 1], [66.4, 1], [67.8, 0]],          // 문이 열린 정도
  fade: [[76.22, 1], [78.96, 0]],                              // 멀어지며 사라지는 빛
};
export const SHUT = 66.4;                 // 나가서 문을 닫기 시작하는 시각
// 나가서 멀어지는 발소리가 들리는 동안. 이때 손전등으로 문 쪽 벽을 비추면 발소리가 뚝 끊기고 복도 불빛도 꺼진다 (hush).
// HUSH초 숨죽이고 있다가, 다시 걸어서 멀어진다. 비추는 순간 걸린다. 문이 닫히기 전부터 계속 비추고 있었으면 발소리가 나기 시작한 뒤(LURE_LATE)에
export const LURE = [67.8, 79], LURE_LATE = 71.5;
const HUSH = 2.2;
// ── 걸음 ── c: 발이 닿을 때부터 그 발이 다시 닿을 때까지 (0~1). plant까지 바닥을 딛고 버티다가 앞으로 내딛는다.
const GAIT = { plant: 0.64, high: 0.08 };
const frac = (x) => x - Math.floor(x);
// 발이 엉덩이보다 앞에 있는 거리(m). 딛고 있는 동안은 바닥에서 미끄러지지 않는다
const footAt = (c) => 2 * STEP * GAIT.plant * (c < GAIT.plant ? 0.5 - c / GAIT.plant : ease((c - GAIT.plant) / (1 - GAIT.plant)) - 0.5);
// 표에서 시각 t의 값 (out이 있으면 벡터로)
function track(keys, t, out) {
  let i = 0;
  while (i < keys.length - 1 && t >= keys[i + 1][0]) i++;
  const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)], k = b === a ? 0 : ease((t - a[0]) / (b[0] - a[0]));
  if (!out) return a[1] + (b[1] - a[1]) * k;
  for (let j = 1; j < a.length; j++) out[j - 1] = a[j] + (b[j] - a[j]) * k;
  return out;
}

const beamVS = /* glsl */`
  varying float vAlong;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vW;
  void main() {
    vAlong = uv.y;
    vW = (modelMatrix * vec4(position, 1.0)).xyz;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalMatrix * normal;
    vV = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
const beamFS = /* glsl */`
  uniform float uGain;
  varying float vAlong;   // 1 = 렌즈, 0 = 빛줄기 끝
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vW;
  uniform vec4 uWall;     // 칸막이 면: 교실 안쪽으로 넘어간 빛줄기는 그리지 않는다
  void main() {
    if (dot(uWall.xyz, vW) < uWall.w) discard;
    float edge = abs(dot(normalize(vN), normalize(vV)));   // 가장자리로 갈수록 흐리게
    gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * uGain * vAlong * vAlong * edge * edge, 1.0);
  }
`;

// profile(d): 가운데(0)에서 테두리(1)까지의 밝기
// 8비트 그림으로 만들면 크게 늘렸을 때 얼룩·띠가 보여서 16비트 실수로 만든다
function glowTexture(profile) {
  const N = 128, data = new Uint16Array(N * N * 4), h = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < N * N; i++) {
    const d = Math.min(1, Math.hypot(i % N - (N - 1) / 2, Math.floor(i / N) - (N - 1) / 2) / (N / 2 - 1));
    data.set([h(1), h(0.92), h(0.78), h(profile(d) * (1 - d) ** 1.5)], i * 4);
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class Intruder {
  // light: 빌려 쓸 플레이어 손전등 (THREE.SpotLight)
  // figure: 검은 몸 { body, joint } (stranger.js). 없으면 빛과 발소리만 있다
  constructor(scene, light, { figure, onStep, onEvent, onDoor } = {}) {
    this.onStep = onStep || (() => {});
    this._feet = [{ y: 0, z: 0, pitch: 0 }, { y: 0, z: 0, pitch: 0 }];
    this.peer = 0;                            // 들여다보려고 몸을 내민 정도 0..1
    this.onEvent = onEvent || (() => {});     // 들어왔다 나가는 동안 일어나는 일 (VISIT.events)
    this.onDoor = onDoor || (() => {});       // 앞문이 열린 정도 0..1
    this.t = 0;
    this.active = false;
    const root = this.root = new THREE.Group();
    root.userData.dynamic = true;      // 정적 메시 병합에서 뺀다
    scene.add(root);

    const joint = (parent, x, y, z) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      parent.add(g);
      return g;
    };
    // ── 자세를 재는 틀 ── 보이지 않는다. 걸음과 숙임을 여기서 셈한 뒤 몸의 관절에 옮긴다 (_dress)
    const body = this.body = new THREE.Group();
    body.scale.copy(SIZE);
    root.add(body);
    const torso = this.torso = joint(body, 0, 0.9, 0);
    this.head = joint(torso, 0, 0.6, 0.02);
    // ── 몸 ── 교무실의 괴물과 같은 몸, 색만 새까맣다
    this.figure = figure || null;
    if (figure) {
      const skin = figure.body;
      skin.castShadow = false; skin.frustumCulled = true;
      skin.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), 1.8);
      root.add(skin);
    }

    // ── 손전등: 빛, 먼지 속 빛줄기, 렌즈 눈부심 ──
    const torch = this.torch = joint(root, 0, 0, 0);     // +z = 빛 방향
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.02, 0.2, 12).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.5 }));
    tube.position.z = -0.03; tube.castShadow = true;
    torch.add(tube);
    this.light = light;
    const L = 5;
    this.beamMat = new THREE.ShaderMaterial({
      uniforms: { uGain: { value: 0 }, uWall: { value: new THREE.Vector4(1, 0, 0, -1e9) } }, vertexShader: beamVS, fragmentShader: beamFS,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    this.beamMat.userData.unique = true;  // 재질 합치기에서 뺀다
    const beam = this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, Math.tan(0.3) * L, L, 32, 1, true).translate(0, -L / 2, 0).rotateX(-Math.PI / 2), this.beamMat);
    beam.position.z = 0.08;
    torch.add(beam);
    const sprite = (profile) => new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(profile), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    }));
    // 가운데는 하얗게 타고, 바깥으로 갈수록 빠르게 옅어져 테두리가 보이지 않게
    this.glow = sprite((d) => Math.exp(-d * d * 220) + 0.12 * Math.exp(-d * 9));
    torch.add(this.glow);
    // 손전등 빛에 뿌옇게 밝아진 공기: 몸 뒤에 깔려서 어두운 복도에서도 사람 윤곽이 드러난다
    this.haze = sprite((d) => Math.exp(-d * d * 4));
    this.haze.scale.setScalar(3.4);
    root.add(this.haze);

    this._dir = new THREE.Vector3(); this._to = new THREE.Vector3(); this._cam = new THREE.Vector3(); this._q = new THREE.Quaternion();
    for (const k of ['_v1', '_v2', '_v3', '_v4', '_f', '_p', '_aim', '_seen', '_target', '_spot']) this[k] = new THREE.Vector3();
    this._q2 = new THREE.Quaternion(); this._tmp = [];
    this._twist = { L: {}, R: {} };           // 팔을 비튼 각도 (limbs.js)
    this.mode = 'walk'; this._walkTo(0);
    this._pose(0);
  }

  setVisible(v) { this.root.visible = v; }

  // frame: 교실을 담은 부모 (독립 교실이면 장면 자체)
  place(frame) {
    frame.updateWorldMatrix(true, false);
    frame.matrixWorld.decompose(this.root.position, this.root.quaternion, this.root.scale);
    this.root.updateMatrixWorld(true);
    const n = _X.clone().transformDirection(this.root.matrixWorld), p = this.root.localToWorld(new THREE.Vector3(4.6, 0, 0));
    this.beamMat.uniforms.uWall.value.set(n.x, n.y, n.z, this.wall = n.dot(p));
  }

  // delay초 뒤에 복도 끝에서 나타난다
  start(frame, delay = 0) {
    this.place(frame);
    this.t = -delay;
    this.mode = 'walk';
    this._walkTo(0);
    this.stepCount = Math.floor(this.phase / Math.PI + 0.5); this.peer = 0; this.reveal = 0;
    this.power = 1; this.hushed = false; this.still = 0;      // 손전등이 켜져 있는지, 숨죽인 적이 있는지, 숨죽이고 있을 남은 시간
    this.active = true;
    // 빛이 장면에서 빠졌다 들어오면 셰이더를 전부 다시 만드느라 끊긴다 → root는 늘 보이게 두고 부품만 숨긴다
    this.body.visible = this.haze.visible = this.glow.visible = this.beam.visible = false;
    this._pose(0);
    this.setVisible(true);
    // 빛 빌리기 (돌려줄 때를 위해 원래 자리를 적어 둔다)
    const { light } = this;
    this.lent = { parent: light.parent, pos: light.position.clone(), target: light.target.position.clone() };
    this.torch.add(light, light.target);
    light.position.set(0, 0, 0.09);
    light.target.position.set(0, 0, 5);
    light.intensity = 0;
  }

  stop() {
    this.active = false;
    this.setVisible(false);
    if (!this.lent) return;
    this.lent.parent.add(this.light, this.light.target);
    this.light.position.copy(this.lent.pos);
    this.light.target.position.copy(this.lent.target);
    this.lent = null;
  }

  // 컷신이 끝난 뒤에도 같은 걸음으로 계속 온다. 이제부터 창으로 보일 수 있다
  linger() {
    this.t = Math.max(this.t, 1);
    if (this.mode === 'walk' && this.s < SPEED * CUT_WALK) this.approach(WAY - SPEED * CUT_WALK);
    this.body.visible = this.haze.visible = true;
  }

  // 앞문까지 left m 남은 곳에서부터 걸어온다
  approach(left) {
    this._walkTo(WAY - left);
    this.stepCount = Math.floor(this.phase / Math.PI + 0.5);
  }
  // 길을 따라 s m 온 자리에 놓는다. 걸음 위상도 거리로 정해서, 디딘 발이 미끄러지지 않고 늘 같은 자세로 멈춰 선다
  _walkTo(s) {
    this.s = s = Math.min(WAY, s);
    const a = Math.max(0, s - ARC_AT) / ARC;
    this.x = DOOR.x + ARC * Math.cos(a);
    this.z = s < ARC_AT ? FROM_Z + s : DOOR.z - ARC + ARC * Math.sin(a);
    this.way = -a;                                             // 몸이 향한 쪽 (0 = 복도 방향, -π/2 = 문)
    this.phase = STAND + Math.PI * (s - WAY) / STEP;
    this.moving = ease((WAY - s) / 0.22);
    this.turn = clamp01((s - ARC_AT + 0.15) / (WAY - ARC_AT));   // 손전등을 문 유리창으로 옮기는 정도
    this.look = clamp01((s - ARC_AT + 1.0) / 1.5);               // 고개는 먼저 문을 본다
  }

  // 들어왔다 나가는 장면의 v초로 건너뛴다 (장면 다시 보기)
  skipTo(v) {
    this.mode = 'visit';
    this.linger();
    this.v = v;
    this.turn = this.look = 1;
    this.reveal = 1;
    [this.x, this.z] = this._at(v);
    this.onDoor(track(VISIT.door, v));
    this._twist = { L: {}, R: {} };
    this._pose(this.t);
    this.stepCount = Math.floor(this.phase / Math.PI + 0.5);
  }
  // 멀어지다가 문 쪽 벽에 비친 불빛을 봤다: 그 자리에 멈춰 불을 끄고 숨죽인다 (한 번만)
  hush() {
    if (this.hushed) return;
    this.hushed = true; this.still = HUSH; this.power = 0;
    this.onEvent('hush');
  }
  // 나간 뒤 앞문이 닫혀 있고, 아직 가까이에 있는지
  get outside() { return this.active && this.mode === 'visit' && this.v >= SHUT; }

  // v초에 있는 자리와 몸이 향한 쪽. 숨은 자리에 다녀오는 동안은 길(GO, BACK)을 따라 걷는다
  _at(v) {
    const [path, [a, b]] = v < CLOSE.turn ? [GO, CLOSE.go] : [BACK, CLOSE.back];
    if (v <= a || v >= b) return track(VISIT.at, v, []);
    const p = path.getPointAt(ride((v - a) / (b - a)), this._spot);
    return [p.x, p.z];
  }
  _yaw(v) {
    const [path, [a, b]] = v < CLOSE.turn ? [GO, CLOSE.go] : [BACK, CLOSE.back], to = track(VISIT.yaw, v < b ? a : v);
    if (v <= a || v >= b) return track(VISIT.yaw, v);
    const d = path.getTangentAt(ride((v - a) / (b - a)), this._spot), end = track(VISIT.yaw, b), way = Math.atan2(d.x, d.z);
    const k = ease((v - a) / 1.2), e = ease((v - b + 1.4) / 1.4);
    return (to + (way - to) * k) * (1 - e) + end * e;
  }

  _step(dt) {
    this.peer += ((this.mode === 'visit' ? track(VISIT.peer, this.v) : 0) - this.peer) * (1 - Math.exp(-dt * 8));
    if (this.mode === 'visit') this._visit(dt);
    else if (this.mode === 'walk') {
      // 앞문 앞에 다 오면 서서히 멈추고, 멈춘 그 자세 그대로 자물쇠를 따기 시작한다 (VISIT)
      this._walkTo(this.s + SPEED * Math.min(1, Math.sqrt((WAY - this.s) / 0.4) + 0.06) * dt);
      if (this.s === WAY) { this.mode = 'visit'; this.v = 0; }
    }
  }

  _visit(dt) {
    if (this.still > 0) {                      // 숨죽이고 있다. 발도 떼지 않는다
      this.moving *= Math.exp(-dt * 12);
      if ((this.still -= dt) <= 0) this.power = 1;
      return;
    }
    const before = this.v, yaw0 = this._yaw(before);
    this.v += dt;
    const [x, z] = this._at(this.v);
    // 옮겨 간 거리만큼 발을 뗀다 (제자리에서 돌 때도 조금)
    const back = (x - this.x) * Math.sin(yaw0) + (z - this.z) * Math.cos(yaw0) < -1e-5 ? -1 : 1;      // 물러날 때는 뒷걸음
    const d = Math.hypot(x - this.x, z - this.z) + Math.abs(this._yaw(this.v) - yaw0) * 0.4;
    if (dt > 0) this.moving += (clamp01(d / dt / 0.5) - this.moving) * (1 - Math.exp(-dt * 6));
    this.phase += back * Math.PI * d / STEP;
    this.x = x; this.z = z;
    this.onDoor(track(VISIT.door, this.v));
    for (const [at, name] of VISIT.events) if (before < at && this.v >= at) this.onEvent(name);
  }

  _pose(t) {
    const { phase, moving, body, torso, head } = this;
    const turn = ease(this.turn);
    const sw = Math.sin(phase) * moving;
    const visit = this.mode === 'visit', v = this.v;
    const at = (k) => (visit ? track(VISIT[k], v) : 0);
    const bow = at('bow'), crouch = at('crouch'), bend = at('bend');

    // ── 다리 ── 걸을 때 두 발의 자리: z(앞뒤)와 y(발목 높이), pitch(발을 기울인 각도: + = 뒤꿈치가 들린다)
    // 뒤에 남은 발은 뒤꿈치부터 들리고, 앞으로 내민 발은 뒤꿈치부터 닿는다. 발이 멀리 있을수록 엉덩이(sag)가 낮아진다
    const c = frac((phase - Math.PI / 2) / (2 * Math.PI)), foot = this._feet;
    let sag = 0;
    for (const f of foot) {                  // [0] 왼발, [1] 오른발 (반 바퀴 뒤)
      const k = f === foot[0] ? c : frac(c + 0.5), gone = clamp01((k - GAIT.plant) / (1 - GAIT.plant));
      const x = footAt(k), up = GAIT.high * Math.sin(Math.PI * gone);
      const pitch = (gone > 0 ? 0.52 - 0.7 * ease(gone / 0.85) : 0.52 * ease((k / GAIT.plant - 0.62) / 0.38) - 0.18 * (1 - ease(k / 0.09))) * moving;
      const cos = Math.cos(pitch), sin = Math.sin(pitch), r = pitch > 0 ? -TOE : HEEL;      // 딛고 도는 점에서 발목까지
      f.pitch = pitch;
      f.z = x * moving + SOLE - r + r * cos + ANKLE * sin;
      f.y = up * moving + ANKLE * cos - r * sin;
      const low = LEG - Math.sqrt(LEG ** 2 - (f.z - SOLE) ** 2) - (f.y - ANKLE);
      sag += (Math.max(0, low) * (1 - ease(gone / 0.35) + ease((gone - 0.65) / 0.35))) ** 4;
    }
    const y = (LEG - sag ** 0.25) * Math.cos(crouch) - LEG - 0.012;      // 서 있을 때보다 낮아진 높이
    const calm = moving * (1 - bow), sway = 0.03 * calm * Math.cos(2 * Math.PI * (c - 0.32));   // 딛고 선 다리 쪽으로 천천히 쏠린다
    const dip = 0.02 * calm * (1 + Math.cos(4 * Math.PI * (c - 0.08))) + 0.13 * this.peer;                  // 디딜 때마다 조금 꺼진다
    body.position.set(this.x + sw * 0.018, y, this.z);
    body.rotation.y = visit ? this._yaw(v) : this.way;
    torso.rotation.set(0.07 + bend + dip, -sw * 0.07, sw * 0.02 + sway);

    // 빛 방향: 걸을 때는 걸음에 맞춰 위아래로 흔들리며 앞과 교실 쪽을 훑고, 문 쪽으로 돌면서(turn) 앞문 창으로 옮겨 간다
    const near = 0.22 * ease((this.s - ARC_AT + 3) / 2);
    const yaw = -this.way + near + 0.2 * Math.sin(t * 0.7 + 0.6) + 0.06 * Math.sin(t * 2.1) + 0.03 * sw;   // + = 교실 쪽
    const pitch = -0.05 + 0.15 * Math.sin(phase) + 0.05 * Math.sin(t * 1.3);
    const dir = this._dir.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    this._aim.fromArray(track(VISIT.aim, visit ? v : 0, this._tmp));

    // 얼굴: 손전등이 비추는 곳을 조금 늦게 따라 본다. 문틀을 지날 때는 푹 숙인다
    const look = visit ? 1 : ease(this.look);
    {
      this._seen.fromArray(track(VISIT.aim, visit ? Math.max(0, v - HEAD_LAG) : 0, this._tmp));
      this._seen.sub(body.position);
      const flat = Math.hypot(this._seen.x, this._seen.z), side = wrap(Math.atan2(this._seen.x, this._seen.z) - body.rotation.y);
      const down = Math.min(0.75, Math.atan2(2.25 - this._seen.y, Math.max(0.6, flat)));
      // 보던 곳이 등 뒤로 넘어가면 앞을 본다 (고개가 반대쪽으로 튀지 않게)
      head.rotation.set((down - 0.07 - bend) * (1 - bow) + (BOW - Math.max(0, bend - 0.3)) * bow, Math.max(-1.2, Math.min(1.2, side)) * Math.min(1, (Math.PI - Math.abs(side)) / 0.9) * (1 - bow) - torso.rotation.y, 0.05 * (1 - bow));
      if (look < 1) { const r = head.rotation; r.set(0.1 + (r.x - 0.1) * look, r.y * look, r.z * look); }      // 걸어올 때는 앞을 보다가 문 쪽으로
      torso.rotation.y += 0.1 * side * (1 - bow) * look;          // 어깨는 아주 조금만 딸려 간다
    }
    head.rotation.x -= dip * 0.6; head.rotation.z += 0.1 * this.peer - sway * 0.6;
    body.updateMatrixWorld(true);
    this.bowed = bow;
    this._hold({ bend, turn, dir });

    if (visit || turn > 0) {
      const from = turn < 1 ? this._seen.copy(dir) : null;
      dir.copy(this._aim).sub(this.torch.position);
      const far = Math.min(6, dir.length()) * 0.03;           // 손이 조금씩 흔들린다
      dir.x += Math.sin(t * 1.1) * far; dir.z += Math.sin(t * 0.8 + 1) * far;
      dir.y += (Math.sin(t * 1.7) * 0.6 + Math.sin(phase) * 2.2 * moving) * far;
      if (from) dir.normalize().lerp(from, 1 - turn);
    }
    dir.normalize();
    this.torch.quaternion.setFromUnitVectors(_Z, dir);
    if (this.figure) this._dress(t, { sw, dir, sway, grip: at('grip'), press: at('reach'), key: at('key') });
    return { turn, dir };
  }


  // 손전등을 든 자리: 어깨를 중심으로 손전등이 비추는 쪽으로 팔째 돌린다
  _hold({ bend, turn, dir }) {
    const { torso, body } = this;
    const sideOf = (to) => Math.max(-1.1, Math.min(1.1, wrap(Math.atan2(to.x, to.z) - body.rotation.y - torso.rotation.y)));
    let side = sideOf(this._v1.copy(this._aim).sub(body.position));
    if (turn < 1) side += (sideOf(dir) - side) * (1 - turn);
    const low = ARM_WALK + (ARM_STAND - ARM_WALK) * turn - bend;
    const hand = this._v2.copy(HAND).sub(SHOULDER).applyAxisAngle(_X, low).applyAxisAngle(_Y, side * 0.75).add(SHOULDER);
    hand.y -= 0.9;
    this.root.worldToLocal(torso.localToWorld(this.torch.position.copy(hand)));
  }

  // ── 틀의 자세를 몸의 관절에 옮긴다 ── 자리와 방향은 몸의 좌표 (원점 = 엉덩이 밑 바닥, +z = 앞, +x = 왼쪽)
  _dress(t, { sw, dir, sway, grip, press, key }) {
    const { body, torso, head, figure: { body: skin, joint: J } } = this, set = (n, x, y, z) => J[n].rotation.set(x, y, z);
    skin.visible = body.visible;
    skin.position.copy(body.position); skin.rotation.y = body.rotation.y;
    // 허리, 등, 목이 나눠서 숙이고 돌아간다. 얼굴은 틀의 얼굴이 향한 쪽 그대로
    const more = torso.rotation.x - 0.07, twist = torso.rotation.y, lean = torso.rotation.z, face = torso.rotation.x + head.rotation.x;
    const waist = HUNCH.waist + 0.55 * more, chest = HUNCH.chest + 0.45 * more + Math.sin(t * 1.7) * 0.008, neck = HUNCH.neck + 0.5 * (face - 0.17);
    set('hips', 0, 0, sway * 0.5);
    set('waist', waist, twist * 0.5, lean * 0.5); set('chest', chest, twist * 0.5, lean * 0.5);
    set('neck', neck - waist - chest + 0.2, head.rotation.y * 0.4, head.rotation.z * 0.5); set('head', face - neck - 0.2, head.rotation.y * 0.6, head.rotation.z * 0.5);
    skin.updateMatrixWorld(true);
    const local = (p) => skin.worldToLocal(this.root.localToWorld(p)), yaw = skin.rotation.y, way = (d) => d.applyAxisAngle(_Y, -yaw);      // 교실의 점, 방향 → 몸의 점, 방향

    // ── 다리 ──
    for (const [S, f, s] of [['L', this._feet[0], 1], ['R', this._feet[1], -1]]) {
      bendLeg(skin, J, S, this._v1.set(s * HIP, f.y - skin.position.y, f.z), this._q.setFromAxisAngle(_X, f.pitch));
    }

    // ── 오른손 ── 팔꿈치를 굽혀 세운 팔로 손전등을 옆에서 감아쥔다
    const d = way(this._v1.copy(dir)), f = this._f, p = this._p, wrist = this._v2, pole = this._v3;
    f.set(0.15, 0.85, 0.5).addScaledVector(d, -d.dot(f)).normalize();
    p.crossVectors(f, d).normalize();                                      // 손바닥은 왼쪽(몸 쪽)
    local(wrist.copy(this.torch.position)).addScaledVector(d, -0.03).addScaledVector(f, -0.085).addScaledVector(p, -0.045);
    const tuck = Math.max(grip, this.bowed);                                // 문을 지날 때는 팔꿈치를 몸 쪽으로 붙인다
    reachArm(skin, J, 'R', { at: wrist, hand: handTurn('R', f, p), elbow: pole.set(-0.45 + 0.35 * tuck, -0.7, -0.75), last: this._twist.R });
    curlHand(J, 'R', FIST);

    // ── 왼손 ── 평소에는 늘어뜨린다 (숙여도 아래로). 자물쇠를 따고, 문틀을 잡고, 스위치를 누른다
    const swing = sw * 0.3, hang = this._v4.set(0.05, -1.06, 0.08).applyAxisAngle(_X, swing), S = skin.worldToLocal(J.armL.getWorldPosition(this._to));
    wrist.copy(hang); pole.set(0.35, 0, -1);
    let w = 0, curl = 0.22;
    const touch = (at) => { const [a, b] = tipAt(curl); this._target.copy(at).addScaledVector(f, -a).addScaledVector(p.normalize(), -b); };      // 검지 끝이 at에 닿게
    if (grip > 0) {
      const go = Math.sin(yaw) < 0 ? -1 : 1;                                // 나아가는 쪽 (-1 = 교실 안으로)
      f.set(go, 0.1, 0).normalize(); p.set(-go * 0.1, 1, 0).normalize();
      w = grip; curl = 0.1 + 0.62 * ease((grip - 0.8) / 0.2);
      this._target.set(LINTEL.x + go * 0.015, LINTEL.y - 0.045, GATE + (go < 0 ? 0.2 : -0.2)).addScaledVector(f, -0.045);
    } else if (press > 0) {
      f.set(0.1, -0.55, -0.83).normalize(); p.set(0, -0.83, 0.55);
      w = press; curl = 0.12;
      touch(SWITCH);
      pole.lerp(_v.set(0.8, -0.3, -0.6), press);
    } else if (key > 0) {
      // 열쇠를 찾아 더듬고(2초~) → 꽂아 넣고(3.2초) → 돌린다(4.1초). 문이 열리면 손잡이와 함께 밀려 간다
      const { v } = this, fumble = clamp01((v - 1.9) / 0.2) * clamp01((3.3 - v) / 0.3), turned = ease((v - 4.05) / 0.2);
      f.set(-0.94, -0.3, 0.12).normalize(); p.set(-0.1, -0.35 + 0.35 * turned, 0.9);
      w = key; curl = 0.42 + 0.12 * turned;
      touch(LOCK);
      this._target.x += 0.03 * (1 - ease((v - 3.1) / 0.25)) + 0.006 * fumble * Math.sin(v * 31);
      this._target.y += fumble * (0.012 * Math.sin(v * 23) + 0.008 * Math.sin(v * 41)) - 0.012 * turned;
      this._target.z += fumble * 0.01 * Math.sin(v * 17) + 0.82 * track(VISIT.door, v);
      pole.lerp(_v.set(0.5, -0.7, -0.6), key);
    }
    // 손의 방향: 늘어뜨렸을 때는 팔을 따라 아래로, 손바닥은 몸 쪽으로
    const turn = handTurn('L', _v.copy(hang).normalize(), _h1.set(-1, 0, 0));
    if (w > 0) {
      const hold = local(this._target).sub(S), ahead = grip > 0 ? Math.max(0.12, 0.6 - hold.z) : press > 0 ? -0.07 : 0.12;      // 머리 위의 손은 앞으로 크게 돌려 내린다
      wrist.lerp(hold, w);
      const out = Math.sin(Math.PI * w);                 // 오르내리는 손이 가슴을 뚫지 않게 바깥·앞으로 돌아간다
      wrist.x += (grip > 0 ? 0.02 : 0.18) * out; wrist.z += ahead * out;     // (문짝과 앞벽에는 닿지 않게)
      turn.slerp(handTurn('L', way(f), way(p)), w);
    }
    // 문틀로 치켜드는 팔: 늘어뜨린 팔을 그대로 들어 올린 것처럼 팔꿈치도 함께 돌린다 (따로 정하면 중간에 팔이 제 축으로 한 바퀴 돈다)
    if (grip > 0) pole.applyQuaternion(this._q2.setFromUnitVectors(hang.normalize(), _h1.copy(wrist).normalize()));
    reachArm(skin, J, 'L', { at: wrist.add(S), hand: turn, elbow: pole, last: this._twist.L });
    curlHand(J, 'L', fingers(curl));
    skin.updateMatrixWorld(true);
  }

  // exposure: 화면 전체 밝기 (어둡게 맞춰도 눈부심은 그대로 보이게)
  update(dt, camera, exposure) {
    if (!this.active) return;
    this.t += dt;
    if (this.t < 0) return;
    this.glow.visible = this.beam.visible = true;
    this._step(dt);
    if (!this.active) return;                // 방금 떠났다
    this.root.worldToLocal(this._cam.copy(camera.position));
    const { turn, dir } = this._pose(this.t);
    const gain = 1 / Math.max(exposure, 0.2);
    const visit = this.mode === 'visit', inside = this.torch.position.x < 4.62;
    const on = clamp01(this.t / 0.6) * (visit ? track(VISIT.fade, this.v) : 1) * this.power;
    const pane = visit ? (inside ? 0 : 1 - ease((this.v - SHUT - 2.2) / 1.5)) : turn;    // 1 = 손전등이 문짝 바로 앞에 있다
    this.beamMat.uniforms.uWall.value.w = visit && inside ? -1e9 : this.wall;
    // 복도 멀리 있을 때는 더 세게: 창문에 비치는 불빛이 교실에서도 보이게
    this.light.intensity = 130 * on * (this.mode === 'walk' ? 1 + 2.2 * clamp01((ARC_AT - this.s) / 3.5) : 1);
    // 렌즈가 카메라를 볼수록 눈부시다
    const away = this._to.copy(this._cam).sub(this.torch.position).length();
    this._to.normalize();
    const facing = Math.max(0, this._to.dot(dir));
    const flare = facing ** 6;
    this.glow.scale.setScalar(0.5 + 0.8 * facing + 2 * flare);
    this.glow.material.color.setScalar((0.5 + 3.5 * flare) * gain * on);
    // 눈부심 판이 사람 몸에 가려 잘리지 않게 카메라 쪽으로 조금 당겨 그린다 (칸막이 창살보다는 뒤)
    this.glow.position.set(0, 0, 0.1).addScaledVector(this._to.clone().applyQuaternion(this._q.copy(this.torch.quaternion).invert()), 0.5 - 0.4 * pane);
    // 뿌연 공기는 몸을 사이에 두고 카메라 반대편에
    this._to.copy(this.body.position).setY(1.7);      // 가슴 높이: 천장에 닿기 전에 옅어지게
    this._to.addScaledVector(this._dir.copy(this._to).sub(this._cam).setY(0).normalize(), 0.7);
    this.haze.position.copy(this._to);
    if (this.body.visible) this.reveal = Math.min(1, this.reveal + dt / 3);   // 윤곽은 서서히 드러난다
    this.haze.material.color.setRGB(1, 0.93, 0.8).multiplyScalar(0.13 * gain * on * this.reveal * (1 - turn * (0.45 - 0.45 * ease((this.x - 4.8) / 0.7))));   // 교실 안에서는 조금 옅게
    // 빛줄기가 카메라 쪽을 향하면 원뿔 안에 들어가 어색하므로 지운다. 숨은 자리 코앞에 서 있을 때도 (다리를 허옇게 덮는다)
    this.beamMat.uniforms.uGain.value = 0.16 * gain * on * (1 - ease((facing - 0.7) / 0.25)) * ease((away - 2.6) / 1.2) * (1 - pane);
    // 발소리: 발이 바닥에 닿을 때마다 (걸음 위상 π = 한 걸음)
    const n = Math.floor(this.phase / Math.PI + 0.5);
    if (n !== this.stepCount) {
      this.stepCount = n;
      this.onStep(this.body.getWorldPosition(this._to));
    }
  }
}
const _v = new THREE.Vector3(), _h1 = new THREE.Vector3();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _X = new THREE.Vector3(1, 0, 0), _Y = new THREE.Vector3(0, 1, 0), _Z = new THREE.Vector3(0, 0, 1);
