import * as THREE from 'three';
import { rng } from './textures.js';

// 떨어진 TV 화면의 노이즈: 화면 전체가 아니라 가로 띠와 조각 몇 개만 잠깐씩 '치지직' 켜졌다 꺼진다.
// 떨어진 TV는 뒤집혀 기대어 있어서, 보이는 쪽이 어느 면이든 나오게 양쪽 면에 똑같이 그린다
// [시작, 끝, 세기]: 컷신이 시작된 뒤의 초. 발소리가 나기(4.3초) 전에 완전히 죽는다
export const FIZZ = [[0.2, 0.62, 1], [0.98, 1.1, 0.5], [1.5, 2.25, 1], [2.62, 2.72, 0.4], [3.05, 3.42, 0.7], [3.72, 3.78, 0.3]];
const PATCHES = 9, TICK = 0.045;

function staticTexture() {
  const s = 256, c = document.createElement('canvas'), ctx = c.getContext('2d'), r = rng(717);
  c.width = c.height = s;
  const img = ctx.createImageData(s, s);
  for (let y = 0; y < s; y++) {
    const line = (0.55 + 0.45 * r()) * (y % 2 ? 1 : 0.6);                 // 줄마다 밝기가 다르다
    for (let x = 0; x < s; x++) {
      const v = r() ** 1.7 * 255 * line, i = (y * s + x) * 4;
      img.data[i] = v * 0.88; img.data[i + 1] = v * 0.97; img.data[i + 2] = v; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class TvStatic {
  constructor(parent, { w, h, d }) {
    Object.assign(this, { w, h, d });
    const geo = new THREE.BufferGeometry(), n = PATCHES * 2, index = [];
    this.at = new THREE.BufferAttribute(new Float32Array(n * 12), 3).setUsage(THREE.DynamicDrawUsage);
    this.uv = new THREE.BufferAttribute(new Float32Array(n * 8), 2).setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < n; i++) index.push(...[0, 1, 2, 0, 2, 3].map((k) => i * 4 + k));
    geo.setAttribute('position', this.at);
    geo.setAttribute('uv', this.uv);
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 12).fill(1), 3));      // 쓰이지는 않지만, 없으면 셰이더가 따로 하나 더 생긴다
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: staticTexture(), fog: false }));
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
    this.off();
  }

  off() { this.mesh.visible = false; this.now = -1; this.tick = -1; }

  // t: 컷신이 시작된 뒤 흐른 시간. 새로 '치지직'이 시작되면 그 구간을 돌려준다 (소리용)
  update(t) {
    const k = FIZZ.findIndex(([a, b]) => t >= a && t < b);
    if (k < 0) { this.off(); return null; }
    const tick = Math.floor(t / TICK), started = k !== this.now;
    if (tick !== this.tick) { this.tick = tick; this.shuffle(FIZZ[k][2]); }
    this.now = k;
    return started ? FIZZ[k] : null;
  }

  shuffle(power) {
    const r = Math.random, { w, h, d } = this, on = r() < 0.16 ? 0 : 2 + Math.floor(r() * (PATCHES - 2) * power);     // 가끔 뚝 끊긴다
    for (let i = 0; i < PATCHES; i++) {
      const bar = i % 3 !== 0;                                  // 가는 띠와 뭉툭한 조각
      const pw = i >= on ? 0 : bar ? w * (0.2 + r() * 0.72) : w * (0.08 + r() * 0.24);
      const ph = i >= on ? 0 : bar ? 0.008 + r() * 0.04 : 0.05 + r() * 0.16;
      const x = (r() - 0.5) * (w * 0.96 - pw), y = (r() - 0.5) * (h * 0.94 - ph), u = r(), v = r();
      for (const s of [1, -1]) {
        const o = (i * 2 + (s < 0 ? 1 : 0)) * 4, z = s * (d / 2 + 0.003 + i * 0.0004);
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], c) => {
          this.at.setXYZ(o + c, x + s * a * pw / 2, y + b * ph / 2, z);
          this.uv.setXY(o + c, u + a * pw * 0.3, v + b * ph * 0.3);      // 1 m에 0.6장: 알갱이가 6 mm쯤
        });
      }
    }
    this.at.needsUpdate = this.uv.needsUpdate = true;
    this.mesh.material.color.setScalar((0.5 + r() * 0.6) * (0.5 + 0.5 * power));
    this.mesh.visible = on > 0;
  }
}
