import * as THREE from 'three';

// 막힌 사람에게만 주는 힌트: 한동안 진전이 없으면 다음에 할 것 하나에만 흐린 흰 테두리가 천천히 밝아졌다 어두워진다.
// 뭔가 해내면 바로 꺼지고 시간도 처음부터 다시 센다. (무엇이 다음인지는 main.js의 nextStep이 정한다)
const MORE = 30;                          // 힌트가 뜨고도 이만큼(초) 더 못 찾으면 진해진다
const BEAT = 2.6;                         // 한 번 밝아졌다 어두워지는 시간
const SOFT = 0.13, STRONG = 0.5;          // 처음 밝기, 진해진 밝기

// 모양을 화면에서 grow 픽셀만큼 부풀려 뒷면만 그린다 → 물건에 가려지고 둘레만 남는다. 평평한 테두리(ring)는 부풀리지 않고 그대로
const VS = `
  attribute float k; uniform float uGrow; uniform vec2 uRes; varying float vK;
  void main() {
    vK = k; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vec2 n = (normalMatrix * normal).xy; float l = length(n);
    if (l > 1e-4) p.xy += n / l * uGrow * 2.0 / uRes * p.w;
    gl_Position = p;
  }`;
const FS = `
  uniform float uGlow; varying float vK;
  void main() { gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * uGlow * vK * vK, 1.0); }`;

// 물건의 메시들을 하나로 모아, 같은 자리의 꼭짓점은 방향을 고르게 하고 안팎을 뒤집는다
function hull(object) {
  const pos = [], sums = new Map(), keys = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  object.updateMatrixWorld(true);
  const toLocal = object.matrixWorld.clone().invert(), m = new THREE.Matrix4(), key = (v) => `${Math.round(v.x * 2e4)},${Math.round(v.y * 2e4)},${Math.round(v.z * 2e4)}`;
  object.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, p = g.attributes.position; m.multiplyMatrices(toLocal, o.matrixWorld);
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i).applyMatrix4(m); b.fromBufferAttribute(p, i + 1).applyMatrix4(m); c.fromBufferAttribute(p, i + 2).applyMatrix4(m);
      n.copy(b).sub(a).cross(c.clone().sub(a));
      for (const v of [a, c, b]) { const id = o.id + ':' + key(v), s = sums.get(id) || sums.set(id, new THREE.Vector3()).get(id); s.add(n); keys.push(id); pos.push(v.x, v.y, v.z); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(keys.flatMap((id) => { const s = sums.get(id).clone().normalize(); return [s.x, s.y, s.z]; }), 3));
  g.setAttribute('k', new THREE.Float32BufferAttribute(new Float32Array(keys.length).fill(1), 1));
  return g;
}

// 폭 w, 높이 h의 네모를 두른 테두리 (+z를 본다): 안쪽 가는 선은 또렷하고 바깥으로 번지며 사라진다
function ring(w, h, line, soft) {
  const pos = [], ks = [], edge = (e) => [[-w / 2 - e, -h / 2 - e], [w / 2 + e, -h / 2 - e], [w / 2 + e, h / 2 + e], [-w / 2 - e, h / 2 + e]];
  const band = (e0, k0, e1, k1) => {
    const A = edge(e0), B = edge(e1);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      for (const [p, k] of [[A[i], k0], [B[i], k1], [B[j], k1], [A[i], k0], [B[j], k1], [A[j], k0]]) { pos.push(p[0], p[1], 0); ks.push(k); }
    }
  };
  band(0, 1, line, 1); band(line, 0.6, line + soft, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setAttribute('k', new THREE.Float32BufferAttribute(ks, 1));
  return g;
}

export class Nudge {
  constructor() {
    this.material = new THREE.ShaderMaterial({
      uniforms: { uGrow: { value: 2 }, uRes: { value: new THREE.Vector2(1, 1) }, uGlow: { value: 0 } },
      vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.marks = {}; this.reset();
  }

  _mark(name, parent, geometry) {
    const m = new THREE.Mesh(geometry, this.material);
    m.userData.dynamic = true; m.castShadow = m.receiveShadow = false; m.visible = false;
    parent.add(m); return this.marks[name] = m;
  }
  object(name, obj) { this._mark(name, obj, hull(obj)); }                      // 물건 자체의 둘레 (물건을 따라다닌다)
  frame(name, parent, { at, w, h, line, soft, turn = 0 }) { const m = this._mark(name, parent, ring(w, h, line, soft)); m.position.copy(at); m.rotation.y = turn; }

  reset() { this.name = this.state = null; this.idle = 0; this.glow = 0; this.t = 0; }

  // step: 다음에 할 것 { name, after: 몇 초 뒤에 힌트를 줄지 } (없으면 null), state: 지금까지 해낸 것 (바뀌면 진전이 있는 것)
  // dt: 멈춰 있는 동안에는 0. env: { gain: 화면 밝기에 맞춘 배율, w, h: 그리는 화면의 크기 }
  update(dt, step, state, env) {
    if (state !== this.state || !step) { this.state = state; this.idle = 0; }      // 컷신처럼 할 것이 없는 동안에는 세지 않는다
    this.idle += dt;
    const on = step && this.idle > step.after, fade = on ? dt / 1.8 : -dt / 0.25;
    if (on && this.glow <= 0) { this.name = step.name; this.t = 0; }
    this.glow = on && this.name !== step.name ? Math.max(0, this.glow - dt / 0.25) : THREE.MathUtils.clamp(this.glow + fade, 0, 1);
    this.t += dt;
    for (const [n, m] of Object.entries(this.marks)) m.visible = n === this.name && this.glow > 0;
    if (!this.glow) return;
    const more = THREE.MathUtils.smoothstep(this.idle, (step?.after || 0) + MORE, (step?.after || 0) + MORE + 3);
    const u = this.material.uniforms; u.uRes.value.set(env.w, env.h);
    u.uGrow.value = (env.h / 1080) * (2.5 + 1.5 * more) + 0.8;
    u.uGlow.value = env.gain * this.glow * (SOFT + (STRONG - SOFT) * more) * (0.4 + 0.6 * (0.5 - 0.5 * Math.cos(this.t / BEAT * Math.PI * 2)));
  }
}
