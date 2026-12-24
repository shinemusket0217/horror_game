import * as THREE from 'three';
import { dripSound, echoStep, farCreakSound, flickerSound, batterySound } from './audio.js';

// 손전등이 꺼지는 대목 (한 번만 일어난다)
//   idle → (미술준비실의 금 간 벽을 봤다) → dying 깜빡이다 꺼진다 → dark 교무실까지 소리만 들으며 간다
//        → changing 건전지를 간다 → done (좌클릭으로 다시 켠다. 괴물이 나타날 자리)
const LOOK = 1.5, WAIT = [2.6, 4.5];             // 벽을 이만큼 비추면 본 것으로 친다. 그러고 나서 깜빡이기까지 (비추기만 했을 때 / E로 살펴봤을 때)
const DYING = [[0, 1], [0.1, 0.12], [0.2, 1], [1.0, 1], [1.08, 0.25], [1.2, 0.9], [1.6, 0.6], [1.7, 0.04], [1.95, 0.6], [2.7, 0.4], [2.82, 0], [3.25, 0], [3.33, 0.3], [3.55, 0]];
const GOAL = 2.8, CHANGE = 2.5;                  // 꺼지고 목표가 뜨기까지, 건전지를 가는 데 걸리는 시간
const DRIP = { every: 2.3, far: 24, near: 3.2, hush: 7 };       // 물방울: 간격, 들리는 거리, 화장실 문 앞에 이만큼 다가가면 hush초 동안 뚝 그친다
const STEPS = [[13, 1, 3.4], [44, 2, 4.2], [74, 1, 2.0]];       // 이만큼 걸은 뒤 멈춰 서면 뒤에서 [발소리 수, 거리]
const CREAK = 33;                                // 이만큼 걸으면 지나온 쪽 멀리서 문이 삐걱인다

export class Blackout {
  // drips: 화장실 문 자리, wall: 금 간 벽의 자리(월드). toast(글), goal(글), died(), changed()
  constructor({ drips, wall, on }) {
    this.on = on; this.wall = wall; this.drips = drips.map((pos) => ({ pos }));
    this.reset();
  }

  reset() {
    this.state = 'idle'; this.t = 0; this.power = 1; this.looked = 0; this.wait = 0; this.goalIn = 0; this.log = [];
    this.walked = this.moving = 0; this.steps = this.creaked = 0; this.pending = []; this.trail = []; this.last = null;
    for (const d of this.drips) { d.wait = 1.2; d.hushed = false; }
  }

  get dark() { return this.state === 'dark'; }
  get dead() { return this.state === 'dark' || this.state === 'changing'; }        // 손전등이 켜지지 않는다
  get changing() { return this.state === 'changing'; }

  notice(asked = true) { if (this.state === 'idle' && !this.wait) this.wait = WAIT[asked ? 1 : 0]; }
  start() { this.reset(); this.state = 'dying'; }
  kill() {
    this.state = 'dark'; this.power = 0; this.t = 0; this.goalIn = GOAL;
    this.on.died();
  }
  change(pos) { this.state = 'changing'; this.t = 0; this.goalIn = 0; this.play('battery', pos); }

  play(name, pos, k) {
    this.log.push([name, pos && [pos.x, pos.z], k]);
    ({ drip: dripSound, step: echoStep, creak: farCreakSound, flicker: flickerSound, battery: batterySound })[name](pos, k);
  }

  // 멈춰 있지 않을 때만 부른다. lit: 손전등이 켜져 있는가, eye·look: 눈 자리와 보는 방향
  update(dt, { eye, look, lit, speed }) {
    if (this.state === 'idle') {
      if (!lit) return;
      if (this.wait) { if ((this.wait -= dt) <= 0) { this.wait = 0; this.state = 'dying'; this.t = 0; } return; }
      if (!this.wall) return;
      const d = this.wall.distanceTo(eye);
      this.looked = d < 4.2 && this.wall.clone().sub(eye).dot(look) > d * 0.94 ? this.looked + dt : 0;
      if (this.looked > LOOK) this.notice(false);
    } else if (this.state === 'dying') {
      if (!lit) return;                          // 끄고 있으면 다시 켰을 때 마저 꺼진다
      const was = this.power;
      this.t += dt;
      const i = DYING.findIndex(([t]) => t > this.t);
      if (i < 0) { this.play('flicker'); this.kill(); return; }
      const [t0, a] = DYING[i - 1], [t1, b] = DYING[i];
      this.power = a + (b - a) * (this.t - t0) / (t1 - t0);
      if (was > 0.5 && this.power <= 0.5) this.play('flicker');
    } else if (this.state === 'dark') this.listen(dt, eye, speed);
    else if (this.state === 'changing' && (this.t += dt) > CHANGE) { this.state = 'done'; this.power = 1; this.on.changed(); }
  }

  listen(dt, eye, speed) {
    if (this.goalIn && (this.goalIn -= dt) <= 0) { this.goalIn = 0; this.on.goal(); }
    // 걸어온 자취 (0.5 m마다)
    const step = this.last ? Math.hypot(eye.x - this.last.x, eye.z - this.last.z) : 0;
    this.last = eye.clone();
    if (step < 1) this.walked += step;
    if (!this.trail.length || Math.hypot(eye.x - this.trail[0].x, eye.z - this.trail[0].z) > 0.5) { this.trail.unshift(eye.clone()); this.trail.length = Math.min(this.trail.length, 24); }
    const behind = (m) => { const p = (this.trail[Math.round(m / 0.5)] || this.trail.at(-1)).clone(); p.y = eye.y - 1.3; return p; };
    // 화장실의 물방울: 가까운 한 곳에서만 난다. 문 앞에 다가서면 그쳤다가, 한참 뒤 한 방울
    let near = null, best = DRIP.far;
    for (const d of this.drips) { const m = Math.hypot(d.pos.x - eye.x, d.pos.z - eye.z); if (m < best) { best = m; near = d; } }
    if (near) {
      if (!near.hushed && best < DRIP.near) { near.hushed = true; near.wait = DRIP.hush; }
      if ((near.wait -= dt) <= 0) { near.wait = DRIP.every * (0.94 + Math.random() * 0.12); this.play('drip', near.pos); }
    }
    // 내가 멈춘 뒤에 한 발짝 더 나는 발소리
    this.pending = this.pending.filter((p) => { if ((p.in -= dt) > 0) return true; this.play('step', p.pos); return false; });
    if (speed > 1) this.moving += dt;
    else if (speed < 0.3) {
      const next = STEPS[this.steps];
      if (next && this.moving > 1.2 && this.walked > next[0]) {
        for (let i = 0; i < next[1]; i++) this.pending.push({ in: 0.28 + i * 0.62, pos: behind(next[2] - i * 0.7) });
        this.steps++;
      }
      this.moving = 0;
    }
    if (!this.creaked && this.walked > CREAK) { this.creaked = 1; this.play('creak', behind(10).setY(eye.y - 0.4)); }
  }
}
