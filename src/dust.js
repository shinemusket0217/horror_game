import * as THREE from 'three';

// 공기 중에 떠다니는 먼지. 평소엔 안 보이고 손전등 빛 안에 들어올 때만 반짝인다.
// (천장 등이 켜져 있으면 아주 희미하게 보인다)

const vertexShader = /* glsl */`
  attribute float seed;
  uniform float uTime;
  uniform vec3 uFlashPos;
  uniform vec3 uFlashDir;
  uniform float uCosOuter;
  uniform float uCosInner;
  uniform float uFlash;
  uniform float uAmbient;
  uniform float uPixelRatio;
  uniform float uGain;
  varying float vAlpha;
  varying float vGain;

  void main() {
    // 천천히 가라앉으며 이리저리 흔들린다
    vec3 p = position;
    float t = uTime * 0.05 + seed * 40.0;
    p.x += sin(t * 1.3 + seed * 9.0) * 0.25;
    p.z += cos(t * 1.1 + seed * 7.0) * 0.25;
    p.y = mod(p.y - uTime * 0.01 * (0.5 + seed), 2.6) + 0.05;

    vec3 v = p - uFlashPos;
    float d = length(v);
    float c = dot(v / d, uFlashDir);
    float beam = smoothstep(uCosOuter, uCosInner, c) * uFlash / (1.0 + d * d * 0.08);
    vAlpha = clamp(beam * 1.6 + uAmbient, 0.0, 1.0) * (0.35 + 0.65 * fract(seed * 13.7));

    vGain = uGain;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = max((2.0 + seed * 3.0) * uPixelRatio * (2.6 / max(-mv.z, 0.3)), 1.5 * uPixelRatio);
  }
`;

const fragmentShader = /* glsl */`
  varying float vAlpha;
  varying float vGain;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    float a = vAlpha * smoothstep(0.5, 0.1, r);
    if (a < 0.003) discard;
    gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * a * 1.6 * vGain, 1.0);
  }
`;

export class Dust {
  // bounds: { x0, x1, z0, z1 } 먼지가 떠다니는 영역
  constructor(scene, bounds, count = 1400) {
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = bounds.x0 + Math.random() * (bounds.x1 - bounds.x0);
      pos[i * 3 + 1] = Math.random() * 2.6;
      pos[i * 3 + 2] = bounds.z0 + Math.random() * (bounds.z1 - bounds.z0);
      seed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFlashPos: { value: new THREE.Vector3() },
        uFlashDir: { value: new THREE.Vector3(0, 0, -1) },
        uCosOuter: { value: 0.9 },
        uCosInner: { value: 0.95 },
        uFlash: { value: 1 },
        uAmbient: { value: 0 },
        uPixelRatio: { value: 1 },
        uGain: { value: 1 },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this._a = new THREE.Vector3();
    this._b = new THREE.Vector3();
  }

  // flash: THREE.SpotLight, on: 손전등 켜짐 여부, ambient: 0..1 (천장 등 밝기)
  // exposure: 화면 전체 밝기. 어둡게 맞춰도 먼지 반짝임은 그대로 보이게 그만큼 키운다
  update(time, flash, on, ambient, pixelRatio, exposure = 1) {
    const u = this.material.uniforms;
    u.uTime.value = time;
    flash.getWorldPosition(this._a);
    flash.target.getWorldPosition(this._b);
    u.uFlashPos.value.copy(this._a);
    u.uFlashDir.value.copy(this._b.sub(this._a).normalize());
    u.uCosOuter.value = Math.cos(flash.angle);
    u.uCosInner.value = Math.cos(flash.angle * (1 - flash.penumbra * 0.9));
    u.uFlash.value = on ? Math.min(flash.intensity / 45, 2) : 0;
    u.uAmbient.value = ambient * 0.015;   // 등이 켜졌을 때는 아주 희미하게만 (눈처럼 보이지 않게)
    u.uPixelRatio.value = pixelRatio;
    u.uGain.value = 1.8 / Math.max(exposure, 0.2);
  }
}
