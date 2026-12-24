import * as THREE from 'three';
import { Leg, Arm, GrabHand, WRIST, torsoGeometry, faceGeometry, neckGeometry, teethGeometry, FACE } from './figure.js';
import { faceTexture } from './textures.js';

// 교무실 안쪽 구석에 서 있는 괴물. 얼굴이 처음 보이는 자리다.
//   손전등이 꺼져 있는 동안(blackout.js) 문에서 봐서 두 번째 책상부터는 새까만 어둠(shade)이라 보이지 않는다.
//   건전지를 갈고 불을 켜면 어둠이 걷히고, 한 손은 책상 칸막이, 한 손은 벽을 짚은 채 얼굴을 들이밀고 이쪽을 보고 있다.
// 좌표는 교무실 좌표 (office.js: 원점 = 문 반대편 벽의 가운데, +z = 문 쪽). 문은 x가 작은 쪽 끝에 있어서 대각선 구석은 x가 큰 쪽 안쪽이다
const SIZE = new THREE.Vector3(1.1, 1.42, 1.2);                 // intruder.js와 같은 사람
const FEET = { x: 1.6, z: 0.66, yaw: -0.4 }, BEND = 1.12, CROUCH = 0.3, TILT = 0.3;
const SHADE = [[2.55, 0.16], [2.38, 0.2], [2.21, 0.26], [2.04, 0.34], [1.88, 0.45], [1.73, 0.6], [1.58, 1]], EDGE = 2.1;      // 어둠: 문 쪽에서 안으로 갈수록 짙은 막 [z, 진하기]

export class Lurker {
  // desk: 짚을 칸막이 { x: 끝, y: 윗면, z: 가운데 }
  constructor(parent, { W, D, H, desk }) {
    this.parent = parent; parent.updateWorldMatrix(true, false);
    const block = (x, z, hx, hz) => { const v = parent.localToWorld(new THREE.Vector3(x, 0, z)); return { x: v.x, z: v.z, hx: -1, hz, rot: parent.rotation.y, low: true, on: hx }; };
    this.edge = EDGE;                            // 어둠 속으로는 들어가지 못한다
    this.blocks = [block(0, this.edge, W / 2, 0.05), block(1.5, 0.95, 0.5, 0.6)];      // 어둠의 가장자리, 괴물의 몸 (player.colliders에 넣는다)
    this.half = [W / 2, D];
    const root = this.root = new THREE.Group();
    root.userData.dynamic = true; parent.add(root);
    const skin = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.5 }), mesh = (geo, to, mat = skin) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
    const body = this.body = new THREE.Group(); body.scale.copy(SIZE); root.add(body);
    body.position.set(FEET.x, 0, FEET.z); body.rotation.y = FEET.yaw;
    const legs = [-1, 1].map((s) => { const l = new Leg(s, skin); l.mesh.position.set(s * 0.1, 0.9, 0); body.add(l.mesh); return l; });
    const hip = [CROUCH + 0.3, CROUCH - 0.12], knee = [CROUCH * 1.5, CROUCH * 1.8];      // 한 발은 뒤에
    let long = 0;
    legs.forEach((l, i) => { l.pose(-hip[i] + (i ? 0.1 : -0.02), knee[i]); long = Math.max(long, 0.44 * Math.cos(hip[i]) + 0.46 * Math.cos(knee[i] - hip[i])); });
    body.position.y = (long - 0.9) * SIZE.y;
    const torso = this.torso = new THREE.Group(); torso.position.y = 0.9; torso.rotation.set(BEND, 0.05, 0.05); body.add(torso);
    mesh(torsoGeometry(), torso);

    // ── 머리와 얼굴 ──
    const head = this.head = new THREE.Group(); head.position.set(0, 0.635, 0.03); head.rotation.order = 'YXZ'; head.scale.setScalar(1.12); torso.add(head);
    mesh(neckGeometry(), head);
    mesh(faceGeometry(), head, new THREE.MeshStandardMaterial({ map: faceTexture(FACE), roughness: 0.62 }));
    mesh(teethGeometry(), head, new THREE.MeshStandardMaterial({ color: 0x7d745c, roughness: 0.4 }));
    const white = new THREE.MeshStandardMaterial({ color: 0x9c9483, roughness: 0.2, emissive: 0x080706 }), black = new THREE.MeshStandardMaterial({ color: 0x020202, roughness: 0.1 }), ball = new THREE.SphereGeometry(0.0118, 24, 16), dot = new THREE.SphereGeometry(0.0118, 14, 8, 0, Math.PI * 2, 0, 0.2).rotateX(Math.PI / 2).scale(1.012, 1.012, 1.03);
    this.eyes = [-1, 1].map((s) => {
      const e = new THREE.Group(); e.position.set(s * Math.sin(FACE.eye.a) * 0.062, FACE.eye.y - 0.001, 0.006 + Math.cos(FACE.eye.a) * 0.074); e.scale.set(1.12, 0.92, 1.05);
      mesh(ball, e, white).castShadow = false; mesh(dot, e, black).castShadow = false;
      head.add(e); return e;
    });

    // ── 팔과 손 ── 손을 짚을 자리에 먼저 놓고 팔이 그 손목까지 뻗는다. +x가 이 사람의 왼쪽(벽 쪽)
    this.arms = [1, -1].map((s) => {
      const arm = new Arm(s, skin), hand = new GrabHand(skin, { fine: false });
      arm.mesh.position.set(s * 0.25, 0.488, -0.024); torso.add(arm.mesh);
      hand.root.scale.set(s, 1, 1); root.add(hand.root);
      return { arm, hand, s };
    });
    const [wall, edge] = this.arms, set = (h, at, palm, fingers, k) => {      // palm: 손바닥이 향하는 쪽, fingers: 손가락이 향하는 쪽
      const z = palm.clone().normalize(), y = fingers.clone().addScaledVector(z, -fingers.dot(z)).normalize(), x = new THREE.Vector3().crossVectors(y, z);
      h.root.position.copy(at); h.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); h.close(k);
    };
    set(wall.hand, new THREE.Vector3(W / 2 - 0.022, 1.84, 1.4), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.86, 0.5), 0.16);
    set(edge.hand, new THREE.Vector3(desk.x - 0.07, desk.y + 0.022, desk.z - 0.02), new THREE.Vector3(0, -1, 0.12), new THREE.Vector3(-0.22, 0, 1), 0.62);

    // ── 어둠 ──
    const shade = this.shade = new THREE.Group(); shade.userData.dynamic = true; parent.add(shade);
    SHADE.forEach(([z, opacity], i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity, depthWrite: false, fog: false })); m.position.set(0, H / 2, z); m.renderOrder = 20 - i; shade.add(m); });
    this.reset();
    this._t = new THREE.Vector3(); this._v = new THREE.Vector3(); this._q = new THREE.Quaternion();
    parent.updateWorldMatrix(true, true);
    this.lean();
  }

  _block(i, on) { this.blocks[i].hx = on ? this.blocks[i].on : -1; }
  reset() { this.root.visible = this.shade.visible = this.seen = false; this._block(0, false); this._block(1, false); }
  hide() { this.shade.visible = true; this._block(0, true); }                       // 어둠이 깔린다 (아직 그 속에 없다)
  wait() { this.root.visible = true; }                        // 어둠 속에 와서 선다
  show() { this.shade.visible = false; this.seen = true; this._block(0, false); this._block(1, true); }      // 불이 켜졌다
  // 교무실 안에서의 자리 (밖이면 null)
  inside(p) { const v = this.parent.worldToLocal(this._t.set(p.x, 0, p.z)); return Math.abs(v.x) < this.half[0] && v.z > 0 && v.z < this.half[1] - 0.2 ? v : null; }

  get face() { return this.head.localToWorld(new THREE.Vector3(0, 0.13, 0.06)); }

  lean() {                                                    // 팔을 손목까지 뻗는다
    this.root.updateWorldMatrix(true, true);
    for (const { arm, hand, s } of this.arms) {
      const to = this.torso.worldToLocal(hand.root.localToWorld(new THREE.Vector3(0, WRIST, 0))).sub(arm.mesh.position);
      arm.reach(to, new THREE.Vector3(s * 0.9, 0.35, -0.7));
    }
  }

  // eye: 플레이어의 눈 (월드). 눈동자가 먼저, 고개가 천천히 따라온다
  update(dt, eye, snap = false) {
    if (!this.root.visible) return;
    const { head } = this, t = this.torso.worldToLocal(this._t.copy(eye)).sub(head.position);
    const yaw = Math.max(-1.1, Math.min(1.1, Math.atan2(t.x, t.z))), pitch = Math.max(-1.5, Math.min(0.5, -Math.atan2(t.y, Math.hypot(t.x, t.z)) + 0.06)), k = snap ? 1 : 1 - Math.exp(-dt * 1.6);
    head.rotation.y += (yaw - head.rotation.y) * k; head.rotation.x += (pitch - head.rotation.x) * k; head.rotation.z = TILT;
    head.updateWorldMatrix(true, true);
    for (const e of this.eyes) { const v = head.worldToLocal(this._v.copy(eye)).sub(e.position); e.rotation.set(Math.max(-0.5, Math.min(0.5, -Math.atan2(v.y, Math.hypot(v.x, v.z)))), Math.max(-0.6, Math.min(0.6, Math.atan2(v.x, v.z))), 0, 'YXZ'); }
  }
}
