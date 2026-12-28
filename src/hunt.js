import * as THREE from 'three';
import { center } from './squeeze.js';
// 교무실을 빠져나온 괴물의 추격. 언제 어디로 가는지만 정하고, 움직임은 rise.js(걷고 달리기)와 crawl.js(기어오르고 쏟아져 내려오기)가 맡는다
//   run: 플레이어가 지나온 자취를 밟으며 달린다. 쉬지 않고 달아나면 아슬아슬하게 잡히지 않는 빠르기로. 발을 딛는 박자는 늘 같다
//   복도가 무너지고(cavein.js) 플레이어가 1-7로 들어가면 → climb: 잔해를 타고 뚫린 천장으로 들어간다 → above: 1-7 천장 위를 기어 다닌다
//   플레이어가 1-7 문을 넘은 지 DELAY초가 지나면 → drop: 모퉁이를 돌면 정면으로 보이는, 벽 구멍 앞의 천장(SPOT)을 뚫고 쏟아져 내려온다 → run: 벽 구멍을 지나 플레이어가 간 길을 끝까지 밟는다
//   닫힌 문은 열어젖히고(door), 미술 교과실 문 앞에서는 들이받다가(knock) 버티는 시간이 끝나면 박차고 들어온다(storm. 때는 main.js의 HOLD). 닿으면 잡힌다(caught)
// 좌표는 월드
const SPEED = { near: 2.9, even: 5.2, far: 4.8, gain: 0.25, base: 3.45 };      // 1-7에서의 초속 m. 사이가 even(m)일 때 플레이어가 달리는 빠르기(base)와 같다. gain: 1m 멀어질 때마다 더 빨라지는 정도
const BEYOND = 74.4;      // 1-7 앞 복도에서 무너진 데의 동쪽
const HALL = { min: 2.95, start: 80, hole: { x: 75.35, z: 59.2 }, grace: 4.8 };      // 복도: 무너지기 시작하고 grace초 뒤에 1-7 뒷문의 구멍 앞에 닿을 빠르기로 달린다. 한 번 정하면 늦추지 않는다 (start: 플레이어가 여기 오면 무너진다)
const NEST = { z0: 60.1, z1: 61.05, w: 0.9, safe: 2.5 };      // 앉아서 구멍에 몸을 넣은 자리. 여기서는 safe초 동안 손이 닿지 않는다
const SPARE = 1.5, CATCH = 0.95, FOOT = { x: 75.35, z: 58.6 }, LEAP = 0.8;      // 마지막으로 벽에 몸을 던진 플레이어의 바로 뒤에서 멈추는 거리, 잡히는 거리, 잔해를 오르기 시작하는 자리, 거기서 이만큼 안에 발을 디디면 뛰어오른다
const ROOM = { x0: 67.8, x1: 77, z0: 61.05, z1: 70.2 }, DELAY = 2.5, SKIP = 3, FAST = 1.9;      // 1-7의 안쪽, 문을 넘은 뒤 내려오기까지 (초. 다 올라간 다음이라야 한다), 그러고도 이만큼 지나도록 못 올라갔으면 올라간 것으로 친다, 그때까지 올라가려고 서두를 수 있는 한도 (배)
const ENTER = { x: 72.9, z: 61.4 }, OVER = { x: 69.2, z: 65.2 }, SCUTTLE = 4.5, CREEP = 1.3;      // 천장 속: 들어온 자리, 내려올 구멍 옆, 기어가는 빠르기, 기다리며 움직이는 빠르기
const DOOR = { x: 75.5, z: 61.75 };          // 1-7 뒷문의 구멍 안쪽: 플레이어가 복도로 도로 나가면 여기까지 와서 내다보다가 다시 천장으로 올라간다
const SPOT = { x: 69.1, z: 65, yaw: 1.13 }, STAY = 2.2, PASSED = 0.6;      // 천장에서 나오는 자리(ruin.js의 BURST)와 바라보는 쪽(모퉁이). 플레이어가 밑으로 지나쳐 PASSED(m) 넘게 갔거나 STAY초를 매달려 있었으면 떨어진다
const LANE = [[69.6, 64.95], [70.6, 65.2], [71.3, 65.8], [72.6, 66.9], [73.4, 67.6], [75, 67.65], [75.6, 66.9], [75.55, 63.4], [75.42, 61.75]].map(([x, z]) => ({ x, z }));      // 떨어진 자리에서 뒷문까지 비어 있는 길 (ruin.js의 책상 사이)
const LONG = 9, KNOCK = { every: 1.3, open: 6 };      // 1-6부터는 이만큼(m) 떨어져서 플레이어와 같은 빠르기로 쫓는다. 닫힌 문을 들이받는 간격과, 열고 들어오기까지 (초)
// 플레이어가 홈베이스를 빠져나가 북쪽 복도(x보다 동쪽, z보다 북쪽)에 들어서면 두 팔을 앞으로 뻗고 점점 빨라진다 (from에서 시작해 1초마다 gain씩, far까지). close(m)보다 가까워지면 플레이어가 달리는 빠르기로 맞춘다. top: 발을 놀리는 박자가 가장 빨라지는 때의 빠르기, storm: 버티던 문을 박차고 뛰어들 때의 빠르기, frenzy: 그때의 발 박자 (rise.js의 haste. 1이 달려올 때의 가장 빠른 박자). 닿을 때(arrive)가 정해져 있으면 dart초 동안 leap의 빠르기로 확 튀어나온 뒤, 그때 닿도록 달린다.
//   플레이어가 미술 교과실로 꺾어 들어가면 달려온 힘을 못 이겨 문 앞을 지나쳤다가 돌아선다 (slip). 문을 닫을 틈이 생긴다. room: 닫힌 문 앞에서 팔을 내리는 거리
const DASH = { x: 52.8, z: 48.2, from: 3.2, gain: 0.15, far: 5.4, top: 4.5, storm: 8.6, frenzy: 1.6, dart: 0.35, leap: 7, close: 3, ease: 0.8, room: 2.4 };
const R = 0.22, STRIDE = 0.35;              // 자취를 밟을 때의 몸 반지름, 자취를 남기는 간격

const { min, max, hypot } = Math, clamp = (v, a, b) => min(b, max(a, v)), mix = (a, b, k) => a + (b - a) * k, ease = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const gap = (a, b) => hypot(a.x - b.x, a.z - b.z), within = (p, r) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1;

export class Hunt {
  // cave: 무너지는 복도 (cavein.js), spill: 천장에서 떨어지는 부스러기 (spill.js) · on: { caught(어디서), thump(자리, 세기), burst(자리), scream(자리), slam(자리), door(자리): 곁의 닫힌 문을 열어젖힌다 (열었으면 true), shut(자리, 플레이어): 닫힌 문 앞이면 설 자리, slip(자리, 플레이어): 꺾지 못하고 지나칠 자리, spare(): 벽을 뚫고 나가는 참이라 이제는 잡지 못하는가, knock(이번에 들이받는가, 열고 들어오는가) }
  constructor({ lurker, rise, crawl, player, cave, spill }, on) { Object.assign(this, { lurker, rise, crawl, player, cave, spill, tell: on }); this.base = lurker.root.position.y; this.reset(); }
  reset() { this.state = null; this.second = false; this.trail = []; this.i = 0; this.shake = 0; this.forced = false; this.late = 0; this.crawl.stop(); this.spill?.reset(); this.rise.cap = null; this.past = false; this.dash = this.slid = 0; this.raid = false; this.rise.lunge(false); this.ghost = this.held = this.lift = 0; this.lurker.root.position.y = this.base; }
  get on() { return !!this.state; }
  // 다시 시작할 자리 (main.js의 POINTS): 천장으로 들어간 다음이면 1-7부터, 플레이어가 홈베이스를 빠져나가 북쪽 복도에 들어섰으면 거기부터
  get deep() { return ['climb', 'above', 'drop'].includes(this.state) || this.second; }
  get out() { const { pos: p } = this.player; return this.on && this.second && p.x > DASH.x && p.z < DASH.z; }

  // 자취: 플레이어가 교무실을 나온 뒤로 지나온 자리
  mark() { const p = center(this.player.pos), l = this.trail[this.trail.length - 1]; if (!l || gap(p, l) > STRIDE) this.trail.push(p); }
  // at에서부터 밟을 자취: 거기를 플레이어가 지나갔으면 그다음부터, 아니면 비어 있는 길(LANE)을 거슬러 가다가 플레이어가 마지막으로 그 길에 있던 데서부터
  retrace(at) {
    const { trail } = this, k = trail.reduce((a, q, i) => (gap(q, at) < gap(trail[a], at) ? i : a), 0); if (gap(trail[k], at) < 1.2) return trail.slice(k);
    for (let m = trail.length - 1; m >= 0; m--) for (let j = 0; j < LANE.length; j++) if (gap(trail[m], LANE[j]) < 0.9) return [...LANE.slice(0, j + 1), ...trail.slice(m)];
    return [...LANE];
  }
  get me() { const { rise, lurker: L } = this; if (this.state === 'drop') return { x: rise.pos.x + L.root.position.x, z: rise.pos.z + L.root.position.z }; const v = L.body.getWorldPosition(this._v ||= new THREE.Vector3()); return { x: v.x, z: v.z }; }

  // 달리기 시작한다. from이 있으면 그 자리에 yaw 쪽을 보고 선 채로 (장면 보기)
  run(from = null, yaw = 0) {
    if (from) { const o = this.lurker.root.position; this.lurker.root.add(this.lurker.body); this.rise.resume({ x: from.x - o.x, z: from.z - o.z }, yaw); }
    this.state = 'run'; this.second = false; this.soon = this.v = this.nest = this.since = this.lost = this.ghost = this.held = this.dash = this.slid = 0; this.raid = false; this.past = false; this.rise.lunge(false); this.rise.calm(); this.rise.bolt();
  }
  // 버티던 문이 열렸다: 두 팔을 앞으로 뻗은 채 곧장 뛰어든다
  // arrive: 이만큼(초) 지나서 플레이어에게 닿는다 (없으면 DASH.storm의 빠르기로 곧장)
  storm(arrive = 0) { this.second = this.past = true; this.slid = 2; this.raid = true; this.arrive = arrive; this.raided = 0; this.dash = DASH.top; this.held = this.soon = 0; this.goal = null; this.rise.lunge(true, DASH.frenzy); this.rise.claw = max(this.rise.claw, 0.6); this.rise.sprint(); }
  // 천장 속으로. 보이지 않는 채 소리만 난다
  hide(since = this.since) {
    const L = this.lurker; this.state = 'above'; this.since = since; this.lost = 0; this.second = false; this.crawl.stop(); this.rise.stop(); L.seen = true; L.root.visible = false; L._block(1, false); L.crane = 0;
    this.roam = { ...ENTER }; this.beat = 0; this.wait = 0.06; this.steps = 0;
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
    const { player: { pos: p, vel }, rise, crawl, lurker: L } = this; this.mark(); this.shake *= Math.exp(-dt * 5); if (!this.second && this.cave?.smashed && this.inside(p)) this.since += dt;
    this['_' + this.state](dt, eye, p, vel); if (this.state !== 'drop') this.spill?.update(dt, eye);
    if (L.root.visible && !crawl.on && this.state !== 'drop') { L.quick = 8; L.joint.jaw.rotation.x *= Math.exp(-dt * 4); }
  }
  _run(dt, eye, p, vel) {
    const { cave, rise } = this, me = this.me, d = gap(me, p), room = this.inside(p), up = !this.second && cave?.smashed && (room || this.forced);      // up: 잔해를 탄다
    if (!this.second && !this.forced && this.since > DELAY + SKIP) { this.hide(); return this._above(dt, eye, p); }
    let v = up ? SPEED.far : clamp(SPEED.base + (d - (this.past ? LONG : SPEED.even)) * SPEED.gain, SPEED.near, SPEED.far);
    if (!this.second && !up && cave) v = this.v = max(this.v, clamp((gap(me, HALL.hole) - CATCH) / max(0.5, HALL.grace + (cave.t < 0 ? max(0, p.x - HALL.start) / SPEED.base : -cave.t)), HALL.min, SPEED.far));
    rise.cap = v;
    const nest = !this.second && cave?.smashed && this.player.crouch && p.z > NEST.z0 && p.z < NEST.z1 && Math.abs(p.x - HALL.hole.x) < NEST.w; this.nest = nest ? this.nest + dt : 0;
    if (this.second && p.x < ROOM.x0 - 0.3) this.past = true;
    if (this.past && (this.dash || p.x > DASH.x && p.z < DASH.z)) {
      this.dash = min(DASH.far, (this.dash || DASH.from) + DASH.gain * dt); const { arrive } = this; if (this.raid) this.raided += dt;
      v = rise.cap = this.raid ? (!arrive ? DASH.storm : this.raided < DASH.dart ? DASH.leap : clamp((d - CATCH) / max(0.1, arrive - this.raided), 2.2, DASH.leap)) : (this.slid === 1 ? this.dash : min(this.dash, SPEED.base + max(0, d - DASH.close) * DASH.ease));
    }
    const back = this.second && p.z < ROOM.z0 && p.x > BEYOND, post = this.second && this.tell.shut(me, p), slip = this.dash && !post && this.slid < 2 && this.tell.slip(me, p), to = up ? FOOT : back ? DOOR : post || slip || p;      // back: 플레이어가 무너진 복도로 도로 나갔다, post: 닫힌 문 앞에 설 자리
    if (slip) this.slid = 1; else if (this.slid === 1) { this.slid = 2; this.dash = DASH.from; this.soon = 0; }      // 지나치고 나면 달려온 힘을 잃는다
    if ((this.soon -= dt) <= 0 || !this.goal || up) { this.soon = 0.12; this.goal = up ? FOOT : nest ? HALL.hole : this.next(me, to); }
    this.lost = back && gap(me, DOOR) < 0.6 ? this.lost + dt : 0; if (this.lost > (gap(p, HALL.hole) > 2.5 ? 2 : 5)) { this.hide(0); return; }
    const o = this.lurker.root.position, local = (q) => ({ x: q.x - o.x, z: q.z - o.z });
    this.lift += ((this.player.rise?.(me.x, me.z) || 0) - this.lift) * (1 - Math.exp(-dt * 14)); o.y = this.base + this.lift; this.ghost = max(0, this.ghost - dt);
    if (post && gap(me, post) < (this.held ? 0.7 : 0.4)) {      // 문 앞에 서서 들이받는다
      const was = this.held; this.held += dt; if (this.dash) this.dash = DASH.from; rise.lunge(false); rise.calm(); rise.update(dt, local(post), 0.1, local(p)); this.late = 0;
      this.tell.knock(Math.floor(was / KNOCK.every) < Math.floor(this.held / KNOCK.every), this.held > KNOCK.open); return;
    }
    if (!post) this.held = 0;
    rise.lunge(!!this.dash && !(post && gap(me, post) < DASH.room), this.raid ? (v > 5 ? DASH.frenzy : 1) : clamp((this.dash - DASH.from) / (DASH.top - DASH.from), 0, 1));
    rise.bolt(); rise.update(dt, local(this.goal), this.raid && this.tell.spare() ? SPARE : 0, local(p));
    if (!up && !(nest && this.nest < NEST.safe)) this.grab(p);
    // 닫힌 문 앞에서 막히면 열어젖힌다. 문도 없는데 끼었으면 잠깐은 막는 것을 무시하고 자취를 따라간다
    this.late = rise.step ? 0 : this.late + dt; if (this.late > 0.5) { this.late = 0; if (!this.tell.door(me) && this.second) this.ghost = 0.8; }
  }
  // 달리다가 한 발을 디뎠다 (rise.js). 잔해 앞이면 그 힘으로 뛰어오른다
  land(at) {
    if (this.state !== 'run' || this.goal !== FOOT || !(this.cave?.smashed)) return false;
    const o = this.lurker.root.position; if (gap({ x: at.x + o.x, z: at.z + o.z }, FOOT) > LEAP) return false;
    this.state = 'climb'; this.leap = { ...this.rise.speed }; return false;
  }
  _climb(dt) {
    const { crawl, rise, lurker: L } = this;
    if (!crawl.on) { crawl.start('climb', this.leap); rise.stop(); L.crane = 1; L.quick = 7; L._block(1, false); }
    crawl.update(dt * (this.forced ? crawl.plan.rate : clamp((crawl.plan.gone - crawl.t) / max(0.05, DELAY - 0.25 - this.since), crawl.plan.rate, FAST))); if (crawl.t > crawl.plan.gone) this.hide();
  }

// 1-7 문을 넘어 들어와 있는가 (1-6으로 넘어간 것도)
  inside(p) { return within(p, ROOM) || p.x <= ROOM.x0 && p.z > ROOM.z0 && p.z < ROOM.z1; }
  // 천장 위: 들어온 자리에서 구멍 옆까지 급히 기어가고, 그 뒤로는 플레이어를 따라 조금씩 움직인다
  _above(dt, eye, p) {
    const room = within(p, ROOM), rush = !this.steps || gap(this.roam, OVER) > 0.3 && this.steps < 9, to = rush ? OVER : room ? { x: clamp(p.x, 69, 75.6), z: clamp(p.z, 61.8, 69) } : OVER, d = gap(this.roam, to), go = min(d, (rush ? SCUTTLE : CREEP) * dt);
    if (d > 0.05) { this.roam.x += (to.x - this.roam.x) / d * go; this.roam.z += (to.z - this.roam.z) / d * go; }
    if (this.since > DELAY) {
      const { lurker: L, crawl } = this; this.state = 'drop'; L.root.visible = true; L.root.add(L.body); crawl.start('drop', undefined, SPOT); this.stay = 0; this.loose = false; L.crane = 1.2; L.quick = 9; this.done = new Set(); this.spill?.start(); this.tell.burst(this.at(SPOT.x, 2.7, SPOT.z)); return this._drop(dt, eye, p);
    }
    if ((this.wait -= dt) <= 0) { this.steps++; this.wait = rush ? 0.13 + Math.random() * 0.09 : 0.35 + Math.random() * 1.5; this.tell.thump(this.at(this.roam.x, 2.8, this.roam.z), rush ? 1 : 0.35 + Math.random() * 0.35); }
  }
  at(x, y, z) { return new THREE.Vector3(x, this.lurker.root.position.y + y, z); }

  _drop(dt, eye, p) {
    const { crawl, rise, lurker: L } = this, P = crawl.plan, once = (n, t, f) => { if (crawl.t >= t && !this.done.has(n)) { this.done.add(n); f(); } };
    const held = crawl.t >= P.hang && !this.loose, spot = (x, y, z) => { const [a, b] = crawl.map(x, z); return this.at(a, y, b); };
    if (held) {      // 매달려 노려본다
      this.stay += dt; const { vel } = this.player, x = p.x - SPOT.x, z = p.z - SPOT.z;
      if (x * Math.sin(SPOT.yaw) + z * Math.cos(SPOT.yaw) < -PASSED || this.stay > STAY) { this.loose = true; crawl.frame.to = Math.atan2(x + vel.x * 0.4, z + vel.y * 0.4); }
    }
    crawl.update(dt, held); this.spill?.update(dt, eye);
    once('scream', 0.36, () => this.tell.scream(spot(75, 2.2, 65.5)));
    once('slam', P.land, () => { this.shake = 0.5; this.tell.slam(spot(75.6, 0.1, 66)); L._block(1, true); });
    once('go', P.free, () => {      // 걸음으로 넘어간다. 발은 지금 디딘 자리에서
      const o = L.root.position, foot = (S) => { const [x, , z] = crawl.limb('foot' + S, crawl.t).p; return { x: x - o.x, z: z - o.z }; };
      const [x, z] = crawl.map(75.6, 65.62);
      rise.resume({ x: x - o.x, z: z - o.z }, crawl.angle + 0.35, { L: foot('L'), R: foot('R') }); this.second = true; this.i = 0; this.goal = null; this.trail = this.retrace({ x, z }); L.crane = 0;
    });
    if (crawl.t > P.free) { const t = crawl.t; crawl.keep(); this._run(dt, eye, p, this.player.vel); if (this.state === 'drop') crawl.blend(ease(t, P.free, P.time - 0.02), true); L.body.updateMatrixWorld(true); }
    else if (crawl.t > P.land || crawl.t > P.fall && L.head.getWorldPosition(new THREE.Vector3()).distanceTo(eye) < 0.95) this.grab(p);      // 바로 밑에 있으면 떨어지는 얼굴이 눈앞에 온 순간 잡힌다
    if (!crawl.on && this.state === 'drop') this.state = 'run';
  }

  // 손이 닿을 만큼 가까운가 (사이에 벽이 없을 때만). 머리부터 나올 때(천장, 문틀)는 머리에서 잰다
  grab(p) {
    const L = this.lurker, h = L.head.getWorldPosition(new THREE.Vector3()), me = this.state === 'run' ? this.me : { x: h.x, z: h.z }; if (gap(me, p) > CATCH) return;
    const b = L.blocks[1], was = b.hx; b.hx = -1; const wall = this.player.blocked({ x: me.x, y: 1, z: me.z }, { x: p.x, y: 1, z: p.z }); b.hx = was;
    if (!wall) this.tell.caught(h);
  }
}
