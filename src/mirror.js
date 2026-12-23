import * as THREE from 'three';

// 거울처럼 비치는 스테인리스 벽 (엘리베이터 둘레). 서쪽(-x)을 보는 세로 면 하나를 비춘다.
// 거울 뒤로 뒤집은 눈에서 거울을 창문 삼아 장면을 한 번 더 그린다. 가까운 자르기 면이 거울 그 자체라
// 거울 뒤의 물건은 저절로 빠지고, 그린 그림이 거울 면에 그대로 1:1로 붙는다.
// 고개만 돌려서는 거울에 비친 그림이 바뀌지 않으므로 두 프레임에 한 번만 그린다. 멀거나 화면 밖이면 아예 그리지 않는다.
const NEAR = 6.5, FAR = 8.5, DEPTH = 13;          // 이보다 가까우면 또렷하게, 멀면 안 그림. 거울에 비치는 깊이 (m)

const vertexShader = /* glsl */`
  attribute float satin;
  varying vec3 vPos;
  varying float vSatin;
  void main() {
    vSatin = satin;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPos = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const fragmentShader = /* glsl */`
  uniform sampler2D tMirror;
  uniform vec4 uRect;      // z0, z1, y0, y1
  uniform float uFade;
  uniform vec3 uLamp;      // 거울 속 손전등의 자리
  uniform float uGlare;
  varying vec3 vPos;
  varying float vSatin;    // 1: 결이 있는 문짝 (흐릿하게 비친다)

  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }

  void main() {
    vec2 at = vPos.zy;
    vec2 uv = vec2((uRect.y - vPos.z) / (uRect.y - uRect.x), (vPos.y - uRect.z) / (uRect.w - uRect.z));
    uv += (vec2(noise(at * 1.7), noise(at * 1.3 + 9.0)) - 0.5) * 0.012;             // 얇은 판이라 조금 일렁인다
    vec3 c = vec3(0.0);
    vec2 spread = mix(vec2(0.0016, 0.0016), vec2(0.012, 0.05), vSatin);
    for (int i = 0; i < 9; i++) { vec2 o = vec2(float(i / 3) - 1.0, float(i - i / 3 * 3) - 1.0); c += texture2D(tMirror, clamp(uv + o * spread, 0.002, 0.998)).rgb; }
    c *= vec3(0.083, 0.086, 0.089);
    float smudge = noise(at * 3.1) * 0.6 + noise(at * 9.0) * 0.4;                    // 손때와 물 얼룩
    float a = mix(0.9 - 0.22 * smoothstep(0.45, 0.85, smudge), 0.34, vSatin);
    // 거울 속에서 이쪽을 비추는 손전등
    vec3 ray = normalize(vPos - cameraPosition), lamp = normalize(uLamp - cameraPosition);
    float off = acos(clamp(dot(ray, lamp), -1.0, 1.0));
    c += vec3(1.0, 0.93, 0.8) * uGlare * mix(9.0 * exp(-off * off * 2600.0) + 0.5 * exp(-off * 17.0) * (0.7 + 0.6 * smudge), 1.6 * exp(-off * 9.0), vSatin);
    gl_FragColor = vec4(c, a * uFade);
  }
`;

// x: 거울 면. rect: { z0, z1, y0, y1 } (세계 좌표). panes: [{ z0, z1, y0, y1, x, satin }] 비칠 조각들
export function steelMirror({ x, rect, panes }) {
  const { z0, z1, y0, y1 } = rect;
  const pos = [], satin = [], index = [];
  panes.forEach((p, i) => {
    for (const [z, y] of [[p.z0, p.y0], [p.z1, p.y0], [p.z1, p.y1], [p.z0, p.y1]]) { pos.push(p.x, y, z); satin.push(p.satin ? 1 : 0); }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('satin', new THREE.Float32BufferAttribute(satin, 1));
  geo.setIndex(index);
  const target = new THREE.WebGLRenderTarget(512, 448, { type: THREE.HalfFloatType });
  const uniforms = { tMirror: { value: target.texture }, uRect: { value: new THREE.Vector4(z0, z1, y0, y1) }, uFade: { value: 0 }, uLamp: { value: new THREE.Vector3() }, uGlare: { value: 0 } };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false });
  material.userData.unique = true;
  const mesh = new THREE.Mesh(geo, material);
  mesh.userData.dynamic = true;
  mesh.renderOrder = 1;

  const eye = new THREE.PerspectiveCamera(), box = new THREE.Box3(new THREE.Vector3(x - 0.01, y0, z0), new THREE.Vector3(x + 0.2, y1, z1));
  eye.up.set(0, 1, 0);
  const frustum = new THREE.Frustum(), view = new THREE.Matrix4(), me = new THREE.Vector3(), lamp = new THREE.Vector3(), aim = new THREE.Vector3(), dir = new THREE.Vector3();
  const flip = (m) => { m.elements[12] = 2 * x - m.elements[12]; };                  // 자리만 거울 뒤로
  let tick = 0, drawn = false;
  const smooth = (a, b, v) => THREE.MathUtils.smoothstep(v, a, b);

  // 장면을 그리기 바로 전에 부른다. hidden: 거울에 비치면 안 되는 것 (손에 든 물건, 먼지)
  const update = (renderer, scene, camera, flash, hidden) => {
    camera.updateMatrixWorld();
    me.setFromMatrixPosition(camera.matrixWorld);
    const d = x - me.x, dist = box.distanceToPoint(me);
    const seen = d > 0.05 && dist < FAR && mesh.parent.visible && frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).intersectsBox(box);
    uniforms.uFade.value = seen ? 1 - smooth(NEAR, FAR, dist) : 0;
    mesh.visible = seen;
    if (!seen) { drawn = false; return; }

    // 손전등이 거울을 비추면 빛이 되돌아온다: 거울 뒤로 뒤집은 자리에서 비추는 것과 같다
    flash.parent.updateMatrixWorld(true);
    lamp.setFromMatrixPosition(flash.matrixWorld); aim.setFromMatrixPosition(flash.target.matrixWorld);
    dir.subVectors(aim, lamp).normalize();
    let hit = 0;
    if (dir.x > 0.02) {
      const t = (x - lamp.x) / dir.x, y = lamp.y + dir.y * t, z = lamp.z + dir.z * t;
      hit = 1 - smooth(0, 0.8, Math.hypot(Math.max(z0 - z, 0, z - z1), Math.max(y0 - y, 0, y - y1)));
    }
    uniforms.uLamp.value.set(2 * x - lamp.x, lamp.y, lamp.z);
    const back = dir.set(-dir.x, dir.y, dir.z).dot(me.clone().sub(uniforms.uLamp.value).normalize());
    uniforms.uGlare.value = flash.intensity > 0 ? smooth(Math.cos(flash.angle), 1, back) * Math.min(1, flash.intensity / 45) : 0;
    if (drawn && tick++ % 2) return;
    drawn = true;

    eye.position.set(2 * x - me.x, me.y, me.z);
    eye.lookAt(eye.position.x - 1, me.y, me.z);
    eye.updateMatrixWorld();
    const n = d + 0.004, far = d + DEPTH, k = n / d;                                   // 오른쪽 = -z
    eye.projectionMatrix.makePerspective((me.z - z1) * k, (me.z - z0) * k, (y1 - me.y) * k, (y0 - me.y) * k, n, far, eye.coordinateSystem);
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();

    const keep = { target: renderer.getRenderTarget(), shadows: renderer.shadowMap.autoUpdate, auto: scene.matrixWorldAutoUpdate, power: flash.intensity, shade: flash.shadow.intensity, on: hidden.map((o) => o.visible) };
    renderer.shadowMap.autoUpdate = false; scene.matrixWorldAutoUpdate = false;
    for (const o of hidden) o.visible = false;
    mesh.visible = false;
    if (hit > 0.5) { flip(flash.matrixWorld); flip(flash.target.matrixWorld); flash.shadow.intensity = 0; flash.intensity *= 0.8 * (2 * hit - 1); } else flash.intensity *= 1 - 2 * hit;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, eye);
    renderer.setRenderTarget(keep.target);
    if (hit > 0.5) { flip(flash.matrixWorld); flip(flash.target.matrixWorld); }
    flash.intensity = keep.power; flash.shadow.intensity = keep.shade;
    mesh.visible = true;
    hidden.forEach((o, i) => { o.visible = keep.on[i]; });
    renderer.shadowMap.autoUpdate = keep.shadows; scene.matrixWorldAutoUpdate = keep.auto;
  };
  return { mesh, update };
}
