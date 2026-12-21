import * as THREE from 'three';

// 움직이지 않는 물체를 재질별로 하나의 메시로 합친다.
//
// 교실은 상자·판자·액자 같은 작은 메시 수백 개로 이루어져 있어서, 그대로 두면
// 한 프레임에 그리기 호출(draw call)이 수백 번 일어난다. 손전등 그림자 맵을 그릴 때
// 한 번 더 그리므로 그 두 배다. 같은 재질·같은 그림자 설정을 쓰는 메시들을 월드 좌표로
// 구워서 하나로 합치면 호출 수가 재질 수 정도로 줄어든다.
//
// 합치지 않는 것: userData.dynamic이 붙은 물체(와 그 자식), 자식이 있는 메시, InstancedMesh,
// 스프라이트, 재질이 여러 개인 메시, 투명 재질(그리는 순서가 중요), 정점 색을 쓰는 재질.

export function mergeStatic(scene) {
  scene.updateMatrixWorld(true);
  const groups = new Map();
  const victims = [];

  scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.children.length) return;
    for (let p = o; p; p = p.parent) if (p.userData.dynamic) return;
    const m = o.material;
    if (Array.isArray(m) || m.transparent || m.vertexColors || !o.visible) return;
    const g = o.geometry;
    if (!g.attributes.position || !g.attributes.normal) return;
    const key = `${m.uuid}|${o.castShadow}|${o.receiveShadow}|${o.renderOrder}`;
    if (!groups.has(key)) groups.set(key, { material: m, cast: o.castShadow, receive: o.receiveShadow, order: o.renderOrder, items: [] });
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
    scene.add(mesh);
    after++;
  }

  for (const o of victims) o.removeFromParent();
  scene.updateMatrixWorld(true);
  return { before, after };
}
