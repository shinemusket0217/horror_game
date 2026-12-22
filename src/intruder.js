import * as THREE from 'three';

// 방 조사 뒤 컷신: 누군가 손전등을 들고 어두운 복도를 걸어온다.
// 좌표는 모두 교실 지역 좌표(classroom.js 머리말 참고)이고, place()로 어느 교실 앞에 둘지 정한다.
//   앞문 쪽 복도 끝(-z)에서 나타나 → 앞문을 지나 → 복도 창 앞에 멈춰 서서 → 교실 안을 비춘다
// 앞문 쪽에서 오는 이유: 4층 1-11은 뒷문 쪽 복도가 막다른 벽이다.
//
// 빛은 새로 만들지 않고 플레이어 손전등의 SpotLight를 컷신 동안 빌려 쓴다 (그동안 플레이어는 손전등을 끄고 넣는다).
// 빛을 하나 더 두면 셰이더 종류가 1.5배로 늘어 크롬북에서 시작이 느려진다.

const PATH_X = 6.0;                 // 복도에서 걷는 줄 (칸막이는 4.6)
const FROM_Z = -9.6, TO_Z = -0.1;  // 걷기 시작하는 곳, 멈추는 곳(앞에서 두 번째 창)
const SPEED = 0.8;                  // 천천히 (m/s)
const STEP = 0.62;                  // 한 걸음
const BRAKE = 0.8;                  // 멈출 때 느려지는 시간
const PAUSE = 1.1;                  // 멈춰 선 뒤 몸을 돌리기까지
const TURN = 1.5;                   // 교실 쪽으로 돌아서는 시간
const HAND = new THREE.Vector3(-0.2, 1.17, 0.36);   // 손전등 쥔 오른손 (+z를 보고 선 사람 기준)
const WALK_TIME = (TO_Z - FROM_Z) / SPEED - BRAKE / 2;

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ease = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };

const beamVS = /* glsl */`
  varying float vAlong;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vAlong = uv.y;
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
  void main() {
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
  constructor(scene, light, { onStep } = {}) {
    this.onStep = onStep || (() => {});
    this.t = 0;
    this.active = false;
    const root = this.root = new THREE.Group();
    root.userData.dynamic = true;      // 정적 메시 병합에서 뺀다
    scene.add(root);

    // ── 몸: 얼굴도 무늬도 없는 검은 형체. 창 너머로는 가슴 위만 보인다 ──
    const mat = new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 1 });
    const body = this.body = new THREE.Group();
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
    const armR = joint(torso, -0.22, 0.49, 0);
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
      uniforms: { uGain: { value: 0 } }, vertexShader: beamVS, fragmentShader: beamFS,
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
    this._pose(0);
  }

  setVisible(v) { this.root.visible = v; }

  // frame: 교실을 담은 부모 (독립 교실이면 장면 자체)
  place(frame) {
    frame.updateWorldMatrix(true, false);
    frame.matrixWorld.decompose(this.root.position, this.root.quaternion, this.root.scale);
    this.root.updateMatrixWorld(true);
  }

  start(frame) {
    this.place(frame);
    this.t = 0;
    this.stepCount = 0;
    this.active = true;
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

  // t초에 걸어온 거리
  static walked(t) {
    if (t < WALK_TIME) return SPEED * t;
    const b = Math.min(t - WALK_TIME, BRAKE);
    return SPEED * (WALK_TIME + b - b * b / (2 * BRAKE));
  }

  _pose(t) {
    const d = Intruder.walked(t);
    const moving = 1 - ease((t - WALK_TIME) / BRAKE);
    const turn = ease((t - WALK_TIME - BRAKE - PAUSE) / TURN);
    const look = ease((t - WALK_TIME - BRAKE - PAUSE + 0.5) / (TURN * 0.8));   // 고개가 몸보다 먼저 돌아간다
    const phase = Math.PI * d / STEP;
    const sw = Math.sin(phase) * moving;
    const breath = Math.sin(t * 1.7) * 0.004;
    const y = (Math.abs(Math.cos(phase)) - 1) * 0.028 * moving;

    this.body.position.set(PATH_X + Math.sin(phase) * 0.018 * moving, y, FROM_Z + d);
    this.body.rotation.y = -Math.PI / 2 * 0.92 * turn;      // 교실(-x) 쪽으로
    this.torso.rotation.set(0.07, -sw * 0.07, Math.sin(phase) * 0.02 * moving);
    this.torso.position.y = 0.9 + breath;
    this.head.rotation.set(0.1 - 0.05 * turn, -Math.PI / 2 * 0.75 * (look - turn), 0.05 * turn);   // 돌아선 뒤 고개를 살짝 기울인다
    for (const l of this.legs) {
      l.hip.rotation.x = -l.s * sw * 0.4;
      l.knee.rotation.x = Math.max(0, Math.cos(phase) * l.s) * 0.65 * moving;
    }
    this.armL.rotation.x = sw * 0.35;

    // 빛 방향: 걸을 때는 앞쪽 바닥을 이리저리 훑고, 멈춘 뒤에는 교실 안(카메라 쪽)을 비춘다
    const yaw = 0.3 * Math.sin(t * 0.9 + 0.6) + 0.13 * Math.sin(t * 2.1) + 0.03 * sw;   // + = 교실 쪽
    const pitch = -0.13 + 0.07 * Math.sin(t * 1.3) + 0.025 * Math.cos(phase * 2) * moving;
    const dir = this._dir.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    this.torch.position.copy(HAND).applyAxisAngle(_Y, this.body.rotation.y).add(this.body.position);
    if (turn > 0) {
      this._to.copy(this._cam).sub(this.torch.position).normalize();
      this._to.x += Math.sin(t * 1.1) * 0.03; this._to.y += -0.03 + Math.sin(t * 1.7) * 0.015;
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
    this.root.worldToLocal(this._cam.copy(camera.position));
    const { turn, dir } = this._pose(this.t);
    const gain = 1 / Math.max(exposure, 0.2);
    const on = clamp01(this.t / 0.6);
    this.light.intensity = 130 * on;
    // 렌즈가 카메라를 볼수록 눈부시다
    this._to.copy(this._cam).sub(this.torch.position).normalize();
    const facing = Math.max(0, this._to.dot(dir));
    const flare = facing ** 6;
    this.glow.scale.setScalar(0.5 + 0.8 * facing + 2 * flare);
    this.glow.material.color.setScalar((0.5 + 3.5 * flare) * gain * on);
    // 눈부심 판이 사람 몸에 가려 잘리지 않게 카메라 쪽으로 조금 당겨 그린다 (칸막이 창살보다는 뒤)
    this.glow.position.set(0, 0, 0.1).addScaledVector(this._to.clone().applyQuaternion(this._q.copy(this.torch.quaternion).invert()), 0.5);
    // 뿌연 공기는 몸을 사이에 두고 카메라 반대편에
    this._to.copy(this.body.position).setY(1.45);
    this._to.addScaledVector(this._dir.copy(this._to).sub(this._cam).setY(0).normalize(), 0.7);
    this.haze.position.copy(this._to);
    this.haze.material.color.setRGB(1, 0.93, 0.8).multiplyScalar(0.05 * gain * on);
    // 빛줄기가 카메라 쪽을 향하면 원뿔 안에 들어가 어색하므로 지운다
    this.beamMat.uniforms.uGain.value = 0.16 * gain * on * (1 - ease((facing - 0.7) / 0.25)) * (1 - turn);
    // 발소리: 발이 바닥에 닿을 때마다 (걸음 위상 π = 한 걸음)
    const n = Math.floor(Intruder.walked(this.t) / STEP + 0.5);
    if (n !== this.stepCount) { this.stepCount = n; this.onStep(this.body.getWorldPosition(this._to)); }
  }
}
const _Y = new THREE.Vector3(0, 1, 0), _Z = new THREE.Vector3(0, 0, 1);
