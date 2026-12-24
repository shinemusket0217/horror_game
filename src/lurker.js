import * as THREE from 'three';
// 교무실의 괴물. 얼굴이 처음 보이는 자리다.
//   손전등이 꺼져 있는 동안(blackout.js) 문에서 봐서 책상부터 안쪽은 새까만 어둠(shade)이라 보이지 않는다.
//   건전지를 갈고 불을 켜면 어둠이 걷히고, 바로 코앞에 얼굴이 있다. 통로에 서서 한 손은 책상 칸막이, 한 손은 벽을 짚고
//   건전지 상자 위로 허리를 깊이 숙여 이쪽을 들여다보고 있다. 몸은 stranger.js
//   얼굴이 코앞에 오도록, 건전지를 가는 동안 플레이어를 정해진 자리(spot)로 다가서게 하고 불을 켤 때까지 거기 세워 둔다 (main.js)
//   들킨 뒤에는 짚었던 손을 떼고 천천히 몸을 일으키며 걸어 나온다 (rise.js)
//   놀래키려는 자세가 아니다. 저게 뭔지 들여다보는 것이라 팔과 어깨에 힘이 없고, 고개는 처음부터 조금 기울어 있다
// 좌표는 교무실 좌표 (office.js: 원점 = 문 반대편 벽의 가운데, +z = 문 쪽). 문은 x가 작은 쪽 끝에 있어서 대각선 구석은 x가 큰 쪽 안쪽이다
const FEET = { x: 1.458, z: 2.373, yaw: -0.72 }, SPOT = { x: 0.5, back: 0.3 }, TILT = 0.26, NOD = -0.04;      // 기울인 고개, 숙인 고개
const BLOCK = { x: 1.25, z: 2.66, r: 0.55 };      // 숙인 몸이 막는 자리
const SHADE = [[3.3, 0.12], [3.2, 0.16], [3.1, 0.26], [3.0, 0.45], [2.9, 1]], EDGE = 3.05;      // 어둠: 문 쪽에서 안으로 갈수록 짙은 막 [z, 진하기]

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const frame = (a, b) => { const x = a.clone().normalize(), z = new THREE.Vector3().crossVectors(x, b).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z)); };
const carry = (a0, b0, a1, b1) => frame(a1, b1).multiply(frame(a0, b0).invert());      // 방향 a0, b0를 a1, b1로 옮기는 회전

export class Lurker {
  // stranger: { body, joint } (stranger.js) · desk: 짚을 칸막이 { x: 끝, y: 윗면, z: 가운데 }
  constructor(parent, { W, D, H, desk, front }, { body, joint, throat }) {
    this.parent = parent; parent.updateWorldMatrix(true, false);
    const block = (x, z, hx, hz) => { const v = parent.localToWorld(new THREE.Vector3(x, 0, z)); return { x: v.x, z: v.z, hx: -1, hz, rot: parent.rotation.y, low: true, on: hx }; };
    this.edge = EDGE;                            // 어둠 속으로는 들어가지 못한다
    this.blocks = [block(0, this.edge, W / 2, 0.05), block(BLOCK.x, BLOCK.z, BLOCK.r, BLOCK.r)];      // 어둠의 가장자리, 괴물의 몸 (player.colliders에 넣는다)
    this.half = [W / 2, D]; this.spot = parent.localToWorld(new THREE.Vector3(SPOT.x, 0, front + SPOT.back));      // 건전지를 갈 때 플레이어가 서는 자리
    this.pose = { feet: FEET, waist: [0.636, -0.05, 0.02], chest: [0.734, 0.02, -0.04], neck: [-0.75, 0.05, 0.1], elbow: { L: [0.55, -0.6, -0.6], R: [-0.45, 0.8, -0.4] },
      legs: { L: [-0.74, 0.884, -0.144, 0.21], R: [-0.53, 1.04, -0.51, 0.01] } };      // 다리: [넓적다리, 무릎, 발목, 바깥으로 벌림]. 무릎을 굽힌 만큼 허리를 펴서 얼굴이 코앞에 오게 맞췄다
    const root = this.root = new THREE.Group();
    root.userData.dynamic = true; parent.add(root);
    this.body = body; this.joint = joint; this.head = joint.head; this.throat = throat; this.scene = body.parent;
    this.hold = {      // 짚을 자리. at: 손목, palm: 손바닥이 향하는 쪽, fingers: 손가락이 향하는 쪽, curl: 마디마다 굽히는 각도 (검지 → 새끼, 엄지)
      L: { at: new THREE.Vector3(W / 2 - 0.045, 1.48, 2.84), palm: X.clone(), fingers: new THREE.Vector3(0, 0.88, 0.46), curl: [[-0.1, -0.05, 0.2], [0.02, 0.0, 0.22], [-0.05, 0.08, 0.25], [0.0, 0.05, 0.2], [0.1, 0, 0.1]] },
      R: { at: new THREE.Vector3(0.27, desk.y + 0.055, desk.z - 0.13), palm: new THREE.Vector3(0, -1, 0.05), fingers: new THREE.Vector3(-0.12, -0.12, 1), curl: [[0.35, 0.75, 0.3], [0.3, 0.95, 0.35], [0.42, 0.8, 0.4], [0.3, 0.9, 0.3], [-0.1, 0.3, 0.3]] },
    };

    // ── 어둠 ──
    const shade = this.shade = new THREE.Group(); shade.userData.dynamic = true; parent.add(shade);
    SHADE.forEach(([z, opacity], i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity, depthWrite: false, fog: false })); m.position.set(0, H / 2, z); m.renderOrder = 20 - i; shade.add(m); });
    this._t = new THREE.Vector3(); this._q = new THREE.Quaternion();
    this.reset();
  }

  // ── 자세 ── 관절의 회전은 서 있을 때를 0으로 잰다 (축은 서 있는 몸의 축)
  rest() { for (const k in this.joint) this.joint[k].quaternion.identity(); this.body.position.set(0, 0, 0); this.body.rotation.set(0, 0, 0); }
  lean() {
    const { body, joint: J, root } = this, turn = (n, x, y = 0, z = 0) => J[n].rotation.set(x, y, z);
    this.rest(); root.add(body); body.visible = true;
    const P = this.pose; body.position.set(P.feet.x, 0, P.feet.z); body.rotation.y = P.feet.yaw;
    turn('waist', ...P.waist); turn('chest', ...P.chest); turn('neck', ...P.neck);        // 허리를 깊이 숙이고 목을 앞으로 뺀다
    turn('shoulderL', -0.05, 0, 0.1); turn('shoulderR', 0.05, 0, 0.06);
    for (const [S, s] of [['L', 1], ['R', -1]]) { const [a, b, c, out] = P.legs[S]; turn('thigh' + S, a, 0, s * out); turn('shin' + S, b); turn('foot' + S, c); }
    root.updateWorldMatrix(true, true);
    const low = Math.min(...['footL', 'footR'].map((n) => root.worldToLocal(J[n].getWorldPosition(new THREE.Vector3())).y)); body.position.y = 0.08 - low;
    root.updateWorldMatrix(true, true);
    for (const S of ['L', 'R']) this.reach(S, this.hold[S]);
    root.updateWorldMatrix(true, true);
  }
  // 손목을 at에 두고 팔을 뻗는다 (root 좌표)
  reach(S, { at, palm, fingers, curl, elbow = this.pose.elbow[S] }) {
    const { joint: J, body } = this, s = S === 'L' ? 1 : -1, arm = J['arm' + S], fore = J['fore' + S], hand = J['hand' + S], u0 = fore.position.clone(), f0 = hand.position.clone(), a = u0.length(), b = f0.length();
    const inv = body.quaternion.clone().invert(), local = (v) => v.clone().applyQuaternion(inv);                 // root의 방향 → 몸의 방향
    const from = body.worldToLocal(arm.getWorldPosition(new THREE.Vector3())), to = local(at.clone().sub(body.position)).sub(from), d = Math.min(to.length(), (a + b) * 0.998); to.normalize();
    const pole = new THREE.Vector3(...elbow); pole.addScaledVector(to, -pole.dot(to)).normalize();   // 팔꿈치가 나가는 쪽
    const c = (a * a + d * d - b * b) / (2 * a * d), up = to.clone().multiplyScalar(c * a).addScaledVector(pole, Math.sqrt(Math.max(0, 1 - c * c)) * a), low = to.clone().multiplyScalar(d).sub(up);
    const turn = (j, q) => { j.quaternion.copy(this.above(j).invert().multiply(q)); j.updateWorldMatrix(false, false); };
    const swing = (q, v, w) => new THREE.Quaternion().setFromUnitVectors(v.clone().normalize().applyQuaternion(q), w).multiply(q), spin = (ax, a, q) => new THREE.Quaternion().setFromAxisAngle(ax, a).multiply(q);
    const u = up.clone().normalize(), l = low.clone().normalize(), qh = carry(new THREE.Vector3(0, -1, 0), new THREE.Vector3(-s, 0, 0), local(fingers), local(palm)), qa = swing(this.above(arm), u0, u), qf = swing(qa, f0, l);
    // 손바닥을 맞추느라 비트는 각도를 어깨, 팔꿈치, 손목이 셋으로 나눈다. 한 관절에 몰리면 살이 꼬여 뒤집힌다
    const rel = qh.clone().multiply(qf.clone().invert()), tw = 2 * Math.atan2(rel.x * l.x + rel.y * l.y + rel.z * l.z, rel.w), t = Math.atan2(Math.sin(tw), Math.cos(tw)) / 3;
    turn(arm, spin(u, t, qa)); turn(fore, spin(l, 2 * t, qf)); turn(hand, qh);
    this.curl(S, curl);
  }
  curl(S, c) { const s = S === 'L' ? 1 : -1; c.forEach((c3, i) => c3.forEach((k, j) => this.joint[`f${i}${j + 1}${S}`].quaternion.setFromAxisAngle(i === 4 ? X : Z, i === 4 ? -k : -s * k))); }
  // 관절 위쪽까지의 회전 (몸의 방향에서)
  above(j) { const q = new THREE.Quaternion(); for (let p = j.parent; p && p !== this.body; p = p.parent) q.premultiply(p.quaternion); return q; }
  // 서 있는 모습 구경하기 (H 패널): 월드의 p에서 yaw 쪽을 본다
  stand(p, yaw) { this.rest(); this.head.rotation.x = NOD + 0.22; this.scene.add(this.body); this.body.position.copy(p); this.body.rotation.y = yaw; this.body.visible = this.standing = true; }

  // 몸이 막는 자리를 옮긴다 (교무실 좌표)
  moveBlock(x, z, r) { const b = this.blocks[1], v = this.parent.localToWorld(this._t.set(x, 0, z)); b.x = v.x; b.z = v.z; if (b.hx > 0) b.hx = b.hz = r; }
  _block(i, on) { this.blocks[i].hx = on ? this.blocks[i].on : -1; }
  reset() { this.standing = false; this.lean(); this.moveBlock(BLOCK.x, BLOCK.z, 0); this.blocks[1].hz = BLOCK.r; this.root.visible = this.shade.visible = this.seen = false; this._block(0, false); this._block(1, false); }
  hide() { this.shade.visible = true; this._block(0, true); }                       // 어둠이 깔린다
  show() { this.shade.visible = false; this.root.visible = this.seen = true; this._block(0, false); this._block(1, true); }      // 불이 켜진 그 순간에 나타난다 (켜기 전에는 희미하게도 보이면 안 된다)
  // 교무실 안에서의 자리 (밖이면 null)
  inside(p) { const v = this.parent.worldToLocal(this._t.set(p.x, 0, p.z)); return Math.abs(v.x) < this.half[0] && v.z > 0 && v.z < this.half[1] - 0.2 ? v : null; }

  get face() { return this.head.localToWorld(new THREE.Vector3(0, 0.03, 0.18)); }

  // eye: 플레이어의 눈 (월드). 고개를 기울인 채 얼굴만 천천히 따라온다. 목이 뻣뻣해서 많이 돌리지는 못한다
  update(dt, eye, snap = false) {
    if (this.standing || !(this.root.visible || snap)) return;
    const { head, body } = this, t = body.worldToLocal(this._t.copy(eye)).sub(body.worldToLocal(head.getWorldPosition(new THREE.Vector3()))), clamp = (v, a) => Math.max(-a, Math.min(a, v));
    const yaw = clamp(Math.atan2(t.x, t.z), 0.9), pitch = clamp(NOD - Math.atan2(t.y - 0.04, Math.hypot(t.x, t.z)), 0.75);
    this._q.setFromEuler(new THREE.Euler(pitch, yaw, TILT, 'YXZ')).premultiply(this.above(head).invert());
    if (snap) head.quaternion.copy(this._q); else head.quaternion.slerp(this._q, 1 - Math.exp(-dt * 1.6));
  }
}
