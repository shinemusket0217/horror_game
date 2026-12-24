import * as THREE from 'three';

// 괴물의 몸: tools/sculpt.mjs가 구워 둔 models/stranger.bin을 읽어 관절이 있는 한 장의 살로 만든다.
// 서 있는 자세로 온다. 좌표(m): 원점 = 두 발 사이의 바닥, +y 위, +z 앞, +x 그 사람의 왼쪽. 관절 이름은 sculpt.mjs의 bone()
const FILE = new URL('../models/stranger2.bin', import.meta.url);      // 다시 구우면 이름의 번호를 올린다 (캐시)

let loading = null;
const load = () => (loading ||= (async () => {
  const r = await fetch(FILE); if (!r.ok) throw new Error(`stranger.bin ${r.status}`);
  const buf = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true), info = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), { count: c, lo, size } = info; let o = 4 + n;
  const take = (T, k) => { const a = new T(buf, o, k); o += a.byteLength; return a; };
  const normal = take(Int8Array, c * 4), color = take(Uint8Array, c * 4), index = take(Uint8Array, c * 4), weight = take(Uint8Array, c * 4), q = take(Uint16Array, c * 3), tri = take(Uint16Array, info.index);
  const pos = new Float32Array(c * 3); for (let i = 0; i < pos.length; i++) pos[i] = (q[i] / 65535 * size + lo[i % 3]) / 100;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true)); geo.setAttribute('color', new THREE.BufferAttribute(color, 4, true));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true)); geo.setIndex(new THREE.BufferAttribute(tri, 1));
  return { geo, bones: info.bones };
})());

// 살갗의 결: 빨강 = 잔주름과 모공(높이), 초록 = 비쳐 보이는 핏줄, 파랑 = 얼룩. 이어 붙여도 끊기지 않게 가장자리를 넘겨 그린다
function skinTexture() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'); let seed = 91; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const layer = (paint, blur = 0) => { const d = document.createElement('canvas'); d.width = d.height = S; const g = d.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#808080'; g.fillRect(0, 0, S, S); paint(g); if (blur) { const e = document.createElement('canvas'); e.width = e.height = S; e.getContext('2d').drawImage(d, 0, 0); g.filter = `blur(${blur}px)`; g.drawImage(e, 0, 0); } return g.getImageData(0, 0, S, S).data; };
  const around = (g, draw) => { for (const a of [-S, 0, S]) for (const b of [-S, 0, S]) { g.save(); g.translate(a, b); draw(); g.restore(); } };
  // 접힌 주름과 모공. 번지게 그려서 긁힌 자국처럼 보이지 않게 한다
  const crease = layer((g) => { g.lineCap = 'round'; for (let i = 0; i < 260; i++) { const X = rand() * S, Y = rand() * S, d = rand() * 6.28, L = 20 + rand() * 50, w = 1.6 + rand() * 2.4, k = 0.06 + rand() * 0.13, up = rand() < 0.45, bend = (rand() - 0.5) * 26; around(g, () => { g.strokeStyle = up ? `rgba(255,255,255,${k})` : `rgba(0,0,0,${k})`; g.lineWidth = w; g.beginPath(); g.moveTo(X, Y); g.quadraticCurveTo(X + Math.cos(d) * L * 0.5 - Math.sin(d) * bend, Y + Math.sin(d) * L * 0.5 + Math.cos(d) * bend, X + Math.cos(d) * L, Y + Math.sin(d) * L); g.stroke(); }); }
    for (let i = 0; i < 34; i++) { const X = rand() * S, Y = rand() * S, L = 60 + rand() * 90, d = (rand() - 0.5) * 0.7, b = (rand() - 0.5) * 40; for (const [o, col] of [[0, 'rgba(0,0,0,0.3)'], [5, 'rgba(255,255,255,0.22)']]) around(g, () => { g.strokeStyle = col; g.lineWidth = 4.5; g.beginPath(); g.moveTo(X, Y + o); g.quadraticCurveTo(X + L / 2, Y + o + b, X + Math.cos(d) * L, Y + o + Math.sin(d) * L); g.stroke(); }); }
    for (let i = 0; i < 5200; i++) { const r = 0.6 + rand() * 1.1; g.fillStyle = rand() < 0.6 ? `rgba(0,0,0,${rand() * 0.35})` : `rgba(255,255,255,${rand() * 0.25})`; g.fillRect(rand() * S, rand() * S, r, r); } }, 1.0);
  const vein = layer((g) => { g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.lineCap = 'round';
    const grow = (X, Y, d, n, w) => { const p = [[X, Y]]; for (let i = 0; i < n; i++) { d += (rand() - 0.5) * 0.85; X += Math.cos(d) * 9; Y += Math.sin(d) * 9; p.push([X, Y]); if (w > 2.6 && rand() < 0.14) grow(X, Y, d + (rand() < 0.5 ? -1 : 1) * (0.5 + rand() * 0.6), Math.floor(n * 0.6), w * 0.62); } around(g, () => { for (let i = 1; i < p.length; i++) { g.strokeStyle = `rgba(255,255,255,${0.75 * (1 - i / p.length * 0.6)})`; g.lineWidth = w * (1 - i / p.length * 0.6); g.beginPath(); g.moveTo(...p[i - 1]); g.lineTo(...p[i]); g.stroke(); } }); };
    for (let i = 0; i < 6; i++) grow(rand() * S, rand() * S, rand() * 6.28, 22 + rand() * 16, 5 + rand() * 4); }, 2.6);
  const blotch = layer((g) => { for (let i = 0; i < 150; i++) { const X = rand() * S, Y = rand() * S, r = 10 + rand() * 46, k = 0.06 + rand() * 0.16, col = rand() < 0.55 ? '0,0,0' : '255,255,255'; around(g, () => { const q = g.createRadialGradient(X, Y, 0, X, Y, r); q.addColorStop(0, `rgba(${col},${k})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.fillRect(X - r, Y - r, r * 2, r * 2); }); } });
  const im = x.createImageData(S, S); for (let i = 0; i < im.data.length; i += 4) { im.data[i] = crease[i]; im.data[i + 1] = vein[i]; im.data[i + 2] = blotch[i]; im.data[i + 3] = 255; } x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

// 뼈에 들러붙은 창백한 가죽. 점마다 구워 둔 살빛(rgb)과 번들거림(a)에, 서 있을 때의 자리로 세 방향에서 입힌 결을 더한다
let skin = null;
export function strangerSkin() {
  if (skin) return skin;
  const detail = { value: skinTexture() };
  skin = new THREE.MeshStandardMaterial({ color: 0xc6c6c6, vertexColors: true, roughness: 0.62 });
  skin.customProgramCacheKey = () => 'stranger';
  skin.onBeforeCompile = (s) => {
    s.uniforms.uDetail = detail;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest, vRestN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vRestN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRest, vRestN; uniform sampler2D uDetail;
      vec3 skinDetail() { vec3 w = pow(abs(normalize(vRestN)), vec3(4.0)); w /= w.x + w.y + w.z; vec3 p = vRest * 3.4;
        return texture2D(uDetail, p.zy).rgb * w.x + texture2D(uDetail, p.xz + 0.37).rgb * w.y + texture2D(uDetail, p.xy + 0.71).rgb * w.z; }`)
      .replace('#include <color_fragment>', `vec3 dt = skinDetail(); vec3 base = pow(vColor.rgb, vec3(2.2));
      base *= 0.5 + 1.0 * dt.b; base *= 1.0 - 0.22 * smoothstep(0.5, 0.25, dt.r);
      base = mix(base, base * vec3(0.5, 0.56, 0.72), dt.g * 0.7); 
      { vec3 q = vRest * 100.0 - vec3(0.6, 214.0, 0.0); float t = q.x / 3.6, d = q.y + 0.3 * t * t, on = smoothstep(1.1, 0.15, abs(t)) * step(27.0, q.z);      // 입: 어디까지가 입인지 알 수 없게 번진 그늘
        base *= 1.0 - on * (0.62 * exp(-d * d / 0.32) + 0.3 * exp(-d * d / 2.4)); }
      { float e = pow(vColor.g, 2.2); base *= mix(1.0, smoothstep(0.004, 0.07, e), smoothstep(2.12, 2.16, vRest.y) * step(0.2, vRest.z)); }      // 눈구멍 속은 코앞에서 비춰도 그냥 까맣다
      diffuseColor.rgb *= base;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness + 0.3 * (0.5 - vColor.a) + 0.35 * (0.5 - dt.r), 0.3, 1.0);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float h = (dt.r * 0.0028 + dt.g * 0.0014) * (0.4 + 0.6 * smoothstep(0.02, 0.2, base.g)); vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection;
        vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); normal = normalize(abs(det) * normal - g); }`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n{ float wet = smoothstep(0.0, 0.05, base.g); material.specularColor *= wet; material.specularColorBlended *= wet; material.specularF90 *= wet; }');      // 눈구멍 속은 번들거리지도 않는다
  };
  return skin;
}

// 관절마다의 자리(at)는 서 있을 때의 월드 방향 그대로다: 관절.rotation이 0이면 선 자세
export async function makeStranger() {
  const { geo, bones } = await load(), joints = bones.map((b) => Object.assign(new THREE.Bone(), { name: b.name })), v = (p) => new THREE.Vector3(p[0] / 100, p[1] / 100, p[2] / 100);
  const body = new THREE.SkinnedMesh(geo, strangerSkin()); body.castShadow = body.receiveShadow = true; body.frustumCulled = false;
  bones.forEach((b, i) => { const j = joints[i]; j.position.copy(v(b.a)); j.userData.tip = v(b.b).sub(v(b.a)); if (b.parent < 0) body.add(j); else { j.position.sub(v(bones[b.parent].a)); joints[b.parent].add(j); } });
  body.updateMatrixWorld(true); body.bind(new THREE.Skeleton(joints), new THREE.Matrix4());
  body.normalizeSkinWeights?.();
  return { body, joint: Object.fromEntries(joints.map((j) => [j.name, j])) };
}
