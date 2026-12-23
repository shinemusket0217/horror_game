import * as THREE from 'three';

// 장면을 한 번 렌더 타깃에 그린 뒤, 화면 전체 사각형 하나로
// 톤 매핑 → 가장자리 어둡게(비네트) → 필름 노이즈를 입힌다.

const vertexShader = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */`
  uniform sampler2D tDiffuse;
  uniform vec2 uRes;
  uniform float uTime;
  uniform float uNoise;
  uniform float uVignette;
  varying vec2 vUv;

  float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    gl_FragColor = texture2D(tDiffuse, vUv);
    // 아주 밝은 곳만 눌러서 흰 물건의 무늬를 남긴다 (KNEE보다 어두운 곳은 그대로)
    const float KNEE = 0.5, SOFT = 0.45;
    float bright = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * toneMappingExposure;
    if (bright > KNEE) gl_FragColor.rgb *= KNEE * (1.0 + SOFT * log(1.0 + (bright / KNEE - 1.0) / SOFT)) / bright;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    vec3 col = gl_FragColor.rgb;

    // 비네트: 화면 비율을 반영해 둥글게, 모서리로 갈수록 어둡게
    float aspect = uRes.x / uRes.y;
    vec2 d = (vUv - 0.5) * vec2(aspect, 1.0);
    float r = length(d) / length(vec2(aspect * 0.5, 0.5));
    float vig = 1.0 - uVignette * smoothstep(0.25, 1.05, r);
    col *= clamp(vig, 0.0, 1.0);

    // 필름 노이즈: 프레임마다 바뀌고, 어두운 곳에서 더 도드라진다
    vec2 px = floor(vUv * uRes);
    float t = floor(uTime * 24.0);
    float n = hash(px + vec2(t * 37.0, t * 91.0)) - 0.5;
    float n2 = hash(px * 0.5 + vec2(t * 13.0, t * 7.0)) - 0.5;
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float amount = uNoise * mix(1.0, 0.45, smoothstep(0.0, 0.6, lum));
    col += (n * 0.75 + n2 * 0.25) * amount;

    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

export class PostFX {
  constructor(renderer) {
    this.renderer = renderer;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.target = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: 2,   // 4× MSAA는 내장 GPU(크롬북)에서 비싸다. 2×면 계단 현상은 노이즈에 거의 묻힌다.
    });
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.target.texture },
        uRes: { value: size.clone() },
        uTime: { value: 0 },
        uNoise: { value: 0.08 },
        uVignette: { value: 0.75 },
      },
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  setSize() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.target.setSize(size.x, size.y);
    this.material.uniforms.uRes.value.copy(size);
  }

  // 첫 렌더 전에 셰이더를 미리 컴파일한다 (장면은 렌더 타깃에 그려지므로 그 상태로).
  compile(scene, camera) {
    const r = this.renderer;
    r.setRenderTarget(this.target);
    r.compile(scene, camera);
    r.setRenderTarget(null);
    r.compile(this.scene, this.camera);
  }

  render(scene, camera, time) {
    const r = this.renderer;
    this.material.uniforms.uTime.value = time;
    r.setRenderTarget(this.target);
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.scene, this.camera);
  }
}
