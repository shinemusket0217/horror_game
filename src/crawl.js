import * as THREE from 'three';
import { reachArm, handTurn, bendLeg } from './limbs.js';
// 괴물이 손발로 기는 두 장면 (lurker.js의 몸을 움직인다. 언제 하는지는 hunt.js)
//   climb: 달려오던 힘 그대로 복도의 잔해(cavein.js)를 네 발로 타고 올라가, 뚫린 천장의 남쪽 가장자리를 붙잡고 1-7 쪽 천장 속으로 몸을 끌어 올린다
//   drop: 1-7의 천장을 뚫고(ruin.js, spill.js) 손과 머리부터 나온다. 천장을 짚은 채 노려보다가(hang), 머리부터 바닥으로 쏟아져 내려와 네 발로 선다. 떨어지는 동안 플레이어 쪽으로 몸을 튼다(twist)
//     자리는 pivot을 중심으로 +z를 보는 것으로 적었다. 어디서 어느 쪽을 보고 할지는 start의 frame이 정한다
//   몸통은 때마다 정한 자리를 매끈하게 이어 가고, 손발은 디딘 자리에 붙어 있다가 다음 자리로 옮겨 간다 (팔다리는 거기에 맞춰 굽는다)
// 좌표: 가로·세로는 월드, y는 바닥에서 높이. 잔해에 디디는 자리는 다 무너진 더미의 겉면을 재서 정했다
const { min, max, sin, cos, PI, hypot } = Math, D = PI / 180, clamp = (v, a, b) => min(b, max(a, v)), mix = (a, b, k) => a + (b - a) * k;
const ease = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), HIP = V(0, 1.24, -0.01), X = V(1, 0, 0), Y = V(0, 1, 0), SIDES = ['L', 'R'], sign = (S) => (S === 'L' ? 1 : -1);

// 손: 바닥이나 비탈을 짚기 / 모서리를 위에서 붙잡기 / 천장을 밑에서 받치듯 짚기 / 허공으로 뻗기
const HAND = {
  flat: { palm: [0, -1, 0], fingers: [0, -0.12, 1], elbow: [0.75, 0.45, -0.35], curl: [[0.12, 0.3, 0.25], [0.06, 0.34, 0.3], [0.1, 0.3, 0.3], [0.2, 0.32, 0.25], [0.0, 0.15, 0.2]] },
  grip: { palm: [0, -1, 0.1], fingers: [0, -0.35, 1], elbow: [0.6, -0.75, -0.2], curl: [[0.5, 0.8, 0.5], [0.45, 0.85, 0.55], [0.5, 0.8, 0.5], [0.55, 0.75, 0.45], [0.1, 0.3, 0.3]] },
  roof: { palm: [0, 1, 0], fingers: [0.8, 0.15, 0.6], elbow: [0.9, -0.5, -0.3], curl: [[-0.05, 0.15, 0.2], [-0.1, 0.2, 0.25], [-0.06, 0.18, 0.2], [0.02, 0.2, 0.2], [-0.1, 0.05, 0.1]] },
  claw: { palm: [0, -0.75, 0.6], fingers: [0, 0.1, 1], elbow: [0.9, 0.3, -0.3], curl: [[-0.05, 0.45, 0.4], [-0.1, 0.5, 0.45], [-0.04, 0.42, 0.4], [0.05, 0.45, 0.35], [-0.2, 0.2, 0.3]] },
};      // 방향은 몸이 향한 쪽이 +z, 왼쪽이 +x일 때. 오른손은 좌우를 뒤집는다

// 장면마다: hip [때, x, y, z] · turn [때, 몸이 향한 쪽, 앞으로 숙인 각도(90 = 엎드림, 180 = 거꾸로), 기울기] (도) · bend [때, 허리, 가슴, 목] · 손발 [떼는 때, 닿는 때, x, y, z, 드는 높이, { 손 모양 | 발목 각도 }]
// y는 손목과 발목의 높이다 (손은 겉면에서 0.05, 발은 0.1 위). hit: 닿을 때 나는 소리의 세기
export const CLIMB = {
  time: 2.3, blend: 0.16, gone: 2.12, rate: 1.2,          // gone: 다 들어가 보이지 않는 때, rate: 이만큼 빠르게 돌린다
  hip: [[0.25, 74.62, 1.06, 58.62], [0.5, 74.08, 1.5, 58.6], [0.78, 73.52, 1.92, 58.64], [1.02, 73.12, 2.18, 58.82], [1.28, 72.92, 2.44, 59.26], [1.5, 72.86, 2.82, 59.62], [1.75, 72.85, 3.38, 60.12], [2.0, 72.85, 3.58, 60.95], [2.3, 72.85, 3.6, 62.2]],
  turn: [[0.25, -90, 34, 0], [0.5, -92, 52, 5], [0.78, -84, 50, -6], [1.02, -58, 34, 4], [1.28, -14, 12, 3], [1.5, 0, 8, -3], [1.75, 0, 34, 4], [2.0, 0, 78, 0], [2.3, 0, 90, 0]],
  bend: [[0.25, 0.3, 0.3, -0.5], [0.5, 0.18, 0.16, -0.6], [0.9, 0.12, 0.1, -0.5], [1.28, 0.05, 0, -0.35], [1.6, 0.35, 0.3, -0.4], [2.0, 0.1, 0.1, -0.5]],
  L: [[0.0, 0.2, 73.95, 1.06, 58.98, 0.18, { hit: 1 }], [0.42, 0.64, 73.02, 1.75, 59.0, 0.2, { hit: 0.8 }], [0.98, 1.3, 73.12, 3.2, 60.34, 0.1, { hand: 'grip', hit: 0.9 }], [2.0, 2.2, 73.0, 3.3, 61.6, 0]],
  R: [[0.12, 0.38, 73.62, 1.34, 58.3, 0.22, { hit: 0.8 }], [0.6, 0.84, 72.98, 1.98, 58.28, 0.18, { hit: 0.8 }], [1.0, 1.18, 72.58, 3.2, 60.34, 0.12, { hand: 'grip', hit: 1 }], [1.95, 2.15, 72.6, 3.3, 61.6, 0]],
  footL: [[0.18, 0.44, 74.14, 0.96, 58.84, 0.16, { pitch: 0.7, hit: 0.7 }], [0.66, 0.92, 73.34, 1.42, 58.8, 0.2, { pitch: 0.55, hit: 0.6 }], [1.06, 1.36, 73.08, 1.74, 59.22, 0.16, { pitch: 0.4, hit: 0.5 }], [1.52, 1.86, 73.02, 2.55, 60.0, 0, { pitch: 1.2 }], [1.86, 2.2, 72.97, 3.35, 60.85, 0, { pitch: 1.5 }]],
  footR: [[0.0, 0.26, 74.42, 0.32, 58.42, 0.14, { pitch: 0.6, hit: 0.8 }], [0.46, 0.72, 73.62, 1.35, 58.45, 0.2, { pitch: 0.6, hit: 0.6 }], [0.9, 1.14, 72.66, 1.9, 59.12, 0.18, { pitch: 0.4, hit: 0.6 }], [1.6, 1.95, 72.72, 2.75, 60.1, 0, { pitch: 1.2 }], [1.95, 2.28, 72.74, 3.35, 61.0, 0, { pitch: 1.5 }]],
};
export const DROP = {
  pivot: [75.2, 65.35], twist: [1.06, 1.5],
  time: 2.5, blend: 0, hang: 1.0, fall: 1.1, land: 1.5, free: 2.05,             // hang: 매달려 기다리는 때, fall: 떨어지기 시작하는 때, land: 바닥을 치는 때, free: 걸음(rise.js)으로 넘어가기 시작하는 때
  hip: [[0, 74.98, 3.1, 63.85], [0.22, 74.98, 3.1, 64.3], [0.45, 74.99, 3.02, 64.8], [0.7, 75.0, 2.84, 64.92], [1.0, 75.02, 2.8, 64.94], [1.22, 75.18, 2.62, 65.08], [1.48, 75.42, 1.72, 65.3], [1.66, 75.52, 0.84, 65.42], [1.82, 75.56, 0.6, 65.5], [2.05, 75.6, 0.72, 65.6], [2.3, 75.64, 0.92, 65.75], [2.5, 75.66, 1.0, 65.85]],
  turn: [[0, 0, 92, 0], [0.22, 0, 94, 0], [0.45, 4, 108, 4], [0.7, 6, 116, -5], [1.0, 6, 112, 0], [1.22, 12, 136, 6], [1.48, 20, 130, 4], [1.66, 22, 100, -4], [1.82, 22, 84, 3], [2.05, 20, 64, 0], [2.3, 16, 36, 0], [2.5, 14, 14, 0]],
  bend: [[0, 0, 0, -0.2], [0.22, 0.2, 0.15, -0.3], [0.45, 0.6, 0.2, -0.7], [0.7, 0.62, 0.12, -0.85], [1.0, 0.5, 0.1, -0.8], [1.25, 0.05, -0.1, -0.7], [1.5, 0, -0.1, -0.75], [1.68, -0.12, -0.15, -0.6], [1.85, -0.18, -0.2, -0.6], [2.1, 0, 0, -0.5], [2.5, 0.2, 0.25, -0.35]],
  jaw: [[0.38, 0], [0.55, 0.5], [0.95, 0.42], [1.2, 0.12], [1.5, 0.3], [2.2, 0.05]],
  L: [[0.0, 0.2, 75.55, 2.645, 65.36, 0, { hand: 'roof', hit: 1 }], [1.06, 1.46, 75.86, 0.06, 65.98, 0, { hit: 1.2 }], [1.98, 2.2, 75.95, 0.35, 66.0, 0.05]],
  R: [[0.16, 0.42, 74.86, 2.2, 65.8, 0, { hand: 'claw' }], [0.5, 0.9, 75.16, 1.74, 65.94, 0, { hand: 'claw' }], [1.1, 1.5, 75.34, 0.06, 66.12, 0, { hit: 1.2 }], [2.0, 2.25, 75.3, 0.4, 66.0, 0.05]],
  footL: [[0, 0.45, 75.14, 3.0, 63.98, 0, { pitch: 1.5 }], [1.02, 1.28, 75.14, 3.0, 64.5, 0, { pitch: 1.6 }], [1.28, 1.52, 75.46, 1.85, 64.75, 0, { pitch: 1.6 }], [1.52, 1.72, 75.82, 0.14, 64.82, 0.1, { pitch: 0.9, hit: 1 }], [2.02, 2.3, 75.78, 0.1, 65.6, 0.12, { pitch: 0.2, hit: 0.6 }]],
  footR: [[0, 0.45, 74.86, 3.02, 63.96, 0, { pitch: 1.5 }], [1.06, 1.32, 74.96, 3.02, 64.5, 0, { pitch: 1.6 }], [1.32, 1.58, 75.3, 1.75, 64.7, 0, { pitch: 1.6 }], [1.58, 1.8, 75.36, 0.14, 64.74, 0.1, { pitch: 0.9, hit: 0.9 }], [2.2, 2.46, 75.48, 0.1, 66.0, 0.12, { pitch: 0.1, hit: 0.6 }]],
};
const RUNUP = 75.4;                        // 엉덩이가 여기 왔을 때가 climb의 0초
const PLAN = { climb: CLIMB, drop: DROP };

// 때마다 적은 값들을 멈칫거리지 않게 이어 준다 (세제곱 곡선). v0: 처음의 빠르기
function curve(keys, t, i, v0 = null) {
  const n = keys.length; if (t <= keys[0][0]) return keys[0][i]; if (t >= keys[n - 1][0]) return keys[n - 1][i];
  let k = 0; while (t > keys[k + 1][0]) k++;
  const slope = (j) => (j <= 0 ? v0 ?? 0 : j >= n - 1 ? 0 : (keys[j + 1][i] - keys[j - 1][i]) / (keys[j + 1][0] - keys[j - 1][0]));
  const [a, b] = [keys[k], keys[k + 1]], h = b[0] - a[0], u = (t - a[0]) / h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a[i] + (u3 - 2 * u2 + u) * h * slope(k) + (3 * u2 - 2 * u3) * b[i] + (u3 - u2) * h * slope(k + 1);
}

export class Crawl {
  // wob: 흔들림 (wobble.js) · hit(pos, 세기, 'hand' | 'foot', 장면): 손발이 닿았다 (월드)
  constructor(lurker, wob, { hit } = {}) { this.lurker = lurker; this.wob = wob; this.onHit = hit; this.on = false; this.kept = {}; for (const n in lurker.joint) this.kept[n] = new THREE.Quaternion(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); }

  // 지금 몸의 자세에서 시작한다 (drop은 천장 속에서 새로 시작한다). speed: 몸이 움직이던 빠르기 (월드, 초속 m) · frame: 적어 둔 자리를 옮겨서 한다 { x, z: pivot이 놓일 자리, yaw: +z가 향할 쪽 }
  start(name, speed = { x: 0, z: 0 }, frame = null) {
    this.frame = frame && { ...frame, to: frame.yaw }; this.age = 0;
    const { body, joint: J, root } = this.lurker, P = this.plan = PLAN[name], Rx = root.position.x, Rz = root.position.z, from = (n) => { const v = root.worldToLocal(J[n].getWorldPosition(V())); return [v.x + Rx, v.y, v.z + Rz]; };
    this.name = name; this.on = true; this.speed = speed; this.twist = { L: {}, R: {} };
    const fresh = name === 'drop', wrap = (a) => Math.atan2(sin(a), cos(a)) / D, at = fresh ? null : from('hips'), t0 = this.t = this.t0 = fresh ? 0 : -max(0, (at[0] - RUNUP) / max(2, hypot(speed.x, speed.z)));      // 조금 멀리서 시작하면 그만큼 더 달려온다
    this.hip = fresh ? P.hip : [[t0, ...at], ...P.hip]; this.turn = fresh ? P.turn : [[t0, wrap(body.rotation.y), 0, 0], ...P.turn]; this.bend = fresh ? P.bend : [[t0, J.waist.rotation.x, J.chest.rotation.x, J.neck.rotation.x], ...P.bend];
    this.at0 = {}; for (const S of SIDES) { this.at0[S] = fresh ? [P.hip[0][1] + sign(S) * 0.2, 3.0, P.hip[0][3] + 1.1] : from('hand' + S); this.at0['foot' + S] = fresh ? [P.hip[0][1] + sign(S) * 0.12, 3.0, P.hip[0][3] - 0.95] : from('foot' + S); }
    this.keep();
  }
  stop() { this.on = false; }
  // frame만큼 튼 각도 / 적어 둔 자리 → 월드 / 떨어지면서 이쪽으로 몸을 튼다
  get angle() { const F = this.frame; return F ? F.yaw + Math.atan2(sin(F.to - F.yaw), cos(F.to - F.yaw)) * ease(this.t, ...this.plan.twist) : 0; }
  map(x, z) { const F = this.frame; if (!F) return [x, z]; const [px, pz] = this.plan.pivot, c = cos(this.angle), s = sin(this.angle); return [F.x + (x - px) * c + (z - pz) * s, F.z - (x - px) * s + (z - pz) * c]; }
  // 지금의 자세를 적어 둔다 / 적어 둔 자세에서 지금 자세로 k만큼 (0~1)
  keep() { const { joint, body } = this.lurker; for (const n in joint) this.kept[n].copy(joint[n].quaternion); (this.bodyAt ||= V()).copy(body.position); (this.bodyTurn ||= new THREE.Quaternion()).copy(body.quaternion); }
  blend(k, whole = false) {
    const { joint, body } = this.lurker; if (k >= 1) return;
    for (const n in joint) joint[n].quaternion.copy(this._q.copy(this.kept[n]).slerp(joint[n].quaternion, k));
    if (whole) { body.position.lerpVectors(this.bodyAt, body.position, k); body.quaternion.copy(this._q.copy(this.bodyTurn).slerp(body.quaternion, k)); }
  }

  // 손발이 지금 있을 자리. n: 'L' 'R'(손) 'footL' 'footR'
  limb(n, t) {
    let p = this.at0[n], o = {}, q = o, u = 1;
    for (const [a, b, x, y, z, lift, more = {}] of this.plan[n]) {
      if (t < a) break;
      q = o; o = more; u = (t - a) / (b - a); if (u >= 1) { p = [x, y, z]; u = 1; continue; }
      const k = u * u * (3 - 2 * u); p = [mix(p[0], x, k), mix(p[1], y, k) + lift * sin(PI * u), mix(p[2], z, k)]; break;
    }
    const [x, z] = this.map(p[0], p[2]); return { p: [x, p[1], z], was: q, now: o, u };
  }

  // dt초 뒤의 자세로 (고개는 lurker.update가 돌린다). held: 동작은 멈춘 채 떨기만 한다
  update(dt, held = false) {
    if (!this.on) return;
    const { lurker: L, plan: P } = this, { body, joint: J, root } = L, was = this.t, t = held ? this.t : (this.t += dt), age = this.age += dt, wob = this.wob, set = (n, x, y = 0, z = 0) => J[n].rotation.set(x, y, z);
    for (const n of ['L', 'R', 'footL', 'footR']) for (const [, b, x, y, z, , o] of P[n]) if (o?.hit && was < b && t >= b) { const s = sign(n.slice(-1)); wob.kick(-s * 1.1 * o.hit, (n.length > 1 ? 0.5 : 1.3) * o.hit); const [hx, hz] = this.map(x, z); this.onHit?.(V(hx, y + root.position.y, hz), o.hit, n.length > 1 ? 'foot' : 'hand', this.name); }
    const head = J.head.quaternion.clone(); L.rest(); J.head.quaternion.copy(head);      // 고개는 lurker.strain이 이어서 돌린다
    J.jaw.rotation.x = P.jaw ? curve(P.jaw, t, 1) + 0.03 * sin(age * 71) * ease(curve(P.jaw, t, 1), 0.1, 0.3) : 0;
    const o = wob.update(dt, 0.8, this.name === 'drop' ? ease(t, 0.4, 0.8) * (1 - ease(t, 1, 1.1)) : 0); L.tilt = o.neck[2] * 0.6;
    const { turn, bend, hip } = this, R = root.position, v = this.speed, yaw = curve(turn, t, 1) * D + this.angle, [hx, hz] = this.map(curve(hip, t, 1, v.x), curve(hip, t, 3, v.z));
    body.quaternion.setFromAxisAngle(Y, yaw).multiply(this._q.setFromAxisAngle(X, curve(turn, t, 2) * D)).multiply(this._q.setFromAxisAngle(V(0, 0, 1), curve(turn, t, 3) * D));
    body.position.set(hx - R.x, curve(hip, t, 2), hz - R.z).sub(HIP.clone().applyQuaternion(body.quaternion));
    set('waist', curve(bend, t, 1) + o.waist[0], o.waist[1], o.waist[2]); set('chest', curve(bend, t, 2) + o.chest[0], o.chest[1], o.chest[2]); set('neck', curve(bend, t, 3) + o.neck[0] * 0.5, o.neck[1] * 0.5, o.neck[2] * 0.5);
    root.updateWorldMatrix(true, false); body.updateMatrixWorld(true);
    const inv = body.quaternion.clone().invert(), local = (d) => d.clone().applyQuaternion(inv), to = (p) => local(V(p[0] - R.x, p[1], p[2] - R.z).sub(body.position)), face = (d, s) => V(d[0] * s, d[1], d[2]).normalize().applyAxisAngle(Y, yaw);

    for (const S of SIDES) {
      const s = sign(S), { p, was: a, now: b, u } = this.limb('foot' + S, t), k = ease(u, 0, 1), pitch = mix(a.pitch ?? 0.3, b.pitch ?? 0.3, k);
      const low = curve(turn, t, 2) * D, out = ease(low, 0.5, 1.3);      // 엎드릴수록 무릎이 옆으로 벌어진다
      bendLeg(body, J, S, to(p), inv.clone().multiply(new THREE.Quaternion().setFromEuler(this._e.set(pitch, yaw + s * (0.12 + 0.35 * out), 0, 'YXZ'))), V(s * mix(0.12, 1, out), 0, mix(1, 0.35, out)));
    }
    for (const S of SIDES) {
      const s = sign(S), { p, was: a, now: b, u } = this.limb(S, t), A = HAND[a.hand || 'flat'], B = HAND[b.hand || 'flat'], k = ease(u, 0.1, 0.9), loose = sin(PI * clamp(u, 0, 1)) * 0.3, m = (n) => face(A[n], s).lerp(face(B[n], s), k).normalize();
      reachArm(body, J, S, { at: to(p), hand: handTurn(S, local(m('fingers')), local(m('palm'))), elbow: local(m('elbow')), hinge: true, last: this.twist[S] });
      L.curl(S, A.curl.map((c, i) => c.map((w, j) => mix(w, B.curl[i][j], k) * (1 - loose))));
    }
    if (t < this.t0 + P.blend) this.blend(ease(t, this.t0, this.t0 + P.blend));
    body.updateMatrixWorld(true);
    if (t >= P.time) this.on = false;
  }
}
