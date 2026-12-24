import * as THREE from 'three';
// 교무실을 빠져나온 괴물의 추격. 언제 어디로 가는지만 정하고, 움직임은 rise.js(걷고 달리기)와 crawl.js(기어오르고 쏟아져 내려오기)가 맡는다
//   run: 플레이어가 지나온 자취를 밟으며 달린다. 멀어지면 빨라지고 가까워지면 조금 늦춰서, 쉬지 않고 달아나면 아슬아슬하게 잡히지 않는다
//   복도가 무너지고(cavein.js) 플레이어가 1-7로 들어가면 → climb: 잔해를 타고 뚫린 천장으로 들어간다 → above: 1-7 천장 위를 기어 다닌다
//   플레이어가 내려앉은 천장 끝의 모퉁이(CORNER)에 이르면 → drop: 바로 뒤의 천장 구멍에서 쏟아져 내려온다 → run: 1-7을 가로질러 벽 구멍 앞까지 쫓는다 → wait
//   닿으면 잡힌다(caught)
// 좌표는 월드
const SPEED = { near: 2.9, even: 5.2, hall: 7.5, far: 5.2, gain: 0.3, base: 3.45 };      // 초속 m. 사이가 even(m, 복도에서는 hall)일 때 플레이어가 달리는 빠르기와 같다. gain: 1m 멀어질 때마다 더 빨라지는 정도
const GRACE = 7.2;                           // 복도가 무너지기 시작하고 이만큼(초)은 구멍으로 빠져나갈 틈을 준다 (빠르기를 늦춰 그때 닿게 한다)
const HOLE = { x: 75.35, w: 0.9, z: 59.6, out: 61.2, crawl: 1, spare: 0.7 };      // 1-7 뒷문의 구멍: 앉아서 지나가는 동안은 다 빠져나갈 때쯤 닿을 듯 말 듯 바짝 따라붙는다 (spare: 남겨 두는 거리)
const CATCH = 0.95, FOOT = { x: 75.35, z: 58.6 }, LEAP = 0.8, HURRY = 1.45;      // 잡히는 거리, 잔해를 오르기 시작하는 자리, 거기서 이만큼 안에 발을 디디면 뛰어오른다, 플레이어가 벌써 모퉁이면 오르다 말고 넘어가는 때
const ROOM = { x0: 67.8, x1: 77, z0: 61.05, z1: 70.2 }, CORNER = { x: 73, z: 66.72, lead: 0.12 };      // 1-7의 안쪽, 내려오게 하는 모퉁이 (lead초 뒤에 있을 자리로 본다)
const ENTER = { x: 72.9, z: 61.4 }, OVER = { x: 75, z: 64.4 }, SCUTTLE = 3.4, CREEP = 1.3;      // 천장 속: 들어온 자리, 내려올 구멍 옆, 기어가는 빠르기, 기다리며 움직이는 빠르기
const BREACH = { x: 68.6, z: 64.1 };         // 1-6으로 뚫린 벽 구멍 앞. 여기까지 쫓아온다
const R = 0.22, STRIDE = 0.35;              // 자취를 밟을 때의 몸 반지름, 자취를 남기는 간격

const { min, max, hypot } = Math, clamp = (v, a, b) => min(b, max(a, v)), mix = (a, b, k) => a + (b - a) * k, ease = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const gap = (a, b) => hypot(a.x - b.x, a.z - b.z), within = (p, r) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1;

export class Hunt {
  // cave: 무너지는 복도 (cavein.js), spill: 천장에서 떨어지는 부스러기 (spill.js) · on: { caught(어디서), thump(자리, 세기), burst(자리), scream(자리), slam(자리), door() }
  constructor({ lurker, rise, crawl, player, cave, spill }, on) { Object.assign(this, { lurker, rise, crawl, player, cave, spill, tell: on }); this.reset(); }
  reset() { this.state = null; this.trail = []; this.i = 0; this.shake = 0; this.forced = false; this.late = 0; this.crawl.stop(); this.spill?.reset(); this.rise.cap = null; }
  get on() { return !!this.state; }
  // 다시 시작할 자리: 천장으로 들어간 다음이면 1-7부터
  get deep() { return ['climb', 'above', 'drop', 'wait'].includes(this.state) || this.second; }

  // 자취: 플레이어가 교무실을 나온 뒤로 지나온 자리
  mark() { const p = this.player.pos, l = this.trail[this.trail.length - 1]; if (!l || gap(p, l) > STRIDE) this.trail.push({ x: p.x, z: p.z }); }
  get me() { const { rise, lurker: L } = this; if (this.state === 'drop') return { x: rise.pos.x + L.root.position.x, z: rise.pos.z + L.root.position.z }; const v = L.body.getWorldPosition(this._v ||= new THREE.Vector3()); return { x: v.x, z: v.z }; }

  // 달리기 시작한다. from이 있으면 그 자리에 yaw 쪽을 보고 선 채로 (장면 보기)
  run(from = null, yaw = 0) {
    if (from) { const o = this.lurker.root.position; this.lurker.root.add(this.lurker.body); this.rise.resume({ x: from.x - o.x, z: from.z - o.z }, yaw); }
    this.state = 'run'; this.second = false; this.soon = 0; this.rise.calm(); this.rise.bolt();
  }
  // 천장 속으로. 보이지 않는 채 소리만 난다
  hide() {
    const L = this.lurker; this.state = 'above'; this.crawl.stop(); this.rise.stop(); L.seen = true; L.root.visible = false; L._block(1, false); L.crane = 0;
    this.roam = { ...ENTER }; this.beat = 0; this.wait = 0.5; this.steps = 0;
  }

  // 다음에 달려갈 자리: 플레이어가 곧장 보이면 그쪽, 아니면 자취에서 곧장 갈 수 있는 가장 먼 데
  next(me, to) {
    const b = this.lurker.blocks[1], was = b.hx; b.hx = -1; const clear = this.player.sweep(me, R, 7); b.hx = was; if (gap(me, to) < 7 && clear(to)) return to;
    for (let j = this.trail.length - 1; j > this.i; j--) if (gap(me, this.trail[j]) < 6 && clear(this.trail[j])) { this.i = j; return this.trail[j]; }
    if (gap(me, this.trail[this.i] || to) < 0.4) this.i = min(this.i + 1, this.trail.length - 1);
    return this.trail[this.i] || to;
  }

  update(dt, eye) {
    if (!this.state) return;
    const { player: { pos: p, vel }, rise, crawl, lurker: L } = this; this.mark(); this.shake *= Math.exp(-dt * 5);
    this['_' + this.state](dt, eye, p, vel); if (this.state !== 'drop') this.spill?.update(dt, eye);
    if (L.root.visible && !crawl.on && this.state !== 'drop') { L.quick = 8; L.joint.jaw.rotation.x *= Math.exp(-dt * 4); }
  }
  // 달리기의 빠르기 (초속 m)를 걸음의 단계로
  pace(v) { this.rise.cap = { run: clamp((v - 2.4) / 1.8, 0, 1), pace: clamp(0.6 + 0.4 * (v - 1.27) / 1.13, 0.4, 1), haste: max(1, v / 4.2) }; }

  _run(dt, eye, p, vel) {
    const { cave, rise } = this, me = this.me, d = gap(me, p), room = within(p, ROOM), up = !this.second && cave?.smashed && (room || this.forced);      // up: 잔해를 탄다
    if (!this.second && !this.forced && room && cave.smashed && this.corner(p, vel)) { this.tell.burst(this.at(73, 1.6, 58.8)); this.hide(); return this._above(dt, eye, p, vel); }      // 아직 복도인데 벌써 모퉁이면 (문구멍으로는 보이지 않는다) 천장에 와 있던 것으로 한다
    let v = clamp(SPEED.base + (d - (this.second ? SPEED.even : SPEED.hall)) * SPEED.gain, SPEED.near, SPEED.far);
    if (up) v = SPEED.far;
    else if (!this.second && cave && cave.t >= 0) {
      const through = cave.smashed && this.player.crouch && Math.abs(p.x - HOLE.x) < HOLE.w && p.z > HOLE.z;
      v = clamp((d - CATCH - (through ? HOLE.spare : 0)) / max(0.25, through ? (HOLE.out - p.z) / HOLE.crawl : GRACE - cave.t), 0.9, through ? SPEED.far : v);
    }
    this.pace(v);
    const out = this.second && p.x < ROOM.x0 + 0.4, to = up ? FOOT : out ? BREACH : p;
    if ((this.soon -= dt) <= 0 || !this.goal || up) { this.soon = 0.12; this.goal = up ? FOOT : this.next(me, to); }
    if (out && gap(me, BREACH) < 0.5) { this.state = 'wait'; rise.calm(); }
    const o = this.lurker.root.position, local = (q) => ({ x: q.x - o.x, z: q.z - o.z });
    rise.bolt(); rise.update(dt, local(this.goal), 0, local(p));
    if (!up && !out) this.grab(p);
    // 닫힌 문 앞에서 막히면 열어젖힌다
    this.late = rise.step ? 0 : this.late + dt; if (this.late > 0.5) { this.late = 0; this.tell.door(me); }
  }
  // 달리다가 한 발을 디뎠다 (rise.js). 잔해 앞이면 그 힘으로 뛰어오른다
  land(at) {
    if (this.state !== 'run' || this.goal !== FOOT || !(this.cave?.smashed)) return false;
    const o = this.lurker.root.position; if (gap({ x: at.x + o.x, z: at.z + o.z }, FOOT) > LEAP) return false;
    this.state = 'climb'; this.leap = { ...this.rise.speed }; return false;
  }
  _climb(dt, eye, p, vel) {
    const { crawl, rise, lurker: L } = this; if (!this.forced && crawl.t > HURRY && this.corner(p, vel)) { this.hide(); return this._above(dt, eye, p, vel); }
    if (!crawl.on) { crawl.start('climb', this.leap); rise.stop(); L.crane = 1; L.quick = 7; L._block(1, false); }
    crawl.update(dt * crawl.plan.rate); if (crawl.t > crawl.plan.gone) this.hide();
  }

  corner(p, vel) { return p.x > CORNER.x && p.x < ROOM.x1 && p.z + vel.y * CORNER.lead > CORNER.z && p.z < ROOM.z1; }
  // 천장 위: 들어온 자리에서 구멍 옆까지 급히 기어가고, 그 뒤로는 플레이어를 따라 조금씩 움직인다
  _above(dt, eye, p, vel) {
    const room = within(p, ROOM), rush = !this.steps || gap(this.roam, OVER) > 0.3 && this.steps < 9, to = rush ? OVER : room ? { x: clamp(p.x, 69, 75.6), z: clamp(p.z, 61.8, 69) } : OVER, d = gap(this.roam, to), go = min(d, (rush ? SCUTTLE : CREEP) * dt);
    if (d > 0.05) { this.roam.x += (to.x - this.roam.x) / d * go; this.roam.z += (to.z - this.roam.z) / d * go; }
    if (this.corner(p, vel)) {
      const { lurker: L, crawl } = this; this.state = 'drop'; L.root.visible = true; L.root.add(L.body); crawl.start('drop'); L.crane = 1.2; L.quick = 9; this.done = new Set(); this.spill?.start(); this.tell.burst(this.at(75, 2.7, 65.3)); return this._drop(dt, eye, p);
    }
    if ((this.wait -= dt) <= 0) { this.steps++; this.wait = rush ? 0.13 + Math.random() * 0.09 : 0.35 + Math.random() * 1.5; this.tell.thump(this.at(this.roam.x, 2.8, this.roam.z), rush ? 1 : 0.35 + Math.random() * 0.35); }
  }
  at(x, y, z) { return new THREE.Vector3(x, this.lurker.root.position.y + y, z); }

  _drop(dt, eye, p) {
    const { crawl, rise, lurker: L } = this, P = crawl.plan, once = (n, t, f) => { if (crawl.t >= t && !this.done.has(n)) { this.done.add(n); f(); } };
    crawl.update(dt); this.spill?.update(dt, eye);
    once('scream', 0.36, () => this.tell.scream(this.at(75, 2.2, 65.5)));
    once('slam', P.land, () => { this.shake = 0.5; this.tell.slam(this.at(75.6, 0.1, 66)); L._block(1, true); });
    once('go', P.free, () => {      // 걸음으로 넘어간다. 발은 지금 디딘 자리에서
      const o = L.root.position, foot = (S) => { const [x, , z] = crawl.limb('foot' + S, crawl.t).p; return { x: x - o.x, z: z - o.z }; };
      rise.resume({ x: 75.6 - o.x, z: 65.62 - o.z }, 0.35, { L: foot('L'), R: foot('R') }); this.second = true; this.i = 0; this.goal = null; this.trail = this.trail.filter((q) => q.z > 65.4).slice(-60); L.crane = 0;
    });
    if (crawl.t > P.free) { const t = crawl.t; crawl.keep(); this._run(dt, eye, p, this.player.vel); if (this.state === 'drop') crawl.blend(ease(t, P.free, P.time - 0.02), true); L.body.updateMatrixWorld(true); }
    else if (crawl.t > P.land) this.grab(p);
    if (!crawl.on && this.state === 'drop') this.state = 'run';
  }
  _wait(dt, eye, p) { const o = this.lurker.root.position; this.rise.update(dt, { x: BREACH.x - o.x, z: BREACH.z - o.z }, 0.3, { x: p.x - o.x, z: p.z - o.z }); if (!within({ x: p.x, z: p.z }, { ...ROOM, x0: ROOM.x0 + 0.4 })) return; this.state = 'run'; }

  // 손이 닿을 만큼 가까운가 (사이에 벽이 없을 때만). 머리부터 나올 때(천장, 문틀)는 머리에서 잰다
  grab(p) {
    const L = this.lurker, h = L.head.getWorldPosition(new THREE.Vector3()), me = this.state === 'run' ? this.me : { x: h.x, z: h.z }; if (gap(me, p) > CATCH) return;
    const b = L.blocks[1], was = b.hx; b.hx = -1; const wall = this.player.blocked({ x: me.x, y: 1, z: me.z }, { x: p.x, y: 1, z: p.z }); b.hx = was;
    if (!wall) this.tell.caught(h);
  }
}
