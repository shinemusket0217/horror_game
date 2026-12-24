import * as THREE from 'three';
import { SparkShower } from './lamps.js';
import { TEX as T, merge, tube } from './classroom.js';
import { rng } from './textures.js';

// 복도 천장의 타일 한 장. 손전등이 꺼진 뒤에만 떨어진다 (main.js의 updateTile). 떨어지기 전에는 천장과 똑같아서 비스듬히 비춰도 티가 나지 않는다. 다가가면 떨어져 바닥에서 깨지고, 그 구멍에서 전선이 툭 늘어져 흔들리며 스파크가 튄다.
// 떨어진 뒤에는 조각과 전선이 그대로 남고, 가끔 약하게 스파크가 튄다. (구멍과 그 속은 school.js, corridor.js가 만든다)
// 원점 = 구멍 가운데의 천장 면, +x = 1-11 쪽(보통 걸어오는 쪽)
export const FALL_SPOT = { x: 81.3, z: 59.1 };    // 이 좌표를 덮는 빠진 타일 자리를 쓴다
const G = 9.8, TIP = 0.16, REACH = 1.1, LEAD = 0.6;  // TIP: 한쪽이 처졌다가 떨어지기까지(초), REACH: 이만큼 다가가면(m), LEAD: 걷는 빠르기만큼 미리(초)
const S = 0.292, CELL = 0.3, THICK = 0.014, LIVE = 14;     // 타일 반 폭, 구멍 반 폭, 두께, 스파크가 튀는 거리(m)
const HUNG = 0.62;                                          // 전선이 늘어진 길이
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
// 깨지는 모양: 갈라진 금을 따라 세 조각 (x, z)
const CRACK = [[-S, 0.05], [-0.13, -0.03], [-0.02, 0.06], [0.12, -0.01], [S, 0.07]];
const PIECES = [[...CRACK, [S, S], [-S, S]], [[-S, -S], [0.05, -S], [0.02, -0.14], [-0.02, 0.06], [-0.13, -0.03], [-S, 0.05]], [[0.05, -S], [S, -S], [S, 0.07], [0.12, -0.01], [-0.02, 0.06], [0.02, -0.14]]];

export class FallTile {
  // at: 구멍 가운데(천장 면), height: 바닥까지, ceiling: 천장 재질, onCrack/onCrash(자리): 소리
  constructor(scene, at, height, ceiling, { onCrack, onCrash } = {}) {
    this.at = at; this.H = height; this.onCrack = onCrack; this.onCrash = onCrash;
    const root = this.root = new THREE.Group(), r = rng(8160);
    root.position.copy(at);
    // ── 타일 조각 ── 붙어 있을 때 옆 타일과 무늬가 이어지게 질감 좌표를 천장과 똑같이 준다
    this.pieces = PIECES.map((poly, n) => {
      const c = poly.reduce((s, [x, z]) => [s[0] + x / poly.length, s[1] + z / poly.length], [0, 0]);
      const geo = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x - c[0], z - c[1]))), { depth: THICK, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, THICK, 0);
      const p = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + c[0] + at.x, p.getZ(i) + c[1] + at.z);
      geo.clearGroups();
      const mesh = new THREE.Mesh(geo, ceiling);
      mesh.castShadow = mesh.receiveShadow = true;
      root.add(mesh);
      return { mesh, home: new THREE.Vector3(c[0], 0, c[1]), pos: mesh.position, rot: mesh.quaternion, vel: new THREE.Vector3(), spin: new THREE.Vector3(), flat: new THREE.Quaternion().setFromAxisAngle(UP, [0.25, -0.5, 0.9][n]).multiply(_q.setFromAxisAngle(Z, n === 1 ? Math.PI : 0)), lift: n === 1 ? THICK + 0.002 : 0.002, down: false };
    });
    // ── 떨어지기 전의 천장 ── 구멍을 천장(school.js)과 같은 재질, 같은 무늬로 메운 판
    // 가장자리를 4 mm 겹쳐서 덮는다: 딱 맞추면 모서리 틈으로 구멍 옆면이 흰 줄처럼 비친다
    const C = CELL + 0.004, lid = new THREE.PlaneGeometry(C * 2, C * 2).rotateX(Math.PI / 2).translate(0, -0.001, 0), lp = lid.attributes.position;
    for (let i = 0; i < lp.count; i++) lid.attributes.uv.setXY(i, lp.getX(i) + at.x, lp.getZ(i) + at.z);
    const front = ceiling.clone();                            // 구멍 옆면보다 늘 앞에 그려지게 (같은 셰이더를 쓴다)
    Object.assign(front, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -16 });
    this.lid = new THREE.Mesh(lid, front);
    this.lid.receiveShadow = true;
    root.add(this.lid);
    // ── 부스러기 ── 한 덩어리로 그리고 자리만 옮긴다
    this.bits = Array.from({ length: 46 }, (_, i) => {
      const s = 0.007 + r() * r() * 0.035;
      return { size: [s, 0.003 + s * 0.3, s * (0.5 + r() * 0.6)], early: i < 9, u: r() * 2 - 1, w: r() * 2 - 1, a: r() * 6.3, out: 0.3 + r() * r() * 2.3, up: 0.4 + r() * 1.7, wait: r() * 0.12, pos: new THREE.Vector3(), rot: new THREE.Quaternion(), vel: new THREE.Vector3(), spin: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(26) };
    });
    const crumbs = merge(this.bits.map((b) => new THREE.BoxGeometry(...b.size)));
    this.crumbs = new THREE.Mesh(crumbs, new THREE.MeshStandardMaterial({ color: 0xb7b4aa, roughness: 0.95 }));
    this.crumbs.frustumCulled = false;
    this.crumbs.receiveShadow = true;
    this.rest = { p: crumbs.attributes.position.array.slice(), n: crumbs.attributes.normal.array.slice() };
    root.add(this.crumbs);
    // ── 전선 ── 속에 말려 있다가 풀려 늘어진다. 원점 = 매달린 곳
    const V = (x, y, z) => new THREE.Vector3(x, y, z), wire = this.wire = new THREE.Group();
    const main = new THREE.CatmullRomCurve3([V(0, 0, 0), V(0.02, -0.14, 0), V(0.028, -0.36, 0), V(0.03, -HUNG, 0)]);
    const other = new THREE.CatmullRomCurve3([V(-0.03, 0, 0.03), V(-0.045, -0.12, 0.045), V(-0.052, -0.25, 0.05), V(-0.054, -0.38, 0.05)]);
    const rubber = new THREE.Mesh(merge([new THREE.TubeGeometry(main, 22, 0.009, 6), new THREE.TubeGeometry(other, 14, 0.007, 6)]), new THREE.MeshStandardMaterial({ color: 0x6b6358, roughness: 0.6 }));
    const copper = new THREE.Mesh(merge([[0.034, 0.12], [0.028, -0.25], [0.038, 0.4]].map(([x, tilt]) => tube(0.0022, 0.035, x, -HUNG - 0.012, 0, 0, 0, tilt))), new THREE.MeshStandardMaterial({ color: 0xc07a4a, roughness: 0.4 }));
    rubber.castShadow = true;
    wire.add(rubber, copper);
    wire.position.set(0.06, 0.24, 0.04);
    root.add(wire);
    // ── 스파크 ── (조명을 새로 켜지 않는다: 빛 개수가 바뀌면 셰이더를 다시 만든다)
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.sparkTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false }));
    root.add(this.glow);
    this.shower = new SparkShower(root, 0.55);
    root.traverse((o) => { o.userData.dynamic = true; });
    scene.add(root);
    this.reset();
  }

  // 아직 붙어 있는 상태로
  reset() {
    this.t = -1; this.broken = false;
    this.wire.visible = this.crumbs.visible = this.glow.visible = false;
    this.shower.life.fill(0); this.shower.alive = 0;
    this.flashes = 0; this.blink = 0; this.next = Infinity; this.lit = false;
    this.fall = null;
    this._hinge(0);
    this._cover(true);
  }
  _cover(on) { this.lid.visible = on; for (const p of this.pieces) p.mesh.visible = !on; }
  get fallen() { return this.t >= 0; }

  // 먼 쪽 모서리를 걸고 가까운 쪽(+x)이 angle만큼 처진 자세
  _hinge(angle) {
    this.angle = angle;
    this.mid = new THREE.Vector3(-S + Math.cos(angle) * S, 0.003 - Math.sin(angle) * S, 0);
    this._whole();
  }
  _whole() {
    _q.setFromAxisAngle(Z, -this.angle);
    for (const p of this.pieces) { p.pos.copy(p.home).applyQuaternion(_q).add(this.mid); p.rot.copy(_q); }
  }

  // from: 플레이어 자리, speed: 걷는 빠르기 (m/s)
  approach(from, speed) {
    if (this.t >= 0) return;
    if (Math.hypot(from.x - this.at.x, from.z - this.at.z) < REACH + Math.min(speed, 3.5) * LEAD) this.drop();
  }
  drop() {
    if (this.t >= 0) return;
    this.t = 0;
    this._cover(false);
    this.crumbs.visible = true;
    for (const b of this.bits) if (b.early) { b.pos.set(b.u * S, -0.01, b.w * S); b.vel.set(0, 0, 0); b.on = true; } else { b.on = false; b.pos.set(0, 0.1, 0); }
    this.onCrack?.(this.at);
  }

  update(dt, env, far) {
    if (this.t < 0) return;
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 90) this._step(Math.min(left, 1 / 90));
    if (this.t < 5) this._crumbs();
    this._spark(dt, env, far);
  }

  _step(dt) {
    const t = this.t += dt, floor = -this.H;
    if (t < TIP) { this._hinge(0.45 * (t / TIP) ** 2); return; }
    if (!this.fall) {                                      // 걸린 모서리가 빠진다: 전선이 같이 끌려 나온다
      this.fall = { v: -0.7, w: 1.5 };
      this.wire.visible = true;
      this.next = 0.1;
    }
    if (!this.broken) {
      this.fall.v -= G * dt;
      this.mid.y += this.fall.v * dt; this.mid.x += 0.12 * dt;
      this.angle += this.fall.w * dt;
      this._whole();
      if (this.mid.y - Math.abs(Math.sin(this.angle)) * S <= floor + 0.01) this._break(floor);
    } else if (t < 5) for (const p of this.pieces) {
      p.vel.y -= G * dt;
      p.pos.addScaledVector(p.vel, dt);
      // 기울어져 있을수록 모서리가 먼저 닿는다
      const low = floor + p.lift + 0.17 * Math.sqrt(Math.max(0, 1 - _v.copy(UP).applyQuaternion(p.rot).y ** 2));
      if (p.pos.y <= low) {
        p.pos.y = low;
        p.vel.y = p.vel.y < -0.9 ? -p.vel.y * 0.22 : 0;
        p.down = true;
      }
      if (p.down) {                                        // 미끄러지다 납작하게 눕는다
        const d = Math.exp(-dt * 6);
        p.vel.x *= d; p.vel.z *= d;
        p.rot.slerp(p.flat, 1 - Math.exp(-dt * 11));
      } else p.rot.premultiply(_q.setFromAxisAngle(_v.copy(p.spin).normalize(), p.spin.length() * dt));
    }
    for (const b of this.bits) {
      if (!b.on) continue;
      if (b.wait > 0 && b.early) { b.wait -= dt; continue; }
      b.vel.y -= G * dt;
      b.pos.addScaledVector(b.vel, dt);
      const low = floor + b.size[1] / 2 + 0.001;
      if (b.pos.y <= low) {
        b.pos.y = low; b.vel.y = b.vel.y < -0.7 ? -b.vel.y * 0.25 : 0;
        const d = Math.exp(-dt * 9);
        b.vel.x *= d; b.vel.z *= d;
        b.rot.slerp(_q.setFromAxisAngle(UP, b.a), 1 - Math.exp(-dt * 16));
      } else b.rot.premultiply(_q.setFromAxisAngle(_v.copy(b.spin).normalize(), b.spin.length() * dt));
    }
    // 전선: 튕기며 풀렸다가 흔들림이 잦아든다
    const s = t - TIP, k = Math.exp(-s * 5) * Math.cos(s * 15);
    this.wire.scale.y = Math.min(1.06, Math.max(0.15, 1 - 0.85 * k));
    this.wire.rotation.z = 0.55 * Math.exp(-s * 0.55) * Math.sin(s * 3.9 + 0.4) + 0.012 * Math.sin(s * 1.3);
    this.wire.rotation.x = 0.3 * Math.exp(-s * 0.5) * Math.sin(s * 4.3);
  }

  _break(floor) {
    this.broken = true;
    const out = [[-0.1, 0.9, 1.0], [-1.0, 1.1, -0.6], [0.55, 1.5, -0.8]];
    this.pieces.forEach((p, i) => {
      p.vel.set(...out[i]);
      p.spin.set([2.5, -3, -5][i], [1, -2, 3][i], [-2, 3, -4][i]);
      p.pos.y = Math.max(p.pos.y, floor + 0.03);
      p.down = false;
    });
    for (const b of this.bits) {
      if (b.early) continue;
      b.pos.set(this.mid.x + b.u * 0.12, floor + 0.03, b.w * S);
      b.vel.set(Math.cos(b.a) * b.out, b.up, Math.sin(b.a) * b.out);
      b.on = true;
    }
    this.onCrash?.(_v.set(this.at.x, this.at.y + floor + 0.05, this.at.z));
  }

  _crumbs() {
    const { position, normal } = this.crumbs.geometry.attributes, { p, n } = this.rest;
    this.bits.forEach((b, i) => {
      for (let k = i * 24; k < i * 24 + 24; k++) {
        const j = k * 3;
        _v.set(p[j], p[j + 1], p[j + 2]).applyQuaternion(b.rot).add(b.pos);
        position.setXYZ(k, _v.x, _v.y, _v.z);
        _v.set(n[j], n[j + 1], n[j + 2]).applyQuaternion(b.rot);
        normal.setXYZ(k, _v.x, _v.y, _v.z);
      }
    });
    position.needsUpdate = normal.needsUpdate = true;
  }

  // 전선 끝의 스파크: 늘어질 때 한 번 크게, 흔들리는 동안 두어 번, 그 뒤로는 가끔 약하게
  _spark(dt, env, far) {
    const { glow, shower } = this;
    if ((this.next -= dt) <= 0 && !this.flashes) {
      const s = this.t, first = s < 0.6, k = this.power = first ? 1 : s < 4 ? 0.6 : 0.35;
      this.flashes = (first ? 3 : 2) + Math.floor(Math.random() * 2);
      this.next = first ? 0.75 : s < 3 ? 1.1 + Math.random() * 0.6 : 3 + Math.random() * 6;
      if (far > LIVE) this.flashes = 0;
      else env.sound(this.wire.localToWorld(_v.set(0.03, -HUNG, 0)), 0.3 + 0.6 * k);
    }
    if (this.flashes && (this.blink -= dt) <= 0) {
      const lit = this.lit = !this.lit, k = this.power;
      this.blink = lit ? 0.03 + Math.random() * 0.04 : 0.03 + Math.random() * 0.09;
      this.wire.updateMatrix();
      glow.position.set(0.032, -HUNG - 0.02, 0).applyMatrix4(this.wire.matrix);
      if (lit) shower.emit(glow.position, Math.round(1.5 + 4 * k + Math.random() * 1.5), { force: 0.45 + 0.4 * k, drop: this.H + glow.position.y - 0.01 });
      else this.flashes--;
      glow.visible = lit;
      glow.material.opacity = 0.35 + 0.35 * k + Math.random() * 0.25;
      glow.material.color.setScalar(1.1 * env.gain);
      glow.scale.setScalar(0.08 + 0.1 * k + Math.random() * 0.08);
    }
    shower.points.visible = shower.alive > 0;
    shower.update(dt, env.gain * 0.7, env.px);
  }
}
