import * as THREE from 'three';

// 숨는 곳: 앞벽 왼쪽 구석. 컷신이 시작되면 벽에 걸린 TV가 떨어져 흰 충전함에 비스듬히 걸쳐지고,
// TV 뒤·충전함 옆에 웅크릴 자리가 생긴다. 앞문에서는 TV와 충전함에 가려 안 보이지만,
// 안에서는 TV와 충전함 사이 세모난 틈으로 앞문이 보인다. (좌표는 모두 교실 지역 좌표)

export const TV = { w: 1.9, h: 1.1, d: 0.06, x: -3.4, y: 2.0 };
export const CHARGER = { x0: -3.3, x1: -2.3, h: 1.0, depth: 0.45 };   // 충전함 (교실마다 같은 자리)

const TILT = 0.38;      // 뒤로 기댄 각도 (바닥에서 세운 상태 기준)
const SKEW = 0.07;      // 오른쪽 끝이 앞으로 나온 각도 (틈이 문 쪽으로 벌어지게)
const LEFT = -4.4;      // 떨어진 TV의 왼쪽 끝 (창가 벽 바로 옆)
const LOOSEN = 1.9;     // 나사가 빠지며 덜컥 기울어 매달려 있는 시간 (소리에 돌아볼 틈)
const FALL = 0.55;      // 바닥에 닿을 때까지

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ease = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };

// 다 떨어진 자세: 아래 모서리는 바닥에, 뒷면은 충전함 왼쪽 앞 모서리에 닿는다
function restPose(fz) {
  const c = Math.cos(TILT), s = Math.sin(TILT), cy = Math.cos(SKEW), sy = Math.sin(SKEW);
  const y = TV.h / 2 * c + TV.d / 2 * s;
  const x = LEFT + TV.w / 2 * cy;
  const v = (CHARGER.h - y + TV.d / 2 * s) / c;           // 닿는 점의 TV 세로 위치
  const zc = -v * s - TV.d / 2 * c;
  const u = (CHARGER.x0 - x + zc * sy) / cy;              // 닿는 점의 TV 가로 위치
  const z = fz + CHARGER.depth + 0.004 - (u * sy + zc * cy);
  return { position: new THREE.Vector3(x, y, z), rotation: new THREE.Euler(-TILT, -SKEW, 0, 'YXZ') };
}

// fz: 앞벽 면의 z. onCreak / onCrash: 소리
export function buildHideout(scene, { fz, screen, crack, bracket }) {
  const g = new THREE.Group();
  g.userData.dynamic = true;            // 떨어지므로 정적 메시 병합에서 뺀다
  const home = new THREE.Vector3(TV.x, TV.y, fz + 0.01 + TV.d / 2);
  g.position.copy(home);
  scene.add(g);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(TV.w, TV.h, TV.d), screen);
  panel.castShadow = panel.receiveShadow = true;
  g.add(panel);
  const cr = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), crack);
  cr.position.set(0.3, 0.05, TV.d / 2 + 0.004);
  cr.renderOrder = 1;
  g.add(cr);
  // TV가 떨어진 뒤 벽에 남는 거치대
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.008), bracket);
  plate.position.set(TV.x, TV.y, fz + 0.004);
  scene.add(plate);

  const rest = restPose(fz);
  const qHome = new THREE.Quaternion(), qRest = new THREE.Quaternion().setFromEuler(rest.rotation), q = new THREE.Quaternion(), e = new THREE.Euler();
  let t = -1, landed = false;
  const hideout = {
    group: g,
    collider: { x: rest.position.x, z: rest.position.z, hx: TV.w / 2, hz: 0.24, rot: -SKEW },
    onCreak: () => {}, onCrash: () => {},
    fall() { if (t < 0) { t = 0; this.onCreak(); } },
    settle() { t = 99; landed = true; g.position.copy(rest.position); g.quaternion.copy(qRest); },   // 곧장 떨어진 상태로
    update(dt) {
      if (t < 0 || t > 90) return;
      t += dt;
      if (t < LOOSEN) {
        // 한쪽 나사가 먼저 빠져 기울고, 부르르 떤다
        const k = ease(t / 0.18);
        g.rotation.set(0.05 * k, 0, -0.07 * k + Math.sin(t * 60) * 0.006 * k);
        g.position.set(home.x, home.y - 0.03 * k, home.z + 0.03 * k);
        return;
      }
      const f = (t - LOOSEN) / FALL;
      if (f < 1) {
        // 앞으로 빠지며 떨어진다 (충전함을 뚫고 지나가지 않게 먼저 앞으로 나온다)
        const out = ease(f / 0.55);
        g.position.set(home.x + (rest.position.x - home.x) * f, home.y - 0.03 + (rest.position.y - home.y + 0.03) * f * f, home.z + 0.03 + (rest.position.z - home.z + 0.12) * out - 0.15 * ease((f - 0.6) / 0.4));
        qHome.setFromEuler(e.set(0.05, 0, -0.07));
        g.quaternion.copy(qHome).slerp(qRest, ease(f));
        return;
      }
      if (!landed) { landed = true; this.onCrash(); }
      // 충전함에 부딪혀 몇 번 튕기다 멈춘다 (앞쪽으로만)
      const s = t - LOOSEN - FALL, b = Math.abs(Math.sin(s * 11)) * 0.1 * Math.exp(-s * 5);
      g.position.copy(rest.position);
      g.position.z += b * 0.5;
      g.quaternion.copy(qRest).multiply(q.setFromAxisAngle(_X, b));
      if (s > 1.4) this.settle();
    },
  };
  // 숨는 곳 상호작용 (main.js). TV가 떨어지고 컷신이 끝나면 enabled
  hideout.interactable = {
    kind: 'hide',
    enabled: false,
    label: '숨기',
    hideout,
    position: rest.position.clone(),
    box: new THREE.Box3(new THREE.Vector3(-4.5, 0, fz), new THREE.Vector3(CHARGER.x1, 1.15, fz + 1.0)),
    frame: scene,
    eye: new THREE.Vector3(-3.56, 0.74, fz + 0.5),         // 웅크린 눈 자리 (틈 바로 뒤)
    look: new THREE.Vector3(4.55, 1.4, -3.2),              // 틈새로 바라보는 앞문
    exit: new THREE.Vector3(-3.1, 0, fz + 1.35),           // 나와서 서는 자리
    inside: (x, z) => Math.abs(x) < 4.5 && Math.abs(z) < 4.5,
  };
  return hideout;
}
const _X = new THREE.Vector3(1, 0, 0);
