import * as THREE from 'three';
import { part, tube, matrix } from './classroom.js';
import { OFFICE_SHEET } from './textures.js';

// 책상에 딸린 물건: 사무용 의자, 모니터, 키보드, 마우스. 교무실(office.js)과 학생자치실·1학년부(plainroom.js)가 같이 쓴다.
// put(재질 이름, 도형, 자리)만 넘기면 된다. 쓰는 재질: seat, dark, alu, screen, crack, sheet
// 모서리가 둥근 상자 (의자 방석, 등받이)
export function cushion(w, h, d, r) {
  const g = new THREE.BoxGeometry(w, h, d, 8, 4, 8), p = g.attributes.position, n = g.attributes.normal;
  const v = new THREE.Vector3(), c = new THREE.Vector3(), box = [w / 2 - r, h / 2 - r, d / 2 - r];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(...v.toArray().map((a, k) => Math.min(box[k], Math.max(-box[k], a))));
    v.sub(c).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
    p.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r);
  }
  return g;
}

export function deskKit(put) {
  // 인쇄물 한 장(sheet의 한 칸)을 평면으로. 기본은 위를 보고 눕는다 (글자 위쪽 = -z)
  const print = (name, w, h) => {
    const [x, y, sw, sh] = OFFICE_SHEET.cells[name], S = OFFICE_SHEET.size, g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, (x + 1 + uv.getX(i) * (sw - 2)) / S, 1 - (y + 1 + (1 - uv.getY(i)) * (sh - 2)) / S);
    return g.rotateX(-Math.PI / 2);
  };
  // 사무용 의자 (앉은 사람이 -z를 본다). 원점 = 바닥 가운데
  const chair = (at) => {
    put('seat', cushion(0.48, 0.08, 0.47, 0.035).applyMatrix4(matrix(0, 0.47, 0)), at);
    put('seat', cushion(0.44, 0.52, 0.06, 0.028).applyMatrix4(matrix(0, 0.84, 0.235, 0.13)), at);
    put('dark', part(0.07, 0.34, 0.02, 0, 0.6, 0.25, 0.05), at);
    put('dark', part(0.2, 0.03, 0.26, 0, 0.42, 0.03), at);
    put('alu', tube(0.025, 0.24, 0, 0.3, 0), at);
    put('dark', tube(0.036, 0.13, 0, 0.17, 0), at);
    for (const s of [-1, 1]) {                                              // 팔걸이
      put('dark', part(0.03, 0.2, 0.04, s * 0.265, 0.56, 0.04), at);
      put('dark', part(0.09, 0.02, 0.04, s * 0.225, 0.455, 0.04), at);
      put('dark', cushion(0.06, 0.03, 0.26, 0.012).applyMatrix4(matrix(s * 0.265, 0.67, 0.02)), at);
    }
    for (let i = 0; i < 5; i++) {                                           // 다섯 발과 바퀴
      const a = i / 5 * Math.PI * 2, spin = matrix(0, 0, 0, 0, a, 0), g = (q) => q.applyMatrix4(spin);
      put('dark', g(part(0.045, 0.03, 0.29, 0, 0.095, 0.155, 0.12)), at);
      put('dark', g(tube(0.027, 0.045, 0, 0.028, 0.29, 0, 0, Math.PI / 2)), at);
    }
  };
  const monitor = (at, broken) => {
    if (broken) put('crack', new THREE.PlaneGeometry(0.44, 0.27).applyMatrix4(matrix(broken, 0.306, 0.0195, -0.06)), at);
    put('dark', part(0.52, 0.32, 0.03, 0, 0.3, 0, -0.06), at);
    put('screen', part(0.485, 0.275, 0.004, 0, 0.306, 0.0155, -0.06), at);
    put('dark', part(0.2, 0.17, 0.04, 0, 0.3, -0.03, -0.06), at);
    put('dark', part(0.05, 0.2, 0.025, 0, 0.11, -0.045), at);
    put('dark', part(0.24, 0.014, 0.17, 0, 0.007, -0.02), at);
  };
  const keyboard = (at) => {
    put('dark', part(0.44, 0.018, 0.145, 0, 0.009, 0), at);
    put('sheet', print('keys', 0.43, 0.136).translate(0, 0.0186, 0), at);
  };
  const mouse = (at) => put('dark', new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.031, 0.03, 0.054), at);
  return { print, chair, monitor, keyboard, mouse };
}
