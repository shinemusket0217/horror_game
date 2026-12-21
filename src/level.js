import * as THREE from 'three';
import { wallTexture, floorTexture, ceilingTexture, crateTexture } from './textures.js';

// 좌표계: 바닥 y = 0, 방 중심 (0, 0, 0), 복도는 -z 방향으로 뻗는다.
//   방     x ∈ [-4, 4],  z ∈ [-4, 4],   천장 3.0 m
//   문     북쪽 벽(z = -4) 가운데, 폭 1.0 m, 높이 2.1 m
//   복도   x ∈ [-1, 1],  z ∈ [-24.2, -4.2] (20 m), 천장 2.8 m
export const ROOM = { half: 4, height: 3.0 };
export const CORRIDOR = { halfWidth: 1, height: 2.8, zStart: -4.2, zEnd: -24.2 };
export const DOOR = { width: 1.0, height: 2.1 };
const WALL_T = 0.2;
const TILE_M = 2.0; // 질감 한 장이 덮는 실제 길이(m)

// 상자 면마다 실제 크기에 맞춰 UV를 늘려 질감이 늘어나 보이지 않게 한다.
function boxUV(geo, w, h, d, tile = TILE_M) {
  const uv = geo.attributes.uv;
  // BoxGeometry 면 순서: +x, -x, +y, -y, +z, -z (면마다 정점 4개)
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = dims[f];
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * su / tile, uv.getY(k) * sv / tile);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

function planeUV(geo, w, h, tile = TILE_M) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tile, uv.getY(i) * h / tile);
  uv.needsUpdate = true;
  return geo;
}

export function buildLevel(scene) {
  const colliders = [];

  const wallMat = new THREE.MeshStandardMaterial({ map: wallTexture(), roughness: 0.92, metalness: 0 });
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.75, metalness: 0 });
  const ceilMat = new THREE.MeshStandardMaterial({ map: ceilingTexture(), roughness: 0.95, metalness: 0 });
  const crateMat = new THREE.MeshStandardMaterial({ map: crateTexture(), roughness: 0.85, metalness: 0 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x3a2e24, roughness: 0.7 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 0.6, map: crateTexture() });

  function box(w, h, d, x, y, z, mat, { collide = true, rotY = 0, tile = TILE_M } = {}) {
    const m = new THREE.Mesh(boxUV(new THREE.BoxGeometry(w, h, d), w, h, d, tile), mat);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    if (collide) colliders.push(makeCollider(m, w, d));
    return m;
  }

  function plane(w, h, x, y, z, rotX, mat) {
    const m = new THREE.Mesh(planeUV(new THREE.PlaneGeometry(w, h), w, h), mat);
    m.position.set(x, y, z);
    m.rotation.x = rotX;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  }

  const R = ROOM.half, RH = ROOM.height;
  const C = CORRIDOR, CH = C.height, cw = C.halfWidth;
  const cLen = C.zStart - C.zEnd;
  const cMid = (C.zStart + C.zEnd) / 2;
  const dh = DOOR.width / 2;

  // ── 방 ──
  plane(R * 2, R * 2, 0, 0, 0, -Math.PI / 2, floorMat);
  plane(R * 2, R * 2, 0, RH, 0, Math.PI / 2, ceilMat);
  box(R * 2 + WALL_T * 2, RH, WALL_T, 0, RH / 2, R + WALL_T / 2, wallMat);        // 남
  box(WALL_T, RH, R * 2 + WALL_T * 2, R + WALL_T / 2, RH / 2, 0, wallMat);        // 동
  box(WALL_T, RH, R * 2 + WALL_T * 2, -R - WALL_T / 2, RH / 2, 0, wallMat);       // 서
  // 북쪽 벽: 문 구멍을 남기고 세 조각
  const sideW = R + WALL_T - dh;
  box(sideW, RH, WALL_T, -(dh + sideW / 2), RH / 2, -R - WALL_T / 2, wallMat);
  box(sideW, RH, WALL_T, dh + sideW / 2, RH / 2, -R - WALL_T / 2, wallMat);
  box(DOOR.width, RH - DOOR.height, WALL_T, 0, DOOR.height + (RH - DOOR.height) / 2, -R - WALL_T / 2, wallMat, { collide: false });

  // 문틀
  const ft = 0.06, fd = WALL_T + 0.04;
  box(ft, DOOR.height, fd, -dh - ft / 2, DOOR.height / 2, -R - WALL_T / 2, trimMat, { collide: false });
  box(ft, DOOR.height, fd, dh + ft / 2, DOOR.height / 2, -R - WALL_T / 2, trimMat, { collide: false });
  box(DOOR.width + ft * 2, ft, fd, 0, DOOR.height + ft / 2, -R - WALL_T / 2, trimMat, { collide: false });

  // 방 안쪽으로 반쯤 열린 문짝 (경첩: 문 왼쪽)
  const hinge = new THREE.Group();
  hinge.position.set(-dh, 0, -R);
  hinge.rotation.y = -THREE.MathUtils.degToRad(78);
  scene.add(hinge);
  const leafW = DOOR.width - 0.03, leafT = 0.045;
  const leaf = new THREE.Mesh(boxUV(new THREE.BoxGeometry(leafW, DOOR.height - 0.02, leafT), leafW, DOOR.height, leafT, 1.2), doorMat);
  leaf.position.set(leafW / 2, (DOOR.height - 0.02) / 2, leafT / 2);
  leaf.castShadow = leaf.receiveShadow = true;
  hinge.add(leaf);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), new THREE.MeshStandardMaterial({ color: 0x8a7a5a, metalness: 0.8, roughness: 0.35 }));
  knob.position.set(leafW - 0.08, 1.0, leafT + 0.03);
  knob.castShadow = true;
  hinge.add(knob);
  scene.updateMatrixWorld(true);
  colliders.push(makeCollider(leaf, leafW, leafT));

  // ── 복도 ──
  // 바닥은 문 구멍(벽 두께)까지 이어 붙인다.
  plane(cw * 2, cLen + WALL_T, 0, 0, cMid + WALL_T / 2, -Math.PI / 2, floorMat);
  plane(cw * 2, cLen, 0, CH, cMid, Math.PI / 2, ceilMat);
  box(WALL_T, CH, cLen, -cw - WALL_T / 2, CH / 2, cMid, wallMat);
  box(WALL_T, CH, cLen, cw + WALL_T / 2, CH / 2, cMid, wallMat);
  box(cw * 2 + WALL_T * 2, CH, WALL_T, 0, CH / 2, C.zEnd - WALL_T / 2, wallMat);  // 막다른 끝
  // 벽 아래 걸레받이: 바닥과 벽 경계가 어둠 속에서도 읽히게
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 0.8 });
  box(0.02, 0.12, cLen, -cw + 0.01, 0.06, cMid, skirtMat, { collide: false });
  box(0.02, 0.12, cLen, cw - 0.01, 0.06, cMid, skirtMat, { collide: false });

  // ── 상자: 책상 크기 6개 + 사람 키 1개 ──
  const desk = { w: 1.2, h: 0.75, d: 0.7 };
  const deskSpots = [
    [-2.7, 2.7, 8], [-2.8, 1.1, -4], [2.5, 2.9, 22],
    [3.1, -0.6, 90], [-1.6, -1.9, 35], [1.3, 0.7, -14],
  ];
  const crates = [];
  for (const [x, z, deg] of deskSpots) {
    crates.push(box(desk.w, desk.h, desk.d, x, desk.h / 2, z, crateMat, { rotY: THREE.MathUtils.degToRad(deg), tile: 1.2 }));
  }
  crates.push(box(0.7, 1.8, 0.6, 3.25, 0.9, -3.15, crateMat, { rotY: THREE.MathUtils.degToRad(12), tile: 1.2 }));

  scene.updateMatrixWorld(true);
  return { colliders, crates };
}

// 바닥 평면(xz) 위의 회전된 직사각형. 플레이어(원)와의 충돌에 쓴다.
function makeCollider(mesh, w, d) {
  mesh.updateWorldMatrix(true, false);
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  mesh.matrixWorld.decompose(pos, quat, new THREE.Vector3());
  const rotY = new THREE.Euler().setFromQuaternion(quat, 'YXZ').y;
  return { x: pos.x, z: pos.z, hx: w / 2, hz: d / 2, rot: rotY };
}
