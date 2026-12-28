import * as THREE from 'three';
import { sparkTexture } from './textures.js';

// 교실 천장 등.
// L키(테스트)·앞문 옆 스위치: 꺼져 있으면 앞줄부터 한 묶음씩 '틱… 틱틱… 팍' 하며 켜지고, 켜져 있으면 모두 꺼진다.
//         깨진 묶음은 켤 때 잠깐 번쩍이고 다시 죽는다. 매달린 등기구에서는 스파크가 튄다.
// K키(테스트): 깜빡임. 묶음마다 따로 놀고, 그중 하나는 거의 고장 난 등처럼 심하게 깜빡인다.
// 등 하나 = 천장 패널 2장 + 점광원 1개 (그림자 없음, 성능 때문)
// 등이 전부 꺼져 있을 때는 점광원을 아예 빛 계산에서 뺀다(visible=false). 밝기 0이어도
// 셰이더는 픽셀마다 빛을 계산하므로, 빼 두면 꺼진 교실이 훨씬 가볍다.
// 켜고 끌 때 셰이더가 다시 컴파일되지 않도록 main.js에서 두 상태를 미리 컴파일해 둔다.

const _p = new THREE.Vector3();

// ── 떨어지는 불똥: 스파크가 튈 때 쏟아져 내려 바닥에서 한 번 튀고 사그라든다 ──
const SHOWER_MAX = 96;
const showerVS = /* glsl */`
  attribute float life;
  uniform float uSize;
  uniform float uPxScale;   // 거리 1m에서 1m의 픽셀 수 (화면 크기와 상관없이 같은 크기로)
  varying float vLife;
  varying float vCover;
  void main() {
    vLife = life;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    // 불똥 실제 크기 1.2~3.2cm (식을수록 작아짐). 1픽셀보다 작으면 1픽셀로 그리되 흐리게
    float size = (0.012 + 0.02 * life) * uSize * uPxScale / max(-mv.z, 0.3);
    vCover = min(size * size, 1.0);
    gl_PointSize = life > 0.0 ? max(size, 1.0) : 0.0;
  }
`;
const showerFS = /* glsl */`
  uniform float uGain;
  varying float vLife;
  varying float vCover;
  void main() {
    if (vLife <= 0.0) discard;
    float r = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.15, r) * (0.35 + 0.65 * vLife) * vCover;
    // 갓 튄 불똥은 희고, 식으면서 주황으로
    vec3 c = mix(vec3(1.0, 0.5, 0.12), vec3(1.0, 0.95, 0.8), vLife * vLife);
    gl_FragColor = vec4(c * a * uGain, 1.0);
  }
`;
export class SparkShower {
  constructor(scene, size = 1) {
    this.pos = new Float32Array(SHOWER_MAX * 3);
    this.vel = new Float32Array(SHOWER_MAX * 3);
    this.life = new Float32Array(SHOWER_MAX);
    this.decay = new Float32Array(SHOWER_MAX);
    this.floor = new Float32Array(SHOWER_MAX);
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('life', new THREE.BufferAttribute(this.life, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      uniforms: { uPxScale: { value: 500 }, uGain: { value: 1 }, uSize: { value: size } },
      vertexShader: showerVS, fragmentShader: showerFS,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;   // 불똥이 없을 때도 그려서(전부 버려짐) 셰이더를 미리 만들어 둔다
    this.alive = 0;
    scene.add(this.points);
  }

  // force: 튀는 세기, drop: 바닥까지의 높이 (기본값 = 천장 등기구 끝에서)
  emit(at, n, { force = 1, drop = 1.97 } = {}) {
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % SHOWER_MAX;
      const a = Math.random() * Math.PI * 2, s = (0.3 + Math.random() * 1.3) * force;
      this.pos.set([at.x, at.y, at.z], i * 3);
      this.vel.set([Math.cos(a) * s, (-0.3 + Math.random() * 1.2) * force, Math.sin(a) * s], i * 3);
      this.life[i] = 1;
      this.decay[i] = 0.7 + Math.random() * 1.1;       // 0.5 ~ 1.4초
      this.floor[i] = at.y - drop;
    }
    this.alive = SHOWER_MAX;
  }

  update(dt, gain, pxScale) {
    this.material.uniforms.uGain.value = 2.2 * gain;
    this.material.uniforms.uPxScale.value = pxScale;
    if (!this.alive) return;
    let alive = 0;
    const p = this.pos, v = this.vel;
    for (let i = 0; i < SHOWER_MAX; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] = Math.max(0, this.life[i] - dt * this.decay[i]);
      v[i * 3 + 1] -= 9.8 * dt;
      p[i * 3] += v[i * 3] * dt;
      p[i * 3 + 1] += v[i * 3 + 1] * dt;
      p[i * 3 + 2] += v[i * 3 + 2] * dt;
      if (p[i * 3 + 1] < this.floor[i]) {                // 바닥에서 한 번 튀고 금방 식는다
        p[i * 3 + 1] = this.floor[i];
        v[i * 3 + 1] *= -0.3; v[i * 3] *= 0.5; v[i * 3 + 2] *= 0.5;
        this.life[i] = Math.min(this.life[i], 0.35);
      }
      if (this.life[i] > 0) alive++;
    }
    this.alive = alive;
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.life.needsUpdate = true;
  }
}

// 끊어진 전선 끝 같은 데서 몇 초에 한 번 약하게 '파직' (교무실 도어락, 1-11 퓨즈 상자)
// 조명을 새로 켜지 않는다: 빛 개수가 바뀌면 셰이더를 다시 만든다. at: 부모 좌표의 자리(+z가 바깥), drop: 바닥까지, wait: [가장 짧은 틈, 더하는 폭], size: 번쩍임의 크기 [기본, 더하는 폭]
export class SparkLeak {
  constructor(parent, at, { drop, wait = [2.2, 5.5], size = [0.07, 0.08] }) {
    Object.assign(this, { parent, at, drop, every: wait, size, wait: 2, flashes: 0, blink: 0, lit: false });
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false }));
    this.glow.position.copy(at).z += 0.012;
    this.glow.userData.dynamic = true;
    this.glow.visible = false;
    parent.add(this.glow);
    this.shower = new SparkShower(parent, 0.4);
    this.shower.points.userData.dynamic = true;
  }

  now() { this.wait = 0; }

  // on: false면 더 튀지 않는다 (튀던 불똥은 마저 떨어진다)
  update(dt, env, on = true) {
    if (!env) return;
    const { glow, shower } = this;
    if (!on) { this.flashes = 0; this.lit = glow.visible = false; }
    else if ((this.wait -= dt) <= 0 && !this.flashes) {
      this.flashes = 2 + Math.floor(Math.random() * 3);
      this.wait = this.every[0] + Math.random() * this.every[1];
      env.sound(this.parent.localToWorld(this.at.clone()), 0.35);
    }
    if (this.flashes && (this.blink -= dt) <= 0) {
      this.lit = !this.lit;
      this.blink = this.lit ? 0.03 + Math.random() * 0.04 : 0.03 + Math.random() * 0.09;
      if (this.lit) shower.emit(glow.position, 2 + Math.floor(Math.random() * 3), { force: 0.45, drop: this.drop });
      else this.flashes--;
      glow.visible = this.lit;
      glow.material.opacity = 0.35 + Math.random() * 0.3;
      glow.material.color.setScalar(1.1 * env.gain);
      glow.scale.setScalar(this.size[0] + Math.random() * this.size[1]);
    }
    shower.points.visible = shower.alive > 0;
    shower.update(dt, env.gain * 0.6, env.px);
  }
}

const LAMP_COLOR = 0xe8efd8;   // 오래된 형광등처럼 살짝 누르스름한 초록빛
const LAMP_INTENSITY = 7;
const LAMP_DISTANCE = 7;
const PANEL_GLOW = 2.4;
const SEQ_GAP = 0.6;           // 묶음과 묶음 사이 켜지는 간격(초)
const BROKEN_INDEX = 3;        // 유난히 심하게 깜빡이는 묶음

export class CeilingLamps {
  // units: [{ position, panels: [{ material, glow, sputter }], cap, spark }]
  //   glow    = 평소 밝기 비율 (깨진 패널은 0)
  //   sputter = 켜질 때 번쩍이는 밝기 비율
  //   cap     = 묶음 전체의 평소 밝기 비율 (0이면 아예 안 켜지는 묶음)
  constructor(scene, units, { onSwitch, onSpark } = {}) {
    this.onSwitch = onSwitch || (() => {});
    this.onSpark = onSpark || (() => {});
    this.flicker = false;
    this.brightness = 1;   // 조절 패널 '천장 등 밝기' (빛, 패널 빛남, 간접광 모두에 곱한다)
    this.sparkGain = 1;    // 스파크 밝기 배율 (main.js: 전체 밝기가 낮을수록 키운다)
    this.pxScale = 500;    // 불똥 크기 계산용: 거리 1m에서 1m의 픽셀 수 (main.js가 매 프레임 넣는다)
    this.time = 0;
    this.lamps = units.map((u, i) => {
      const light = new THREE.PointLight(LAMP_COLOR, 0, LAMP_DISTANCE, 2);
      light.position.copy(u.position);
      scene.add(light);
      return {
        light,
        panels: u.panels,
        cap: u.cap,
        dead: u.cap === 0,
        spark: u.spark,
        shower: u.spark ? new SparkShower(scene) : null,   // 떨어지는 불똥
        nextSparkAt: 0,
        sparkSegs: [],
        power: false,        // 스위치 상태
        startAt: Infinity,   // 차례로 켜질 시각
        segs: [],            // [끝나는 시각, 밝기] 깜빡임 구간들
        level: 0,            // 지금 실제 밝기 0..1
        nextFlickerAt: 0,
        broken: i === BROKEN_INDEX,
      };
    });
    this.lightsVisible = true;
    this.setLightsVisible(false);
  }

  setLightsVisible(v) {
    if (this.lightsVisible === v) return;
    this.lightsVisible = v;
    for (const l of this.lamps) {
      l.light.visible = v;
      if (l.spark) l.spark.light.visible = v;
    }
  }

  // 켜진 등의 평균 밝기. 벽·천장에서 튕긴 빛(간접광) 흉내에 쓴다.
  get bounce() {
    if (!this.lamps.length) return 0;
    return this.brightness * this.lamps.reduce((a, l) => a + l.level * (l.dead ? 0.2 : l.cap), 0) / this.lamps.length;
  }

  get state() {
    if (!this.lamps.length) return '없음';
    const on = this.lamps.filter((l) => l.power).length;
    if (this.lamps.some((l) => !l.power && l.startAt < Infinity)) return '켜지는 중';
    if (on === this.lamps.length) return 'ON';
    if (on === 0) return 'OFF';
    return `${on}/${this.lamps.length}`;
  }

  get anyOn() {
    return this.lamps.some((l) => l.power || l.startAt < Infinity);
  }

  toggleSequence() {
    if (this.anyOn) {
      for (const l of this.lamps) { l.power = false; l.startAt = Infinity; l.segs = []; l.sparkSegs = []; }
      this.onSwitch('off', null);
      return false;
    }
    this.lamps.forEach((l, i) => { l.startAt = this.time + 0.15 + i * SEQ_GAP; });
    return true;
  }

  setFlicker(on) {
    this.flicker = on;
    for (const l of this.lamps) { l.nextFlickerAt = this.time + Math.random() * 0.5; if (!on) l.segs = []; }
    if (on && !this.anyOn) this.toggleSequence();
  }

  // 켜질 때의 '틱… 틱틱… 팍' 패턴
  _strike(l) {
    const r = Math.random;
    const segs = [];
    let at = this.time;
    const n = 2 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      at += 0.03 + r() * 0.05; segs.push([at, 0.5 + r() * 0.5]);
      at += 0.06 + r() * 0.18; segs.push([at, 0]);
    }
    at += 0.08; segs.push([at, 0.6]);
    l.segs = segs;
  }

  // 켜진 상태에서의 무작위 깜빡임
  _flickerEvent(l) {
    const r = Math.random;
    const segs = [];
    let at = this.time;
    if (l.dead) {
      // 죽은 등: 아주 가끔 힘없이 번쩍
      const n = 1 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        at += 0.03 + r() * 0.05; segs.push([at, 0.3 + r() * 0.4]);
        at += 0.05 + r() * 0.2; segs.push([at, 0]);
      }
      l.nextFlickerAt = at + 3 + r() * 6;
    } else if (l.broken) {
      const n = 3 + Math.floor(r() * 6);
      for (let k = 0; k < n; k++) {
        at += 0.02 + r() * 0.06; segs.push([at, r() < 0.5 ? 0 : 0.15]);
        at += 0.02 + r() * 0.12; segs.push([at, 0.6 + r() * 0.4]);
      }
      if (r() < 0.25) { at += 0.4 + r() * 1.2; segs.push([at, 0]); }
      l.nextFlickerAt = at + 0.1 + r() * 0.8;
    } else {
      const k = r();
      if (k < 0.65) {
        at += 0.03 + r() * 0.09; segs.push([at, 0]);            // 짧게 툭 끊김
        l.nextFlickerAt = at + 0.8 + r() * 3.5;
      } else if (k < 0.9) {
        const n = 2 + Math.floor(r() * 3);                       // 연달아 끊김
        for (let i = 0; i < n; i++) {
          at += 0.03 + r() * 0.05; segs.push([at, 0]);
          at += 0.03 + r() * 0.08; segs.push([at, 1]);
        }
        l.nextFlickerAt = at + 1.5 + r() * 4;
      } else {
        at += 0.4 + r() * 0.8; segs.push([at, 0.3]);            // 잠깐 어두워짐
        l.nextFlickerAt = at + 2 + r() * 4;
      }
    }
    l.segs = segs;
  }

  // 스파크: 몇 번 연달아 '파직'
  _sparkEvent(l) {
    const r = Math.random;
    let at = this.time;
    const segs = [];
    const n = 2 + Math.floor(r() * 5);
    for (let k = 0; k < n; k++) {
      at += 0.01 + r() * 0.05; segs.push([at, 0.5 + r() * 0.5]);
      at += 0.02 + r() * 0.09; segs.push([at, 0]);
    }
    l.sparkSegs = segs;
    l.nextSparkAt = at + 0.8 + r() * 3.5;
    this.onSpark(l.spark.sprite.getWorldPosition(_p));
  }

  update(dt) {
    this.time += dt;
    const t = this.time;
    const k = 1 - Math.exp(-dt * 60);
    let lit = false;
    for (const l of this.lamps) {
      if (l.spark) {
        if (l.power && l.sparkSegs.length === 0 && t >= l.nextSparkAt) this._sparkEvent(l);
        while (l.sparkSegs.length && t >= l.sparkSegs[0][0]) l.sparkSegs.shift();
        const f = l.sparkSegs.length ? l.sparkSegs[0][1] : 0;
        l.spark.light.intensity = 5 * this.sparkGain * f;
        l.spark.sprite.material.opacity = f;
        l.spark.sprite.material.color.setScalar(1.8 * this.sparkGain);   // 빛나는 불꽃 (화면 밝기와 상관없이 눈부시게)
        l.spark.sprite.scale.setScalar(0.2 + f * 0.42 * (0.6 + Math.random() * 0.8));
        // 번쩍일 때마다 불똥이 쏟아진다
        if (f > 0 && f !== l.lastSparkF) l.shower.emit(l.spark.sprite.getWorldPosition(_p), 6 + Math.floor(f * 10));
        l.lastSparkF = f;
        l.shower.update(dt, this.sparkGain, this.pxScale);
      }
      if (!l.power && t >= l.startAt) {
        l.power = true;
        l.startAt = Infinity;
        this._strike(l);
        l.nextFlickerAt = t + 1 + Math.random() * (l.dead ? 4 : 1);
        l.nextSparkAt = t + 0.3 + Math.random();
        this.onSwitch('on', l.light.position);
      }
      // 죽은 등은 깜빡임 모드가 아니어도 가끔 번쩍인다
      if (l.power && (this.flicker || l.dead) && l.segs.length === 0 && t >= l.nextFlickerAt) this._flickerEvent(l);
      while (l.segs.length && t >= l.segs[0][0]) l.segs.shift();
      const steady = l.dead ? 0 : 1;
      const target = !l.power ? 0 : l.segs.length ? l.segs[0][1] : steady;
      l.level += (target - l.level) * k;
      // 깨진 묶음은 번쩍일 때만 보이므로 sputter 비율을 쓴다
      l.light.intensity = LAMP_INTENSITY * this.brightness * l.level * (l.dead ? 0.35 : l.cap);
      for (const p of l.panels) p.material.emissiveIntensity = PANEL_GLOW * this.brightness * l.level * (l.dead ? p.sputter : p.glow);
      if (l.level < 0.002 && !l.power) l.level = 0;
      if (l.power || l.level > 0) lit = true;
    }
    this.setLightsVisible(lit);
  }
}
