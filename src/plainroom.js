import * as THREE from 'three';
import { TEX as T, part, tube, merge, matrix, boxUV } from './classroom.js';
import { placePickup } from './items.js';
import { deskKit } from './deskkit.js';
import { CHAT } from './festival.js';

// 아직 꾸미지 않은 방: 이야기에 필요한 것만 둔다. 맵의 방에 "interior": "council" | "grade"가 있으면 school.js가 부른다.
//   council 학생자치실: 책상과 켜져 있는 컴퓨터 (메신저 대화 = festival.js의 CHAT)
//   grade   1학년부: 책상과 그 위의 미술 교과실 열쇠
// 좌표는 office.js와 같다 (원점 = 문 반대편 벽의 가운데, +z = 문 쪽)
const TOP = 0.73, DW = 1.4, DD = 0.7;

export function buildPlainRoom(parent, { W, D }, kind) {
  const colliders = [], interactables = [], bins = {};
  const std = (o) => new THREE.MeshStandardMaterial(o), glow = (o) => new THREE.MeshBasicMaterial({ fog: false, ...o });
  const M = {                                                                        // 교무실과 똑같은 재질이라 하나로 합쳐진다
    top: std({ map: T.officeTopTexture(), roughness: 0.5 }),
    sheet: std({ map: T.officeSheetTexture(), roughness: 0.8 }),
    alu: std({ color: 0xa8aaa8, metalness: 0.6, roughness: 0.5 }),
    dark: std({ color: 0x262626, roughness: 0.6 }),
    white: std({ color: 0xd9d4c4, roughness: 0.55 }),
    screen: std({ color: 0x060606, roughness: 0.12, metalness: 0.3 }),
    seat: std({ color: 0x141414, roughness: 0.85 }),
  };
  const put = (mat, geo, at) => { if (at) geo.applyMatrix4(at); (bins[mat] ||= []).push(geo); };
  const { chair, monitor, keyboard, mouse } = deskKit(put);
  const inRoom = (x, z) => Math.abs(x) < W / 2 && z > 0 && z < D;

  // 책상: 앉는 쪽이 +z
  const desk = (x, z, ry) => {
    const at = matrix(x, 0, z, 0, ry, 0), t = 0.028;
    put('top', boxUV(new THREE.BoxGeometry(DW, t, DD), DW, t, DD, 1.4).translate(0, TOP - t / 2, 0), at);
    for (const s of [-1, 1]) { put('white', part(0.025, TOP - t - 0.02, DD - 0.08, s * (DW / 2 - 0.03), (TOP - t) / 2 + 0.01, 0), at); put('dark', part(0.04, 0.02, DD - 0.04, s * (DW / 2 - 0.03), 0.01, 0), at); }
    put('white', part(DW - 0.09, 0.42, 0.018, 0, TOP - t - 0.21, -DD / 2 + 0.07), at);
    colliders.push({ x, z, hx: DW / 2, hz: DD / 2, rot: ry, low: true });
    return (u, v, r = 0, y = TOP + 0.001) => at.clone().multiply(matrix(u, y, v, 0, r, 0));          // 책상 위의 자리
  };
  const sit = (at) => { chair(at); const p = new THREE.Vector3().setFromMatrixPosition(at); colliders.push({ x: p.x, z: p.z, hx: 0.25, hz: 0.25, rot: 0, low: true }); };

  if (kind === 'council') {
    const z = 0.46, on = desk(0, z, 0), map = T.messengerTexture(CHAT), y = TOP + 0.307, lean = -0.06;
    monitor(on(0, -0.12)); keyboard(on(-0.02, 0.17, 0.03)); mouse(on(0.32, 0.18, -0.15));
    put('dark', part(0.19, 0.42, 0.42, DW / 2 - 0.2, 0.24, 0), matrix(0, 0, z)); put('alu', part(0.02, 0.02, 0.004, DW / 2 - 0.2, 0.4, 0.211), matrix(0, 0, z));      // 본체
    sit(matrix(0.62, 0, z + 0.86, 0, -0.75, 0));                                      // 옆으로 밀려난 의자 (화면 앞에 설 수 있게)
    M.lit = glow({ map, color: new THREE.Color(2.6, 2.6, 2.6) });                       // 화면 밝기 보정(0.5쯤) 뒤에도 켜져 보이게 밝게
    put('lit', new THREE.PlaneGeometry(0.477, 0.268), on(0, -0.12).multiply(matrix(0, 0.306, 0.0182, lean)));
    // 화면 빛이 책상과 뒷벽에 번진 자리 (조명을 새로 켜지 않는다)
    M.halo = glow({ map: T.screenGlowTexture(), color: new THREE.Color(0.5, 0.58, 0.68), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    put('halo', new THREE.PlaneGeometry(1.36, 0.66).rotateX(-Math.PI / 2), on(0, 0, 0, TOP + 0.0025));
    put('halo', new THREE.PlaneGeometry(2.4, 1.7), matrix(0, y, 0.006));
    interactables.push({
      kind: 'read', label: '컴퓨터 보기', image: map.image, lit: true, frame: parent, position: new THREE.Vector3(0, y, z - 0.1),
      box: new THREE.Box3(new THREE.Vector3(-0.27, TOP, z - 0.18), new THREE.Vector3(0.27, TOP + 0.47, z - 0.06)), inside: (x, v) => Math.abs(x) < 1.1 && v > z && v < z + 1.9,
    });
  } else {
    const x = W / 2 - 3.1, z = D - 3.1, on = desk(x, z, Math.PI - 0.12);
    sit(matrix(x + 0.12, 0, z - 0.72, 0, Math.PI + 0.35, 0));
    const tray = on(0.06, -0.12, 0.12);                                               // 까만 쟁반: 은색 열쇠가 눈에 띄게
    put('dark', part(0.32, 0.006, 0.22, 0, 0.003, 0), tray);
    for (const s of [-1, 1]) { put('dark', part(0.32, 0.022, 0.008, 0, 0.011, s * 0.108), tray); put('dark', part(0.008, 0.022, 0.22, s * 0.158, 0.011, 0), tray); }
    const p = new THREE.Vector3().setFromMatrixPosition(tray), key = placePickup(parent, 'artKey', p.setY(TOP + 0.011), 0.9, inRoom);
    key.object.scale.setScalar(1.35);
    key.object.children.at(-1).rotation.y = 0.24;                                     // 누워 있으니 고리도 눕는다
    key.later = true;                                                                 // 이야기를 처음부터 다시 해도 여기 있다
    interactables.push(key);
  }

  const LIT = new Set(['lit', 'halo', 'sheet']);
  for (const [k, list] of Object.entries(bins)) {
    const m = new THREE.Mesh(merge(list), M[k]);
    m.castShadow = !LIT.has(k); m.receiveShadow = k !== 'lit' && k !== 'halo';
    parent.add(m);
  }
  return { colliders, interactables };
}
