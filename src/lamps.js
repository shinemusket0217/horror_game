import * as THREE from 'three';
import { CORRIDOR } from './level.js';

// 복도 천장 형광등.
// 1번 키: 꺼져 있으면 문 쪽부터 하나씩 '틱-틱' 거리며 켜지고, 켜져 있으면 모두 꺼진다.
// 2번 키: 깜빡임. 등마다 따로 놀고, 그중 하나는 거의 고장 난 등처럼 심하게 깜빡인다.

const LAMP_COLOR = 0xdfe6d2;   // 살짝 푸르스름한 형광등 빛
const LAMP_INTENSITY = 5.0;
const LAMP_DISTANCE = 7.5;
const SEQ_GAP = 0.75;          // 등과 등 사이 켜지는 간격(초)
const BROKEN_INDEX = 2;        // 유난히 심하게 깜빡이는 등

export class CorridorLamps {
  constructor(scene, { onSwitch } = {}) {
    this.onSwitch = onSwitch || (() => {});
    this.flicker = false;
    this.lamps = [];
    this.time = 0;

    const count = 5;
    const spacing = (CORRIDOR.zStart - CORRIDOR.zEnd) / count;
    const tubeGeo = new THREE.BoxGeometry(0.16, 0.05, 1.2);
    const housingGeo = new THREE.BoxGeometry(0.24, 0.06, 1.3);
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.6, metalness: 0.3 });

    for (let i = 0; i < count; i++) {
      const z = CORRIDOR.zStart - spacing * (i + 0.5);
      const y = CORRIDOR.height;

      const housing = new THREE.Mesh(housingGeo, housingMat);
      housing.position.set(0, y - 0.03, z);
      scene.add(housing);

      const tubeMat = new THREE.MeshStandardMaterial({
        color: 0x222222, emissive: LAMP_COLOR, emissiveIntensity: 0, roughness: 0.4,
      });
      const tube = new THREE.Mesh(tubeGeo, tubeMat);
      tube.position.set(0, y - 0.08, z);
      scene.add(tube);

      const light = new THREE.PointLight(LAMP_COLOR, 0, LAMP_DISTANCE, 2);
      light.position.set(0, y - 0.2, z);
      // 문에 가장 가까운 등만 그림자를 만든다: 문틀 모양 빛이 방 바닥에 떨어지고,
      // 벽 너머 방 안으로 빛이 새지 않는다. 나머지는 성능을 위해 그림자 없음.
      if (i === 0) {
        light.castShadow = true;
        light.shadow.mapSize.set(512, 512);
        light.shadow.camera.near = 0.1;
        light.shadow.camera.far = LAMP_DISTANCE + 1;
        light.shadow.bias = -0.002;
        light.shadow.radius = 3;
      }
      scene.add(light);

      this.lamps.push({
        light, tubeMat,
        power: false,        // 스위치 상태(켜져야 하는가)
        startAt: Infinity,   // 차례로 켜질 시각
        segs: [],            // [끝나는 시각, 밝기] 깜빡임 구간들
        level: 0,            // 지금 실제 밝기 0..1
        nextFlickerAt: 0,
        broken: i === BROKEN_INDEX,
      });
    }
  }

  get state() {
    const on = this.lamps.filter((l) => l.power).length;
    const pending = this.lamps.some((l) => !l.power && l.startAt < Infinity);
    if (pending) return '켜지는 중';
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

  // 형광등이 켜질 때의 '틱… 틱틱… 팍' 패턴
  _strike(l) {
    const t = this.time;
    const r = () => Math.random();
    const segs = [];
    let at = t;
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
    const t = this.time;
    const r = Math.random();
    const segs = [];
    let at = t;
    if (l.broken) {
      // 고장 난 등: 거의 계속 끊기고, 가끔 길게 꺼진다.
      const n = 3 + Math.floor(Math.random() * 6);
      for (let k = 0; k < n; k++) {
        at += 0.02 + Math.random() * 0.06; segs.push([at, Math.random() < 0.5 ? 0 : 0.15]);
        at += 0.02 + Math.random() * 0.12; segs.push([at, 0.6 + Math.random() * 0.4]);
      }
      if (Math.random() < 0.25) { at += 0.4 + Math.random() * 1.2; segs.push([at, 0]); }
      l.nextFlickerAt = at + 0.1 + Math.random() * 0.8;
    } else if (r < 0.65) {
      at += 0.03 + Math.random() * 0.09; segs.push([at, 0]);      // 짧게 툭 끊김
      l.nextFlickerAt = at + 0.8 + Math.random() * 3.5;
    } else if (r < 0.9) {
      const n = 2 + Math.floor(Math.random() * 3);                 // 연달아 끊김
      for (let k = 0; k < n; k++) {
        at += 0.03 + Math.random() * 0.05; segs.push([at, 0]);
        at += 0.03 + Math.random() * 0.08; segs.push([at, 1]);
      }
      l.nextFlickerAt = at + 1.5 + Math.random() * 4;
    } else {
      at += 0.4 + Math.random() * 0.8; segs.push([at, 0.3]);      // 잠깐 어두워짐
      l.nextFlickerAt = at + 2 + Math.random() * 4;
    }
    l.segs = segs;
  }

  update(dt) {
    this.time += dt;
    const t = this.time;
    for (const l of this.lamps) {
      if (!l.power && t >= l.startAt) {
        l.power = true;
        l.startAt = Infinity;
        this._strike(l);
        l.nextFlickerAt = t + 1 + Math.random();
        this.onSwitch('on');
      }

      let target = l.power ? 1 : 0;
      if (l.power && this.flicker && l.segs.length === 0 && t >= l.nextFlickerAt) this._flickerEvent(l);
      while (l.segs.length && t >= l.segs[0][0]) l.segs.shift();
      if (l.power && l.segs.length) target = l.segs[0][1];

      // 형광등은 거의 즉시 켜지고 꺼진다. 약간만 부드럽게.
      const k = 1 - Math.exp(-dt * 60);
      l.level += (target - l.level) * k;
      l.light.intensity = LAMP_INTENSITY * l.level;
      l.tubeMat.emissiveIntensity = 2.2 * l.level;
    }
  }
}
