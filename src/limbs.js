import * as THREE from 'three';
// 괴물(stranger.js)의 팔다리를 굽히는 셈. 교무실의 괴물(lurker.js, rise.js)과 1-11의 검은 사람(intruder.js)이 같이 쓴다
// 자리와 방향은 모두 몸(body)의 좌표. S: 'L' = 왼쪽(+x), 'R' = 오른쪽
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const frame = (a, b) => { const x = a.clone().normalize(), z = new THREE.Vector3().crossVectors(x, b).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z)); };
const carry = (a0, b0, a1, b1) => frame(a1, b1).multiply(frame(a0, b0).invert());      // 방향 a0, b0를 a1, b1로 옮기는 회전
const swing = (q, v, w) => new THREE.Quaternion().setFromUnitVectors(v.clone().normalize().applyQuaternion(q), w).multiply(q);
const spin = (ax, a, q) => new THREE.Quaternion().setFromAxisAngle(ax, a).multiply(q);
const turn = (body, j, q) => { j.quaternion.copy(above(body, j).invert().multiply(q)); j.updateWorldMatrix(false, false); };

// 관절 위쪽까지의 회전 (몸의 방향에서)
export function above(body, j) { const q = new THREE.Quaternion(); for (let p = j.parent; p && p !== body; p = p.parent) q.premultiply(p.quaternion); return q; }

// 손이 늘어뜨린 채일 때(손가락 아래, 손바닥 몸 쪽)에서 fingers, palm 쪽으로 도는 회전
export const handTurn = (S, fingers, palm) => carry(new THREE.Vector3(0, -1, 0), new THREE.Vector3(S === 'L' ? -1 : 1, 0, 0), fingers, palm);

// 손목을 at에 두고 팔을 뻗는다. elbow: 팔꿈치가 나가는 쪽, hand: 손의 회전 (handTurn)
// last: 움직이는 팔은 비튼 각도를 여기 적어 두고 이어 간다 (반 바퀴를 넘는 순간 반대로 풀리며 튀지 않게)
// hinge: 팔꿈치가 접히는 쪽(오금)이 아래팔을 향하도록 위팔을 먼저 돌린다. 손을 비트느라 팔꿈치가 옆이나 뒤로 꺾여 보이지 않게
export function reachArm(body, J, S, { at, hand: qh, elbow, last, hinge }) {
  const arm = J['arm' + S], fore = J['fore' + S], hand = J['hand' + S], u0 = fore.position, f0 = hand.position, a = u0.length(), b = f0.length();
  const from = body.worldToLocal(arm.getWorldPosition(new THREE.Vector3())), to = at.clone().sub(from), d = Math.min(to.length(), (a + b) * 0.998); to.normalize();
  const pole = elbow.clone(); pole.addScaledVector(to, -pole.dot(to)).normalize();
  const c = (a * a + d * d - b * b) / (2 * a * d), up = to.clone().multiplyScalar(c * a).addScaledVector(pole, Math.sqrt(Math.max(0, 1 - c * c)) * a), low = to.clone().multiplyScalar(d).sub(up);
  const u = up.clone().normalize(), l = low.clone().normalize(); let qa = swing(above(body, arm), u0, u);
  if (hinge) {
    const bend = l.clone().addScaledVector(u, -l.dot(u)), front = Z.clone().applyQuaternion(qa); front.addScaledVector(u, -front.dot(u));
    qa = spin(u, Math.atan2(new THREE.Vector3().crossVectors(front, bend).dot(u), front.dot(bend)) * Math.min(1, bend.length() * 3), qa);
  }
  const qf = swing(qa, f0, l);
  // 손바닥을 맞추느라 비트는 각도를 어깨, 팔꿈치, 손목이 셋으로 나눈다. 한 관절에 몰리면 살이 꼬여 뒤집힌다
  const rel = qh.clone().multiply(qf.clone().invert()), tw = 2 * Math.atan2(rel.x * l.x + rel.y * l.y + rel.z * l.z, rel.w), from0 = last?.tw ?? 0, t = (from0 + Math.atan2(Math.sin(tw - from0), Math.cos(tw - from0))) / 3;
  if (last) last.tw = t * 3;
  turn(body, arm, spin(u, hinge ? Math.max(-0.5, Math.min(0.5, t * 0.6)) : t, qa)); turn(body, fore, spin(l, 2 * t, qf)); turn(body, hand, qh);
}
// 손가락: 마디마다 굽히는 각도 (검지 → 새끼, 엄지)
export function curlHand(J, S, c) { const s = S === 'L' ? 1 : -1; c.forEach((c3, i) => c3.forEach((k, j) => J[`f${i}${j + 1}${S}`].quaternion.setFromAxisAngle(i === 4 ? X : Z, i === 4 ? -k : -s * k))); }

// 발목을 at에 두고 무릎을 앞으로 굽힌다. foot: 발의 회전
export function bendLeg(body, J, S, at, foot, out = null) {      // out: 무릎이 나갈 쪽 (없으면 앞). 넓적다리도 그쪽으로 돌려서 무릎이 제 방향으로만 접힌다
  const thigh = J['thigh' + S], shin = J['shin' + S], ankle = J['foot' + S], a = shin.position.length(), b = ankle.position.length();
  const from = body.worldToLocal(thigh.getWorldPosition(new THREE.Vector3())), to = at.clone().sub(from), d = Math.min(to.length(), (a + b) * 0.999); to.normalize();
  const knee = out ? out.clone() : new THREE.Vector3(S === 'L' ? 0.12 : -0.12, 0, 1); knee.addScaledVector(to, -knee.dot(to)).normalize();
  const c = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))), up = to.clone().multiplyScalar(c * a).addScaledVector(knee, Math.sqrt(1 - c * c) * a), low = to.clone().multiplyScalar(d).sub(up).normalize(); up.normalize();
  let qa = swing(above(body, thigh), shin.position, up);
  if (out) { const front = Z.clone().applyQuaternion(qa), want = knee.addScaledVector(up, -knee.dot(up)); front.addScaledVector(up, -front.dot(up)); qa = spin(up, Math.atan2(new THREE.Vector3().crossVectors(front, want).dot(up), front.dot(want)), qa); }
  turn(body, thigh, qa); turn(body, shin, swing(qa, ankle.position, low)); turn(body, ankle, foot);
}
