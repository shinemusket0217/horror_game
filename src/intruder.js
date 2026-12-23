import * as THREE from 'three';
import { Leg, Arm, GrabHand, WRIST, torsoGeometry, headGeometry, fistGeometry } from './figure.js';

// 방 조사 뒤 컷신부터: 누군가 손전등을 들고 어두운 복도를 걸어온다.
// 좌표는 모두 교실 지역 좌표(classroom.js 머리말 참고)이고, place()로 어느 교실 앞에 둘지 정한다.
//   walk   앞문 쪽 복도 끝(-z)에서 걸어온다. 컷신 동안은 빛과 발소리만, 컷신이 끝나면(linger) 몸도 보인다.
//          숨었는지와 상관없이 같은 걸음으로 와서, 앞문 앞에서 둥글게 돌아 멈추고 그대로 visit으로 이어진다
//   visit  자물쇠를 열고, 허리를 숙여 들어와 손전등으로 교실을 훑고, 불을 끄고, 나가서 문을 닫고 떠난다 (잠그지는 않는다) (아래 VISIT)
//   hunt   플레이어를 알아챘다: 멈춰서 비추다가 다가온다 (아래 HUNT). 닿으면 'catch'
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

// 사람 크기 배율 (원래 몸은 키 1.8 m). 어깨가 문 높이(2.08 m)에 닿고 머리는 천장(2.7 m) 아래에 있다: 키 약 2.55 m.
// 문 앞에 서면 머리가 문틀 위로 가려진다. 옆으로는 덜 키워 길쭉하게.
const SIZE = new THREE.Vector3(1.1, 1.42, 1.2);
// 손전등 든 팔을 내린 각도 (걸을 때, 문 앞에 섰을 때): 손전등이 문짝 창 높이에 오게
const ARM_WALK = 0.25, ARM_STAND = 0.3;
const PALM = 0.72;                       // 왼손 크기 (화면을 덮치는 손에 대한 비율)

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
const VISIT = {
  at: [   // 몸의 자리 [시각, x, z]
    [0, DOOR.x, DOOR.z], [4.8, DOOR.x, DOOR.z], [6.9, 5.5, GATE], [7.4, 5.5, GATE], [8.9, 5.3, GATE], [10.4, 5.3, GATE], [15.6, 3.0, -3.76],   // 문 앞 → 문틀을 잡고 → 들어옴
    [30, 3.0, -3.76], [33, 4.07, -3.78], [35.3, 4.07, -3.78], [36.9, 3.72, GATE], [38, 3.72, GATE], [42.8, 5.8, GATE],   // 스위치 → 문틀을 잡고 → 나감
    [46.2, 5.7, GATE], [47.2, 5.9, -4.0], [57.2, 6.0, -9.2],
  ],
  // 둘러보는 동안 몸은 돌지 않는다 (손전등 든 팔과 얼굴만 돈다)
  yaw: [[0, -Q], [13.29, -Q], [15.9, -FACE], [30, -FACE], [32.73, -2 * Q - 0.4],
    [35.3, -2 * Q - 0.4], [36.8, -3 * Q], [42.8, -3 * Q], [44, -Q], [46, -Q], [47, -2 * Q]],
  // 문틀(2.1 m)을 지날 때: 허리는 살짝만, 고개를 푹 숙이고(bow) 무릎을 굽힌다(crouch). 왼손은 문틀 위를 잡는다(grip)
  bend: [[0, 0], [9.2, 0], [10.4, 0.3], [13.29, 0.3], [15.31, 0], [32.18, 0], [33.7, 0.3], [34.8, 0.3], [36.2, 0], [37, 0], [38, 0.3], [41, 0.3], [42.65, 0]],
  crouch: [[0, 0], [9.4, 0], [10.69, 0.65], [13.29, 0.65], [15.31, 0], [37.1, 0], [38.15, 0.65], [41, 0.65], [42.65, 0]],
  bow: [[0, 0], [9.0, 0], [10.3, 1], [13.58, 1], [15.6, 0], [36.8, 0], [37.9, 1], [41.15, 1], [42.9, 0]],
  // 몸이 문틀 밑에 왔을 때 놓는다: 더 잡고 있으면 팔이 머리 뒤로 넘어가 한 바퀴 돈다
  grip: [[8.3, 0], [9.5, 1], [11.2, 1], [12.8, 0], [36.4, 0], [37.6, 1], [39.0, 1], [40.6, 0]],
  key: [[0.2, 0], [1.5, 1], [5.9, 1], [7.0, 0]],              // 왼손으로 자물쇠를 따고, 그대로 손잡이를 밀어 연다
  reach: [[32.73, 0], [33.9, 1], [34.4, 1], [35.4, 0]],       // 스위치로 뻗는 왼팔
  // 멈춰서 들여다볼 때 몸을 앞으로 내민다
  peer: [[15.9, 0], [16.5, 0.6], [16.9, 0.6], [17.5, 0], [19.3, 0], [20, 1], [20.4, 1], [21.2, 0], [22.3, 0], [22.8, 1], [23.4, 1], [24, 0], [27.1, 0], [28.1, 1], [29, 1], [29.8, 0]],
  aim: [   // 손전등이 비추는 곳
    [0, PANE.x, PANE.y, PANE.z], [5.2, PANE.x, PANE.y, PANE.z], [6.8, 2.6, 0.1, GATE], [9.6, 1.5, 0.3, -3.2], [14.73, 0.5, 0.4, -2.4],
    // 뭐가 있나 찾는다: 휙 돌렸다가 멈칫하고, 멈춘 자리에서 조금씩 더듬는다
    [16, 1.7, 0.9, 3.2], [16.8, 2.2, 0.5, 2.8],                                     // 왼쪽 책상들
    [17.6, -3.6, 1.0, -0.9], [18.4, -3.2, 0.6, -1.5],                                 // 휙 오른쪽 창가
    [19.4, 3.3, 1.1, 3.9], [20.3, 2.6, 0.4, 4.2],                                     // 다시 왼쪽 끝 구석
    [21.5, -1.2, 1.0, 4.3], [21.9, -1.4, 1.0, 4.2], [22.4, 0.7, 0.5, 3.6], [23.3, 0.4, 0.35, 3.2],   // 뒤쪽을 지나치다가 멈칫, 되돌아가 들여다본다
    [24.1, -4.2, 1.3, 1.6], [24.6, -4.2, 1.2, 1.3], [25.5, -3.9, 0.5, -0.6], [26.1, -3.8, 0.5, -0.9],   // 창가 위에서 아래로
    [27, -3.6, 0.75, -3.95],                                                        // 숨은 자리
    [29.4, -3.6, 0.7, -3.9], [30.82, 0.6, 0.6, -3.9], [32.73, 3.8, 1.2, -4.5], [35.2, 3.8, 1.1, -4.5], [36.8, 6.8, 0.5, GATE], [41.9, 6.8, 0.4, GATE],
    [43.8, 4.62, 1.0, -3.4], [46, 4.62, 1.0, -3.4], [47.2, 5.9, 0, -10], [57.2, 6, 0, -18],
  ],
  // 일어나는 일 (main.js onEvent)
  events: [[2.0, 'unlock'], [5.2, 'open'], [34, 'switch'], [44.4, 'close'], [57.2, 'gone']],
  door: [[5.2, 0], [6.9, 1], [44.4, 1], [45.8, 0]],          // 문이 열린 정도
  fade: [[54.22, 1], [56.96, 0]],                              // 멀어지며 사라지는 빛
};
// 숨은 자리를 비추며 멈춰 있는 구간. 들켰을 때도 같은 시간만큼 비춘 뒤 움직인다
export const DWELL = [27, 29.4];
export const SHUT = 44.4;                 // 나가서 문을 닫기 시작하는 시각
// 나가서 멀어지는 발소리가 들리는 동안. 이때 손전등으로 문 쪽 벽을 비추면 되돌아 뛰어온다 (HUNT.lured)
// 비추는 순간 걸린다. 문이 닫히기 전부터 계속 비추고 있었으면 발소리가 나기 시작한 뒤(LURE_LATE)에
export const LURE = [45.8, 57], LURE_LATE = 49.5;
const STARE = DWELL[1] - DWELL[0];
// ── 알아챘을 때 ── stare: 멈춰서 비추는 시간(초), speed: 다가오는 속도(m/s), stride: 한 걸음(m), lean: 앞으로 기운 각도, turn: 몸을 돌리는 빠르기
const HUNT = {
  spotted: { stare: 0.35, speed: 5.2, accel: 5, stride: 1.7, lean: 0.66, turn: 9 },    // 훑다가 눈에 띄었다 → 바로 달려든다
  cameOut: { stare: STARE, speed: 5.2, accel: 5, stride: 1.7, lean: 0.66, turn: 6 },   // 숨어 있다 나왔다 → 비추다가 달려든다
  light: { stare: STARE, speed: 0.45, accel: 1.5, stride: STEP, lean: 0, turn: 3 },    // 숨은 채 손전등을 켰다 → 비추다가 선 채로 천천히 온다
};
// 나갔다가 되돌아올 때 (lured): 발소리가 뚝 끊기고 불빛도 꺼진 채 stare초 동안 조용하다가, 문을 열어젖히며 뛰어든다
const BACK = 5.2 * 1.3;                   // 되돌아올 때는 더 빠르게
HUNT.lured = { stare: 2, speed: BACK, accel: 6, stride: 1.7, lean: 0.66, turn: 9, still: true, door: 0 };
// 멀어지는 중에 플레이어가 앞문을 열었다 (opened): 돌아서자마자 뛰어온다
HUNT.opened = { stare: 0.25, speed: BACK, accel: 7, stride: 1.7, lean: 0.66, turn: 12, door: 1 };
const ENTER = [{ x: 5.75, z: GATE }, { x: 3.7, z: GATE }];      // 문 앞 → 문 안. 닫힌 문은 길 찾기에서 막힌 벽이라 따로 정한다
const ROOM = 4.35;                        // x가 이보다 작으면 교실 안
const SLAM = 0.2;                         // 문이 다 열리는 시간
// ── 걸음 ── c: 발이 닿을 때부터 그 발이 다시 닿을 때까지 (0~1). plant까지 바닥을 딛고 버티다가 앞으로 내딛는다. 달릴 때는 쓰지 않는다
const GAIT = { plant: 0.64, high: 0.08 };
const BONE = 0.44 * 1.42;                 // 허벅지, 정강이 길이 (m)
const frac = (x) => x - Math.floor(x);
// 발이 엉덩이보다 앞에 있는 거리(m). 딛고 있는 동안은 바닥에서 미끄러지지 않는다
const footAt = (c) => 2 * STEP * GAIT.plant * (c < GAIT.plant ? 0.5 - c / GAIT.plant : ease((c - GAIT.plant) / (1 - GAIT.plant)) - 0.5);
// 미친 듯이 달리는 걸음: 한 걸음마다 보폭과 휘청임이 다르다. 7걸음이 한 바퀴라 왼발·오른발이 매번 바뀐다
//   보폭(m), 옆으로 쏠림, 앞으로 고꾸라짐, 어깨 비틀림, 고개 꺾임, 고개 돌아감, 주저앉음
const WILD = [
  [1.60, 0.10, 0.02, 0.30, -0.35, 0.10, 0.00],
  [0.85, -0.16, 0.16, -0.12, 0.30, -0.25, 0.10],
  [1.25, 0.05, -0.04, 0.38, 0.45, 0.15, 0.02],
  [0.70, 0.18, 0.20, 0.10, -0.15, 0.30, 0.14],
  [1.75, -0.12, 0.00, -0.34, -0.50, -0.10, 0.00],
  [1.00, -0.04, 0.12, 0.22, 0.10, 0.28, 0.06],
  [0.78, 0.14, 0.06, -0.28, 0.40, -0.30, 0.09],
];
const MAD = 0.65;                         // 휘청이는 정도 (0 = 고르게 달림, 1 = 표 그대로)
const EVEN = 1.13;                        // 표의 평균 보폭
const REACH = 0.85;                       // 이만큼 가까워지면 잡힌다 (m)
const REACH_RUN = 1.2;                    // 기울여 뛰어올 때는 팔이 닿는 거리에서 (더 다가오면 몸이 화면을 덮어 손이 안 보인다)
const LOOM = 1.1;                         // 숨은 자리 앞에 다 와서 내려다보는 시간 (천천히 왔을 때. main.js가 h.loom으로 늘릴 수 있다)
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
  // findPath(from, to): 가구를 피해 가는 길 (교실 지역 좌표 [{x, z}, …], 없으면 null)
  constructor(scene, light, { onStep, onEvent, onDoor, findPath } = {}) {
    this.findPath = findPath || (() => null);
    this.prey = { x: 0, y: 1, z: 0, hidden: null };   // 플레이어의 눈 자리 (교실 지역 좌표, main.js가 매 프레임 갱신). hidden: 숨어 있으면 그 앞에 와서 설 자리
    this.onStep = onStep || (() => {});
    this._feet = [{ x: 0, up: 0 }, { x: 0, up: 0 }];
    this.peer = 0;                            // 들여다보려고 몸을 내민 정도 0..1
    this.onEvent = onEvent || (() => {});     // 들어왔다 나가는 동안 일어나는 일 (VISIT.events)
    this.onDoor = onDoor || (() => {});       // 앞문이 열린 정도 0..1
    this.t = 0;
    this.active = false;
    const root = this.root = new THREE.Group();
    root.userData.dynamic = true;      // 정적 메시 병합에서 뺀다
    scene.add(root);

    // ── 몸: 깡마른 검은 형체 (모양은 figure.js) ──
    const mat = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.5 });
    const body = this.body = new THREE.Group();
    body.scale.copy(SIZE);
    root.add(body);
    const mesh = (geo, parent, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    const joint = (parent, x, y, z) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      parent.add(g);
      return g;
    };
    const torso = this.torso = joint(body, 0, 0.9, 0);
    mesh(torsoGeometry(), torso, 0, 0, 0);
    const head = this.head = joint(torso, 0, 0.6, 0.02);
    // 얼굴은 나중에 보여 줄 것이므로 지금은 손전등을 비춰도 새까만 재질로 (검은 윤곽만 보인다)
    mesh(headGeometry(), head, 0, 0, 0).material = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, metalness: 1 });
    this.legs = [-1, 1].map((s) => {
      const leg = new Leg(s, mat);
      leg.mesh.position.set(s * 0.09, 0.9, 0);
      body.add(leg.mesh);
      return leg;
    });
    // 팔은 손목이 갈 곳을 정해 주면 알아서 굽는다 (_arms). 왼손은 비어 있고, 오른손은 손전등을 쥔다
    this.armL = new Arm(1, mat);
    this.armR = new Arm(-1, mat);
    this.armL.mesh.position.set(-SHOULDER.x, SHOULDER.y - 0.9, SHOULDER.z);
    this.armR.mesh.position.set(SHOULDER.x, SHOULDER.y - 0.9, SHOULDER.z);
    this.handL = new GrabHand(mat, { fine: false });
    this.handL.root.scale.setScalar(PALM);
    this.fistR = mesh(fistGeometry(), torso, 0, 0, 0);
    torso.add(this.armL.mesh, this.armR.mesh, this.handL.root);
    this.leftArm = [this.armL.mesh, this.handL.root];

    // ── 손전등: 빛, 먼지 속 빛줄기, 렌즈 눈부심 ──
    const torch = this.torch = joint(root, 0, 0, 0);     // +z = 빛 방향
    mesh(new THREE.CylinderGeometry(0.028, 0.02, 0.2, 12).rotateX(Math.PI / 2), torch, 0, 0, -0.03);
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
    for (const k of ['_v1', '_v2', '_v3', '_v4', '_f', '_p', '_aim', '_seen', '_target']) this[k] = new THREE.Vector3();
    this._q2 = new THREE.Quaternion(); this._q3 = new THREE.Quaternion(); this._tmp = [];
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
    this.stepCount = Math.floor(this.phase / Math.PI + 0.5); this.peer = 0; this.reveal = 0; this.pending = null;
    this.veil = 0;                     // 덮친 손이 눈앞의 눈부심을 가리는 정도 0..1
    this.power = 1;                    // 손전등이 켜져 있는지 (잡기 직전에 꺼진다)
    for (const m of this.leftArm) m.visible = true;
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
    [this.x, this.z] = track(VISIT.at, v, []);
    this.onDoor(track(VISIT.door, v));
    this._pose(this.t);
  }
  // (x, z)에서 이미 다가오는 중으로 (장면 다시 보기)
  charge(kind, x, z) {
    this.skipTo(15.6);
    this.x = x; this.z = z;
    this.pending = kind;
    this._turnOn();
    this.h.t = this.h.stare;
    this.h.yaw = Math.atan2(this.prey.x - x, this.prey.z - z);
    this.h.aim.set(this.prey.x, this.prey.y - 0.1, this.prey.z);
  }

  // 알아챘다 (kind: HUNT의 이름). 문틀을 지나거나 스위치를 누르던 중이면 그 동작을 마치고 돌아본다
  notice(kind) {
    if (this.mode !== 'visit' || this.pending) return;
    this.pending = kind;
    this._turnOn();
  }
  _turnOn() {
    const v = this.v;
    if (['bend', 'crouch', 'bow', 'grip', 'reach'].some((k) => track(VISIT[k], v) > 0.02) || (v < 15.31 && this.x > 3.05)) return;
    this.mode = 'hunt';
    this.h = { ...HUNT[this.pending], t: 0, v: 0, yaw: track(VISIT.yaw, v), aim: new THREE.Vector3(...track(VISIT.aim, v, [])), path: null, goal: null, there: 0 };
    if ('door' in this.h) this.h.enter = ENTER.slice();
    if (this.h.still) { this.power = 0; this.onEvent('hush'); }
  }

  // 나간 뒤 앞문이 닫혀 있고, 아직 가까이에 있는지 (플레이어가 문을 열면 들킨다)
  get outside() {
    return this.active && (this.mode === 'visit' ? this.v >= LURE[0] : this.mode === 'hunt' && !!this.h.enter && !this.h.door);
  }
  // 플레이어가 앞문을 열었다. 이미 숨죽이고 있거나 뛰어오던 중이면 기다리지 않고 온다
  doorOpened() {
    const { h } = this;
    if (this.mode === 'hunt') { h.still = false; h.stare = 0; h.door = 1; this.power = 1; } else this.notice('opened');
  }

  // 지금 (x, y, z)가 눈에 띄는지: 손전등이 비추는 쪽에 있거나 바로 곁에 있을 때. 가려졌는지는 main.js가 본다
  notices(x, z) {
    const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz);
    if (d < 1.25) return true;
    const a = track(VISIT.aim, this.v, []), ax = a[0] - this.torch.position.x, az = a[2] - this.torch.position.z;
    return (dx * ax + dz * az) / (d * Math.hypot(ax, az)) > Math.cos(0.4);
  }
  get eye() { return { x: this.x, y: 2.3, z: this.z }; }

  _hunt(dt) {
    const h = this.h, { prey } = this;
    if (h.caught) {                            // 잡았다: 그 자리에 멈춰, 앞으로 조금 기울인 채 손을 뻗는다 (뻗는 팔은 main.js의 updateGrab)
      if (h.speed > 2) h.v = 1.5 + (h.v - 1.5) * Math.exp(-dt * 10);
      this.moving *= Math.exp(-dt * 8);
      return;
    }
    h.t += dt;
    h.aim.lerp(_v.set(prey.x, prey.y - 0.1, prey.z), 1 - Math.exp(-dt * 7));
    if (h.still) {                             // 멈춰 서서 숨을 죽인다. 발도 떼지 않는다
      this.moving *= Math.exp(-dt * 12);
      if (h.t <= h.stare) return;
      h.still = false;
    }
    if (h.enter && h.door < 1 && Math.abs(this.z - GATE) < 1.1) {      // 문 앞에 다 왔다: 열어젖힌다
      if (!h.door) { this.power = 1; this.onEvent('slam'); }
      h.door = Math.min(1, h.door + dt / SLAM);
      this.onDoor(h.door);
    }
    let to = prey, want = 0;
    if (h.enter && h.door === 1 && prey.x > 4.75) h.enter = null;       // 복도로 나와 있으면 곧장
    while (h.enter?.length && Math.hypot(h.enter[0].x - this.x, h.enter[0].z - this.z) < 0.12) h.enter.shift();
    if (h.t > h.stare && h.enter?.length && !(this.x < 5.2 && Math.hypot(prey.x - this.x, prey.z - this.z) < REACH_RUN)) {
      to = h.enter[0];
      want = h.speed;
    } else if (h.t > h.stare) {
      const goal = prey.hidden || prey;
      if (h.speed > 2 && this.x < ROOM && goal.x < ROOM) {       // 교실 안에서 뛸 때는 책상을 피하지 않고 곧장
        h.path = [goal];
        h.goal = { x: Infinity, z: 0 };                          // (누가 복도로 나가면 다시 길을 찾는다)
      } else if (!h.path || Math.hypot(goal.x - h.goal.x, goal.z - h.goal.z) > 0.25) {
        h.goal = { x: goal.x, z: goal.z };
        h.path = (this.findPath({ x: this.x, z: this.z }, h.goal) || [0, h.goal]).slice(1);    // 길이 막혔으면 곧장
      }
      while (h.path.length > 1 && Math.hypot(h.path[0].x - this.x, h.path[0].z - this.z) < 0.12) h.path.shift();
      const left = Math.hypot(goal.x - this.x, goal.z - this.z);
      if (left < (prey.hidden ? 0.05 : h.speed > 2 ? REACH_RUN : REACH)) {
        h.there += dt;
        if (h.there >= (prey.hidden && h.speed < 1 ? h.loom ?? LOOM : 0)) { h.caught = true; for (const m of this.leftArm) m.visible = false; this.onEvent('catch'); return; }
      } else {
        to = h.path[0];
        want = h.speed;
      }
    }
    h.v += (want - h.v) * (1 - Math.exp(-dt * h.accel * (want ? 1 : 3)));
    // 몸은 가는 쪽(멈춰 있으면 플레이어 쪽)으로 짧은 방향으로 돈다
    const turn = Math.atan2(to.x - this.x, to.z - this.z) - h.yaw;
    const spin = Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * h.turn));
    h.yaw += spin;
    let d = 0;
    if (want) {
      const dx = to.x - this.x, dz = to.z - this.z, far = Math.hypot(dx, dz);
      d = Math.min(far, h.v * dt * (h.speed > 2 ? 0.72 + 0.24 * this._wild(0, false, 0.5) : 1));      // 크게 내디딜 때 확 다가온다
      if (far > 1e-6) { this.x += dx / far * d; this.z += dz / far * d; }
    }
    if (dt > 0) this.moving += (clamp01((d + Math.abs(spin) * 0.3) / dt / 0.5) - this.moving) * (1 - Math.exp(-dt * 8));
    this.phase += Math.PI * (d + Math.abs(spin) * 0.3) / (h.speed > 2 ? this._wild(0, false, 0.5) : h.stride);     // 발을 디딜 때마다 빠르기가 바뀐다 (발소리도 들쭉날쭉)
    // 복도로 나가거나 들어올 때는 문틀 아래로 숙인다
    h.duck = 1 - ease((Math.abs(this.x - 4.55) - 0.45) / 0.6);
  }

  _step(dt) {
    this.peer += ((this.mode === 'visit' ? track(VISIT.peer, this.v) : 0) - this.peer) * (1 - Math.exp(-dt * 8));
    if (this.mode === 'hunt') this._hunt(dt);
    else if (this.mode === 'visit') this._visit(dt);
    else if (this.mode === 'walk') {
      // 앞문 앞에 다 오면 서서히 멈추고, 멈춘 그 자세 그대로 자물쇠를 따기 시작한다 (VISIT)
      this._walkTo(this.s + SPEED * Math.min(1, Math.sqrt((WAY - this.s) / 0.4) + 0.06) * dt);
      if (this.s === WAY) { this.mode = 'visit'; this.v = 0; }
    }
  }

  _visit(dt) {
    const before = this.v, yaw0 = track(VISIT.yaw, before);
    this.v += dt;
    const [x, z] = track(VISIT.at, this.v, []);
    // 옮겨 간 거리만큼 발을 뗀다 (제자리에서 돌 때도 조금)
    const back = (x - this.x) * Math.sin(yaw0) + (z - this.z) * Math.cos(yaw0) < -1e-5 ? -1 : 1;      // 물러날 때는 뒷걸음
    const d = Math.hypot(x - this.x, z - this.z) + Math.abs(track(VISIT.yaw, this.v) - yaw0) * 0.4;
    if (dt > 0) this.moving += (clamp01(d / dt / 0.5) - this.moving) * (1 - Math.exp(-dt * 6));
    this.phase += back * Math.PI * d / STEP;
    this.x = x; this.z = z;
    this.onDoor(track(VISIT.door, this.v));
    for (const [at, name] of VISIT.events) if (before < at && this.v >= at) this.onEvent(name);
    if (this.pending) this._turnOn();
  }

  // 지금 걸음의 WILD 값. smooth면 다음 걸음 값으로 부드럽게 넘어간다 (보폭은 두 다리가 모인 순간에 바뀌어 티가 안 난다)
  _wild(k, smooth = false, ahead = 0) {
    const u = this.phase / Math.PI + ahead, i = Math.floor(u), at = (n) => { const w = WILD[((n % 7) + 7) % 7][k]; return k ? w * MAD : EVEN + (w - EVEN) * MAD; };
    return smooth ? at(i) + (at(i + 1) - at(i)) * ease(u - i) : at(i);
  }

  _pose(t) {
    const { phase, moving, body, torso, head } = this;
    const turn = ease(this.turn);
    const sw = Math.sin(phase) * moving;
    const visit = this.mode === 'visit', v = this.v, h = this.mode === 'hunt' ? this.h : null;
    const at = (k) => (visit ? track(VISIT[k], v) : 0);
    const run = h && h.speed > 2 ? ease(h.v / 3) : 0, duck = h ? h.duck || 0 : 0;       // run: 달리는 정도 0..1
    const bow = Math.max(at('bow'), duck), crouch = visit ? at('crouch') : 0.65 * duck;
    const bend = visit ? at('bend') : Math.max(run * h?.lean || 0, 0.3 * duck);
    const [roll, pitchy, twist, headRoll, headYaw, sink] = run ? [1, 2, 3, 4, 5, 6].map((k) => this._wild(k, true) * run * (1 - duck)) : [0, 0, 0, 0, 0, 0];

    // 다리. 달릴 때는 크게 벌리고 뒷다리를 접어 올린다
    let long = 0;
    // 걸을 때 두 발의 자리와 엉덩이 높이(다리뼈 단위, 2 = 다 폈을 때). 발이 멀리 있을수록 낮아진다
    const c = frac((phase - Math.PI / 2) / (2 * Math.PI)), foot = this._feet;
    let sag = 0;
    for (const f of foot) {                  // [0] 왼발, [1] 오른발 (반 바퀴 뒤)
      const k = f === foot[0] ? c : frac(c + 0.5), gone = clamp01((k - GAIT.plant) / (1 - GAIT.plant));
      f.x = footAt(k) * moving; f.up = GAIT.high * Math.sin(Math.PI * gone) * moving;
      const low = 1.99 - Math.sqrt(3.96 - (Math.max(0, Math.abs(f.x) - 0.1) / BONE) ** 2);
      sag += (low * (1 - ease(gone / 0.35) + ease((gone - 0.65) / 0.35))) ** 4;
    }
    const tall = (1.985 - sag ** 0.25) * Math.cos(crouch);
    const calm = moving * (1 - run) * (1 - bow), sway = 0.03 * calm * Math.cos(2 * Math.PI * (c - 0.32));   // 딛고 선 다리 쪽으로 천천히 쏠린다
    const dip = 0.02 * calm * (1 + Math.cos(4 * Math.PI * (c - 0.08))) + 0.13 * this.peer;                  // 디딜 때마다 조금 꺼진다
    for (const l of this.legs) {
      const swing = Math.max(0, Math.cos(phase) * l.s) * moving;
      // 달릴 때: 보폭만큼 벌리고, 몸을 받치는 다리는 굽힌 채라 몸이 통통 튀지 않고 낮게 깔린다
      const wide = 0.4 + (Math.asin(Math.min(0.85, this._wild(0) / 2.5)) + 0.06 - 0.4) * run;
      const low = crouch + run * (0.12 + 0.42 * Math.max(0, -Math.cos(phase) * l.s) * moving) + sink * 1.7;
      let hip = -l.s * sw * wide - 0.12 * run - low, knee = swing * (0.65 + 1.0 * run) + 0.1 * run + low * 2;
      if (run < 1) {                       // 걸을 때: 발이 놓일 자리에 맞춰 무릎을 접는다
        const f = foot[l.s > 0 ? 0 : 1], x = f.x / BONE, h = tall - f.up / BONE;
        const r = Math.min(1.999, Math.hypot(x, h)), fold = Math.acos(r / 2);
        hip += (-Math.atan2(x, h) - fold - hip) * (1 - run); knee += (fold * 2 - knee) * (1 - run);
      }
      l.pose(hip, knee);
      long = Math.max(long, Math.cos(hip) + Math.cos(hip + knee));
    }
    if (run < 1) long += (tall - long) * (1 - run);
    // 딛는 발이 바닥에 닿는 높이로 
    const y = (long / 2 - 1) * 0.88 * SIZE.y;
    body.position.set(this.x + sw * 0.018, y, this.z);
    body.rotation.z = -roll * 0.35;                    // 발을 디딘 채 몸 전체가 옆으로 쏠린다
    body.rotation.y = h ? h.yaw : visit ? at('yaw') : this.way;
    torso.rotation.set(0.07 + bend + pitchy + dip, -sw * (0.07 + 0.1 * run) + twist, sw * 0.02 - roll + sway);
    torso.position.y = 0.9 + Math.sin(t * 1.7) * 0.004;

    // 빛 방향: 걸을 때는 걸음에 맞춰 위아래로 흔들리며 앞과 교실 쪽을 훑고, 문 쪽으로 돌면서(turn) 앞문 창으로 옮겨 간다
    const near = 0.22 * ease((this.s - ARC_AT + 3) / 2);
    const yaw = -this.way + near + 0.2 * Math.sin(t * 0.7 + 0.6) + 0.06 * Math.sin(t * 2.1) + 0.03 * sw;   // + = 교실 쪽
    const pitch = -0.05 + 0.15 * Math.sin(phase) + 0.05 * Math.sin(t * 1.3);
    const dir = this._dir.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    if (h) this._aim.copy(h.aim); else this._aim.fromArray(track(VISIT.aim, visit ? v : 0, this._tmp));

    // 얼굴: 손전등이 비추는 곳을 조금 늦게 따라 본다. 문틀을 지날 때는 푹 숙인다
    const look = visit || h ? 1 : ease(this.look);
    {
      if (h) { this._seen.set(this.prey.x, this.prey.y, this.prey.z); } else this._seen.fromArray(track(VISIT.aim, visit ? Math.max(0, v - HEAD_LAG) : 0, this._tmp));
      this._seen.sub(body.position);
      const flat = Math.hypot(this._seen.x, this._seen.z), side = wrap(Math.atan2(this._seen.x, this._seen.z) - body.rotation.y);
      const down = Math.min(0.75, Math.atan2(2.25 - this._seen.y, Math.max(0.6, flat)));
      // 달릴 때는 고개가 덜렁거리고 부르르 떨리지만 눈은 플레이어 쪽에 둔다
      const jerk = 0.05 * MAD * run * Math.sin(t * 37) * Math.sin(t * 5.3);
      head.rotation.set((down - 0.07 - bend - pitchy * 0.6) * (1 - bow) + (BOW - Math.max(0, bend - 0.3)) * bow + jerk, Math.max(-1.2, Math.min(1.2, side)) * (1 - bow) - torso.rotation.y + headYaw, 0.05 * (1 - bow) + headRoll + roll + jerk * 1.5);
      if (look < 1) { const r = head.rotation; r.set(0.1 + (r.x - 0.1) * look, r.y * look, r.z * look); }      // 걸어올 때는 앞을 보다가 문 쪽으로
      if (!h) torso.rotation.y += 0.1 * side * (1 - bow) * look;          // 어깨는 아주 조금만 딸려 간다
    }
    head.rotation.x -= dip * 0.6; head.rotation.z += 0.1 * this.peer - sway * 0.6;
    body.updateMatrixWorld(true);
    this.bowed = bow;
    this._arms(t, { bend, turn, sw, run, dir, visit, h, grip: at('grip'), press: at('reach'), key: at('key'), twist });

    if (visit || h || turn > 0) {
      const from = turn < 1 ? this._seen.copy(dir) : null;
      dir.copy(this._aim).sub(this.torch.position);
      const far = Math.min(6, dir.length()) * 0.03;           // 손이 조금씩 흔들린다
      dir.x += Math.sin(t * 1.1) * far; dir.z += Math.sin(t * 0.8 + 1) * far;
      dir.y += (Math.sin(t * 1.7) * 0.6 + Math.sin(phase) * 2.2 * moving) * far;
      if (run) {                                              // 달릴 때는 손전등이 마구 흔들린다
        const wag = (twist * 7 + Math.sin(t * 17) * 0.9 * MAD) * far * run;
        dir.x += Math.cos(h.yaw) * wag; dir.z -= Math.sin(h.yaw) * wag; dir.y += (Math.sin(t * 23) * 0.8 * MAD - pitchy * 6) * far * run;
      }
      if (from) dir.normalize().lerp(from, 1 - turn);
    }
    dir.normalize();
    this.torch.quaternion.setFromUnitVectors(_Z, dir);
    this._fist(dir);
    return { turn, dir };
  }

  // 교실 지역 좌표의 점(방향) → 몸통 좌표
  _toTorso(p) { return this.torso.worldToLocal(this.root.localToWorld(p)); }

  _arms(t, { bend, turn, sw, run, dir, visit, h, grip, press, key, twist }) {
    const { torso, body, armL, armR } = this;
    // ── 오른손: 어깨를 중심으로 손전등이 비추는 쪽으로 팔째 돌린다 ──
    const sideOf = (to) => Math.max(-1.1, Math.min(1.1, wrap(Math.atan2(to.x, to.z) - body.rotation.y - torso.rotation.y)));
    let side = sideOf(this._v1.copy(this._aim).sub(body.position));
    if (turn < 1) side += (sideOf(dir) - side) * (1 - turn);
    const low = ARM_WALK + (ARM_STAND - ARM_WALK) * turn - bend - 0.12 * run + (sw * 0.22 + 0.7 * twist) * run;
    const hand = this._v2.copy(HAND).sub(SHOULDER).applyAxisAngle(_X, low).applyAxisAngle(_Y, side * 0.75);
    this.handAt = (this.handAt || new THREE.Vector3()).copy(hand).add(armR.mesh.position);
    this.root.worldToLocal(torso.localToWorld(this.torch.position.copy(this.handAt)));

    // ── 왼손 ── 평소에는 늘어뜨린다 (숙여도 아래로). 달려들 때는 플레이어 쪽으로 뻗고, 문틀을 잡고, 스위치를 누른다
    const swing = sw * 0.3 - bend, S = armL.mesh.position;
    const wrist = this._v1.set(0.015, -0.794, 0.08).applyAxisAngle(_X, swing), pole = this._v3.set(0.35, 0, -1);
    let w = 0;
    this.tuck = Math.max(grip, this.bowed);                                 // 문을 지날 때는 오른쪽 팔꿈치도 몸 쪽으로 붙인다
    const f = this._f, p = this._p;                    // 손가락이 향하는 쪽, 손바닥이 향하는 쪽 (교실 지역 좌표)
    let curl = 0.22;
    if (grip > 0) {
      const way = Math.sin(body.rotation.y) < 0 ? -1 : 1;                   // 나아가는 쪽 (-1 = 교실 안으로)
      f.set(way, 0.1, 0).normalize(); p.set(-way * 0.1, 1, 0).normalize();
      w = grip; curl = 0.1 + 0.62 * ease((grip - 0.8) / 0.2);
      this._target.set(LINTEL.x + way * 0.015, LINTEL.y - 0.028, GATE + (way < 0 ? 0.2 : -0.2)).addScaledVector(f, WRIST * PALM * 1.2);
    } else if (press > 0) {
      f.set(0.1, -0.55, -0.83).normalize(); p.set(0, -0.83, 0.55);
      w = press; curl = 0.12;
      this._target.copy(SWITCH).addScaledVector(f, -0.232);
      pole.lerp(_v.set(0.8, -0.3, -0.6), press);
    } else if (key > 0) {
      // 열쇠를 찾아 더듬고(2초~) → 꽂아 넣고(3.2초) → 돌린다(4.1초). 문이 열리면 손잡이와 함께 밀려 간다
      const { v } = this, fumble = clamp01((v - 1.9) / 0.2) * clamp01((3.3 - v) / 0.3), turned = ease((v - 4.05) / 0.2);
      f.set(-0.94, -0.3, 0.12).normalize(); p.set(-0.1, -0.35 + 0.35 * turned, 0.9);
      w = key; curl = 0.42 + 0.12 * turned;
      this._target.copy(LOCK).addScaledVector(f, -0.232);
      this._target.x += 0.03 * (1 - ease((v - 3.1) / 0.25)) + 0.006 * fumble * Math.sin(v * 31);
      this._target.y += fumble * (0.012 * Math.sin(v * 23) + 0.008 * Math.sin(v * 41)) - 0.012 * turned;
      this._target.z += fumble * 0.01 * Math.sin(v * 17) + 0.82 * track(VISIT.door, v);
      pole.lerp(_v.set(0.5, -0.7, -0.6), key);
    } else if (run > 0) {
      const from = this.root.worldToLocal(torso.localToWorld(_v.copy(S)));
      const way = this._v4.set(this.prey.x, this.prey.y + 0.25, this.prey.z).sub(from), far = Math.min(0.86, Math.max(0.5, way.length() - 0.45));   // 긴 팔을 앞으로 내뻗되, 코앞에서는 얼굴을 뚫지 않게
      way.normalize();
      // 뻗은 손을 허우적거린다: 내질렀다 당기고, 옆과 위아래로 할퀸다
      this._target.copy(from).addScaledVector(way, far + 0.09 * Math.sin(this.phase * 1.3) + 0.02 * Math.sin(t * 19));
      const claw = 0.12 * MAD * Math.sin(this.phase * 0.9 + 1) - 0.25 * twist;
      this._target.x += Math.cos(h.yaw) * claw; this._target.z -= Math.sin(h.yaw) * claw;
      this._target.y += 0.12 * MAD * Math.sin(this.phase * 1.7) + 0.02 * Math.sin(t * 27);
      const up = _v.set(0, 1, 0).addScaledVector(way, -way.y).normalize();
      f.copy(way).multiplyScalar(0.8).addScaledVector(up, 0.6);
      p.copy(way).multiplyScalar(0.6).addScaledVector(up, -0.8);
      w = run; curl = 0.24 + 0.2 * Math.sin(t * 15);                        // 움켜쥐려는 듯 손가락이 꿈틀거린다
      pole.lerp(_v.set(0.7, -0.8, 0), run);
    }
    if (w > 0) {
      const hold = this._toTorso(this._target).sub(S), ahead = grip > 0 ? Math.max(0.1, 0.5 - hold.z) : press > 0 ? -0.06 : 0.1;      // 머리 위의 손은 앞으로 크게 돌려 내린다
      wrist.lerp(hold, w);
      const out = Math.sin(Math.PI * w);                 // 오르내리는 손이 가슴을 뚫지 않게 바깥·앞으로 돌아간다
      wrist.x += (grip > 0 ? 0.06 : 0.16) * out; wrist.z += ahead * out;     // (문짝과 앞벽에는 닿지 않게)
    }
    // 문틀로 치켜드는 팔: 늘어뜨린 팔을 그대로 들어 올린 것처럼 팔꿈치도 함께 돌린다 (따로 정하면 중간에 팔이 제 축으로 한 바퀴 돈다)
    if (grip > 0) pole.applyQuaternion(this._q2.setFromUnitVectors(_v.set(0.015, -0.794, 0.08).applyAxisAngle(_X, swing).normalize(), _h1.copy(wrist).normalize()));
    armL.reach(wrist, pole);
    // 손의 방향: 늘어뜨렸을 때는 팔을 따라 아래로, 손바닥은 몸 쪽으로
    handTurn(this._q, armL.fore, _v.set(-1, 0, 0));
    if (w > 0) {
      const inv = this._q3.copy(body.quaternion).multiply(torso.quaternion).invert();
      this._q.slerp(handTurn(this._q2, f.applyQuaternion(inv), p.applyQuaternion(inv)), w);
    }
    this.handL.root.quaternion.copy(this._q);
    this.handL.root.position.copy(_v.set(0, -WRIST * PALM, 0).applyQuaternion(this._q)).add(armL.wrist).add(S);
    this.handL.close(curl);
  }

  // 손전등을 쥔 손과 오른팔: 손전등이 향하는 쪽으로 손목을 돌린다
  _fist(dir) {
    const { torso, body, armR, fistR } = this;
    const d = this._v1.copy(dir).applyQuaternion(this._q3.copy(body.quaternion).multiply(torso.quaternion).invert());
    fistR.quaternion.setFromUnitVectors(_v.set(0, -1, 0), d);
    fistR.position.copy(this.handAt).addScaledVector(d, -0.07);
    armR.reach(this._v2.copy(fistR.position).sub(armR.mesh.position), this._v3.set(-0.45 + 0.35 * this.tuck, -0.7, -0.75));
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
    const hunt = this.mode === 'hunt', visit = hunt || this.mode === 'visit', inside = this.torch.position.x < 4.62;
    const on = clamp01(this.t / 0.6) * (visit && !hunt ? track(VISIT.fade, this.v) : 1) * this.power;
    const pane = visit ? (inside || hunt ? 0 : 1 - ease((this.v - SHUT - 2.2) / 1.5)) : turn;    // 1 = 손전등이 문짝 바로 앞에 있다
    this.beamMat.uniforms.uWall.value.w = visit && inside ? -1e9 : this.wall;
    // 복도 멀리 있을 때는 더 세게: 창문에 비치는 불빛이 교실에서도 보이게
    this.light.intensity = 130 * on * (this.mode === 'walk' ? 1 + 2.2 * clamp01((ARC_AT - this.s) / 3.5) : 1);
    // 렌즈가 카메라를 볼수록 눈부시다
    this._to.copy(this._cam).sub(this.torch.position).normalize();
    const facing = Math.max(0, this._to.dot(dir));
    const flare = facing ** 6;
    this.glow.scale.setScalar(0.5 + 0.8 * facing + 2 * flare);
    this.glow.material.color.setScalar((0.5 + 3.5 * flare) * gain * on * (1 - this.veil));
    // 눈부심 판이 사람 몸에 가려 잘리지 않게 카메라 쪽으로 조금 당겨 그린다 (칸막이 창살보다는 뒤)
    this.glow.position.set(0, 0, 0.1).addScaledVector(this._to.clone().applyQuaternion(this._q.copy(this.torch.quaternion).invert()), 0.5 - 0.4 * pane);
    // 뿌연 공기는 몸을 사이에 두고 카메라 반대편에
    this._to.copy(this.body.position).setY(1.7);      // 가슴 높이: 천장에 닿기 전에 옅어지게
    this._to.addScaledVector(this._dir.copy(this._to).sub(this._cam).setY(0).normalize(), 0.7);
    this.haze.position.copy(this._to);
    if (this.body.visible) this.reveal = Math.min(1, this.reveal + dt / 3);   // 윤곽은 서서히 드러난다
    this.haze.material.color.setRGB(1, 0.93, 0.8).multiplyScalar(0.13 * gain * on * (1 - 0.6 * this.veil) * this.reveal * (1 - turn * (0.45 - 0.45 * ease((this.x - 4.8) / 0.7))));   // 교실 안에서는 조금 옅게
    // 빛줄기가 카메라 쪽을 향하면 원뿔 안에 들어가 어색하므로 지운다
    this.beamMat.uniforms.uGain.value = 0.16 * gain * on * (1 - this.veil) * (1 - ease((facing - 0.7) / 0.25)) * (1 - pane);
    // 발소리: 발이 바닥에 닿을 때마다 (걸음 위상 π = 한 걸음)
    const n = Math.floor(this.phase / Math.PI + 0.5);
    if (n !== this.stepCount) {
      this.stepCount = n;
      this.onStep(this.body.getWorldPosition(this._to), hunt && this.h.speed > 2);
    }
  }
}
const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _h1 = new THREE.Vector3(), _h2 = new THREE.Vector3(), _h3 = new THREE.Vector3();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// 손가락이 f, 손바닥이 p를 향하는 회전 (GrabHand: 손가락 +y, 손바닥 +z)
function handTurn(q, f, p) {
  _h2.copy(f).normalize();
  _h3.copy(p).addScaledVector(_h2, -p.dot(_h2)).normalize();
  return q.setFromRotationMatrix(_m.makeBasis(_h1.crossVectors(_h2, _h3), _h2, _h3));
}
const _X = new THREE.Vector3(1, 0, 0), _Y = new THREE.Vector3(0, 1, 0), _Z = new THREE.Vector3(0, 0, 1);
