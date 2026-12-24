import * as THREE from 'three';

// 움직이지 않는 물체를 재질별로 하나의 메시로 합친다.
//
// 교실은 상자·판자·액자 같은 작은 메시 수백 개로 이루어져 있어서, 그대로 두면
// 한 프레임에 그리기 호출(draw call)이 수백 번 일어난다. 손전등 그림자 맵을 그릴 때
// 한 번 더 그리므로 그 두 배다. 같은 재질·같은 그림자 설정을 쓰는 메시들을 월드 좌표로
// 구워서 하나로 합치면 호출 수가 재질 수 정도로 줄어든다.
//
// 합치지 않는 것: userData.dynamic이 붙은 물체(와 그 자식), 자식이 있는 메시, InstancedMesh,
// 스프라이트, 재질이 여러 개인 메시, 정점 색을 쓰는 재질.
// 투명 재질(유리, 금 간 자국 스티커)도 같은 재질끼리 합친다. 합친 덩어리 안에서는 그리는 순서가
// 고정되지만, 같은 재질끼리라 겹쳐 보여도 거의 차이가 없다.

// 설정이 똑같은 재질을 하나로 모은다. 교실을 여러 개 복사하면 재질도 교실마다 새로 만들어지는데,
// 그대로 두면 mergeStatic이 교실 수만큼 따로 합쳐서 그리기 호출이 몇 배가 된다.
// keep: 따로 움직이는 재질(천장 등 패널처럼 밝기가 바뀌는 것)은 건드리지 않는다.
const MAT_KEYS = ['type', 'color', 'emissive', 'emissiveIntensity', 'roughness', 'metalness', 'map', 'emissiveMap',
  'normalMap', 'roughnessMap', 'alphaMap', 'transparent', 'opacity', 'depthWrite', 'depthTest', 'side', 'blending',
  'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'fog', 'alphaTest', 'vertexColors', 'flatShading',
  'toneMapped', 'wireframe'];
function materialKey(m) {
  return MAT_KEYS.map((k) => {
    const v = m[k];
    if (v && v.isColor) return v.getHexString();
    if (v && v.isTexture) return v.uuid;
    return String(v);
  }).join('|');
}
export function dedupeMaterials(scene, keep = new Set()) {
  const seen = new Map();
  const pick = (m) => {
    if (keep.has(m) || m.userData.unique) return m;
    const k = materialKey(m);
    if (!seen.has(k)) seen.set(k, m);
    return seen.get(k);
  };
  const before = new Set(), after = new Set();
  scene.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    list.forEach((m) => before.add(m));
    o.material = Array.isArray(o.material) ? list.map(pick) : pick(o.material);
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => after.add(m));
  });
  return { before: before.size, after: after.size };
}

// 묶음 번호: 조상 중 userData.cluster가 붙은 것(학교 맵의 교실 하나하나). 묶음이 다르면 합치지 않아서,
// 합친 결과도 교실 단위로 숨기거나 화면 밖이면 건너뛸 수 있다.
const clusterOf = (o) => { for (let p = o; p; p = p.parent) if (p.userData.cluster !== undefined) return p.userData.cluster; return -1; };

// 같은 지오메트리·재질을 쓰는 InstancedMesh(교실마다 있는 책상·의자 등)를 하나로 합친다.
export function mergeInstanced(scene) {
  scene.updateMatrixWorld(true);
  const groups = new Map();
  scene.traverse((o) => {
    if (!o.isInstancedMesh || Array.isArray(o.material) || o.userData.dynamic) return;
    const key = `${o.geometry.uuid}|${o.material.uuid}|${o.castShadow}|${o.receiveShadow}|${o.renderOrder}|${clusterOf(o)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  });
  let before = 0, after = 0;
  const m = new THREE.Matrix4();
  for (const list of groups.values()) {
    before += list.length;
    after++;
    if (list.length < 2) continue;
    const cluster = clusterOf(list[0]);
    const total = list.reduce((a, o) => a + o.count, 0);
    const im = new THREE.InstancedMesh(list[0].geometry, list[0].material, total);
    let i = 0;
    for (const o of list) {
      for (let k = 0; k < o.count; k++) {
        o.getMatrixAt(k, m);
        im.setMatrixAt(i++, m.premultiply(o.matrixWorld));
      }
      o.removeFromParent();
    }
    im.castShadow = list[0].castShadow;
    im.receiveShadow = list[0].receiveShadow;
    im.renderOrder = list[0].renderOrder;
    im.computeBoundingSphere();
    im.matrixAutoUpdate = false;
    if (cluster !== -1) im.userData.cluster = cluster;
    scene.add(im);
  }
  scene.updateMatrixWorld(true);
  return { before, after };
}

export function mergeStatic(scene) {
  scene.updateMatrixWorld(true);
  const groups = new Map();
  const victims = [];

  scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.children.length) return;
    for (let p = o; p; p = p.parent) if (p.userData.dynamic) return;
    const m = o.material;
    if (Array.isArray(m) || m.vertexColors || !o.visible) return;
    const g = o.geometry;
    if (!g.attributes.position || !g.attributes.normal) return;
    const cluster = clusterOf(o);
    const key = `${m.uuid}|${o.castShadow}|${o.receiveShadow}|${o.renderOrder}|${cluster}`;
    if (!groups.has(key)) groups.set(key, { material: m, cast: o.castShadow, receive: o.receiveShadow, order: o.renderOrder, cluster, items: [] });
    groups.get(key).items.push(o);
  });

  let before = 0, after = 0;
  const nm = new THREE.Matrix3();
  const v = new THREE.Vector3();
  for (const grp of groups.values()) {
    before += grp.items.length;
    if (grp.items.length < 2) { after += grp.items.length; continue; }
    let vCount = 0, iCount = 0;
    for (const o of grp.items) {
      const g = o.geometry;
      vCount += g.attributes.position.count;
      iCount += g.index ? g.index.count : g.attributes.position.count;
    }
    const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), uv = new Float32Array(vCount * 2);
    const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
    let vo = 0, io = 0;
    for (const o of grp.items) {
      const g = o.geometry;
      const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
      const mw = o.matrixWorld;
      nm.getNormalMatrix(mw);
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(mw);
        pos[(vo + i) * 3] = v.x; pos[(vo + i) * 3 + 1] = v.y; pos[(vo + i) * 3 + 2] = v.z;
        v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        nor[(vo + i) * 3] = v.x; nor[(vo + i) * 3 + 1] = v.y; nor[(vo + i) * 3 + 2] = v.z;
        uv[(vo + i) * 2] = U ? U.getX(i) : 0; uv[(vo + i) * 2 + 1] = U ? U.getY(i) : 0;
      }
      // 거울상 변환(음수 배율)이면 삼각형 감기 방향을 뒤집어야 앞면이 유지된다
      const flip = mw.determinant() < 0;
      const n = g.index ? g.index.count : P.count;
      const at = (i) => (g.index ? g.index.getX(i) : i) + vo;
      for (let i = 0; i < n; i += 3) {
        idx[io++] = at(i);
        idx[io++] = flip ? at(i + 2) : at(i + 1);
        idx[io++] = flip ? at(i + 1) : at(i + 2);
      }
      vo += P.count;
      victims.push(o);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, grp.material);
    mesh.castShadow = grp.cast;
    mesh.receiveShadow = grp.receive;
    mesh.renderOrder = grp.order;
    mesh.matrixAutoUpdate = false;
    mesh.name = 'merged';
    if (grp.cluster !== -1) mesh.userData.cluster = grp.cluster;
    scene.add(mesh);
    after++;
  }

  for (const o of victims) o.removeFromParent();
  scene.updateMatrixWorld(true);
  return { before, after };
}

// 그림자 맵용 셰이더를 미리 정해 둔다.
// three.js는 그림자를 그릴 때 모든 물체가 깊이 재질 하나를 같이 쓰면서 질감 유무 같은 설정을
// 그때그때 바꿔 끼우는데, 셰이더를 다시 고르는 건 인스턴싱·빛 개수가 바뀔 때뿐이라 어떤 셰이더가
// 만들어지는지가 '그리는 순서'에 따라 달라진다. 그래서 걷다가 처음 보는 조합이 나오면 그 자리에서
// 컴파일하느라 멈칫한다. 물체를 (인스턴싱, 질감 유무, 그림자 면) 종류별로 나눠 종류마다 깊이 재질을
// 따로 주면 조합이 고정된다. (main.js에서 시작할 때 모든 물체를 그림자에 한 번씩 그려 미리 컴파일한다)
export function stabilizeShadowShaders(scene) {
  const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
  const mats = new Map();
  scene.traverse((o) => {
    if (!o.isMesh || !o.castShadow || o.customDepthMaterial || Array.isArray(o.material)) return;
    const m = o.material;
    const side = m.shadowSide ?? SHADOW_SIDE[m.side];
    const key = `${!!o.isInstancedMesh}|${!!o.isSkinnedMesh}|${!!m.map}|${!!m.alphaMap}|${side}`;
    if (!mats.has(key)) mats.set(key, new THREE.MeshDepthMaterial());
    o.customDepthMaterial = mats.get(key);
  });
  return mats.size;
}
