import * as THREE from 'three';

// 방 조사 뒤 컷신부터: 누군가 손전등을 들고 어두운 복도를 걸어온다.
// 좌표는 모두 교실 지역 좌표(classroom.js 머리말 참고)이고, place()로 어느 교실 앞에 둘지 정한다.
//   walk   앞문 쪽 복도 끝(-z)에서 걸어온다 (컷신). 빛과 발소리만, 몸은 아직 안 보인다
//   linger 앞문 바로 앞에서 아주 조금씩만 다가온다. 플레이어가 숨기 전까지 발소리와 흔들리는 빛이 계속된다
//   arrive 플레이어가 숨으면 앞문 앞까지 와서 → stand 멈춰 서서 문 창으로 안을 비춘다
//   visit  자물쇠를 열고, 허리를 숙여 들어와 손전등으로 교실을 훑고, 불을 끄고, 나가서 문을 닫고 떠난다 (잠그지는 않는다) (아래 VISIT)
//   hunt   플레이어를 알아챘다: 멈춰서 비추다가 다가온다 (아래 HUNT). 닿으면 'catch'
// 앞문 쪽에서 오는 이유: 4층 1-11은 뒷문 쪽 복도가 막다른 벽이다.
//
// 빛은 새로 만들지 않고 플레이어 손전등의 SpotLight를 컷신 동안 빌려 쓴다 (그동안 플레이어는 손전등을 끄고 넣는다).
// 빛을 하나 더 두면 셰이더 종류가 1.5배로 늘어 크롬북에서 시작이 느려진다.

const PATH_X = 6.0;                 // 복도에서 걷는 줄 (칸막이는 4.6)
const FROM_Z = -10.3;               // 걷기 시작하는 곳
const NEAR_Z = -5.2;                // 컷신이 끝날 때 있는 곳 (창으로 보이기 직전)
const HOLD_Z = -4.3;                // 숨기 전까지 여기를 넘지 않는다 (앞문 바로 앞)
const DOOR = { x: 5.15, z: -3.38 }; // 숨은 뒤 멈춰 서는 앞문 앞 (손전등이 문짝 창 바로 앞에 오는 자리)
const PANE = { x: 4.62, y: 1.5, z: -3.62 };   // 안을 비추는 문짝 창
const SHOULDER = new THREE.Vector3(-0.22, 1.39, 0);
const SPEED = 0.8;                  // 걷는 속도 (m/s)
const STEP = 0.95;                  // 한 걸음 (m). 다리가 길어서 성큼성큼
const CADENCE = SPEED / STEP;       // 1초에 몇 걸음
const TURN = 1.3;                   // 문 쪽으로 돌아서는 시간
const HAND = new THREE.Vector3(-0.2, 1.17, 0.36);   // 손전등 쥔 오른손 (+z를 보고 선 사람 기준)

// 사람 크기 배율 (원래 몸은 키 1.8 m). 어깨가 문 높이(2.08 m)에 닿고 머리는 천장(2.7 m) 아래에 있다: 키 약 2.55 m.
// 문 앞에 서면 머리가 문틀 위로 가려진다. 옆으로는 덜 키워 길쭉하게.
const SIZE = new THREE.Vector3(1.1, 1.42, 1.2);
// 손전등 든 팔을 내린 각도 (걸을 때, 문 앞에 섰을 때): 손전등이 문짝 창 높이에 오게
const ARM_WALK = 0.25, ARM_STAND = 0.3;

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ease = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };

// ── 교실에 들어왔다 나가는 장면 ── 시각(초) = 문 창으로 안을 비추기 시작한 때부터. 값 사이는 부드럽게 잇는다
// 앞문은 앞벽 쪽 문짝(z -4.06 ~ -3.24)이 열린다. 몸 방향(yaw): 0 = +z(교실 뒤), -π/2 = -x(교실 안), -π = -z(앞벽), -3π/2 = +x(복도)
const Q = Math.PI / 2, GATE = -3.62;
const VISIT = {
  at: [   // 몸의 자리 [시각, x, z]
    [0, DOOR.x, DOOR.z], [4.4, DOOR.x, DOOR.z], [6.8, 5.9, GATE], [9.8, 5.9, GATE], [14.0, 3.0, -3.76],   // 문 앞 → 들어옴
    [24.4, 3.0, -3.76], [26.6, 4.07, -3.7], [28.9, 4.07, -3.7], [30.4, 3.3, GATE + 0.1], [30.8, 3.3, GATE], [34.0, 5.7, GATE],   // 스위치 → 나감
    [38.2, 5.7, GATE], [39.2, 5.9, -4.0], [47.6, 6.0, -11.5],
  ],
  yaw: [[0, -Q], [14.2, -Q], [15.4, -0.3], [17.0, -0.7], [18.8, -1.1], [20.4, -1.5], [21.4, -1.6], [24.4, -1.6], [26.4, -2 * Q - 0.4],
    [28.9, -2 * Q - 0.4], [30.4, -3 * Q], [34.4, -3 * Q], [35.8, -Q], [38.0, -Q], [39.0, -2 * Q]],
  // 허리를 숙인 각도: 문틀(2.1 m)을 지나는 동안만 고개와 함께 숙이고, 교실 안에서는 펴고 선다 (불을 끌 때만 살짝)
  bend: [[0, 0], [8.6, 0], [10.2, 0.57], [12.4, 0.57], [13.8, 0], [26.0, 0], [27.4, 0.35], [28.4, 0.35], [29.8, 0], [30.3, 0], [31.4, 0.57], [33.0, 0.57], [34.2, 0]],
  crouch: [[0, 0], [8.6, 0], [10.2, 0.48], [12.4, 0.48], [13.8, 0], [30.3, 0], [31.4, 0.48], [33.0, 0.48], [34.2, 0]],
  chin: [[0, -0.45], [13.8, -0.45], [14.8, 0], [29.8, 0], [30.3, -0.45]],   // 고개를 드는 정도 (숙인 각도에 대한 비율, 음수 = 더 숙임)
  reach: [[26.6, 0], [27.5, 1], [28.0, 1], [28.8, 0]],       // 스위치로 뻗는 왼팔
  aim: [   // 손전등이 비추는 곳
    [0, PANE.x, PANE.y, PANE.z], [5.2, PANE.x, PANE.y, PANE.z], [6.8, 2.6, 0.1, GATE], [9.6, 1.5, 0.3, -3.2], [13.4, 0.5, 0.4, -2.4],
    [15.2, 3.2, 0.9, 3.6], [17.0, 0, 0.9, 4.2], [18.8, -4.2, 1.1, 3], [20.4, -4.2, 0.9, -1.4], [21.4, -3.6, 0.75, -3.95],   // 뒤쪽 → 창가 → 숨은 자리
    [23.8, -3.6, 0.7, -3.9], [25.0, 0.6, 0.6, -3.9], [26.4, 3.8, 1.2, -4.5], [28.8, 3.8, 1.1, -4.5], [30.4, 6.8, 0.5, GATE], [34.2, 6.8, 0.4, GATE],
    [35.8, 4.62, 1.0, -3.4], [38.0, 4.62, 1.0, -3.4], [39.2, 5.9, 0, -10], [47.6, 6, 0, -18],
  ],
  // 일어나는 일 (main.js onEvent)
  events: [[2.0, 'unlock'], [5.2, 'open'], [27.6, 'switch'], [36.4, 'close'], [47.6, 'gone']],
  door: [[5.2, 0], [6.9, 1], [36.4, 1], [37.8, 0]],          // 문이 열린 정도
  fade: [[45.1, 1], [47.4, 0]],                              // 멀어지며 사라지는 빛
};
// 숨은 자리를 비추며 멈춰 있는 구간. 들켰을 때도 같은 시간만큼 비춘 뒤 움직인다
export const DWELL = [21.4, 23.8];
const STARE = DWELL[1] - DWELL[0];
// ── 알아챘을 때 ── stare: 멈춰서 비추는 시간(초), speed: 다가오는 속도(m/s), stride: 한 걸음(m), lean: 앞으로 기운 각도, turn: 몸을 돌리는 빠르기
const HUNT = {
  spotted: { stare: 0.35, speed: 5.2, accel: 5, stride: 1.7, lean: 0.2, turn: 9 },    // 훑다가 눈에 띄었다 → 바로 달려든다
  cameOut: { stare: STARE, speed: 5.2, accel: 5, stride: 1.7, lean: 0.2, turn: 6 },   // 숨어 있다 나왔다 → 비추다가 달려든다
  light: { stare: STARE, speed: 0.62, accel: 1.5, stride: 0.8, lean: 0, turn: 3 },    // 숨은 채 손전등을 켰다 → 비추다가 선 채로 천천히 온다
};
const REACH = 0.85;                       // 이만큼 가까워지면 잡힌다 (m)
const LOOM = 1.1;                         // 숨은 자리 앞에 다 와서 내려다보는 시간 (천천히 왔을 때)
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
    this.onEvent = onEvent || (() => {});     // 들어왔다 나가는 동안 일어나는 일 (VISIT.events)
    this.onDoor = onDoor || (() => {});       // 앞문이 열린 정도 0..1
    this.t = 0;
    this.active = false;
    const root = this.root = new THREE.Group();
    root.userData.dynamic = true;      // 정적 메시 병합에서 뺀다
    scene.add(root);

    // ── 몸: 얼굴도 무늬도 없는 검은 형체 ──
    const mat = new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 1 });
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
    const limb = (r, len) => new THREE.CapsuleGeometry(r, len - r * 2, 4, 10).translate(0, -len / 2, 0);   // 위쪽 끝이 관절
    const torso = this.torso = joint(body, 0, 0.9, 0);
    // 옆에서 본 외투 윤곽을 돌려 만든 몸통 (앞뒤로 납작하게)
    const coat = new THREE.LatheGeometry([
      [0.21, -0.3], [0.2, -0.05], [0.185, 0.12], [0.2, 0.32], [0.215, 0.46], [0.185, 0.55], [0.1, 0.6], [0.06, 0.64], [0, 0.65],
    ].map(([x, y]) => new THREE.Vector2(x, y)), 20);
    mesh(coat, torso, 0, 0, 0).scale.z = 0.68;
    for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(0.085, 12, 10), torso, s * 0.19, 0.49, 0);     // 어깨
    const head = this.head = joint(torso, 0, 0.6, 0.02);
    mesh(new THREE.CapsuleGeometry(0.055, 0.08, 4, 10), head, 0, 0.03, 0);
    mesh(new THREE.SphereGeometry(0.108, 18, 14), head, 0, 0.17, 0.025).scale.set(0.9, 1.2, 1.02);
    this.legs = [-1, 1].map((s) => {
      const hip = joint(body, s * 0.095, 0.9, 0);
      mesh(limb(0.078, 0.47), hip, 0, 0, 0);
      const knee = joint(hip, 0, -0.44, 0);
      mesh(limb(0.056, 0.46), knee, 0, 0, 0);
      mesh(new THREE.BoxGeometry(0.09, 0.07, 0.25), knee, 0, -0.425, 0.05);
      return { hip, knee, s };
    });
    // 왼팔은 늘어뜨리고, 오른팔은 팔꿈치를 굽혀 손전등을 앞으로 든다
    this.armL = joint(torso, 0.225, 0.49, 0);
    mesh(limb(0.05, 0.33), this.armL, 0, 0, 0);
    mesh(limb(0.042, 0.34), this.armL, 0, -0.29, 0.01).rotation.x = -0.18;
    const armR = this.armR = joint(torso, -0.22, 0.49, 0);
    const bar = (a, b, r) => {
      const d = b.clone().sub(a);
      const m = mesh(new THREE.CapsuleGeometry(r, d.length(), 4, 10), armR, 0, 0, 0);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    };
    const elbow = new THREE.Vector3(-0.03, -0.27, 0.05);
    const grip = HAND.clone().sub(new THREE.Vector3(-0.22, 1.39, 0)).add(new THREE.Vector3(0, 0, -0.07));
    bar(new THREE.Vector3(), elbow, 0.05);
    bar(elbow, grip, 0.043);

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
    this.z = FROM_Z; this.x = PATH_X; this.phase = 0; this.moving = 1; this.turn = 0; this.mode = 'walk';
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
    this.z = FROM_Z; this.x = PATH_X;
    this.phase = 0; this.stepCount = 0; this.moving = 1; this.turn = 0; this.reveal = 0; this.from = 0; this.pending = null;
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

  // 컷신이 끝난 뒤: 앞문 바로 앞에서 계속 다가오는 것처럼
  linger() {
    this.mode = 'linger';
    this.t = Math.max(this.t, 1);
    this.z = Math.max(this.z, NEAR_Z);
    this.body.visible = this.haze.visible = true;
  }

  // 플레이어가 숨은 뒤, 또는 오래 숨지 않으면: 앞문 앞까지 와서 멈춘다
  // rush: 창으로 들여다보지 않고 바로 자물쇠를 연다
  arrive({ rush = false } = {}) {
    if (this.mode !== 'linger') return;
    this.mode = 'arrive';
    this.from = rush ? 1.7 : 0;
  }

  // 알아챘다 (kind: HUNT의 이름). 문틀을 지나거나 스위치를 누르던 중이면 그 동작을 마치고 돌아본다
  notice(kind) {
    if (this.mode !== 'visit' || this.pending) return;
    this.pending = kind;
    this._turnOn();
  }
  _turnOn() {
    const v = this.v;
    if (track(VISIT.bend, v) > 0.02 || track(VISIT.reach, v) > 0.02 || (v < 13.8 && this.x > 3.05)) return;
    this.mode = 'hunt';
    this.h = { ...HUNT[this.pending], t: 0, v: 0, yaw: track(VISIT.yaw, v), aim: new THREE.Vector3(...track(VISIT.aim, v, [])), path: null, goal: null, there: 0 };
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
    h.t += dt;
    h.aim.lerp(_v.set(prey.x, prey.y - 0.1, prey.z), 1 - Math.exp(-dt * 7));
    let to = prey, want = 0;
    if (h.t > h.stare) {
      const goal = prey.hidden || prey;
      if (!h.path || Math.hypot(goal.x - h.goal.x, goal.z - h.goal.z) > 0.25) {
        h.goal = { x: goal.x, z: goal.z };
        h.path = (this.findPath({ x: this.x, z: this.z }, h.goal) || [0, h.goal]).slice(1);    // 길이 막혔으면 곧장
      }
      while (h.path.length > 1 && Math.hypot(h.path[0].x - this.x, h.path[0].z - this.z) < 0.12) h.path.shift();
      const left = Math.hypot(goal.x - this.x, goal.z - this.z);
      if (left < (prey.hidden ? 0.05 : REACH)) {
        h.there += dt;
        if (h.there >= (prey.hidden && h.speed < 1 ? LOOM : 0)) { this.onEvent('catch'); return; }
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
      d = Math.min(far, h.v * dt);
      if (far > 1e-6) { this.x += dx / far * d; this.z += dz / far * d; }
    }
    if (dt > 0) this.moving += (clamp01((d + Math.abs(spin) * 0.3) / dt / 0.5) - this.moving) * (1 - Math.exp(-dt * 8));
    this.phase += Math.PI * (d + Math.abs(spin) * 0.3) / h.stride;
    // 복도로 나가거나 들어올 때는 문틀 아래로 숙인다
    h.duck = 1 - ease((Math.abs(this.x - 4.55) - 0.45) / 0.6);
  }

  _step(dt) {
    if (this.mode === 'hunt') this._hunt(dt);
    else if (this.mode === 'visit') this._visit(dt);
    else if (this.mode === 'walk') {
      this.z = Math.min(NEAR_Z, this.z + SPEED * dt);
      this.phase += Math.PI * CADENCE * dt;
    } else if (this.mode === 'linger') {
      this.z += (HOLD_Z - this.z) * (1 - Math.exp(-dt / 18));     // 걸음은 그대로인데 아주 조금씩만 가까워진다
      this.phase += Math.PI * CADENCE * dt;
    } else if (this.mode === 'arrive') {
      this.z = Math.min(DOOR.z, this.z + SPEED * dt);
      this.x += (DOOR.x - this.x) * (1 - Math.exp(-dt * 2));
      this.phase += Math.PI * CADENCE * dt;
      if (this.z === DOOR.z) this.mode = 'stand';
    } else {
      this.moving = Math.max(0, this.moving - dt / 0.4);
      this.turn = Math.min(1, this.turn + dt / TURN);
      if (this.turn === 1) { this.mode = 'visit'; this.v = this.from; }
    }
  }

  _visit(dt) {
    const before = this.v, yaw0 = track(VISIT.yaw, before);
    this.v += dt;
    const [x, z] = track(VISIT.at, this.v, []);
    // 옮겨 간 거리만큼 발을 뗀다 (제자리에서 돌 때도 조금)
    const d = Math.hypot(x - this.x, z - this.z) + Math.abs(track(VISIT.yaw, this.v) - yaw0) * 0.4;
    if (dt > 0) this.moving += (clamp01(d / dt / 0.5) - this.moving) * (1 - Math.exp(-dt * 6));
    this.phase += Math.PI * d / STEP;
    this.x = x; this.z = z;
    this.onDoor(track(VISIT.door, this.v));
    for (const [at, name] of VISIT.events) if (before < at && this.v >= at) this.onEvent(name);
    if (this.pending) this._turnOn();
  }

  _pose(t) {
    const { phase, moving } = this;
    const turn = ease(this.turn), look = ease(this.turn * 1.6);   // 고개가 몸보다 먼저 돌아간다
    const sw = Math.sin(phase) * moving;
    const visit = this.mode === 'visit', v = this.v, h = this.mode === 'hunt' ? this.h : null;
    const duck = h ? h.duck || 0 : 0, lean = h ? h.lean * clamp01(h.v / 3) : 0;
    const bend = visit ? track(VISIT.bend, v) : Math.max(lean, 0.57 * duck), crouch = visit ? track(VISIT.crouch, v) : 0.48 * duck;
    const y = (Math.abs(Math.cos(phase)) - 1) * 0.04 * moving - 0.9 * SIZE.y * (1 - Math.cos(crouch));

    this.body.position.set(this.x + sw * 0.018, y, this.z);
    this.body.rotation.y = h ? h.yaw : visit ? track(VISIT.yaw, v) : -Math.PI / 2 * turn;             // 교실(-x) 쪽으로
    this.torso.rotation.set(0.07 + bend, -sw * 0.07, sw * 0.02);
    this.torso.position.y = 0.9 + Math.sin(t * 1.7) * 0.004;
    this.head.rotation.set(0.1 - 0.05 * turn, -Math.PI / 2 * 0.75 * (look - turn), 0.05 * turn);   // 돌아선 뒤 고개를 살짝 기울인다
    if (visit) this.head.rotation.x = 0.05 - bend * track(VISIT.chin, v);
    if (h) {                                   // 플레이어를 내려다본다 (문틀을 지날 때는 고개도 숙인다)
      const down = Math.atan2(2.3 - this.prey.y, Math.hypot(this.prey.x - this.x, this.prey.z - this.z));
      this.head.rotation.x = (Math.min(0.75, down) - bend) * (1 - duck) + 0.25 * duck;
    }
    for (const l of this.legs) {
      l.hip.rotation.x = -l.s * sw * (h && h.speed > 2 ? 0.62 : 0.4) - crouch;
      l.knee.rotation.x = Math.max(0, Math.cos(phase) * l.s) * 0.65 * moving + crouch * 2;
    }
    // 숙여도 팔은 아래로 늘어진다
    this.armL.rotation.x = sw * 0.35 - bend - (visit ? 0.68 * track(VISIT.reach, v) : 0);

    // 빛 방향: 걸을 때는 걸음에 맞춰 위아래로 흔들리며 앞과 교실 쪽을 훑고, 멈춘 뒤에는 앞문 창을 비춘다
    const near = this.mode === 'walk' ? 0 : 0.22;
    const yaw = near + 0.2 * Math.sin(t * 0.7 + 0.6) + 0.06 * Math.sin(t * 2.1) + 0.03 * sw;   // + = 교실 쪽
    const pitch = -0.05 + 0.15 * Math.sin(phase) + 0.05 * Math.sin(t * 1.3);
    const dir = this._dir.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    // 손전등은 몸과 따로 있으므로 (몸은 늘려 놓았다) 손 자리를 구해 옮긴다
    this.armR.rotation.x = ARM_WALK + (ARM_STAND - ARM_WALK) * turn - bend;
    this.body.updateMatrixWorld(true);
    this.root.worldToLocal(this.armR.localToWorld(this.torch.position.copy(HAND).sub(SHOULDER)));
    if (visit || h) {
      if (h) dir.copy(h.aim); else dir.fromArray(track(VISIT.aim, v, this._aim ||= []));
      dir.sub(this.torch.position);
      const far = Math.min(6, dir.length()) * 0.03;           // 손이 조금씩 흔들린다
      dir.x += Math.sin(t * 1.1) * far; dir.z += Math.sin(t * 0.8 + 1) * far;
      dir.y += (Math.sin(t * 1.7) * 0.6 + Math.sin(phase) * 2.2 * moving) * far;
    } else if (turn > 0) {
      this._to.set(PANE.x, PANE.y - 0.03 + 0.05 * Math.sin(t * 0.9), PANE.z + 0.045 * Math.sin(t * 0.55)).sub(this.torch.position).normalize();
      dir.lerp(this._to, turn);
    }
    dir.normalize();
    this.torch.quaternion.setFromUnitVectors(_Z, dir);
    return { turn, dir };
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
    const on = clamp01(this.t / 0.6) * (visit && !hunt ? track(VISIT.fade, this.v) : 1);
    const pane = visit ? (inside || hunt ? 0 : 1 - ease((this.v - 38.6) / 1.5)) : turn;    // 1 = 손전등이 문짝 바로 앞에 있다
    this.beamMat.uniforms.uWall.value.w = visit && inside ? -1e9 : this.wall;
    this.light.intensity = 130 * on;
    // 렌즈가 카메라를 볼수록 눈부시다
    this._to.copy(this._cam).sub(this.torch.position).normalize();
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
    this.haze.material.color.setRGB(1, 0.93, 0.8).multiplyScalar(0.13 * gain * on * this.reveal * (visit ? 0.55 + 0.45 * ease((this.x - 4.8) / 0.7) : 1));   // 교실 안에서는 조금 옅게
    // 빛줄기가 카메라 쪽을 향하면 원뿔 안에 들어가 어색하므로 지운다
    this.beamMat.uniforms.uGain.value = 0.16 * gain * on * (1 - ease((facing - 0.7) / 0.25)) * (1 - pane);
    // 발소리: 발이 바닥에 닿을 때마다 (걸음 위상 π = 한 걸음)
    const n = Math.floor(this.phase / Math.PI + 0.5);
    if (n !== this.stepCount) { this.stepCount = n; this.onStep(this.body.getWorldPosition(this._to)); }
  }
}
const _v = new THREE.Vector3();
const _X = new THREE.Vector3(1, 0, 0), _Y = new THREE.Vector3(0, 1, 0), _Z = new THREE.Vector3(0, 0, 1);
