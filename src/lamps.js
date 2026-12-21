import * as THREE from 'three';

// 교실 천장 등.
// 1번 키: 꺼져 있으면 앞줄부터 한 묶음씩 '틱… 틱틱… 팍' 하며 켜지고, 켜져 있으면 모두 꺼진다.
//         깨진 묶음은 켤 때 잠깐 번쩍이고 다시 죽는다. 매달린 등기구에서는 스파크가 튄다.
// 2번 키: 깜빡임. 묶음마다 따로 놀고, 그중 하나는 거의 고장 난 등처럼 심하게 깜빡인다.
// 등 하나 = 천장 패널 2장 + 점광원 1개 (그림자 없음, 성능 때문)
// 등이 전부 꺼져 있을 때는 점광원을 아예 빛 계산에서 뺀다(visible=false). 밝기 0이어도
// 셰이더는 픽셀마다 빛을 계산하므로, 빼 두면 꺼진 교실이 훨씬 가볍다.
// 켜고 끌 때 셰이더가 다시 컴파일되지 않도록 main.js에서 두 상태를 미리 컴파일해 둔다.
//
// 학교 맵처럼 똑같은 교실이 여러 개면, 교실마다 점광원을 두지 않고 한 교실 몫만 만든다.
// 천장 패널 재질은 교실끼리 같이 쓰므로(모든 교실이 같이 켜지고 깜빡인다) 빛만
// 플레이어가 있는 교실로 옮겨 다닌다: units[i].anchors[g] = g번째 교실에서의 { position, spark }.

const LAMP_COLOR = 0xe8efd8;   // 오래된 형광등처럼 살짝 누르스름한 초록빛
const LAMP_INTENSITY = 7;
const LAMP_DISTANCE = 7;
const PANEL_GLOW = 2.4;
const SEQ_GAP = 0.6;           // 묶음과 묶음 사이 켜지는 간격(초)
const BROKEN_INDEX = 3;        // 유난히 심하게 깜빡이는 묶음

export class CeilingLamps {
  // units: [{ position, panels: [{ material, glow, sputter }], cap, spark, anchors? }]
  //   glow    = 평소 밝기 비율 (깨진 패널은 0)
  //   sputter = 켜질 때 번쩍이는 밝기 비율
  //   cap     = 묶음 전체의 평소 밝기 비율 (0이면 아예 안 켜지는 묶음)
  constructor(scene, units, { onSwitch, onSpark } = {}) {
    this.onSwitch = onSwitch || (() => {});
    this.onSpark = onSpark || (() => {});
    this.flicker = false;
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
        anchors: u.anchors || null,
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
    this.anchor = 0;
  }

  // 빛을 g번째 교실 자리로 옮긴다
  setAnchor(g) {
    if (g === this.anchor) return;
    this.anchor = g;
    for (const l of this.lamps) {
      const a = l.anchors?.[g];
      if (!a) continue;
      l.light.position.copy(a.position);
      if (l.spark && a.spark) {
        l.spark.light.position.copy(a.spark);
        l.spark.sprite.position.copy(a.spark);
      }
    }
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
    return this.lamps.reduce((a, l) => a + l.level * (l.dead ? 0.2 : l.cap), 0) / this.lamps.length;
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
    l.nextSparkAt = at + 1.5 + r() * 6;
    this.onSpark();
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
        l.spark.light.intensity = 2.5 * f;
        l.spark.sprite.material.opacity = f;
        l.spark.sprite.scale.setScalar(0.12 + f * 0.25 * (0.6 + Math.random() * 0.8));
      }
      if (!l.power && t >= l.startAt) {
        l.power = true;
        l.startAt = Infinity;
        this._strike(l);
        l.nextFlickerAt = t + 1 + Math.random() * (l.dead ? 4 : 1);
        l.nextSparkAt = t + 0.3 + Math.random();
        this.onSwitch('on');
      }
      // 죽은 등은 깜빡임 모드가 아니어도 가끔 번쩍인다
      if (l.power && (this.flicker || l.dead) && l.segs.length === 0 && t >= l.nextFlickerAt) this._flickerEvent(l);
      while (l.segs.length && t >= l.segs[0][0]) l.segs.shift();
      const steady = l.dead ? 0 : 1;
      const target = !l.power ? 0 : l.segs.length ? l.segs[0][1] : steady;
      l.level += (target - l.level) * k;
      // 깨진 묶음은 번쩍일 때만 보이므로 sputter 비율을 쓴다
      l.light.intensity = LAMP_INTENSITY * l.level * (l.dead ? 0.35 : l.cap);
      for (const p of l.panels) p.material.emissiveIntensity = PANEL_GLOW * l.level * (l.dead ? p.sputter : p.glow);
      if (l.level < 0.002 && !l.power) l.level = 0;
      if (l.power || l.level > 0) lit = true;
    }
    this.setLightsVisible(lit);
  }
}
