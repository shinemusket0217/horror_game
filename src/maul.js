import * as THREE from 'three';
import { veil } from './lurker.js';
// 괴물에게 잡혔을 때. 몸은 교무실의 괴물(lurker.js)과 같은 것을 빌려 쓴다
//   시야가 괴물 쪽으로 홱 돌아가고, 얼굴이 코앞까지 달려들어 턱을 벌린 채 부들부들 떤다. 불이 한 번 깜빡이면 더 가까이에 입이 다 벌어져 있고, 그대로 삼킨다
//   얼굴과 손만 보인다. 그 뒤의 몸과 배경은 교무실에서 괴물을 가리던 것과 같은 어둠(veil)에 묻힌다
//   pose(t)는 시각 t만으로 정해진다. 어느 순간이든 따로 꺼내 볼 수 있다
export const MAUL = { whip: 0.17, lunge: [0.08, 0.32], blink: [0.8, 0.89], bite: 1.16, end: 1.26 };      // 초
const FAR = 0.95, NEAR = 0.23, CLOSE = 0.18, GAPE = 0.12;      // 눈에서 얼굴 앞면까지(m): 돌아봤을 때, 달려든 뒤, 깜빡이기 직전, 깜빡인 뒤
const EYES = new THREE.Vector3(0, 0.03, 0.18), MOUTH = new THREE.Vector3(0, -0.085, 0.2);      // 머리 관절에서 잰 자리
const LIGHT = { at: [0.09, -0.22, 0.3], aim: [-0.02, 0.2, -1], angle: 0.95, glow: 40 };      // 손전등은 떨어지며 턱 밑에서 올려 비춘다 (카메라 기준). glow: 얼굴에 닿는 밝기

// 어둠. BACK: 얼굴 앞면에서 이만큼(m) 뒤로 갈수록 짙은 막 [거리, 진하기]. ROOM: 눈을 둘러싼 새까만 공의 반지름 (곁의 벽과 바닥까지 가린다)
const BACK = [[0.06, 0.12], [0.09, 0.22], [0.12, 0.34], [0.145, 0.5], [0.17, 0.65], [0.2, 1]], ROOM = 0.62;

const { min, max, sin, exp, PI } = Math, clamp = (t) => min(1, max(0, t)), mix = (a, b, k) => a + (b - a) * k, span = (t, a, b) => clamp((t - a) / (b - a)), ease = (k) => k * k * (3 - 2 * k);
const UP = new THREE.Vector3(0, 1, 0);

export class Maul {
  constructor(lurker) { this.lurker = lurker; this.eye = new THREE.Vector3(); this.rot = new THREE.Quaternion(); this.to = new THREE.Quaternion(); this.f = new THREE.Vector3(); this.r = new THREE.Vector3(); this.on = false;
    const dark = this.dark = new THREE.Group(); dark.userData.dynamic = true; dark.visible = false; lurker.scene.add(dark);
    this.back = BACK.map(([z, k], i) => { const m = veil(new THREE.PlaneGeometry(30, 30), k, 20 - i); m.userData.z = z; dark.add(m); return m; });
    dark.add(this.ball = veil(new THREE.SphereGeometry(1, 24, 16).scale(-1, 1, 1), 1, 21));      // 뒤집어서 안쪽이 보인다
  }

  // from: 괴물이 오는 쪽의 한 점. 없으면 등 뒤
  start(camera, from = null) {
    const { f, r, lurker } = this;
    this.eye.copy(camera.position); this.rot.copy(camera.quaternion); this.on = true; this.t = 0; this.fov = camera.fov;
    if (from) f.copy(from).sub(this.eye); else camera.getWorldDirection(f).negate();
    f.y = 0; if (f.lengthSq() < 1e-4) f.set(0, 0, 1); f.normalize(); r.crossVectors(f, UP);
    this.to.setFromRotationMatrix(new THREE.Matrix4().lookAt(this.eye, this.eye.clone().add(f), UP));
    lurker.rest(); lurker.standing = true; lurker.root.visible = lurker.shade.visible = false; lurker.scene.add(lurker.body); lurker.body.visible = lurker.throat.visible = this.dark.visible = true;
  }
  // 다른 것을 모두 그리지 않는다 / 되돌린다. 막보다 눈에 더 가까운 잔해나 책상이 얼굴 앞에 남지 않게. (빛은 그대로 두어야 셰이더를 새로 만들지 않는다)
  alone(yes) {
    if (yes === !!this.gone) return;
    if (!yes) { for (const o of this.gone) o.layers.enable(0); this.gone = null; return; }
    this.gone = []; const walk = (o) => { if (o === this.lurker.body || o === this.dark) return; if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.layers.isEnabled(0)) { o.layers.disable(0); this.gone.push(o); } o.children.forEach(walk); };
    walk(this.lurker.scene);
  }
  stop() { this.alone(false); if (this.on) { this.on = this.lurker.throat.visible = this.dark.visible = false; this.lurker.reset(); } }

  // 돌려주는 값: { fov, light } (light = 손전등 세기)
  pose(t, camera) {
    const { lurker: L, f, r, eye } = this, { body, joint: J, head } = L, M = MAUL, after = t >= M.blink[1], dark = t >= M.blink[0] && !after;
    const rush = span(t, ...M.lunge) ** 2.4, hold = span(t, M.lunge[1], M.blink[0]), bite = span(t, M.bite, M.end) ** 1.6;
    const hit = t > M.lunge[1] ? exp(-(t - M.lunge[1]) * 7) : 0, tremble = after ? 1 : 0.35 + 0.65 * hit, wob = (a, b) => sin(t * a) * 0.6 + sin(t * b + 1.7) * 0.4;

    // ── 시야 ── 홱 돌아가고, 얼굴이 부딪히듯 멈추면 고개가 뒤로 밀린다
    camera.quaternion.copy(this.rot).slerp(this.to, 1 - (1 - span(t, 0, M.whip)) ** 2.2);
    camera.rotateZ(0.22 * sin(PI * span(t, 0, M.whip * 1.5)) + 0.05 * hold - (after ? 0.1 : 0) + 0.016 * tremble * wob(91, 57));
    camera.rotateX(0.13 * hit + 0.012 * tremble * wob(83, 121)); camera.rotateY(0.012 * tremble * wob(77, 103));
    camera.position.copy(eye).addScaledVector(f, -0.05 * hit * (1 - bite)).addScaledVector(UP, 0.03 * hit);

    // ── 몸 ── 허리를 숙이고 목을 쭉 뺀다
    L.rest();
    const set = (n, x, y = 0, z = 0) => J[n].rotation.set(x, y, z), stretch = rush;
    body.rotation.y = Math.atan2(-f.x, -f.z) + 0.2;
    set('waist', 0.62 + 0.1 * stretch, -0.08, 0.03); set('chest', 0.62, -0.06, -0.05); set('neck', -0.7 - 0.12 * stretch, -0.04, 0.05);
    set('shoulderL', -0.05, 0, 0.12); set('shoulderR', 0.05, 0, -0.1);
    set('thighL', -0.5, 0, 0.05); set('shinL', 0.7); set('thighR', 0.25, 0, -0.04); set('shinR', 0.35);
    // 턱: 달려들며 벌어지고, 깜빡인 뒤에는 사람이라면 빠졌을 만큼 벌어져 있다
    J.jaw.rotation.x = mix(mix(-0.1, 0.2, rush), 0.3, hold) + (after ? 0.72 : 0) + 0.15 * bite + 0.03 * tremble * wob(118, 67) - 0.05 * hit;

    // ── 얼굴 ── 늘 이쪽을 똑바로 본다. 기울기는 뚝뚝 끊기며 바뀐다
    const tilt = after ? 0.2 : t > 0.6 ? -0.3 : -0.12, nod = after ? -0.42 - 0.15 * bite : 0.05 - 0.1 * hold;
    const look = this._m ||= new THREE.Matrix4(), q = this._q ||= new THREE.Quaternion(), e = this._e ||= new THREE.Euler();
    look.makeBasis(r.clone().negate(), UP, f.clone().negate()); q.setFromRotationMatrix(look);      // +z가 이쪽을 본다. +x(그 사람의 왼쪽)는 화면 오른쪽의 반대가 아니라 오른쪽
    if (look.determinant() < 0) { look.makeBasis(r, UP, f.clone().negate()); q.setFromRotationMatrix(look); }
    q.multiply(new THREE.Quaternion().setFromEuler(e.set(nod + 0.02 * tremble * wob(97, 139), 0.02 * tremble * wob(109, 71), tilt + 0.025 * tremble * wob(88, 131), 'YXZ')));
    head.quaternion.copy(q.premultiply(body.quaternion.clone().invert()).premultiply(L.above(head).invert()));
    // 얼굴의 기준점을 화면 가운데 앞에 놓고, 몸은 거기에 딸려 온다
    const d = bite > 0 ? mix(GAPE, 0, bite) : after ? GAPE : mix(mix(FAR, NEAR, rush), CLOSE, hold), aim = EYES.clone().lerp(MOUTH, after ? 0.8 + 0.3 * bite : 0.5);
    body.position.set(0, 0, 0); body.updateMatrixWorld(true); head.localToWorld(aim);
    body.position.copy(eye).addScaledVector(f, d).addScaledVector(r, after ? 0 : 0.012).addScaledVector(UP, -0.12 * (1 - rush)).sub(aim);
    body.updateMatrixWorld(true);

    // ── 어둠 ── 얼굴 바로 뒤를 따라온다. 시야가 돌아가는 동안 짙어진다
    this.dark.position.copy(eye); this.dark.quaternion.copy(this.to);
    for (const m of this.back) m.position.z = -(d + m.userData.z);
    this.ball.scale.setScalar(max(ROOM, d + 0.2)); this.ball.material.opacity = ease(span(t, 0, M.whip * 0.7)); this.alone(t >= M.whip * 0.7);

    // ── 손 ── 양쪽에서 얼굴을 감싸 쥔다
    const w = (a, b, c) => new THREE.Vector3().addScaledVector(r, a).addScaledVector(UP, b).addScaledVector(f, c), grip = ease(span(t, 0.1, 0.36));
    for (const S of ['L', 'R']) {
      const s = S === 'L' ? 1 : -1, low = S === 'L' ? -0.05 : 0.04;      // 마주 보고 있으니 그 사람의 왼손이 화면 오른쪽
      L.reach(S, {
        at: eye.clone().add(w(s * mix(0.45, after ? 0.29 : 0.28, grip), mix(-0.3, low - (after ? 0.13 : 0.09), grip), mix(0.6, after ? 0.2 : 0.25, grip))),
        palm: w(-s, 0.1, -0.35).normalize(), fingers: w(-s * mix(0.1, 0.45, grip), 0.55, -0.8).normalize(), elbow: [0, -1, 0],
        curl: [0, 1, 2, 3, 4].map((i) => (i === 4 ? [0.1, 0.35, 0.3] : [0.1 + 0.32 * grip + 0.05 * i, 0.3 + 0.35 * grip, 0.25 + 0.25 * grip])),
      });
    }
    body.updateMatrixWorld(true);

    const far = max(0.13, d) + LIGHT.at[2], shut = 1 - span(bite, 0.45, 0.85);      // 입속으로 들어가면 빛도 삼켜진다
    return { fov: mix(mix(this.fov, 84, ease(span(t, 0, 0.3))), 70, ease(span(t, 0.34, 0.75))) + (after ? 8 : 0) + 14 * bite, light: dark ? 0 : LIGHT.glow * far * far * (after ? 1.15 : 1) * shut };
  }
  // 손전등 자리 (flashRig 기준)
  aimLight(flash) { flash.position.set(...LIGHT.at); flash.target.position.set(...LIGHT.aim).add(flash.position); flash.angle = LIGHT.angle; flash.decay = 2; }
}
