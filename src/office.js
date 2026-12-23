import * as THREE from 'three';
import { TEX as T, part, tube, merge, matrix, boxUV } from './classroom.js';
import { OFFICE_SHEET, OFFICE_GEAR } from './textures.js';
import { placePickup } from './items.js';

// 교무실 안. 맵의 방에 "interior": "office"가 있으면 school.js가 부른다.
//
// 좌표계 (바닥 y = 0): 원점 = 문 반대편 벽의 가운데, +z = 문 쪽, x = 좌우. W·D = 벽 안쪽 폭과 깊이
// 칸막이 책상 4개가 2×2로 붙어 한 덩어리다. 가운데 칸막이가 벽에서 문 쪽으로 뻗고, 그 양옆에 두 명씩
// 마주 앉는다. 안쪽 두 책상은 옆면이 문 반대편 벽에 닿는다.
const DW = 1.4, DD = 0.7, TOP = 0.73;          // 책상 하나의 폭, 자리 좌표의 기준 깊이(가운데 칸막이 = -DD/2), 높이
// 책상은 ㄱ자: 앉는 쪽은 얕고, 가운데 칸막이 쪽 끝은 앞으로 둥글게 튀어나와 있다
const SLIM = 0.58, WING = 0.87;                // 앉는 쪽 깊이, 튀어나온 쪽 깊이 (칸막이도 여기까지)
const FRONT_WALL = 0.255;                         // 앞면 유리 뒤에 선 벽의 안쪽 면까지 (문 쪽 끝에서)
const PT = 0.036, PH = 1.2;                    // 칸막이 두께, 높이

// 모서리가 둥근 상자 (의자 방석, 등받이)
function cushion(w, h, d, r) {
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

export function buildOffice(parent, { W, D, H }) {
  const rand = T.rng(415);
  const colliders = [];
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    floor: std({ map: T.terrazzoTexture(), roughness: 0.32 }),
    ceiling: std({ map: T.ceilingTileTexture(), roughness: 0.95 }),
    top: std({ map: T.officeTopTexture(), roughness: 0.5 }),
    // 칸막이와 책은 비스듬히 보이는 옆면일수록 뒤로 밀어 그린다. 그대로 두면 가려진 옆면이 점선처럼 비친다
    fabric: std({ map: T.officeFabricTexture(), roughness: 0.95, polygonOffset: true, polygonOffsetFactor: 1 }),
    frame: std({ color: 0xa8aaa8, metalness: 0.6, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: 1 }),
    cover: std({ map: T.officeSheetTexture(), roughness: 0.8, polygonOffset: true, polygonOffsetFactor: 1 }),
    pages: std({ color: 0xd9d4c4, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: 1 }),
    sheet: std({ map: T.officeSheetTexture(), roughness: 0.8 }),
    crack: std({ map: T.glassCrackTexture(), transparent: true, depthWrite: false, roughness: 0.15, metalness: 0.2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    gear: std({ map: T.officeGearTexture(), roughness: 0.5 }),                // 장, 전자레인지, 복합기
    // 아래는 교실과 똑같은 재질이라 하나로 합쳐진다
    alu: std({ color: 0xa8aaa8, metalness: 0.6, roughness: 0.5 }),
    dark: std({ color: 0x262626, roughness: 0.6 }),
    white: std({ color: 0xd9d4c4, roughness: 0.55 }),
    screen: std({ color: 0x060606, roughness: 0.12, metalness: 0.3 }),
    seat: std({ color: 0x141414, roughness: 0.85 }),
  };
  const bins = Object.fromEntries(Object.keys(M).map((k) => [k, []]));
  // mat 재질로, 자리 at(행렬)에 놓는다
  const put = (mat, geo, at) => { if (at) geo.applyMatrix4(at); bins[mat].push(geo); };
  // 재질 무늬가 실제 크기로 나오는 상자
  const tiled = (w, h, d, x, y, z, tile) => boxUV(new THREE.BoxGeometry(w, h, d), w, h, d, tile).applyMatrix4(matrix(x, y, z));
  // 인쇄물 한 장(sheet의 한 칸)을 평면으로. 기본은 위를 보고 눕는다 (글자 위쪽 = -z)
  const print = (name, w, h) => {
    const [x, y, sw, sh] = OFFICE_SHEET.cells[name], S = OFFICE_SHEET.size, g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, (x + 1 + uv.getX(i) * (sw - 2)) / S, 1 - (y + 1 + (1 - uv.getY(i)) * (sh - 2)) / S);
    return g.rotateX(-Math.PI / 2);
  };

  // ── 바닥과 천장 (복도의 회색 격자 위에 덮는다) ──
  for (const [mat, y, up, tile] of [['floor', 0.002, 1, 2], ['ceiling', H - 0.003, -1, 1.2]]) {
    const g = new THREE.PlaneGeometry(W, D), uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * W / tile, uv.getY(i) * D / tile);
    put(mat, g.rotateX(-up * Math.PI / 2), matrix(0, y, D / 2));
  }
  // 꺼진 형광등 두 개
  for (const z of [D * 0.27, D * 0.7]) {
    put('white', part(0.34, 0.04, 1.24, 0, H - 0.02, z));
    put('alu', part(0.28, 0.006, 1.16, 0, H - 0.043, z));
  }

  // ── 책상 자리: 사람은 +z에 앉아 -z(가운데 칸막이)를 본다 ──
  const seats = [[-1, 0], [1, 0], [-1, 1], [1, 1]].map(([side, row]) => ({
    side, row, at: matrix(side * (PT / 2 + DD / 2), 0, PT + DW / 2 + row * (DW + PT), 0, side * Math.PI / 2, 0),
  }));
  const LEN = (DW + PT) * 2 + PT;                // 덩어리 길이 (벽에서 문 쪽으로)
  const REACH = PT / 2 + WING;                   // 가운데에서 튀어나온 책상 앞면까지

  // 칸막이: 천을 씌운 판 + 알루미늄 테
  const panel = (len, x, z, along) => {          // along: 'z' = 벽에서 문 쪽으로, 'x' = 좌우로
    const box = (l, h, t, off, y) => (along === 'z' ? [t, h, l, x, y, z + off] : [l, h, t, x + off, y, z]);
    put('fabric', tiled(...box(len - 0.05, PH - 0.13, PT - 0.012, 0, 0.09 + (PH - 0.13) / 2), 0.5));
    put('frame', part(...box(len, 0.03, PT, 0, PH - 0.015)));
    put('frame', part(...box(len, 0.03, PT, 0, 0.075)));
    for (const s of [-1, 1]) {
      put('frame', part(...box(0.03, PH, PT, s * (len / 2 - 0.015), PH / 2)));
      put('dark', part(...box(0.05, 0.02, PT + 0.02, s * (len / 2 - 0.06), 0.01)));
    }
  };
  panel(LEN, 0, LEN / 2, 'z');
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) panel(WING, s * (PT / 2 + WING / 2), PT / 2 + i * (DW + PT), 'x');
  colliders.push({ x: 0, z: LEN / 2, hx: PT / 2 + SLIM, hz: LEN / 2, rot: 0, low: true });
  colliders.push({ x: 0, z: LEN / 2, hx: REACH, hz: PT / 2 + 0.44, rot: 0, low: true });          // 튀어나온 쪽 (가운데 칸막이 양옆)
  for (const z of [PT / 2, LEN - PT / 2]) colliders.push({ x: 0, z, hx: REACH, hz: PT / 2 + 0.01, rot: 0, low: true });

  const gear = (geo, name, at) => {              // 면마다 그림의 한 칸을 펼친다
    const [x, y, w, h] = OFFICE_GEAR.cells[name], S = OFFICE_GEAR.size, uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + 2 + uv.getX(i) * (w - 4)) / S, 1 - (y + 2 + (1 - uv.getY(i)) * (h - 4)) / S);
    put('gear', geo, at);
  };

  // ── 여닫는 것 ── 장 문짝, 서랍, 전자레인지 문. base: 자리(행렬), build(m): 생김새, move(leaf, k): 열린 정도(0~1)대로 움직인다
  // box(k): 바라보면 잡히는 상자 (움직이는 조각의 좌표), hole: 열려 있을 때 비어 있는 자리도 (base의 좌표)
  const openables = [], hiding = [];             // hiding: 열쇠가 들어 있을 수 있는 곳 { leaf, at, ry, doors }
  const solids = [[0, PH / 2, LEN / 2, PT, PH, LEN], ...[0, 1, 2].map((i) => [0, PH / 2, PT / 2 + i * (DW + PT), REACH * 2, PH, PT]),       // 시선을 막는 것: 칸막이와 책상 상판
    [0, TOP - 0.013, LEN / 2, (PT / 2 + SLIM) * 2, 0.026, LEN], [0, TOP - 0.013, LEN / 2, REACH * 2, 0.026, 0.88]]
    .map(([x, y, z, w, h, d]) => new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y, z), new THREE.Vector3(w, h, d)));
  const openable = ({ what, name, base, build, box, hole, move, start = 0, sec, ease = (t) => t * t * (3 - 2 * t), locked = false, block }) => {
    const from = Object.fromEntries(Object.entries(bins).map(([n, l]) => [n, l.length])), group = new THREE.Group(), leaf = new THREE.Group(), meshes = [];
    build(new THREE.Matrix4());
    for (const [n, l] of Object.entries(bins)) {
      const made = l.splice(from[n]);
      if (made.length) { const m = new THREE.Mesh(merge(made), M[n]); m.receiveShadow = true; meshes.push(m); leaf.add(m); }
    }
    base.decompose(group.position, group.quaternion, group.scale);
    group.userData.dynamic = true;                                           // 최적화 때 다른 것과 합치지 않는다
    group.add(leaf); parent.add(group);
    const wall = block && { x: 0, z: 0, hx: -1, hz: -1, rot: 0 };            // 열린 문짝은 몸에 걸린다
    if (wall) colliders.push(wall);
    let k = start, a = start, b = start, t = 1, dur = 1, shake = 0;          // a에서 b로 dur초에 걸쳐 간다
    const place = () => {
      move(leaf, k); leaf.updateMatrix(); group.updateMatrix();
      for (const m of meshes) m.castShadow = k > 0 && m.material !== M.crack;
      const c = wall?.world;
      if (!c) return;
      c.hx = c.hz = -1;
      if (t < 1 || k < 0.05) return;
      const p = block.map((x) => new THREE.Vector3(x, 0, 0).applyMatrix4(leaf.matrix).applyMatrix4(group.matrix).applyMatrix4(parent.matrixWorld));
      c.x = (p[0].x + p[1].x) / 2; c.z = (p[0].z + p[1].z) / 2; c.hx = p[0].distanceTo(p[1]) / 2; c.hz = 0.015; c.rot = Math.atan2(p[0].z - p[1].z, p[1].x - p[0].x);
    };
    place();
    const inv = new THREE.Matrix4(), ray = new THREE.Ray(), hit = new THREE.Vector3();
    const middle = box(0).getCenter(new THREE.Vector3()).setZ(box(0).max.z).applyMatrix4(base);
    const it = {
      kind: 'open', what, locked, frame: parent, position: middle, box: new THREE.Box3(middle, middle), inside: (x, z) => Math.abs(x) < W / 2 && z > 0 && z < D,
      get opened() { return b === 1; },
      get label() { return `${name} ${b === 1 ? '닫기' : '열기'}`; },
      reach(eye) {
        let d = Infinity;
        ray.copy(eye).applyMatrix4(inv.multiplyMatrices(group.matrix, leaf.matrix).invert());
        if (ray.intersectBox(box(k), hit)) d = hit.distanceTo(ray.origin);
        if (hole && k > 0) { ray.copy(eye).applyMatrix4(inv.copy(group.matrix).invert()); if (ray.intersectBox(hole, hit)) d = Math.min(d, hit.distanceTo(ray.origin)); }
        return solids.some((s) => eye.intersectBox(s, hit) && hit.distanceTo(eye.origin) < d - 0.01) ? Infinity : d;
      },
      toggle() {                                                             // 움직이기 시작했으면 걸리는 시간을 준다
        if (t < 1) return 0;
        a = k; b = b === 1 ? 0 : 1; t = 0; dur = sec[b ? 0 : 1];
        return dur;
      },
      rattle() { shake = 0.62; },
      set() { k = a = b = start; t = 1; shake = 0; place(); },               // 처음 상태로
      update(dt) {
        if (shake > 0) { shake = Math.max(0, shake - dt); move(leaf, 0.014 * Math.abs(Math.sin(shake * 21)) * (0.35 + shake)); return; }
        if (t >= 1) return;
        t = Math.min(1, t + dt / dur); k = t >= 1 ? b : a + (b - a) * ease(t, b); place();
      },
      settle: place,
      get wide() { return k; }, leaf,
    };
    openables.push(it);
    return it;
  };

  // 책상 한 개: 상판, 앞 가림판, 옆판. wing: 튀어나온 쪽이 앉은 사람의 오른쪽(1)인지 왼쪽(-1)인지
  const topShape = (wing) => {                   // 위에서 본 모양 (Shape의 y = -z)
    const g = new THREE.Shape(), X = (x) => x * wing, Y = (z) => -z, b = -DD / 2, f = b + SLIM, w = b + WING, e = DW / 2;
    g.moveTo(X(-e), Y(b)); g.lineTo(X(e), Y(b)); g.lineTo(X(e), Y(w - 0.02)); g.quadraticCurveTo(X(e), Y(w), X(e - 0.02), Y(w));
    g.lineTo(X(0.46), Y(w));
    g.bezierCurveTo(X(0.3), Y(w), X(0.24), Y(w - 0.09), X(0.21), Y(f + 0.1));
    g.quadraticCurveTo(X(0.18), Y(f), X(0.07), Y(f));
    g.lineTo(X(-e), Y(f));
    return g;
  };
  const desk = (at, wing) => {
    const shape = topShape(wing), pts = shape.getPoints(10), TH = 0.026;
    for (const up of [1, -1]) {
      const g = new THREE.ShapeGeometry(shape, 10), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 1.4, uv.getY(i) / 1.4);
      if (up < 0) g.scale(1, -1, 1);
      put('top', g.rotateX(-up * Math.PI / 2).translate(0, up > 0 ? TOP : TOP - TH, 0), at);
    }
    pts.forEach((p, i) => {                      // 검은 테두리
      const q = pts[(i + 1) % pts.length], len = p.distanceTo(q);
      if (len > 1e-4) put('dark', part(len + 0.004, TH - 0.002, 0.006, (p.x + q.x) / 2, TOP - TH / 2, -(p.y + q.y) / 2, 0, Math.atan2(q.y - p.y, q.x - p.x), 0), at);
    });
    put('alu', part(DW - 0.06, 0.05, 0.03, 0, TOP - 0.055, -DD / 2 + 0.05), at);
    for (const s of [-1, 1]) {
      const d = (s === wing ? WING : SLIM) - 0.1, z = -DD / 2 + 0.03 + d / 2;
      put('white', part(0.025, TOP - 0.05, d, s * (DW / 2 - 0.02), (TOP - 0.03) / 2 + 0.01, z), at);
      put('dark', part(0.04, 0.02, d + 0.04, s * (DW / 2 - 0.02), 0.01, z), at);
    }
  };

  // 책상 밑 바퀴 달린 3단 서랍. open: 위에서부터 칸마다 빠져나온 길이. live: 칸마다 열고 닫을 수 있다
  const pedestal = (at, open = [], live = null) => {
    put('white', part(0.4, 0.56, 0.54, 0, 0.34, 0), at);
    [[0.535, 0.13], [0.385, 0.13], [0.185, 0.23]].forEach(([y, h], i) => {
      const o = open[i] || 0, y0 = y - h / 2 + 0.015;
      put('dark', part(0.39, 0.008, 0.008, 0, y + h / 2 + 0.008, 0.272), at);
      put('screen', part(0.38, h, 0.002, 0, y, 0.271), at);                  // 빈 속
      const build = (m) => {                                                 // 앞판, 손잡이, 뒤로 뻗은 통 (닫혀 있으면 몸통 속에 묻힌다)
        gear(part(0.384, h, 0.016, 0, y, 0.276), 'white', m); gear(part(0.14, 0.014, 0.022, 0, y + h / 2 - 0.035, 0.29), 'metal', m);
        gear(part(0.34, 0.006, 0.36, 0, y0, 0.088), 'metal', m); gear(part(0.34, h - 0.04, 0.006, 0, y - 0.008, -0.09), 'metal', m);
        for (const s of [-1, 1]) gear(part(0.006, h - 0.04, 0.36, s * 0.17, y - 0.008, 0.088), 'metal', m);
        live?.[i]?.(m.clone().multiply(matrix(0, y0 + 0.004, 0.1)));         // 든 것
      };
      if (!live) { build(at.clone().multiply(matrix(0, 0, o))); return; }
      const box = new THREE.Box3(new THREE.Vector3(-0.192, y - h / 2, 0), new THREE.Vector3(0.192, y + h / 2, 0.3));
      const slide = (k) => k * 0.3;
      const [kx, ky, kz] = live[i]?.key || [0, 0, 0.1], door = openable({ what: 'drawer', name: '서랍', base: at, build, box: (k) => { box.min.z = 0.262 - slide(k); return box; }, start: o / 0.3, sec: [0.55, 0.45], move: (leaf, k) => { leaf.position.z = slide(k); } });
      hiding.push({ leaf: door.leaf, at: new THREE.Vector3(kx, y0 + 0.009 + ky, kz), ry: 1.2, doors: [door] });
    });
    for (const a of [-0.16, 0.16]) for (const b of [-0.22, 0.22]) put('dark', tube(0.025, 0.03, a, 0.028, b, 0, 0, Math.PI / 2), at);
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
  const world = (seat, x, y, z, ry = 0) => seat.at.clone().multiply(matrix(x, y, z, 0, ry, 0));

  // ── 어지르기 ── build가 만든 물건을 돌려서 at의 바닥에 내려놓는다. 넘어진 물건의 가운데가 at에 온다
  const mess = T.rng(902), near = (a) => (mess() - 0.5) * 2 * a;
  const tumble = (at, rx, ry, rz, build) => {
    const from = Object.fromEntries(Object.entries(bins).map(([k, l]) => [k, l.length])), spin = matrix(0, 0, 0, rx, ry, rz), box = new THREE.Box3();
    build(new THREE.Matrix4());
    const made = Object.entries(bins).flatMap(([k, l]) => l.slice(from[k]));
    for (const g of made) { g.applyMatrix4(spin); g.computeBoundingBox(); box.union(g.boundingBox); }
    const c = box.getCenter(new THREE.Vector3()), to = at.clone().multiply(matrix(-c.x, -box.min.y, -c.z));
    for (const g of made) g.applyMatrix4(to);
  };
  const wire = (pts, at, r = 0.0026, seg = 24) => put('dark', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, 5), at);
  const shards = (mat, at, n, spread, size) => {                             // 깨진 조각들
    for (let i = 0; i < n; i++) {
      const g = new THREE.CylinderGeometry(1, 1, 0.0022, 3), k = size * (0.35 + mess() * 0.9), a = mess() * 6.3, d = spread * Math.sqrt(mess());
      put(mat, g.scale(k, 1, k * (0.4 + mess() * 0.6)), at.clone().multiply(matrix(Math.cos(a) * d, 0.0028, Math.sin(a) * d, near(0.12), mess() * 6.3, near(0.12))));
    }
  };
  const loose = (at, name, i) => put('sheet', print(name, 0.21, 0.297).translate(0, 0.0014 + i * 0.0012, 0), at);      // 낱장. i: 겹치는 차례

  // ── 책상 위 물건 (자리 좌표, 상판 높이 기준) ──
  const Y = TOP + 0.001;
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
  const papers = (at, name, n) => {              // 종이 더미. n: 두께 (장)
    const h = n * 0.0011;
    put('white', part(0.21, h, 0.297, 0, h / 2, 0), at);
    put('sheet', print(name, 0.21, 0.297).translate(0, h + 0.0006, 0), at);
  };
  const mug = (at) => {
    put('white', new THREE.CylinderGeometry(0.04, 0.036, 0.095, 18, 1, true).translate(0, 0.0475, 0), at);
    put('dark', new THREE.CylinderGeometry(0.0385, 0.0385, 0.004, 18).translate(0, 0.075, 0), at);
    put('white', new THREE.TorusGeometry(0.027, 0.006, 6, 12, Math.PI).rotateZ(-Math.PI / 2).translate(0.038, 0.05, 0), at);
  };
  const pen = (at, i) => put(['alu', 'white', 'dark'][i % 3], tube(0.004, 0.14 + 0.012 * (i % 3), 0, 0.004, 0, 0, 0, Math.PI / 2), at);
  const pens = (at) => {
    put('dark', new THREE.CylinderGeometry(0.036, 0.034, 0.1, 14).translate(0, 0.05, 0), at);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.3, l = 0.14 + 0.012 * (i % 3);
      put(['alu', 'white', 'dark'][i % 3], tube(0.004, l, Math.cos(a) * 0.018, 0.03 + l / 2, Math.sin(a) * 0.018, Math.sin(a) * 0.14, 0, -Math.cos(a) * 0.14), at);
    }
  };
  const books = (at, from, n, pose) => {         // 칸막이에 기대 세운 책과 파일철 (책등이 +z를 본다). pose(i): 쓰러진 책이면 [자리, x, y, z축 회전]
    let x = 0;
    for (let i = 0; i < n; i++) {
      const w = 0.026 + rand() * 0.022, h = 0.22 + rand() * 0.08, d = 0.18 + rand() * 0.03;
      const name = `book${(from + i) % OFFICE_SHEET.books}`;
      const book = (m) => {
        put('pages', part(w - 0.004, h - 0.01, d - 0.01, 0, h / 2, -0.004), m);
        put('cover', print(name, w, h).rotateX(Math.PI / 2).translate(0, h / 2, d / 2), m);
        for (const s of [-1, 1]) {               // 표지 (책등과 같은 색이 이어진다)
          const g = print(name, 0.02, h).rotateX(Math.PI / 2), uv = g.attributes.uv, u = (uv.getX(0) + uv.getX(1)) / 2 - 0.45 * (uv.getX(1) - uv.getX(0));
          for (let k = 0; k < 4; k++) uv.setX(k, u);
          put('cover', g.scale(d / 0.02, 1, 1).rotateY(s * Math.PI / 2).translate(s * w / 2, h / 2, 0), m);
        }
      };
      const p = pose?.(i, x, w, h);
      if (p) { tumble(p[0], p[1] ?? 0, p[2] ?? 0, p[3] ?? 0, book); continue; }
      book(at.clone().multiply(matrix(x + w / 2, 0, 0)));
      x += w + 0.001;
    }
    if (!pose) put('pages', part(0.003, 0.17, 0.14, x + 0.002, 0.085, 0), at);
  };
  const phone = (at) => {
    put('dark', part(0.17, 0.035, 0.2, 0, 0.025, 0, 0.09), at);
    put('sheet', print('pad', 0.085, 0.12).rotateX(0.09).translate(0.034, 0.0435, 0.02), at);
    put('screen', part(0.052, 0.006, 0.19, -0.055, 0.0435, 0, 0.09), at);        // 수화기가 놓이던 홈
  };
  const handset = (at) => {
    put('dark', cushion(0.034, 0.026, 0.2, 0.012), at);
    for (const s of [-1, 1]) put('dark', cushion(0.05, 0.04, 0.056, 0.014).applyMatrix4(matrix(0, -0.012, s * 0.078)), at);
  };
  const brokenMug = (at) => {                    // 옆으로 누운 반쪽과 조각, 말라붙은 커피
    const spill = new THREE.Shape(), n = 64;                                   // 컵 입구에서 한쪽으로 길게 흘렀다
    for (let k = 0; k < n; k++) { const a = k / n * 6.283, c = Math.cos(a), q = 0.036 * (1 + 0.14 * Math.sin(a * 3 + 2) + 0.1 * Math.sin(a * 5 + 1) + 0.05 * Math.sin(a * 11)); spill[k ? 'lineTo' : 'moveTo'](c * q * (c > 0 ? 3.6 : 1.3), Math.sin(a) * q * (1 - 0.35 * Math.max(0, c)) + 0.012 * Math.sin(c * 3)); }
    const g = new THREE.ShapeGeometry(spill), uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 3.2 + 0.42, uv.getY(k) * 9 + 0.5);
    gear(g.rotateX(-Math.PI / 2).translate(0.085, 0.0018, 0.03), 'coffee', at);
    tumble(at.clone().multiply(matrix(0, 0.002, 0, 0, 0.7, 0)), 0, 0, Math.PI / 2, (m) => {
      for (const r of [0.04, 0.0375]) { const c = new THREE.CylinderGeometry(r, r * 0.9, 0.095, 16, 1, true, 0, r > 0.039 ? 4.1 : 4.1); if (r < 0.039) { const ix = c.index; for (let k = 0; k < ix.count; k += 3) { const t = ix.getX(k); ix.setX(k, ix.getX(k + 1)); ix.setX(k + 1, t); } c.computeVertexNormals(); } put('white', c, m); }
      put('white', new THREE.CylinderGeometry(0.036, 0.036, 0.005, 16).translate(0, -0.045, 0), m);
    });
    tumble(at.clone().multiply(matrix(-0.1, 0.002, 0.075, 0, 2, 0)), Math.PI / 2, 0, 0, (m) => put('white', new THREE.TorusGeometry(0.027, 0.006, 6, 12, Math.PI), m));
    shards('white', at.clone().multiply(matrix(-0.045, 0.002, 0.075)), 8, 0.06, 0.02);
  };
  const calendar = (at) => {
    put('sheet', print('calendar', 0.21, 0.148).rotateX(Math.PI / 2 - 0.3).translate(0, 0.0735, 0.0235), at);
    put('white', part(0.21, 0.15, 0.003, 0, 0.072, 0.02, -0.3), at);
    put('white', part(0.21, 0.15, 0.003, 0, 0.072, -0.024, 0.3), at);
  };
  const tower = (at) => {                        // 책상 밑 컴퓨터
    put('dark', part(0.17, 0.38, 0.4, 0, 0.2, 0), at);
    put('screen', part(0.12, 0.02, 0.004, 0, 0.34, 0.201), at);
    put('alu', tube(0.009, 0.004, 0.05, 0.28, 0.202, Math.PI / 2), at);
  };
  // 가운데 칸막이에 붙인 쪽지와 종이
  const pin = (seat, name, w, h, x, y, tilt) => put('sheet', print(name, w, h).rotateX(Math.PI / 2).rotateZ(tilt).translate(x, y, -DD / 2 - 0.004 + 0.012), seat.at.clone());

  // ── 자리마다 다르게 ──
  const on = (s, x, z, ry = 0) => world(s, x, Y, z, ry);
  const [A, B, C, E] = seats;                    // 안쪽 왼쪽, 안쪽 오른쪽, 문 쪽 왼쪽, 문 쪽 오른쪽 (문에서 봤을 때)
  seats.forEach((s, i) => desk(s.at, i === 0 || i === 3 ? 1 : -1));
  // 서랍에 든 것 (m = 서랍 바닥 가운데)
  const pensIn = (m) => { for (let i = 0; i < 4; i++) gear(tube(0.004, 0.14, -0.05 + i * 0.035, 0.005, 0.02 - i * 0.012, Math.PI / 2, 0.5 * (i % 3) - 0.4, 0), i % 2 ? 'charcoal' : 'metal', m); gear(part(0.05, 0.03, 0.1, 0.11, 0.015, -0.03, 0, 0.4), 'charcoal', m); };
  const bookIn = (m) => { gear(part(0.15, 0.022, 0.21, -0.06, 0.011, -0.03, 0, 0.2), 'charcoal', m); gear(part(0.146, 0.016, 0.21, -0.058, 0.011, -0.031, 0, 0.2), 'white', m); };
  const papersIn = (m) => { gear(part(0.206, 0.02, 0.29, 0.03, 0.01, -0.02, 0, -0.08), 'white', m); put('sheet', print('letter', 0.206, 0.29), m.clone().multiply(matrix(0.03, 0.0212, -0.02, 0, -0.08, 0))); };
  pensIn.key = [-0.1, 0, 0.12]; bookIn.key = [0.09, 0, 0.13]; papersIn.key = [0.03, 0.0215, 0.09];      // 열쇠가 놓이는 자리 (서랍 좌표)
  // A: 채점하다 만 자리. 모니터가 뒤로 넘어가 화면이 깨졌고, 연필꽂이가 쏟아졌고, 마우스는 책상 끝에 매달려 있다
  tumble(on(A, -0.2, -0.05, 0.3), -1.4, 0, 0, (m) => monitor(m, 0.03)); shards('screen', on(A, -0.13, 0.12), 12, 0.13, 0.017);
  keyboard(on(A, -0.43, 0.13, -0.42)); for (let i = 0; i < 9; i++) put('dark', part(0.015, 0.008, 0.015, 0, 0.0045, 0), on(A, -0.2 + near(0.2), 0.14 + near(0.06), mess() * 3));      // 빠진 글쇠
  wire([[0.06, 0.004, -0.2], [0.12, 0.004, 0], [0.13, 0.005, 0.2], [0.13, -0.004, 0.236], [0.13, -0.1, 0.243], [0.132, -0.26, 0.243]], world(A, 0, Y, 0));
  mouse(world(A, 0.132, Y - 0.31, 0.232).multiply(matrix(0, 0, 0, Math.PI / 2, 0, 0)));
  papers(on(A, 0.47, 0.17, -0.3), 'exam', 30); [[0.36, 0.0, 0.5], [0.56, 0.31, -0.7], [0.3, -0.17, -0.2], [0.57, -0.12, 1.2]].forEach(([x, z, r], i) => loose(on(A, x, z, r).multiply(matrix(0, i === 1 ? 0.034 : 0, 0)), i % 2 ? 'exam' : 'letter', i));
  tumble(on(A, -0.56, -0.2, 0.5), 0, 0, Math.PI / 2, (m) => put('dark', new THREE.CylinderGeometry(0.036, 0.034, 0.1, 14), m));
  for (let i = 0; i < 6; i++) pen(on(A, -0.52 + near(0.13), -0.08 + near(0.09), 0.4 + near(0.9)).multiply(matrix(0, i * 0.0006, 0)), i);
  tower(world(A, -0.49, 0, -0.05, 0.24)); pedestal(world(A, 0.4, 0, 0.09, -0.17), [], [pensIn, bookIn, papersIn]); pin(A, 'memo0', 0.075, 0.075, 0.3, 1.02, 0.06); pin(A, 'memo1', 0.075, 0.075, 0.4, 0.99, -0.42);
  // B: 책이 많은 자리. 책이 쓰러졌고, 모니터는 앞으로 엎어졌고, 키보드는 줄에 매달려 있다
  books(on(B, -0.66, -0.22), 0, 13, (i, x, w, h) => {
    if (i < 5) return null;
    if (i < 8) { const t = 0.36 + (i - 5) * 0.1; return [on(B, -0.66 + x + 0.085 + (i - 5) * 0.062, -0.22), 0, 0, t]; }      // 옆 책에 기대 기울었다
    const [px, py, pz, r] = [[-0.44, 0.0, 0.2, 0.35], [-0.47, 0.05, 0.23, -0.3], [-0.13, 0, 0.1, 1.9], [-0.6, 0, 0.42, 2.7], null][i - 8] || [];
    if (px === undefined) return [world(B, -0.1, 0.004, 0.62, 0.9), 0, 0, Math.PI / 2];                                       // 한 권은 바닥에
    return [on(B, px, pz, r).multiply(matrix(0, py, 0)), 0, 0, i % 2 ? Math.PI / 2 : -Math.PI / 2];
  });
  tumble(on(B, 0.33, -0.08, -0.22), 1.5, 0, 0, (m) => monitor(m)); shards('screen', on(B, 0.3, 0.14), 9, 0.09, 0.015);
  wire([[0.42, 0.006, -0.05], [0.46, 0.005, 0.14], [0.47, 0.005, 0.215], [0.47, -0.006, 0.238], [0.468, -0.08, 0.246], [0.44, -0.17, 0.25]], world(B, 0, Y, 0));
  keyboard(world(B, 0.4, Y - 0.245, 0.243).multiply(matrix(0, 0, 0, 0, 0, 0.2)).multiply(matrix(0, 0, 0, Math.PI / 2, 0, 0)));
  loose(on(B, -0.3, 0.38, 0.6), 'letter', 0); loose(on(B, -0.52, 0.02, -0.3), 'table', 1); tumble(on(B, -0.2, 0.3, 0.5), 0, 0, Math.PI / 2, mug); pedestal(world(B, -0.4, 0, 0.08, -0.12), [0.05], [papersIn, null, bookIn]);
  tumble(world(B, 0.3, 0, 0.04, 0.5), 0, 0, Math.PI / 2, tower);              // 컴퓨터는 옆으로 넘어졌다
  pin(B, 'table', 0.21, 0.297, 0.02, 1.0, 0.16);
  // C: 비어 가는 자리. 수화기가 줄에 매달려 있고, 컵이 깨졌고, 달력은 엎어졌다
  phone(on(C, 0.46, -0.06, 0.5)); {
    const top = [0.36, 0.03, -0.02], end = [0.3, -0.33, 0.262], path = new THREE.CatmullRomCurve3([top, [0.32, 0.012, 0.08], [0.3, 0.012, 0.2], [0.3, -0.01, 0.25], [0.3, -0.12, 0.262], end].map((p) => new THREE.Vector3(...p))), pts = [];
    for (let i = 0; i <= 260; i++) { const t = i / 260, p = path.getPointAt(t), a = t * 38 * 6.283, r = 0.0055 * Math.min(1, t * 20, (1 - t) * 20); pts.push([p.x + Math.cos(a) * r, p.y + (t < 0.55 ? Math.sin(a) * r : 0), p.z + (t < 0.55 ? 0 : Math.sin(a) * r)]); }
    wire(pts, world(C, 0, Y, 0), 0.0016, 520);                               // 꼬불꼬불한 줄
    handset(world(C, 0.3, Y - 0.43, 0.262).multiply(matrix(0, 0, 0, 0, 0.5, 0)).multiply(matrix(0, 0, 0, Math.PI / 2 + 0.05, 0, 0)));
  }
  tumble(on(C, 0.08, -0.16, -0.5), Math.PI / 2 - 0.3, 0, 0, calendar); brokenMug(on(C, -0.3, -0.04));
  papers(on(C, -0.47, 0.32, 0.55), 'table', 3); loose(on(C, 0.1, 0.1, 1.1), 'letter', 0); loose(on(C, -0.33, 0.33, -0.5).multiply(matrix(0, 0.0045, 0)), 'exam', 1);
  books(on(C, -0.64, -0.22), 7, 3, (i) => [[on(C, -0.57, -0.22, 0.2), 0, 0, Math.PI / 2], [on(C, -0.56, -0.2, -0.35).multiply(matrix(0, 0.05, 0)), 0, 0, Math.PI / 2], [world(C, 0.44, 0.004, 0.5, 2.2), 0, 0, -Math.PI / 2]][i]);
  tumble(world(C, -0.1, 0, 0.09, 0.08), 0, 0, Math.PI / 2, (m) => pedestal(m, [0.17, 0, 0.09]));      // 서랍장이 옆으로 넘어져 칸이 빠져나오고 서류가 쏟아졌다
  [[-0.28, 0.5, 0.5], [-0.12, 0.6, -0.7], [0.04, 0.48, 1.3]].forEach(([x, z, r], i) => loose(world(C, x, 0.0105, z, r), ['letter', 'exam', 'table'][i], i));
  { const v = new THREE.Vector3(-0.1, 0, 0.09).applyMatrix4(C.at); colliders.push({ x: v.x, z: v.z, hx: 0.37, hz: 0.33, rot: 0, low: true }); }
  pin(C, 'memo2', 0.075, 0.075, -0.25, 1.0, -0.5);
  // E: 서류가 쌓인 자리. 모니터는 비뚤어진 채 화면에 금이 갔고, 서류 더미가 무너졌고, 키보드는 뒤집혔다
  monitor(on(E, -0.2, -0.15, 0.42), -0.05); shards('screen', on(E, -0.12, -0.01), 5, 0.07, 0.012);
  tumble(on(E, -0.24, 0.12, 0.3), Math.PI, 0, 0, keyboard); mouse(on(E, 0.13, 0.12, 1.3)); tumble(on(E, -0.55, -0.16, 0.8), -Math.PI / 2 + 0.3, 0, 0, calendar);
  { let y = 0; for (const [n, x, z, r] of [[34, 0.56, -0.17, 0.06], [22, 0.545, -0.13, 0.16], [16, 0.52, -0.075, 0.3], [12, 0.49, -0.01, 0.47]]) { papers(on(E, x, z, r).multiply(matrix(0, y, 0)), 'letter', n); y += n * 0.0011 + 0.0008; } }      // 무너진 더미
  [[0.33, 0.12, 0.9], [0.44, 0.26, 0.4], [0.27, 0.05, 1.5], [0.58, 0.35, -0.3]].forEach(([x, z, r], i) => loose(on(E, x, z, r), ['letter', 'exam', 'table', 'exam'][i], i));
  tumble(on(E, 0.22, -0.27, 0.2), 0, 0, Math.PI / 2, (m) => put('dark', new THREE.CylinderGeometry(0.036, 0.034, 0.1, 14), m));
  for (let i = 0; i < 5; i++) pen(on(E, 0.18 + near(0.12), -0.16 + near(0.06), near(1.4)).multiply(matrix(0, 0.006, 0)), i);
  tower(world(E, -0.5, 0, -0.04, -0.2)); pedestal(world(E, 0.4, 0, 0.09, 0.19), [0, 0.07], [bookIn, pensIn, papersIn]);
  pin(E, 'letter', 0.21, 0.297, 0.55, 1.03, -0.03); pin(E, 'memo3', 0.075, 0.075, 0.18, 1.05, 0.1); pin(E, 'memo0', 0.075, 0.075, 0.28, 1.02, -0.6);

  // ── 의자: 저마다 다르게 빠져 있고, 하나는 넘어져 있다 ──
  for (const [s, x, z, ry] of [[A, -0.24, 0.52, 0.35], [B, 0.3, 0.64, -0.6], [E, -0.22, 0.45, 0.12]]) {
    const m = world(s, x, 0, z, ry), v = new THREE.Vector3().setFromMatrixPosition(m);
    chair(m);
    colliders.push({ x: v.x, z: v.z, hx: 0.26, hz: 0.26, rot: s.side * Math.PI / 2 + ry, low: true });
  }
  {                                              // 넘어진 의자: 지나갈 수 있게 벽 쪽에 나란히
    const TURN = Math.PI / 2 + 0.14;
    const m = world(C, -0.3, 0.29, W / 2 - PT / 2 - DD / 2 - 0.42, TURN).multiply(matrix(0, 0, 0, Math.PI / 2 + 0.06, 0, 0)), v = new THREE.Vector3(0, 0.5, 0).applyMatrix4(m);
    chair(m);
    colliders.push({ x: v.x, z: v.z, hx: 0.29, hz: 0.5, rot: C.side * Math.PI / 2 + TURN, low: true });
  }

  // ── 바닥에 흩어진 종이 ──
  const names = ['exam', 'letter', 'table'];
  for (let i = 0; i < 13; i++) {
    const s = i % 2 ? 1 : -1, x = s * (REACH + 0.1 + rand() * (W / 2 - REACH - 0.3)), z = LEN * 0.35 + rand() * (LEN * 0.95);
    put('sheet', print(names[i % 3], 0.21, 0.297), matrix(x, 0.0045 + i * 0.0004, z, 0, rand() * 6.28, 0));
  }

  // ── 책상 끝의 탁자, 전자레인지, 복합기 ── 칸막이에 붙어 문 쪽을 본다
  const plane = (w, h, x, y, z) => new THREE.PlaneGeometry(w, h).translate(x, y, z);
  {
    const TW = 1.6, TD = 0.49, TH = 0.72, at = matrix(0.02, 0, LEN + 0.012 + TD / 2);
    put('top', tiled(TW, 0.028, TD, 0, TH - 0.014, 0, 1.4), at);
    for (const [w, d, x, z] of [[TW, 0.005, 0, TD / 2], [0.005, TD, -TW / 2, 0], [0.005, TD, TW / 2, 0]]) put('dark', part(w + 0.004, 0.026, d, x, TH - 0.014, z), at);
    for (const s of [-1, 1]) {
      for (const e of [-1, 1]) { put('alu', part(0.032, TH - 0.028, 0.032, s * (TW / 2 - 0.05), (TH - 0.028) / 2, e * (TD / 2 - 0.045)), at); put('dark', part(0.038, 0.015, 0.038, s * (TW / 2 - 0.05), 0.008, e * (TD / 2 - 0.045)), at); }
      put('alu', part(0.022, 0.03, TD - 0.12, s * (TW / 2 - 0.05), 0.16, 0), at);
    }
    for (const e of [-1, 1]) put('alu', part(TW - 0.13, 0.04, 0.022, 0, TH - 0.05, e * (TD / 2 - 0.045)), at);
    colliders.push({ x: 0.02, z: LEN + 0.012 + TD / 2, hx: TW / 2, hz: TD / 2, rot: 0, low: true });

    const oven = at.clone().multiply(matrix(-0.28, TH, -0.035, 0, 0.05, 0));                        // 전자레인지
    const OD = 0.332, OZ = 0.137, face = (u0, u1, x0, z) => {                                      // 앞면 그림의 u0~u1만 떼어 붙인다
      const g = plane(0.446 * (u1 - u0), 0.258, x0 + 0.223 * (u1 - u0), 0.143, z), uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setX(k, u0 + uv.getX(k) * (u1 - u0));
      return g;
    }, U = OD / 0.446;
    gear(part(0.225 - 0.109, 0.262, 0.325, 0.167, 0.143, 0), 'plastic', oven); gear(face(U, 1, 0.109, 0.1632), 'oven', oven);      // 조작부 쪽
    for (const y of [0.021, 0.265]) gear(part(0.334, 0.018, 0.1625 + OZ, -0.058, y, (OZ - 0.1625) / 2), 'plastic', oven);           // 속이 빈 통
    gear(part(0.014, 0.262, 0.1625 + OZ, -0.218, 0.143, (OZ - 0.1625) / 2), 'plastic', oven); gear(part(0.334, 0.262, 0.012, -0.058, 0.143, -0.1565), 'plastic', oven);
    gear(new THREE.CylinderGeometry(0.125, 0.125, 0.006, 28).translate(-0.05, 0.04, -0.015), 'glass', oven);                        // 돌아가는 접시 (비어 있다)
    openable({
      what: 'oven', name: '전자레인지', base: oven.clone().multiply(matrix(-0.223, 0, OZ)), sec: [0.5, 0.4], move: (leaf, k) => { leaf.rotation.y = -1.85 * k; },
      build: (m) => {
        const T1 = 0.1632 - OZ - 0.0012;
        gear(part(OD - 0.002, 0.26, T1, OD / 2, 0.143, T1 / 2), 'charcoal', m); gear(face(0, U, 0, T1 + 0.0012), 'oven', m); put('crack', plane(0.24, 0.15, 0.158, 0.143, T1 + 0.0035), m);      // 문 유리에 금이 갔다
        gear(plane(0.25, 0.17, 0, 0, 0).rotateY(Math.PI).translate(0.158, 0.143, -0.0015), 'glass', m);
        gear(part(0.016, 0.19, 0.02, 0.315, 0.143, 0.045), 'metal', m); for (const y of [0.075, 0.211]) gear(part(0.014, 0.014, 0.02, 0.315, y, 0.035), 'metal', m);      // 손잡이
      },
      box: () => new THREE.Box3(new THREE.Vector3(0, 0.012, -0.01), new THREE.Vector3(OD, 0.274, 0.06)), hole: new THREE.Box3(new THREE.Vector3(0, 0.02, -0.29), new THREE.Vector3(OD, 0.265, 0)),
    });
    for (const a of [-0.19, 0.19]) for (const b of [-0.13, 0.13]) put('dark', part(0.03, 0.013, 0.03, a, 0.006, b), oven);

    const copier = at.clone().multiply(matrix(0.42, TH, -0.012, 0, -0.03, 0));                      // 복합기: 용지함 / 종이가 나오는 틈 / 스캐너
    gear(part(0.56, 0.17, 0.43, 0, 0.093, 0), 'plastic', copier); gear(plane(0.556, 0.166, 0, 0.093, 0.2157), 'tray', copier);
    gear(part(0.56, 0.1, 0.16, 0, 0.228, -0.135), 'charcoal', copier); gear(part(0.15, 0.1, 0.27, -0.205, 0.228, 0.08), 'plastic', copier);
    gear(part(0.41, 0.006, 0.26, 0.075, 0.186, 0.075, 0.12), 'charcoal', copier);
    gear(part(0.56, 0.075, 0.43, 0, 0.3155, 0), 'plastic', copier);
    gear(part(0.56, 0.036, 0.4, 0, 0.382, -0.012, -0.055), 'charcoal', copier);                    // 덜 닫힌 스캐너 덮개
    gear(part(0.4, 0.016, 0.1, -0.06, 0.318, 0.246, 0.5), 'charcoal', copier); gear(plane(0.396, 0.096, 0, 0, 0).applyMatrix4(matrix(-0.06, 0.3255, 0.2505, 0.5 - Math.PI / 2)), 'panel', copier);
    for (const a of [-0.24, 0.24]) for (const b of [-0.17, 0.17]) put('dark', part(0.035, 0.012, 0.035, a, 0.005, b), copier);
    for (const [name, x, y, z, tilt, r] of [['exam', 0.09, 0.2, 0.09, 0.12, 0.03], ['letter', 0.1, 0.212, 0.2, 0.32, -0.1]]) put('sheet', print(name, 0.21, 0.297), copier.clone().multiply(matrix(x, y, z, tilt, r, 0)));      // 나오다 만 종이
  }

  // ── 키 큰 아이보리색 나무 장 ── 오른쪽 벽, 문 쪽 구석. 두 짝 문 장 세 개가 나란히 서 있고, 가운데 장은 문 한 짝이 조금 열려 있다
  {
    const CH = 2.2, CD = 0.58, z1 = D - FRONT_WALL - 0.012, z0 = 3.3, N = 3, w = (z1 - z0) / N, t = 0.018, FOOT = 0.07;
    for (let i = 0; i < N; i++) {                                                 // 장의 좌표: 원점 = 벽 쪽 바닥 가운데, +z = 문짝 쪽(방 안), x = 월드 z
      const at = matrix(W / 2 - 0.004, 0, z0 + (i + 0.5) * w, 0, -Math.PI / 2, 0), iw = w - 0.004, open = i === 1;
      for (const s of [-1, 1]) gear(part(t, CH - FOOT, CD - 0.02, s * (iw / 2 - t / 2), FOOT + (CH - FOOT) / 2, (CD - 0.02) / 2), 'ivory', at);
      gear(part(iw, t, CD, 0, CH - t / 2, CD / 2), 'ivory', at);
      put('dark', part(iw - 0.02, FOOT, CD - 0.05, 0, FOOT / 2, (CD - 0.05) / 2), at);
      gear(part(iw - t * 2, CH - FOOT - t, 0.01, 0, FOOT + (CH - FOOT - t) / 2, 0.006), 'inside', at); gear(part(iw - t * 2, 0.01, CD - 0.03, 0, FOOT + 0.006, (CD - 0.03) / 2), 'inside', at);
      if (open) {                                                                 // 열린 틈으로 보이는 속: 어두운 안벽, 선반, 옷걸이 봉, 걸린 옷 두 벌
        for (const s of [-1, 1]) gear(part(0.004, CH - FOOT - t, CD - 0.04, s * (iw / 2 - t - 0.003), FOOT + (CH - FOOT - t) / 2, (CD - 0.04) / 2), 'inside', at);
        gear(part(iw - t * 2, 0.016, CD - 0.05, 0, 1.86, (CD - 0.05) / 2), 'inside', at);
        put('alu', tube(0.011, iw - t * 2, 0, 1.78, CD / 2, 0, 0, Math.PI / 2), at);
        for (const [x, name, len] of [[-0.17, 'shirt', 0.78], [0.02, 'charcoal', 1.1]]) {
          const g = cushion(0.44, len, 0.09, 0.044), p = g.attributes.position;
          for (let k = 0; k < p.count; k++) { const v = p.getY(k) / len + 0.5; p.setX(k, p.getX(k) * (v > 0.86 ? 1 - (v - 0.86) * 3.6 : 0.92 + 0.08 * Math.sin(v * 9))); p.setZ(k, p.getZ(k) * (1 + 0.25 * Math.sin(p.getX(k) * 40))); }
          g.computeVertexNormals();
          const m = at.clone().multiply(matrix(x, 1.7 - len / 2, CD / 2, 0, Math.PI / 2 - 0.25, 0));
          gear(g, name, m); put('alu', tube(0.0025, 0.1, 0, len / 2 + 0.04, 0), m);
        }
      }
      const doors = [];
      for (const s of [-1, 1]) {                                                  // 문짝: 원점 = 경첩 쪽 아래. 가운데 장만 열리고 나머지는 잠겨 덜컹거린다
        const lw = iw / 2 - 0.002, h = CH - FOOT - t - 0.006, c = -s * lw / 2, WIDE = 1.8, x0 = Math.min(0, -s * lw);
        const box = new THREE.Box3(new THREE.Vector3(x0, 0, -0.005), new THREE.Vector3(x0 + lw, h, t + 0.02));
        doors.push(openable({
          what: 'closet', name: '문', base: at.clone().multiply(matrix(s * iw / 2, FOOT + 0.003, CD - 0.018)), box: () => box, block: [0, -s * lw],
          hole: new THREE.Box3(new THREE.Vector3(x0, 0, -0.5), new THREE.Vector3(x0 + lw, h, 0)), locked: !open, start: open && s < 0 ? 0.42 / WIDE : 0,
          sec: [2.9, 3.0], move: (leaf, k) => { leaf.rotation.y = s * WIDE * k; },
          ease: (t, opening) => (opening ? t - Math.sin(t * Math.PI * 2) * 0.09 : 1 - (1 - t) ** 1.7 * (1 + 1.7 * t)) + 0.006 * Math.sin(t * 40) * Math.sin(t * Math.PI),      // 녹음에 맞춰 뻑뻑하게. 닫힐 때는 끝으로 갈수록 느리다
          build: (m) => {
            gear(part(lw, h, t, c, h / 2, t / 2), 'ivory', m);
            const face = plane(lw - 0.002, h - 0.002, c, h / 2, t + 0.0012), uv = face.attributes.uv;
            if (s > 0) for (let k = 0; k < 4; k++) uv.setX(k, 1 - uv.getX(k));                      // 문짝마다 까진 자리가 다르게 뒤집는다
            gear(face, open && s < 0 ? 'leaf1' : 'leaf0', m);
            gear(part(0.022, 0.15, 0.004, -s * (lw - 0.035), 0.98, t + 0.002), 'charcoal', m); gear(part(0.012, 0.13, 0.014, -s * (lw - 0.035), 0.98, t + 0.008), 'metal', m);      // 손잡이
            if (s > 0) gear(tube(0.008, 0.006, -s * (lw - 0.035), 1.1, t + 0.003, Math.PI / 2), 'metal', m);                                                              // 열쇠 구멍
          },
        }));
      }
      if (open) hiding.push({ at: new THREE.Vector3(0.17, FOOT + 0.017, CD - 0.17).applyMatrix4(at), ry: 0.5, doors: doors.reverse() });
      if (!open) put('dark', part(0.004, CH - FOOT - t, 0.004, 0, FOOT + (CH - FOOT - t) / 2, CD - 0.022), at);
    }
    colliders.push({ x: W / 2 - CD / 2, z: (z0 + z1) / 2, hx: CD / 2, hz: (z1 - z0) / 2, rot: 0 });
  }

  // ── 학생자치실 열쇠 ── 열리는 서랍 아홉 칸과 가운데 장 가운데 한 곳에 들어 있다. 이야기를 시작할 때마다 다르다
  const key = placePickup(parent, 'councilKey', new THREE.Vector3(), 0, (x, z) => Math.abs(x) < W / 2 && z > 0 && z < D);
  key.object.scale.setScalar(1.35);
  key.object.children.at(-1).rotation.y = 0.24;                              // 누워 있으니 고리도 눕는다
  let spot = null;
  key.scatter = () => {
    const rest = hiding.filter((s) => s !== spot);                           // 바로 전과 같은 곳은 피한다
    spot = rest[Math.floor(Math.random() * rest.length)];
    (spot.leaf || parent).add(key.object);                                   // 서랍에 든 것은 서랍을 따라 움직인다
    key.object.position.copy(spot.at);
    key.object.rotation.set(0.03, spot.ry + (Math.random() - 0.5) * 0.9, 0);
    key.object.getWorldPosition(key.position);
  };
  key.scatter();
  Object.defineProperty(key, 'enabled', { get: () => spot.doors.some((d) => d.wide > 0.45) });      // 열려 있어야 집을 수 있다
  const inRoom = new THREE.Matrix4(), look = new THREE.Ray(), end = new THREE.Vector3();
  const unseen = (from, to) => { look.origin.copy(from); look.direction.copy(to).sub(from).normalize(); const d = from.distanceTo(to); return solids.some((b) => look.intersectBox(b, end) && end.distanceTo(from) < d - 0.01); };
  key.sees = (eye) => { inRoom.copy(parent.matrixWorld).invert(); return !unseen(eye.clone().applyMatrix4(inRoom), key.position.clone().applyMatrix4(inRoom)); };      // 책상 상판이나 칸막이 너머로는 못 집는다
  // 열쇠가 든 서랍(장) 앞에 설 자리 (H 패널의 장면 보기). 좌표는 월드
  key.stand = (eyeY) => {
    const door = spot.doors[0], c = parent.worldToLocal(door.position.clone()), p = new THREE.Vector3();
    const free = (x, z) => x > 0.25 - W / 2 && x < W / 2 - 0.25 && z > 0.25 && z < D - 0.7 && !colliders.some((k) => {
      const cs = Math.cos(k.rot), sn = Math.sin(k.rot), dx = x - k.x, dz = z - k.z;
      return Math.abs(dx * cs - dz * sn) < k.hx + 0.22 && Math.abs(dx * sn + dz * cs) < k.hz + 0.22;
    });
    for (const shift of [1, 0.6, 0.3, 0]) for (let r = 0.65; r < 1.3; r += 0.05) for (let i = 0; i < 48; i++) {
      p.set(c.x + Math.sin(i / 48 * Math.PI * 2) * r, eyeY, c.z + Math.cos(i / 48 * Math.PI * 2) * r);
      if (!free(p.x, p.z)) continue;
      // 고개가 조금 흔들려도 잡히는 자리부터 찾는다: 눈과 바라보는 점을 조금씩(shift) 옮겨 본다
      const sure = [[0, 0, 0], [0.04, 0, 0], [-0.04, 0, 0], [0, 0.05, 0], [0, -0.05, 0], [0, 0, 0.05], [0, 0, -0.05]].every(([side, up, eye]) => {
        look.origin.copy(p).setY(eyeY + eye * shift); look.direction.copy(c).sub(look.origin); look.direction.x += side * shift; look.direction.z += side * shift; look.direction.y += up * shift; look.direction.normalize();
        const d = door.reach(look.clone());
        return d < 1.66 && !openables.some((o) => o !== door && o.reach(look.clone()) < d);
      });
      if (sure) return { stand: parent.localToWorld(p), look: door.position };
    }
    return { stand: parent.localToWorld(p.set(-0.9, eyeY, D - 1.6)), look: door.position };
  };
  key.later = true;                                                          // 이야기를 처음부터 다시 해도 이 방 어딘가에 있다

  for (const [k, list] of Object.entries(bins)) {
    if (!list.length) continue;
    const m = new THREE.Mesh(merge(list), M[k]);
    m.castShadow = k !== 'floor' && k !== 'ceiling' && k !== 'sheet' && k !== 'cover' && k !== 'crack';
    m.receiveShadow = true;
    parent.add(m);
  }
  return { colliders, interactables: [key, ...openables], update: (dt) => { for (const o of openables) o.update(dt); key.object.getWorldPosition(key.position); } };
}
