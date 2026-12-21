import * as THREE from 'three';

// 외부 이미지 없이 캔버스로 만드는 간단한 질감. 손전등 빛이 표면에 닿았을 때
// 얼룩과 결이 보여야 어둠이 '빈 화면'이 아니라 '보이지 않는 공간'으로 느껴진다.

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}

function speckle(ctx, size, rand, count, alpha, light) {
  for (let i = 0; i < count; i++) {
    const v = light ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${rand() * alpha})`;
    const r = rand() * 1.6 + 0.3;
    ctx.fillRect(rand() * size, rand() * size, r, r);
  }
}

function stains(ctx, size, rand, count, color, maxR) {
  for (let i = 0; i < count; i++) {
    const x = rand() * size, y = rand() * size, r = (0.2 + rand() * 0.8) * maxR;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color.replace('A', (0.1 + rand() * 0.25).toFixed(2)));
    g.addColorStop(1, color.replace('A', '0'));
    ctx.fillStyle = g;
    // 이음매가 보이지 않도록 가장자리를 넘어가면 반대편에도 그린다.
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
      ctx.save();
      ctx.translate(dx, dy);
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.restore();
    }
  }
}

function finish(c, repeatX, repeatY, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 낡은 페인트 벽: 아래쪽이 더 더럽고, 세로로 흘러내린 자국.
export function wallTexture() {
  const size = 512;
  const [c, ctx] = canvas(size);
  const rand = rng(7);
  ctx.fillStyle = '#8a8478';
  ctx.fillRect(0, 0, size, size);
  stains(ctx, size, rand, 40, 'rgba(60,52,40,A)', 120);
  stains(ctx, size, rand, 20, 'rgba(150,145,130,A)', 90);
  for (let i = 0; i < 18; i++) {
    const x = rand() * size, w = 2 + rand() * 6, h = 60 + rand() * 260, y = rand() * size;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(50,42,30,0.25)');
    g.addColorStop(1, 'rgba(50,42,30,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }
  speckle(ctx, size, rand, 9000, 0.12, false);
  speckle(ctx, size, rand, 3000, 0.08, true);
  return finish(c, 1, 1);
}

// 바닥 타일: 줄눈과 타일별 색 차이.
export function floorTexture() {
  const size = 512, tiles = 4, ts = size / tiles;
  const [c, ctx] = canvas(size);
  const rand = rng(11);
  for (let y = 0; y < tiles; y++) for (let x = 0; x < tiles; x++) {
    const v = 92 + Math.floor(rand() * 22);
    ctx.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
    ctx.fillRect(x * ts, y * ts, ts, ts);
  }
  stains(ctx, size, rand, 35, 'rgba(40,32,22,A)', 110);
  speckle(ctx, size, rand, 12000, 0.15, false);
  ctx.strokeStyle = 'rgba(25,22,18,0.9)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= tiles; i++) {
    ctx.beginPath(); ctx.moveTo(i * ts, 0); ctx.lineTo(i * ts, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * ts); ctx.lineTo(size, i * ts); ctx.stroke();
  }
  return finish(c, 1, 1);
}

export function ceilingTexture() {
  const size = 256;
  const [c, ctx] = canvas(size);
  const rand = rng(23);
  ctx.fillStyle = '#6f6c66';
  ctx.fillRect(0, 0, size, size);
  stains(ctx, size, rand, 25, 'rgba(70,55,35,A)', 70);
  speckle(ctx, size, rand, 5000, 0.15, false);
  return finish(c, 1, 1);
}

// 나무 상자: 널빤지 결.
export function crateTexture() {
  const size = 256;
  const [c, ctx] = canvas(size);
  const rand = rng(31);
  const planks = 4, ph = size / planks;
  for (let i = 0; i < planks; i++) {
    const v = 80 + Math.floor(rand() * 25);
    ctx.fillStyle = `rgb(${v + 20},${v},${v - 25})`;
    ctx.fillRect(0, i * ph, size, ph);
    for (let k = 0; k < 40; k++) {
      ctx.strokeStyle = `rgba(40,25,10,${rand() * 0.25})`;
      ctx.lineWidth = rand() * 1.5;
      const y = i * ph + rand() * ph;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.3, y + rand() * 6 - 3, size * 0.7, y + rand() * 6 - 3, size, y);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(20,12,5,0.8)';
    ctx.fillRect(0, i * ph, size, 2);
  }
  ctx.strokeStyle = 'rgba(25,15,5,0.9)';
  ctx.lineWidth = 8;
  ctx.strokeRect(0, 0, size, size);
  speckle(ctx, size, rand, 2500, 0.2, false);
  return finish(c, 1, 1);
}

// 손전등 렌즈 무늬(쿠키): 밝은 중심 + 약한 고리. 실제 손전등처럼 빛이 고르지 않게.
export function flashlightCookie() {
  const size = 256;
  const [c, ctx] = canvas(size);
  const h = size / 2;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  g.addColorStop(0.0, '#ffffff');
  g.addColorStop(0.22, '#f2f2f2');
  g.addColorStop(0.36, '#d0d0d0');
  g.addColorStop(0.44, '#dadada');   // 반사경이 만드는 아주 옅은 고리
  g.addColorStop(0.6, '#9a9a9a');
  g.addColorStop(0.85, '#6a6a6a');
  g.addColorStop(1.0, '#585858');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const rand = rng(5);
  speckle(ctx, size, rand, 1500, 0.06, false);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
