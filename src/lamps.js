import * as THREE from 'three';

// 교실 천장 LED 등.
// 1번 키: 꺼져 있으면 앞줄부터 한 묶음씩 '틱… 틱틱… 팍' 하며 켜지고, 켜져 있으면 모두 꺼진다.
// 2번 키: 깜빡임. 묶음마다 따로 놀고, 그중 하나는 거의 고장 난 등처럼 심하게 깜빡인다.
// 등 하나 = 천장 패널 2장 + 점광원 1개 (그림자 없음, 성능 때문)

const LAMP_COLOR = 0xeef3ff;   // 살짝 푸르스름한 LED 빛
const LAMP_INTENSITY = 7;
const LAMP_DISTANCE = 7;
const PANEL_GLOW = 2.4;
const SEQ_GAP = 0.6;           // 묶음과 묶음 사이 켜지는 간격(초)
const BROKEN_INDEX = 3;        // 유난히 심하게 깜빡이는 묶음

export class CeilingLamps {
  // units: [{ position: Vector3, material: 패널 발광 재질 }]
  constructor(scene, units, { onSwitch } = {}) {
    this.onSwitch = onSwitch || (() => {});
    this.flicker = false;
    this.time = 0;
    this.lamps = units.map((u, i) => {
      const light = new THREE.PointLight(LAMP_COLOR, 0, LAMP_DISTANCE, 2);
      light.position.copy(u.position);
      scene.add(light);
      return {
        light,
        material: u.material,
        power: false,        // 스위치 상태
        startAt: Infinity,   // 차례로 켜질 시각
        segs: [],            // [끝나는 시각, 밝기] 깜빡임 구간들
        level: 0,            // 지금 실제 밝기 0..1
        nextFlickerAt: 0,
        broken: i === BROKEN_INDEX,
      };
    });
  }

  // 켜진 등의 평균 밝기. 벽·천장에서 튕긴 빛(간접광) 흉내에 쓴다.
  get bounce() {
    return this.lamps.reduce((a, l) => a + l.level, 0) / this.lamps.length;
  }

  get state() {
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
      for (const l of this.lamps) { l.power = false; l.startAt = Infinity; l.segs = []; }
      this.onSwitch('off');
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
    if (l.broken) {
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

  update(dt) {
    this.time += dt;
    const t = this.time;
    const k = 1 - Math.exp(-dt * 60);
    for (const l of this.lamps) {
      if (!l.power && t >= l.startAt) {
        l.power = true;
        l.startAt = Infinity;
        this._strike(l);
        l.nextFlickerAt = t + 1 + Math.random();
        this.onSwitch('on');
      }
      if (l.power && this.flicker && l.segs.length === 0 && t >= l.nextFlickerAt) this._flickerEvent(l);
      while (l.segs.length && t >= l.segs[0][0]) l.segs.shift();
      const target = !l.power ? 0 : l.segs.length ? l.segs[0][1] : 1;
      l.level += (target - l.level) * k;
      l.light.intensity = LAMP_INTENSITY * l.level;
      l.material.emissiveIntensity = PANEL_GLOW * l.level;
    }
  }
}
