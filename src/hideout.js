import * as THREE from 'three';
import { GlassBurst } from './glassburst.js';
import { TvStatic } from './tvstatic.js';

// 숨는 곳: 앞벽 왼쪽 구석. 방 조사가 끝나면 벽에 걸린 TV가 삐걱거리기 시작하고(loosen), TV가 시야에 들어오면
// 떨어진다(fall): 똑바로 떨어져 아래 모서리가 흰 충전함 윗면에 부딪히고 → 그 모서리를 축으로 화면 쪽으로 넘어가 →
// 위 모서리가 바닥에 닿으며 충전함 앞에 거꾸로 비스듬히 기대어 선다. 그 뒤와 충전함 옆에 웅크릴 자리가 생기고,
// 앞문에서는 TV와 충전함에 가려 안 보인다. (좌표는 모두 교실 지역 좌표)

export const TV = { w: 1.9, h: 1.1, d: 0.06, x: -3.2, y: 2.0 };
export const CHARGER = { x0: -3.3, x1: -2.3, h: 1.0, depth: 0.45 };   // 충전함 (교실마다 같은 자리)

// ── 숨어서 볼 때의 어둠 (교무실의 괴물을 가리던 막과 같은 것: lurker.js) ── 모두 위로 갈수록 옅은 데서 새까만 데로 이어진다
// 틈 너머: TV 오른쪽 끝에 세운 검은 막. 그 사람의 손전등 높이까지만 보이고 그 위 몸통과 얼굴은 어둠에 묻힌다.
// 손전등이 보이는 높이를 따라 low~high(m) 사이에서 오르내린다. soft: 옅은 데서 새까만 데까지
const DARK = { x: -2.07, low: 0.66, high: 0.84, soft: 0.075, top: 2.6 };
// 틈 안쪽: 충전함과 TV가 맞닿는 위쪽일수록 두 면이 어두워진다 (높이 from~to, 가장 짙은 데가 deep)
const NOOK = { from: 0.42, to: 0.86, deep: 0.96 };

const TILT = 0.38;              // 다 떨어진 뒤 기댄 각도 (바닥에서 세운 상태 기준)
const SKEW = 0.07;              // 오른쪽 끝이 앞으로 나온 각도
const LEFT = -4.0;              // 떨어진 TV의 왼쪽 끝
const TIP_END = Math.PI - TILT; // 화면 쪽으로 넘어간 각도: 0 = 걸려 있을 때, 바닥에 닿으면 TIP_END
const G = 9.8;
const CREAK_EVERY = 4.8;        // 바라보기 전까지 삐걱거리는 간격 (초): 녹음 한 바퀴
const CREAKS = [0.17, 1.39, 2.6, 3.86];     // 그 안에서 '삐걱' 소리가 나는 때. 그때마다 흔들린다

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ease = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;

// 다 떨어진 자세: 한쪽 모서리는 바닥에, 화면은 충전함 왼쪽 앞 모서리에 닿는다
function restPose(fz) {
  const c = Math.cos(TILT), s = Math.sin(TILT), cy = Math.cos(SKEW), sy = Math.sin(SKEW);
  const y = TV.h / 2 * c + TV.d / 2 * s;
  const x = LEFT + TV.w / 2 * cy;
  const v = (CHARGER.h - y + TV.d / 2 * s) / c;           // 닿는 점의 TV 세로 위치
  const zc = -v * s - TV.d / 2 * c;
  const u = (CHARGER.x0 - x + zc * sy) / cy;              // 닿는 점의 TV 가로 위치
  return new THREE.Vector3(x, y, fz + CHARGER.depth + 0.004 - (u * sy + zc * cy));
}

// fz: 앞벽 면의 z
export function buildHideout(scene, { fz, screen, crack, bracket, glass }) {
  const g = new THREE.Group();
  g.userData.dynamic = true;            // 떨어지므로 정적 메시 병합에서 뺀다
  const home = new THREE.Vector3(TV.x, TV.y, fz + 0.01 + TV.d / 2);
  g.position.copy(home);
  scene.add(g);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(TV.w, TV.h, TV.d), screen);
  panel.castShadow = panel.receiveShadow = true;
  g.add(panel);
  const cr = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), crack);
  cr.position.set(0.1, 0.05, TV.d / 2 + 0.004);
  cr.renderOrder = 1;
  g.add(cr);
  const fizz = new TvStatic(g, TV);
  // TV가 떨어진 뒤 벽에 남는 거치대
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.008), bracket);
  plate.position.set(TV.x, TV.y, fz + 0.004);
  scene.add(plate);

  // 파편은 앞벽, 창가 벽, 충전함 속으로 들어가지 않는다
  const burst = new GlassBurst(scene, glass, (p, v) => {
    const wall = p.x > CHARGER.x0 && p.x < CHARGER.x1 && p.y < CHARGER.h ? fz + CHARGER.depth + 0.03 : fz + 0.03;
    if (p.z < wall) { p.z = wall; v.z = Math.abs(v.z) * 0.3; }
    if (p.x < -4.42) { p.x = -4.42; v.x = Math.abs(v.x) * 0.3; }
  });
  const splash = () => {                    // 바닥에 닿은 화면 모서리(위쪽)를 따라 튄다
    g.updateMatrix();
    const [a, b] = [-1, 1].map((s) => new THREE.Vector3(s * TV.w * 0.47, TV.h / 2, TV.d / 2).applyMatrix4(g.matrix).setY(0));
    burst.start(a, b);
  };
  // 아래에서 위로 짙어지는 검은 판: 너비 w, 높이 tall, 아래쪽 soft만큼에서 다 짙어진다
  const shades = new Uint8Array(4 * 64);
  for (let i = 0; i < 64; i++) shades[i * 4 + 3] = 255 * ease(i / 60);
  const fade = new THREE.DataTexture(shades, 1, 64);
  fade.minFilter = fade.magFilter = THREE.LinearFilter; fade.needsUpdate = true;
  const darkness = (parent, w, tall, soft, opacity, order) => {
    const geo = new THREE.PlaneGeometry(w, tall), up = geo.attributes.uv;
    for (let i = 0; i < 4; i++) up.setY(i, up.getY(i) * tall / soft);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: fade, transparent: true, depthWrite: false, fog: false, opacity }));
    m.renderOrder = order; m.userData.dynamic = true; m.visible = false;
    parent.add(m);
    return m;
  };
  const tall = DARK.top - DARK.low, dark = darkness(scene, 2, tall, DARK.soft, 1, 8);      // 빛줄기까지 덮는다
  dark.position.set(DARK.x, 0, fz + 1.02); dark.rotation.y = -Math.PI / 2;
  const rest = restPose(fz);
  // 충전함 앞면, 옆면(숨은 자리 쪽), 거꾸로 선 TV의 화면
  const nook = CHARGER.h - NOOK.from, wide = CHARGER.x1 - CHARGER.x0, lean = 1 / Math.cos(TILT);
  const front = darkness(scene, wide, nook, NOOK.to - NOOK.from, NOOK.deep, 2);
  front.position.set(CHARGER.x0 + wide / 2, NOOK.from + nook / 2, fz + CHARGER.depth + 0.003);
  const side = darkness(scene, CHARGER.depth, nook, NOOK.to - NOOK.from, NOOK.deep, 2);
  side.position.set(CHARGER.x0 - 0.003, NOOK.from + nook / 2, fz + CHARGER.depth / 2); side.rotation.y = -Math.PI / 2;
  const glassy = darkness(g, TV.w, nook * lean, (NOOK.to - NOOK.from) * lean, NOOK.deep, 2);
  glassy.position.set(0, -TV.h / 2 + nook * lean / 2, TV.d / 2 + 0.007); glassy.rotation.z = Math.PI;
  const darks = [dark, front, side, glassy];
  let line = DARK.low;                  // 막이 시작되는 높이
  const euler = new THREE.Euler(0, 0, 0, 'YXZ'), edge = new THREE.Vector3();
  // 자세 = 아래 모서리 가운데(pivot)의 자리 + 넘어간 각도(tip) + 좌우 기울기(roll) + 비틀림(skew)
  const pivotAt = (center, tip, roll, skew) => edge.set(0, -TV.h / 2, 0).applyEuler(euler.set(tip, -skew, roll)).add(center);
  const hit = new THREE.Vector3(), end = pivotAt(rest, TIP_END, 0, SKEW).clone();
  const pivot = new THREE.Vector3(), corner = new THREE.Vector3();
  let mode = 'hung', t = 0, tip = 0, roll = 0, vTip = 0, vRoll = 0, vy = 0, landed = 0;
  function place(skew) {
    g.rotation.copy(euler.set(tip, -skew, roll));
    g.position.copy(pivot).sub(edge.set(0, -TV.h / 2, 0).applyEuler(euler));
    // 기운 채로 닿으면 한쪽 귀퉁이부터 닿는다: 바닥 밑으로 들어간 만큼 들어 올린다
    let low = 0;
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      low = Math.min(low, corner.set(x * TV.w / 2, y * TV.h / 2, z * TV.d / 2).applyEuler(euler).y + g.position.y);
    }
    g.position.y -= low;
  }
  function step(dt) {
    vRoll += (-70 * roll - 7 * vRoll) * dt;
    if (mode === 'drop') {                // 벽에서 빠져 똑바로 떨어진다
      vy -= G * dt;
      pivot.y += vy * dt;
      pivot.z += 0.3 * dt;
      tip += vTip * dt;
      if (pivot.y <= CHARGER.h) {
        pivot.y = CHARGER.h;
        hit.copy(pivot);
        mode = 'tip';
        vy = -0.2 * vy;                   // 살짝 튀어 오르며
        vTip = 1.7;                       // 윗부분이 앞으로 쏠린다
        vRoll += 0.55;
        hideout.onSlam();
      }
    } else {                              // 모서리를 축으로 넘어간다 (막대가 쓰러지는 운동)
      vTip += 1.5 * G / TV.h * Math.sin(tip) * dt;
      tip += vTip * dt;
      vy -= G * dt;
      hop = Math.max(0, hop + vy * dt);
      roll += vRoll * dt;
      if (tip >= TIP_END) {               // 바닥에 닿음: 몇 번 덜컹거리다 멈춘다
        tip = TIP_END;
        if (landed++ === 0) { hideout.onCrash(); vRoll += 0.5; } else if (vTip > 0.7) hideout.onHit(vTip / 6);
        vTip *= -0.24;
        if (vTip > -0.25) vTip = 0;
      }
      const k = ease(tip / TIP_END), out = ease(tip / 1.7);      // 축은 충전함 앞 모서리까지 미끄러져 나온다
      pivot.set(mix(hit.x, end.x, k), mix(hit.y, end.y, out) + hop, mix(hit.z, end.z, out));
    }
  }
  let hop = 0;
  const hideout = {
    group: g,
    collider: { x: rest.x, z: rest.z, hx: TV.w / 2, hz: 0.24, rot: -SKEW },
    onCreak: () => {}, onFizz: () => {}, onSlam: () => {}, onHit: () => {}, onCrash: () => {},
    get mode() { return mode; },
    // 숨어 있는 동안만 어둡다. torch: 그 사람의 손전등 자리 (교실 지역 좌표, 없으면 null)
    shade(on) { for (const m of darks) m.visible = on; line = DARK.low; dark.position.y = line + tall / 2; },
    follow(torch, dt) {
      const { eye } = this.interactable;
      const to = torch ? eye.y + (torch.y - eye.y) * (DARK.x - eye.x) / Math.max(0.3, torch.x - eye.x) + 0.012 : DARK.low;
      line += (Math.min(DARK.high, Math.max(DARK.low, to)) - line) * (1 - Math.exp(-dt * 3));
      dark.position.y = line + tall / 2;
    },
    loosen() { if (mode === 'hung') { mode = 'loose'; t = 0; this.onCreak(); } },
    fall() {
      if (mode !== 'hung' && mode !== 'loose') return;
      burst.clear();
      mode = 'drop';
      tip = g.rotation.x; roll = g.rotation.z; vTip = 0.25; vRoll = 0; vy = 0; hop = 0; landed = 0;
      pivot.copy(pivotAt(g.position, tip, roll, 0));
    },
    hang() {                              // 떨어지기 전으로 (장면 다시 보기)
      burst.clear();
      fizz.off();
      mode = 'hung';
      t = 0;
      g.position.copy(home);
      g.rotation.set(0, 0, 0);
    },
    settle() {                            // 곧장 떨어진 상태로
      mode = 'done';
      tip = TIP_END; roll = 0;
      pivot.copy(end);
      place(SKEW);
      if (!burst.mesh.visible) { splash(); burst.finish(); }      // 떨어지는 걸 건너뛰었어도 파편은 바닥에 있다
    },
    // 컷신이 시작된 뒤 t초: 화면이 조금씩 치지직거린다. null이면 끈다
    crackle(t) {
      const hit = t === null ? fizz.off() : fizz.update(t);
      if (hit) this.onFizz(hit[1] - hit[0], hit[2]);
    },
    update(dt) {
      burst.update(dt);
      if (mode === 'loose') {             // 나사 하나가 빠져 기운 채, 가끔 삐걱거리며 떤다
        const before = Math.floor(t / CREAK_EVERY);
        t += dt;
        if (Math.floor(t / CREAK_EVERY) !== before) this.onCreak();
        const s = t % CREAK_EVERY, sag = Math.min(3, before + ease(s / 0.5));
        let shake = 0, sway = 0;
        for (const at of CREAKS) {
          const k = s - at;
          if (k > 0 && k < 0.7) { shake += Math.sin(k * 55) * 0.006 * (1 - k / 0.7); sway += Math.sin(k / 0.7 * Math.PI) * 0.014; }
        }
        g.rotation.set(0.02 + sway, 0, 0.03 + 0.012 * sag + shake);
        g.position.set(home.x, home.y - 0.01 * sag, home.z + 0.02);
        return;
      }
      if (mode !== 'drop' && mode !== 'tip') return;
      for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 240) step(Math.min(left, 1 / 240));
      place(SKEW * ease(tip / TIP_END));
      if (landed && !burst.mesh.visible) splash();
      if (landed && vTip === 0 && Math.abs(roll) < 0.002 && Math.abs(vRoll) < 0.02) this.settle();
    },
  };
  // 숨는 곳 상호작용 (main.js). TV가 떨어지고 컷신이 끝나면 enabled
  hideout.interactable = {
    kind: 'hide',
    enabled: false,
    label: '숨기',
    hideout,
    position: rest.clone(),
    box: new THREE.Box3(new THREE.Vector3(-4.5, 0, fz), new THREE.Vector3(CHARGER.x1, 1.15, fz + 1.0)),
    frame: scene,
    eye: new THREE.Vector3(-3.46, 0.5, fz + 0.5),          // 웅크린 눈 자리: 충전함과 TV 사이 틈 바로 뒤 (TV에 더 붙으면 화면이 TV를 뚫는다)
    look: new THREE.Vector3(4.55, 0.6, -3.4),              // 바라보는 앞문 아래쪽
    exit: new THREE.Vector3(-3.1, 0, fz + 1.35),           // 나와서 서는 자리
    inside: (x, z) => Math.abs(x) < 4.5 && Math.abs(z) < 4.5,
  };
  return hideout;
}
