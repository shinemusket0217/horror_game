import * as THREE from 'three';
import { peelOff } from './peel.js';

// 외부 이미지 없이 캔버스로 만드는 질감들.
// 손전등이 닿았을 때 결과 얼룩이 보여야 어둠이 '빈 화면'이 아니라 '보이지 않는 공간'으로 느껴진다.

const KO_FONT = '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR","Nanum Gothic",sans-serif';

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function speckle(ctx, w, h, rand, count, rgb, alpha, maxSize = 1.6) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = `rgba(${rgb},${rand() * alpha})`;
    const r = rand() * maxSize + 0.4;
    ctx.fillRect(rand() * w, rand() * h, r, r);
  }
}

// 가장자리를 넘어가면 반대편에도 그려서 반복 이음매가 안 보이게 한다.
function stains(ctx, w, h, rand, count, rgb, maxR, maxA = 0.3) {
  for (let i = 0; i < count; i++) {
    const x = rand() * w, y = rand() * h, r = (0.2 + rand() * 0.8) * maxR;
    const a = (0.05 + rand() * maxA).toFixed(3);
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      g.addColorStop(0, `rgba(${rgb},${a})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    }
  }
}

function tex(c, { repeat = true, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ── 표면 ──

// 오래된 페인트 벽. 질감 한 장 = 4 m.
// 누렇게 바랜 색, 위에서 흘러내린 옅은 물 자국, 군데군데 벗겨진 페인트.
export function paintTexture(base = '#cfd0ce', seed = 7) {
  const s = 1024;
  const [c, ctx] = canvas(s);
  const rand = rng(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = 'rgba(190,170,110,0.12)';           // 세월에 누렇게 뜬 색
  ctx.fillRect(0, 0, s, s);
  stains(ctx, s, s, rand, 40, '120,110,85', 160, 0.12);
  stains(ctx, s, s, rand, 16, '255,250,235', 120, 0.1);
  // 위에서 흘러내린 옅은 자국
  for (let i = 0; i < 14; i++) {
    const x = rand() * s, w = 6 + rand() * 30, h = 120 + rand() * 500;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(140,120,80,0.10)');
    g.addColorStop(1, 'rgba(140,120,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, w, h);
  }
  // 벗겨진 페인트: 안쪽은 밝은 회반죽, 가장자리는 들뜬 그림자
  for (let i = 0; i < 9; i++) {
    const cx = rand() * s, cy = rand() * s, r = 10 + rand() * 45;
    const pts = [];
    const n = 9 + Math.floor(rand() * 6);
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2, rr = r * (0.45 + rand() * 0.75);
      pts.push([cx + Math.cos(a) * rr * 1.4, cy + Math.sin(a) * rr]);
    }
    const path = () => { ctx.beginPath(); pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
    ctx.save();
    ctx.translate(2, 3);
    path(); ctx.fillStyle = 'rgba(70,60,45,0.35)'; ctx.fill();
    ctx.restore();
    path(); ctx.fillStyle = 'rgba(226,220,204,0.95)'; ctx.fill();
    ctx.strokeStyle = 'rgba(110,100,80,0.5)'; ctx.lineWidth = 1.2; ctx.stroke();
  }
  speckle(ctx, s, s, rand, 26000, '0,0,0', 0.06);
  speckle(ctx, s, s, rand, 9000, '255,255,255', 0.08);
  return tex(c);
}

// 들쭉날쭉한 얼룩 모양 (여러 크기의 물결을 겹쳐 같은 모양이 나오지 않게)
function raggedPath(ctx, x, y, rx, ry, rand, rough = 0.35) {
  const ph = Array.from({ length: 5 }, () => rand() * 6.3), n = 46;
  ctx.beginPath();
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2;
    let q = 1 + rough * (0.9 * Math.sin(a * 2 + ph[0]) + 0.7 * Math.sin(a * 3 + ph[1]) + 0.5 * Math.sin(a * 5 + ph[2]) + 0.35 * Math.sin(a * 9 + ph[3]) + 0.25 * Math.sin(a * 14 + ph[4]));
    q = Math.max(0.18, q + (rand() - 0.5) * 0.16);
    ctx.lineTo(x + Math.cos(a) * rx * q, y + Math.sin(a) * ry * q);
  }
  ctx.closePath();
}

// 복도 벽. 질감 한 장 = 가로 8 m × 세로 2.7 m (바닥부터 천장까지). 좌우로만 이어진다.
// 천장에서 흘러내린 물 자국, 바닥 쪽 때, 크기와 자리가 제각각인 벗겨진 자리.
// painted: 위는 파랑, 가운데 흰 줄, 아래는 회색으로 칠한 벽 (북쪽 복도의 1학년부·창가 쪽). 'blue': 온통 파랑 (화장실)
export function corridorWallTexture(seed = 1717, painted = false) {
  const w = 2048, h = 1024, W = 8, H = 2.7, [c, ctx] = canvas(w, h), rand = rng(seed);
  ctx.fillStyle = '#c1c2ba'; ctx.fillRect(0, 0, w, h);
  if (painted) for (const [y0, y1, col] of painted === 'blue' ? [[0, H, '#6a8299']] : [[1.82, H, '#667d91'], [0, 1.7, '#a3a3a5']]) { ctx.fillStyle = col; ctx.fillRect(0, (H - y1) / H * h, w, (y1 - y0) / H * h); }
  ctx.fillStyle = 'rgba(190,170,110,0.13)'; ctx.fillRect(0, 0, w, h);
  stains(ctx, w, h, rand, 60, '118,108,82', 230, 0.13);
  stains(ctx, w, h, rand, 26, '250,247,234', 170, 0.1);
  stains(ctx, w, h, rand, 9, '96,104,78', 150, 0.13);                  // 곰팡이 기
  // 여기부터 미터 단위로 그린다 (y는 천장에서 아래로)
  const each = (x, r, f) => { for (const d of [-W, 0, W]) if (x + d > -r && x + d < W + r) { ctx.save(); ctx.scale(w / W, h / H); ctx.translate(d, 0); f(); ctx.restore(); } };
  const replay = (x, r, f) => { const s = Math.floor(rand() * 1e9); each(x, r, () => f(rng(s))); };
  for (let i = 0; i < 34; i++) {                                          // 흘러내린 자국: 몇 군데에 몰려 있다
    const x = i < 22 ? [1.1, 4.6, 6.9][i % 3] + (rand() - 0.5) * 1.1 : rand() * W, l = 0.3 + rand() * rand() * 2.1, t = 0.015 + rand() * 0.09, a = 0.08 + rand() * 0.17;
    each(x, 0.2, () => { const g = ctx.createLinearGradient(0, 0, 0, l); g.addColorStop(0, `rgba(112,88,48,${a})`); g.addColorStop(0.7, `rgba(112,88,48,${a * 0.6})`); g.addColorStop(1, 'rgba(112,88,48,0)'); ctx.fillStyle = g; ctx.fillRect(x, 0, t, l); });
  }
  { const g = ctx.createLinearGradient(0, h * 0.72, 0, h); g.addColorStop(0, 'rgba(74,64,46,0)'); g.addColorStop(1, 'rgba(74,64,46,0.34)'); ctx.fillStyle = g; ctx.fillRect(0, h * 0.72, w, h * 0.28); }
  { const g = ctx.createLinearGradient(0, 0, 0, h * 0.09); g.addColorStop(0, 'rgba(70,60,42,0.28)'); g.addColorStop(1, 'rgba(70,60,42,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h * 0.09); }
  for (let i = 0; i < 70; i++) {                                          // 스치고 긁힌 자국
    const x = rand() * W, y = 1.3 + rand() * 1.2, l = 0.05 + rand() * rand() * 0.9, dy = (rand() - 0.5) * 0.08, a = 0.08 + rand() * 0.22, dark = rand() < 0.7, t = 0.002 + rand() * 0.004;
    each(x, 1, () => { ctx.strokeStyle = dark ? `rgba(70,64,54,${a})` : `rgba(236,232,220,${a})`; ctx.lineWidth = t; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + l, y + dy); ctx.stroke(); });
  }
  const peel = (x, y, r, sq, deep) => replay(x, r * 2.6, (rr) => {
    const s = Math.floor(rr() * 1e9), shape = (k, dx = 0, dy = 0) => raggedPath(ctx, x + dx, y + dy, r * k, r * k * sq, rng(s), 0.3);
    shape(1.02, 0.006, 0.011); ctx.fillStyle = 'rgba(58,50,36,0.42)'; ctx.fill();         // 들뜬 가장자리의 그늘
    shape(1); ctx.fillStyle = '#d3cbb4'; ctx.fill(); ctx.strokeStyle = 'rgba(104,94,72,0.6)'; ctx.lineWidth = 0.004; ctx.stroke();
    if (!deep) return;
    raggedPath(ctx, x + r * 0.1, y, r * 0.62, r * 0.62 * sq, rr, 0.34); ctx.fillStyle = '#a7a294'; ctx.fill();          // 더 깊이 떨어져 드러난 시멘트
    ctx.strokeStyle = 'rgba(84,78,66,0.5)'; ctx.lineWidth = 0.004; ctx.stroke();
    for (let i = 0; i < 26; i++) { ctx.fillStyle = `rgba(70,66,58,${0.1 + rr() * 0.3})`; ctx.fillRect(x + (rr() - 0.4) * r * 0.8, y + (rr() - 0.5) * r * sq * 0.8, 0.006, 0.006); }
  });
  // 큰 것 몇 개와 그 둘레에 흩어진 작은 조각들. 천장 밑, 바닥 위, 가운데 높이에 고르지 않게
  for (const [x, y, r, sq, deep, bits] of [[0.7, 0.16, 0.42, 0.55, 1, 9], [2.9, 2.5, 0.36, 0.6, 1, 7], [3.35, 0.95, 0.15, 1.5, 0, 4], [5.3, 0.1, 0.24, 0.8, 0, 5], [5.75, 1.75, 0.3, 0.75, 1, 11], [7.4, 2.45, 0.2, 0.9, 0, 3], [6.8, 0.6, 0.1, 1.9, 0, 5]]) {
    for (let i = 0; i < bits; i++) { const a = rand() * 6.3, d = r * (1.2 + rand() * 1.5); peel(x + Math.cos(a) * d, y + Math.sin(a) * d * sq, 0.012 + rand() * rand() * 0.075, 0.5 + rand() * 1.2, 0); }
    peel(x, y, r, sq, deep);
  }
  for (let i = 0; i < 13; i++) peel(rand() * W, rand() * H, 0.01 + rand() * rand() * 0.06, 0.5 + rand() * 1.3, 0);
  speckle(ctx, w, h, rand, 42000, '0,0,0', 0.07);
  speckle(ctx, w, h, rand, 14000, '255,255,255', 0.08);
  return tex(c);
}

// 북쪽 복도의 타일. 검은 바닥 타일(한 장 = 1.6 m, 0.4 m 타일 4×4장)과 베이지 벽 타일(한 장 = 2.4 m, 0.2 × 0.1 m 타일)
export function hallTileTexture(kind) {
  const s = 1024, [c, ctx] = canvas(s), floor = kind === 'black', rand = rng(floor ? 5201 : 5202), [nx, ny] = floor ? [4, 4] : [12, 24], tw = s / nx, th = s / ny;
  ctx.fillStyle = floor ? '#77736a' : '#8d8169'; ctx.fillRect(0, 0, s, s);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const v = (rand() - 0.5) * (floor ? 9 : 14), [r, g, b] = floor ? [33, 34, 36] : [176, 160, 130], x = i * tw, y = j * th, e = floor ? 3 : 2.5;
    ctx.fillStyle = `rgb(${r + v},${g + v},${b + v})`; ctx.fillRect(x + e, y + e, tw - 2 * e, th - 2 * e);
    ctx.strokeStyle = floor ? 'rgba(120,120,118,0.25)' : 'rgba(226,214,188,0.4)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + e, y + th - e); ctx.lineTo(x + e, y + e); ctx.lineTo(x + tw - e, y + e); ctx.stroke();
    if (rand() < (floor ? 0.3 : 0.07)) {                                       // 이가 나간 모서리
      const cx = x + (rand() < 0.5 ? e : tw - e), cy = y + (rand() < 0.5 ? e : th - e), q = 7 + rand() * (floor ? 24 : 15);
      raggedPath(ctx, cx, cy, q, q, rand, 0.3); ctx.fillStyle = floor ? '#5d5a53' : '#7d735f'; ctx.fill();
    }
    if (rand() < (floor ? 0.25 : 0.05)) {                                      // 금
      let px = x + rand() * tw, py = y + e; ctx.strokeStyle = floor ? 'rgba(130,126,116,0.7)' : 'rgba(50,42,28,0.7)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(px, py);
      for (let k = 0; k < 7; k++) { px += (rand() - 0.5) * tw * 0.3; py += (th - 2 * e) / 7; ctx.lineTo(Math.min(x + tw - e, Math.max(x + e, px)), py); } ctx.stroke();
    }
  }
  stains(ctx, s, s, rand, 26, floor ? '128,120,100' : '74,58,32', floor ? 170 : 380, floor ? 0.13 : 0.12);
  stains(ctx, s, s, rand, 10, floor ? '8,8,8' : '60,66,40', floor ? 110 : 260, floor ? 0.2 : 0.12);
  speckle(ctx, s, s, rand, 26000, floor ? '170,168,160' : '40,30,14', 0.13, 1.6);
  return tex(c);
}

// 북쪽 복도의 사물함(문짝마다 한 칸), 게시판, 낡은 소파. 칸 이름은 HALL_SHEET.cells
export const HALL_SHEET = { w: 1024, h: 1280, cells: {
  g0: [0, 0, 166, 440], g1: [170, 0, 166, 440], g2: [340, 0, 166, 440], b0: [510, 0, 166, 440], b1: [680, 0, 166, 440], b2: [850, 0, 166, 440],
  l0: [0, 444, 188, 404], l1: [192, 444, 188, 404], l2: [384, 444, 188, 404], side: [576, 444, 200, 404], black: [780, 444, 60, 404], sofa: [844, 444, 176, 404], board: [0, 852, 1024, 428],
} };
export function hallSheetTexture() {
  const { w: W, h: H, cells } = HALL_SHEET, [c, ctx] = canvas(W, H);
  for (const [name, [x, y, w, h]] of Object.entries(cells)) {
    const rand = rng(5300 + name.charCodeAt(0) * 7 + name.charCodeAt(1)), k = name[0], door = /^[gbl]\d$/.test(name);
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.translate(x, y);
    ctx.fillStyle = name === 'black' ? '#0d0d0c' : name === 'sofa' ? '#3a2a20' : name === 'board' ? '#1c2438' : k === 'g' ? '#5b6d3c' : '#a3936f'; ctx.fillRect(0, 0, w, h);
    if (name === 'black') { ctx.restore(); continue; }
    if (door || name === 'side') for (let i = 0; i < 150; i++) { ctx.fillStyle = `rgba(${rand() < 0.6 ? (k === 'g' ? '46,62,22' : '110,88,52') : '225,218,190'},${rand() * 0.1})`; ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 40 + rand() * 200); }      // 나뭇결 시트지
    if (name === 'board') {                                                    // 남색 틀, 바랜 천, 남은 종이들
      ctx.fillStyle = '#6f7355'; ctx.fillRect(16, 56, w - 32, h - 72); stains(ctx, w, h, rand, 24, '60,60,30', 130, 0.22);
      ctx.fillStyle = '#b9b7a6'; ctx.font = `bold 30px ${KO_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('알 림 판', w / 2, 30);
      // 포스터 말고는 다 찢겨 나갔다. 남은 조각의 꼭짓점 [x, y, 1 = 여기서 다음까지 찢긴 가장자리]
      const notes = [
        [70, 90, 150, 212, '가정통신문', -0.04, [[0, 0], [150, 0, 1], [118, 62, 1], [62, 88, 1], [30, 150, 1], [0, 128]]],
        [250, 100, 210, 150, '동아리 모집', 0.05, [[0, 0], [122, 0, 1], [104, 40, 1], [128, 74, 1], [52, 98, 1], [0, 84]]],
        [262, 214, 210, 110, '', -0.32, [[60, 0, 1], [150, 14, 1], [118, 70, 1], [40, 52, 1]]],
        [716, 104, 140, 198, '복도 우측통행', -0.08, [[0, 0], [140, 0], [140, 58, 1], [92, 46, 1], [48, 92, 1], [0, 74]]],
        [742, 236, 140, 130, '', 0.42, [[10, 0, 1], [96, 18, 1], [110, 74, 1], [44, 60, 1]]],
        [300, 306, 170, 104, '청소 당번', -0.06, [[44, 0], [170, 0], [170, 34, 1], [118, 30, 1], [84, 62, 1]]],
        [884, 118, 96, 130, '', 0.12, [[0, 0], [96, 0, 1], [70, 26, 1], [38, 22, 1], [0, 50]]],
        [872, 268, 96, 130, '', 0.2, [[14, 0], [82, 0, 1], [66, 30, 1], [30, 40, 1]]],
        [92, 318, 110, 80, '', -0.1, [[10, 0], [92, 0, 1], [60, 30, 1], [28, 24, 1]]],
      ];
      for (const [nx, ny, nw, nh, t, a, shape] of notes) {
        ctx.save(); ctx.translate(nx + nw / 2, ny); ctx.rotate(a); ctx.translate(-nw / 2, 0);
        const { inner, outer } = ripped(shape, rand);
        ctx.save(); ctx.translate(4, 5); ctx.fillStyle = 'rgba(20,18,10,0.4)'; pathOf(ctx, outer); ctx.fill(); ctx.restore();
        ctx.fillStyle = '#d3cebf'; pathOf(ctx, outer); ctx.fill();                          // 찢긴 자리에 드러난 하얀 속
        ctx.fillStyle = ['#a49c86', '#9a9c8e', '#a19478'][Math.floor(rand() * 3)]; pathOf(ctx, inner); ctx.fill(); ctx.clip();
        if (t) { ctx.fillStyle = 'rgba(40,36,30,0.75)'; ctx.font = `bold 21px ${KO_FONT}`; ctx.fillText(t, nw / 2, 26, nw - 16); }
        ctx.fillStyle = 'rgba(50,46,38,0.42)'; for (let i = 0; i < (nh - 60) / 13; i++) ctx.fillRect(12, 46 + i * 13, (nw - 24) * (0.5 + rand() * 0.5), 2.4);
        ctx.restore();
        if (shape[0][2]) continue;                                                         // 떨어져 걸린 조각에는 압정이 없다
        ctx.save(); ctx.translate(nx + nw / 2 + (shape[0][0] + shape[1][0]) / 2 - nw / 2, ny + 8); ctx.fillStyle = '#5c201b'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.fill(); ctx.restore();
      }
      // 종이가 뜯겨 나가고 압정만 남은 자리
      for (const [x, y] of [[236, 262], [700, 332], [852, 92], [228, 120], [486, 392]]) { ctx.fillStyle = '#c9c4b4'; pathOf(ctx, ripped([[x - 11, y - 4, 1], [x + 9, y - 6, 1], [x + 5, y + 12, 1]], rand, 4, 3).outer); ctx.fill(); ctx.fillStyle = '#5c201b'; ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fill(); }
    }
    if (door) {
      ctx.strokeStyle = 'rgba(18,14,8,0.9)'; ctx.lineWidth = 5; ctx.strokeRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(228,220,196,0.28)'; ctx.lineWidth = 2; ctx.strokeRect(4, 4, w - 8, h - 8);
      const low = k === 'l', lx = low ? w * 0.68 : w * 0.62, ly = low ? h * 0.13 : h * 0.4;
      ctx.fillStyle = low ? '#6d6c66' : '#17171a'; ctx.fillRect(lx, ly, 30, 62); ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(lx + 6, ly + 22, 18, 32); ctx.fillStyle = 'rgba(210,208,198,0.4)'; ctx.fillRect(lx + 5, ly + 5, 20, 4);      // 자물쇠가 달린 손잡이
      if (name !== 'b1') { ctx.fillStyle = '#aaa593'; ctx.fillRect(lx - 2, ly - 30, 34, 20); ctx.fillStyle = 'rgba(40,38,34,0.7)'; ctx.fillRect(lx + 5, ly - 23, 8 + rand() * 12, 6); } else { ctx.fillStyle = 'rgba(190,180,150,0.5)'; raggedPath(ctx, lx + 14, ly - 20, 15, 9, rand, 0.4); ctx.fill(); }      // 번호표
      if (name === 'g2' || name === 'l1') { ctx.fillStyle = 'rgba(196,188,160,0.75)'; raggedPath(ctx, w * 0.32, h * 0.3, 24, 17, rand, 0.4); ctx.fill(); }                 // 떼다 만 스티커
      if (name === 'g1' || name === 'b2') for (let i = 0; i < 7; i++) { ctx.strokeStyle = `rgba(224,216,196,${0.3 + rand() * 0.3})`; ctx.lineWidth = 1 + rand() * 1.6; const a = h * (0.5 + rand() * 0.3); ctx.beginPath(); ctx.moveTo(w * (0.15 + rand() * 0.2), a); ctx.lineTo(w * (0.6 + rand() * 0.3), a + 30 + rand() * 90); ctx.stroke(); }      // 긁힌 자국
    }
    if (name === 'sofa') for (let i = 0; i < 40; i++) { ctx.strokeStyle = `rgba(${rand() < 0.5 ? '16,10,6' : '120,94,70'},${0.2 + rand() * 0.3})`; ctx.lineWidth = 0.6 + rand() * 1.4; let a = rand() * w, b = rand() * h; ctx.beginPath(); ctx.moveTo(a, b); for (let j = 0; j < 5; j++) ctx.lineTo(a += (rand() - 0.5) * 40, b += (rand() - 0.5) * 40); ctx.stroke(); }      // 갈라진 가죽
    if (name !== 'board') {
      stains(ctx, w, h, rand, 9, '70,56,30', h * 0.4, 0.22);
      const g = ctx.createLinearGradient(0, h * 0.6, 0, h); g.addColorStop(0, 'rgba(40,32,18,0)'); g.addColorStop(1, 'rgba(40,32,18,0.55)'); ctx.fillStyle = g; ctx.fillRect(0, h * 0.6, w, h * 0.4);
    }
    speckle(ctx, w, h, rand, w * h / 90, '0,0,0', 0.15, 1.4);
    ctx.restore();
  }
  return tex(c, { repeat: false });
}

// 홈베이스와 엘리베이터 앞에 쓰는 그림들. 흰 사물함, 책상 나무, 칸막이의 나무 띠, 천, 계단 벽의 칠, 엘리베이터, 책자 꽂이 … 칸 이름은 HOME_SHEET.cells
export const HOME_SHEET = { w: 1536, h: 1616, cells: {
  w0: [0, 0, 188, 404], w1: [192, 0, 188, 404], w2: [384, 0, 188, 404], wside: [576, 0, 200, 404], desk: [780, 0, 200, 404], cloth: [984, 0, 200, 404], mural: [1188, 0, 344, 470],
  lift0: [0, 474, 260, 520], lift1: [264, 474, 260, 520], mirror: [528, 474, 300, 520], rack: [832, 474, 240, 260], grille: [832, 738, 240, 240], call: [1076, 474, 100, 330], alarm: [1076, 808, 100, 110],
  switch: [1180, 474, 60, 72], panel: [1244, 474, 130, 180], dots: [1380, 474, 150, 150], drain: [1380, 628, 70, 70], green: [1180, 824, 110, 150], lime: [1294, 824, 110, 150], dark: [1408, 824, 110, 150],
  stick0: [0, 1294, 240, 316], stick1: [244, 1294, 240, 316],
  wboard: [0, 998, 760, 288], slat: [764, 998, 400, 128], floorsign: [764, 1130, 760, 60], keypad: [488, 1294, 100, 230], hazard: [764, 1194, 600, 60],
} };
export function homeSheetTexture() {
  const { w: W, h: H, cells } = HOME_SHEET, [c, ctx] = canvas(W, H), rand = rng(6400);
  const at = (name, base, draw, dirt = 1) => {
    const [x, y, w, h] = cells[name]; ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.translate(x, y); ctx.fillStyle = base; ctx.fillRect(0, 0, w, h); draw?.(w, h);
    if (dirt) {
      stains(ctx, w, h, rand, 9, '74,60,34', Math.max(w, h) * 0.4, 0.2 * dirt); speckle(ctx, w, h, rand, w * h / 90, '0,0,0', 0.15 * dirt, 1.4);
      for (let i = 0; i < w * h / 6000; i++) { ctx.strokeStyle = rand() < 0.6 ? 'rgba(30,26,20,0.26)' : 'rgba(225,220,205,0.2)'; ctx.lineWidth = 0.6 + rand(); const a = rand() * w, b = rand() * h; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(a + (rand() - 0.5) * 50, b + (rand() - 0.5) * 26); ctx.stroke(); }
    }
    ctx.restore();
  };
  const low = (w, h) => { const g = ctx.createLinearGradient(0, h * 0.55, 0, h); g.addColorStop(0, 'rgba(44,36,22,0)'); g.addColorStop(1, 'rgba(44,36,22,0.5)'); ctx.fillStyle = g; ctx.fillRect(0, h * 0.55, w, h * 0.45); };
  const grain = (w, h, across) => { for (let i = 0; i < 220; i++) { ctx.fillStyle = `rgba(${rand() < 0.6 ? '104,76,40' : '226,206,166'},${rand() * 0.12})`; const l = 40 + rand() * 220, t = 1 + rand() * 2; ctx.fillRect(rand() * w, rand() * h, across ? l : t, across ? t : l); } };
  const text = (s, x, y, size, col, max) => { ctx.fillStyle = col; ctx.font = `bold ${size}px ${KO_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y, max); };
  for (const k of ['w0', 'w1', 'w2']) at(k, '#aeaca3', (w, h) => {                      // 낮은 흰 사물함
    low(w, h); ctx.strokeStyle = 'rgba(22,20,16,0.85)'; ctx.lineWidth = 5; ctx.strokeRect(0, 0, w, h); ctx.strokeStyle = 'rgba(236,234,226,0.3)'; ctx.lineWidth = 2; ctx.strokeRect(4, 4, w - 8, h - 8);
    const x = w * 0.68, y = h * 0.13; ctx.fillStyle = '#5f6060'; ctx.fillRect(x, y, 32, 74); ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(x + 7, y + 26, 18, 38); ctx.fillStyle = 'rgba(220,220,214,0.45)'; ctx.fillRect(x + 5, y + 6, 22, 5);
    text(['318', '27 ', '30'][+k[1]], x + 14, y - 14, 17, 'rgba(34,32,30,0.8)');
    if (k === 'w1') { ctx.fillStyle = 'rgba(120,112,92,0.7)'; raggedPath(ctx, w * 0.32, h * 0.34, 30, 20, rand, 0.4); ctx.fill(); }
    if (k === 'w2') for (let i = 0; i < 6; i++) { ctx.strokeStyle = 'rgba(56,50,40,0.45)'; ctx.lineWidth = 1 + rand() * 1.6; const a = h * (0.45 + rand() * 0.3); ctx.beginPath(); ctx.moveTo(w * (0.1 + rand() * 0.2), a); ctx.lineTo(w * (0.5 + rand() * 0.3), a + 20 + rand() * 80); ctx.stroke(); }
  });
  at('wside', '#aba9a0'); at('desk', '#a48b62', (w, h) => grain(w, h, true));
  at('slat', '#8a6a42', (w, h) => { for (let x = 0; x < w; x += 10) { ctx.fillStyle = 'rgba(32,20,8,0.75)'; ctx.fillRect(x, 0, 4, h); ctx.fillStyle = 'rgba(214,176,122,0.25)'; ctx.fillRect(x + 5, 0, 2, h); } });
  at('cloth', '#8c7748', (w, h) => { for (let x = 0; x < w; x++) { const v = Math.sin(x * 0.16) + 0.6 * Math.sin(x * 0.37 + 1); ctx.fillStyle = v > 0 ? `rgba(226,204,146,${v * 0.13})` : `rgba(30,22,8,${-v * 0.22})`; ctx.fillRect(x, 0, 1, h); } });
  at('mural', '#b9b7ae', (w, h) => {                                                   // 계단 벽의 칠: 층 표시와 회색·파랑 네모 (폭 1.9 m)
    ctx.fillStyle = '#9d9892'; ctx.fillRect(0, h * 0.42, w * 0.5, h * 0.58); ctx.fillStyle = '#a9a69e'; ctx.fillRect(0, 0, w * 0.5, h * 0.36);
    ctx.fillStyle = '#62615c'; ctx.fillRect(w * 0.57, h * 0.03, w * 0.4, h * 0.42); ctx.fillStyle = '#58788f'; ctx.fillRect(w * 0.57, h * 0.49, w * 0.4, h * 0.47); ctx.fillStyle = '#4b6d88'; ctx.fillRect(w * 0.57, h * 0.49, w * 0.19, h * 0.17);
    ctx.fillStyle = '#4b6d88'; ctx.font = `92px ${KO_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('4F', w * 0.27, h * 0.24); low(w, h);
  });
  const steel = (w, h) => { const g = ctx.createLinearGradient(0, 0, w, h * 0.7); g.addColorStop(0, 'rgba(236,236,230,0.1)'); g.addColorStop(0.5, 'rgba(20,20,20,0.12)'); g.addColorStop(1, 'rgba(230,230,226,0.05)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); };
  const rust = (w, h, n) => { for (let i = 0; i < n; i++) { const r = 3 + rand() * 13; ctx.fillStyle = `rgba(${92 + rand() * 36 | 0},52,24,${0.2 + rand() * 0.4})`; raggedPath(ctx, rand() * w, h - rand() * rand() * h * 0.4, r, r * 0.7, rand, 0.3); ctx.fill(); } };
  at('mirror', '#77787a', (w, h) => { steel(w, h); rust(w, h, 5); ctx.strokeStyle = 'rgba(16,16,16,0.8)'; ctx.lineWidth = 3; ctx.strokeRect(0, 0, w, h); }, 0.3);
  for (const [k, dir] of [['lift0', 1], ['lift1', -1]]) at(k, '#7d7c78', (w, h) => {      // 문짝: 꽃넝쿨 무늬는 자세히 봐야 보일 만큼만
    steel(w, h); ctx.fillStyle = 'rgba(38,38,38,0.05)'; ctx.fillRect(0, h * 0.24, w, h * 0.42);
    ctx.save(); if (dir < 0) { ctx.translate(w, 0); ctx.scale(-1, 1); } ctx.beginPath(); ctx.rect(0, h * 0.24, w, h * 0.42); ctx.clip(); ctx.strokeStyle = 'rgba(196,196,190,0.09)'; ctx.fillStyle = 'rgba(200,200,194,0.08)';
    for (let i = 0; i < 9; i++) { let x = rand() * w, y = h * (0.26 + rand() * 0.38), a = rand() * 6.3; const s = rand() < 0.5 ? -1 : 1; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(x, y); for (let j = 0; j < 46; j++) { a += s * (0.03 + j * 0.0042); x += Math.cos(a) * 5; y += Math.sin(a) * 5; ctx.lineTo(x, y); if (j % 9 === 4) { ctx.moveTo(x + 5, y); ctx.arc(x, y, 5, 0, 7); ctx.moveTo(x, y); } } ctx.stroke(); }
    for (const [x, y, r] of [[0.2, 0.33, 24], [0.62, 0.3, 20], [0.8, 0.5, 26], [0.36, 0.56, 22]]) for (let p = 0; p < 6; p++) { ctx.save(); ctx.translate(x * w, y * h); ctx.rotate(p * 1.047 + x); ctx.beginPath(); ctx.ellipse(r * 0.62, 0, r * 0.5, r * 0.2, 0, 0, 7); ctx.fill(); ctx.restore(); }
    ctx.restore(); rust(w, h, 6);
  }, 0.4);
  at('call', '#6f6e6a', (w, h) => { steel(w, h); ctx.fillStyle = '#25508c'; ctx.fillRect(16, 16, w - 32, 58); ctx.strokeStyle = '#c9cdd2'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(48, 52, 13, 0.2, 4.2); ctx.moveTo(46, 28); ctx.lineTo(48, 46); ctx.lineTo(62, 48); ctx.lineTo(68, 60); ctx.stroke(); ctx.fillStyle = '#0b0b0c'; ctx.fillRect(18, 84, w - 36, 128); for (const y of [244, 292]) { ctx.fillStyle = '#a5a49f'; ctx.beginPath(); ctx.arc(w / 2, y, 15, 0, 7); ctx.fill(); ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 2; ctx.stroke(); text(y < 260 ? '▲' : '▼', w / 2, y, 14, '#2a2a2a'); } });
  at('rack', '#3c3d3f', (w, h) => { ctx.fillStyle = 'rgba(12,12,12,0.8)'; for (let y = 0; y < 3; y++) for (let x = 0; x < 6; x++) ctx.fillRect(36 + x * 30, 74 + y * 52, 10, 10); ctx.strokeStyle = 'rgba(8,8,8,0.9)'; ctx.lineWidth = 6; ctx.strokeRect(0, 0, w, h); ctx.fillStyle = 'rgba(190,190,186,0.14)'; ctx.fillRect(6, 6, w - 12, 5); });
  at('grille', '#a8a397', (w, h) => { ctx.fillStyle = '#4e4b43'; ctx.fillRect(26, 26, w - 52, h - 52); ctx.fillStyle = '#8f8a7a'; for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) { ctx.beginPath(); ctx.arc(35 + x * 13.2 + (y % 2) * 4, 35 + y * 13.2, 4.4, 0, 7); ctx.fill(); } ctx.strokeStyle = 'rgba(30,28,22,0.7)'; ctx.lineWidth = 3; ctx.strokeRect(22, 22, w - 44, h - 44); });
  at('alarm', '#8e2420', (w, h) => { ctx.strokeStyle = 'rgba(30,6,4,0.8)'; ctx.lineWidth = 4; ctx.strokeRect(3, 3, w - 6, h - 6); text('화재', w / 2, 24, 22, '#d8cfb8'); ctx.fillStyle = '#4a1210'; ctx.fillRect(24, 42, 52, 46); ctx.fillStyle = '#b8a878'; ctx.beginPath(); ctx.arc(w / 2, 65, 14, 0, 7); ctx.fill(); });
  at('switch', '#b8b4a4', (w, h) => { ctx.strokeStyle = 'rgba(40,36,26,0.7)'; ctx.lineWidth = 3; ctx.strokeRect(2, 2, w - 4, h - 4); for (let i = 0; i < 3; i++) ctx.strokeRect(16, 14 + i * 15, 28, 13); });
  at('panel', '#aaa694', (w, h) => { ctx.strokeStyle = 'rgba(40,36,26,0.75)'; ctx.lineWidth = 3; ctx.strokeRect(9, 9, w - 18, h - 18); ctx.fillStyle = '#6f7a92'; ctx.fillRect(20, 20, w - 40, 26); ctx.fillStyle = '#1d1c1a'; ctx.beginPath(); ctx.arc(26, 92, 6, 0, 7); ctx.fill(); ctx.fillRect(50, 132, 30, 5); });
  at('dots', '#94752c', (w) => { const n = 6, s = w / n; for (let i = 0; i < n * n; i++) { const x = (i % n + 0.5) * s, y = (Math.floor(i / n) + 0.5) * s; ctx.fillStyle = 'rgba(44,30,4,0.7)'; ctx.beginPath(); ctx.arc(x + 1.5, y + 2, 8.6, 0, 7); ctx.fill(); ctx.fillStyle = '#ad8b3a'; ctx.beginPath(); ctx.arc(x, y, 7.6, 0, 7); ctx.fill(); } ctx.strokeStyle = 'rgba(40,28,8,0.8)'; ctx.lineWidth = 3; ctx.strokeRect(0, 0, w, w); });
  at('drain', '#7c7a74', (w) => { ctx.fillStyle = '#0d0d0c'; for (let i = 0; i < 25; i++) { ctx.beginPath(); ctx.arc(11 + (i % 5) * 12, 11 + Math.floor(i / 5) * 12, 3.6, 0, 7); ctx.fill(); } });
  for (const [k, col] of [['green', '#454f28'], ['lime', '#5f8030'], ['dark', '#1b1b1d']]) at(k, col, null, 0.7);
  at('wboard', '#a9aaa4', (w, h) => {                                                   // 지우다 만 화이트보드
    ctx.strokeStyle = 'rgba(40,46,70,0.42)'; ctx.lineWidth = 3; for (let i = 0; i < 6; i++) { let x = 60 + rand() * 120, y = 60 + i * 32; ctx.beginPath(); ctx.moveTo(x, y); for (let j = 0; j < 10 + rand() * 24; j++) ctx.lineTo(x += 8 + rand() * 8, y + (rand() - 0.5) * 18); ctx.stroke(); }
    ctx.fillStyle = 'rgba(176,177,170,0.75)'; for (let i = 0; i < 7; i++) { ctx.save(); ctx.translate(100 + rand() * 300, 60 + rand() * 170); ctx.rotate((rand() - 0.5) * 0.7); ctx.fillRect(-90, -14, 180, 28); ctx.restore(); }
    ctx.save(); ctx.translate(560, 140); ctx.rotate(-0.06); text('조용히', 0, 0, 58, 'rgba(110,26,22,0.72)'); ctx.restore();
    ctx.strokeStyle = '#5b5c5c'; ctx.lineWidth = 14; ctx.strokeRect(4, 4, w - 8, h - 8);
  });
  at('floorsign', '#a3a19a', (w, h) => { ctx.strokeStyle = 'rgba(38,46,92,0.5)'; ctx.lineWidth = 3; ctx.strokeRect(3, 3, w - 6, h - 6); text('문이 열리면 승강기 안의 바닥을 확인한 후 탑승하시기 바랍니다.', w / 2, h / 2 + 2, 25, '#262e5e', w - 30); }, 1.6);
  at('hazard', '#a8871c', (w, h) => { ctx.fillStyle = '#171614'; for (let x = -h; x < w; x += 62) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 30, 0); ctx.lineTo(x + 30 + h, h); ctx.lineTo(x + h, h); ctx.fill(); } }, 1.4);
  at('keypad', '#0b0c0d', (w, h) => {                                                 // 1학년부 도어락 숫자판
    const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgba(120,126,132,0.4)'); g.addColorStop(0.4, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    [...'123456789*0#'].forEach((s, i) => text(s, 22 + (i % 3) * 28, 72 + Math.floor(i / 3) * 32, 21, i === 4 || i === 8 ? '#5a7590' : '#9cc4ee')); ctx.fillStyle = '#26292c'; ctx.fillRect(14, 206, w - 28, 8); ctx.strokeStyle = '#4a4c4e'; ctx.lineWidth = 3; ctx.strokeRect(1, 1, w - 2, h - 2);
  }, 0.4);
  for (const k of ['stick0', 'stick1']) at(k, '#cbc8bd', (w, h) => {                     // 엘리베이터 문의 주의 스티커: 손대지 마세요 / 기대면 추락 위험
    const right = k === 'stick1', L = 15, R = w - 15, line = (pts, t, col = '#1d1a1c') => { ctx.strokeStyle = col; ctx.lineWidth = t; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
    const dot = (x, y, r, col = '#1d1a1c') => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
    ctx.save(); ctx.beginPath(); ctx.roundRect(L, 14, R - L, h - 28, 20); ctx.clip();
    ctx.fillStyle = '#c4c4b9'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = right ? '#b2543a' : '#a83e3a'; ctx.fillRect(0, 0, w, 60);
    text('주', w * 0.38, 38, 33, '#dcd6c8'); text('의', w * 0.63, 38, 33, '#dcd6c8');
    if (right) {
      ctx.fillStyle = '#c2a92c'; ctx.fillRect(w * 0.5, 60, w, 152); line([[w * 0.46, 64], [w * 0.46, 208]], 5, '#55585a');
      dot(84, 92, 12); line([[80, 116], [68, 152]], 23); line([[82, 114], [102, 122], [107, 98]], 8); line([[66, 156], [66, 182], [46, 204]], 11); line([[62, 156], [50, 180], [36, 200]], 11);      // 문에 기댄 사람
      line([[24, 70], [106, 206]], 5, 'rgba(178,52,46,0.85)');
      dot(166, 170, 11); line([[172, 152], [166, 128]], 20); line([[176, 154], [208, 150]], 8); line([[164, 152], [142, 168], [136, 158]], 8); line([[164, 126], [148, 108], [152, 88]], 9); line([[170, 126], [186, 108], [182, 84]], 9);      // 거꾸로 떨어지는 사람
      for (const [x, y, l] of [[136, 72, 22], [203, 74, 26], [214, 100, 20], [128, 118, 18]]) line([[x, y], [x, y + l]], 3, 'rgba(40,34,12,0.7)');
    } else {
      for (const [x0, y0, x1, y1] of [[98, 144, 94, 98], [116, 138, 113, 80], [134, 138, 136, 82], [150, 146, 160, 100]]) line([[x0, y0], [x1, y1]], 14);      // 손바닥
      line([[104, 184], [82, 164], [64, 140]], 15); ctx.fillStyle = '#1d1a1c'; ctx.beginPath(); ctx.moveTo(91, 134); ctx.lineTo(158, 134); ctx.quadraticCurveTo(162, 178, 146, 200); ctx.lineTo(106, 200); ctx.quadraticCurveTo(90, 182, 91, 134); ctx.fill();
      line([[L, 66], [R, 208]], 7, 'rgba(186,70,66,0.9)');
    }
    ctx.fillStyle = '#2f3568'; ctx.fillRect(0, 212, w, 40); text(right ? '기대면 추락 위험' : '손대지 마세요', w / 2, 233, 25, '#d6d3ca', R - L - 14);
    dot(L + 24, 274, 11, '#4a5488'); dot(L + 24, 274, 5, '#c4c4b9'); for (const [y, n] of [[269, 9], [282, 7]]) for (let i = 0; i < n; i++) { ctx.fillStyle = 'rgba(60,62,84,0.6)'; ctx.fillRect(L + 46 + i * 17, y, 11, 6); }
    ctx.restore(); ctx.strokeStyle = 'rgba(96,98,104,0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(L, 14, R - L, h - 28, 20); ctx.stroke();
    peelOff(ctx, w, h, k);
    ctx.strokeStyle = 'rgba(40,34,24,0.5)'; ctx.lineWidth = 3; ctx.strokeRect(0, 0, w, h);
  }, 0.7);
  return tex(c, { repeat: false });
}

// 종이의 테두리. corners: [x, y, 찢겼는지]를 시계 방향으로. 찢긴 변은 들쭉날쭉하고, 겉장(inner) 바깥으로 하얀 속(outer)이 조금 더 남는다
function ripped(corners, rand, step = 6, rough = 7, white = 6) {
  const inner = [], outer = [];
  corners.forEach(([x, y, torn], i) => {
    const [X, Y] = corners[(i + 1) % corners.length], l = Math.hypot(X - x, Y - y), nx = (Y - y) / l, ny = -(X - x) / l, n = torn ? Math.max(2, Math.round(l / step)) : 1, ph = rand() * 6;
    for (let k = 0; k < n; k++) {
      const t = k / n, off = torn && k ? Math.sin(k * 0.55 + ph) * rough * 0.7 + (rand() - 0.5) * rough : 0, px = x + (X - x) * t + nx * off, py = y + (Y - y) * t + ny * off, w = torn && k ? 1 + rand() * white : 0;
      inner.push([px, py]); outer.push([px + nx * w, py + ny * w]);
    }
  });
  return { inner, outer };
}
const pathOf = (ctx, pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
// 포스터의 모양 (640×900 그림 안): 오른쪽 위 귀퉁이와 왼쪽 아래가 뜯겨 나갔다. 면도 이 모양대로 자른다 (northhall.js)
export const POSTER = { w: 640, h: 900, ...ripped([[2, 2], [556, 2, 1], [586, 52, 1], [638, 78], [638, 898], [212, 898, 1], [150, 862, 1], [84, 852, 1], [2, 792]], rng(88), 9, 11, 9) };

// 게시판의 축제 포스터: 학생들이 물감과 색연필로 직접 그린 것. 날짜가 1학년부 비밀번호다 (festival.js)
export function festivalPosterTexture({ month, day }) {
  const W = 640, H = 900, [c, ctx] = canvas(W, H), rand = rng(1717), j = (n) => (rand() - 0.5) * n;
  ctx.fillStyle = '#c9bd9c'; ctx.fillRect(0, 0, W, H);
  const crayon = (pts, col, t = 7, passes = 3) => {                                   // 삐뚤빼뚤 겹쳐 그은 선
    ctx.strokeStyle = col; ctx.lineCap = ctx.lineJoin = 'round';
    for (let p = 0; p < passes; p++) { ctx.globalAlpha = 0.55; ctx.lineWidth = t * (0.6 + rand() * 0.5); ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + j(t * 0.6), y + j(t * 0.6)) : ctx.moveTo(x + j(3), y + j(3)))); ctx.stroke(); }
    ctx.globalAlpha = 1;
  };
  const scribble = (x, y, w, h, col, a = 0.4) => { ctx.strokeStyle = col; ctx.lineWidth = 9; ctx.globalAlpha = a; for (let i = 0; i < w + h; i += 9) { const p = Math.min(i, w), q = Math.max(0, i - w), r = Math.max(0, i - h), s = Math.min(i, h); ctx.beginPath(); ctx.moveTo(x + p + j(8), y + q + j(8)); ctx.lineTo(x + r + j(8), y + s + j(8)); ctx.stroke(); } ctx.globalAlpha = 1; };
  const brush = (s, x, y, size, col, turn = 0, edge = '#e2dac2') => { ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.font = `900 ${size}px ${KO_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = size * 0.16; ctx.strokeText(s, 0, 0); } ctx.fillStyle = col; for (let i = 0; i < 3; i++) { ctx.globalAlpha = 0.6; ctx.fillText(s, j(2.4), j(2.4)); } ctx.globalAlpha = 1; ctx.restore(); };
  scribble(20, 20, W - 40, 300, '#3f5f8a', 0.3); scribble(20, 560, W - 40, 180, '#8a5a34', 0.24);
  // 줄에 매단 깃발
  const wire = (x) => 58 + 40 * Math.sin((x / W) * Math.PI); crayon(Array.from({ length: 17 }, (_, i) => [i * 40, wire(i * 40)]), '#3a332a', 4);
  for (let i = 0; i < 9; i++) { const x = 40 + i * 70, y = wire(x), col = ['#a33b30', '#b58a26', '#3d6b46', '#38598a'][i % 4]; ctx.fillStyle = col; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.moveTo(x - 22, y + j(4)); ctx.lineTo(x + 22, y + j(4)); ctx.lineTo(x + j(8), y + 46 + j(6)); ctx.fill(); ctx.globalAlpha = 1; }
  [...'가을축제'].forEach((s, i) => brush(s, 118 + i * 135, 212 + [6, -12, 9, -5][i], 132, ['#a8372b', '#b7791f', '#3a6a44', '#33548c'][i], [-0.09, 0.05, -0.04, 0.08][i]));
  // 날짜: 큰 종이 띠
  ctx.save(); ctx.translate(W / 2, 372); ctx.rotate(-0.025); ctx.fillStyle = '#ddd3b8'; ctx.fillRect(-270, -62, 540, 124); ctx.restore();
  crayon([[52, 318], [586, 304], [590, 426], [56, 440], [52, 318]], '#7c2a22', 8);
  brush(`${month}월 ${day}일`, 268, 374, 92, '#7c2018', -0.025, null); brush('(금)', 512, 372, 52, '#3a332a', -0.02, null);
  brush('오후 1시부터!  강당에서', W / 2, 482, 36, '#33291c', 0.01, null);
  // 노래하고 춤추는 아이들
  const kid = (x, y, k, col, arms, legs) => {
    crayon([[x, y - 60 * k], [x + j(4), y]], col, 26 * k, 4); for (const s of [-1, 1]) { crayon([[x, y - 52 * k], [x + s * 26 * k, y - (40 + arms * 14 * s) * k], [x + s * 44 * k, y - (62 + arms * 26 * s) * k]], col, 9 * k); crayon([[x, y], [x + s * (14 + legs * 7) * k, y + 34 * k], [x + s * (12 + legs * 16) * k, y + 66 * k]], '#38332c', 9 * k); }
    ctx.fillStyle = '#c4a27c'; ctx.beginPath(); ctx.arc(x, y - 86 * k, 24 * k, 0, 7); ctx.fill(); crayon(Array.from({ length: 13 }, (_, i) => [x + Math.cos(i / 6 * 3.14) * 24 * k, y - 86 * k + Math.sin(i / 6 * 3.14) * 24 * k]), '#38332c', 4, 2);
    crayon([[x - 22 * k, y - 94 * k], [x - 8 * k, y - 108 * k], [x + 10 * k, y - 108 * k], [x + 23 * k, y - 92 * k]], '#2a221a', 12 * k); ctx.fillStyle = '#2a221a'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(x + s * 8 * k, y - 86 * k, 2.8 * k, 0, 7); ctx.fill(); } crayon([[x - 8 * k, y - 76 * k], [x, y - 71 * k], [x + 8 * k, y - 76 * k]], '#7c2018', 3.4 * k, 2);
  };
  kid(140, 668, 1, '#a8372b', 1.1, 0.6); kid(268, 676, 1.08, '#33548c', -1, 1); kid(398, 668, 1, '#b7791f', 0.6, 0.4); kid(518, 674, 1.05, '#3a6a44', -0.8, 0.9);
  for (const [x, y] of [[70, 566], [204, 556], [334, 552], [460, 558], [588, 570]]) { crayon([[x, y], [x, y - 36], [x + 18, y - 28]], '#3a332a', 5, 2); ctx.fillStyle = '#3a332a'; ctx.beginPath(); ctx.ellipse(x - 7, y + 2, 9, 6, -0.4, 0, 7); ctx.fill(); }
  brush('공연 · 전시 · 먹거리', W / 2, 792, 44, '#7a4a18', -0.012, null); brush('학생회', 540, 850, 34, '#33291c', 0.03, null);
  // 오래된 티
  ctx.fillStyle = 'rgba(70,56,30,0.16)'; ctx.fillRect(0, 0, W, H); stains(ctx, W, H, rand, 14, '74,56,28', 190, 0.24); speckle(ctx, W, H, rand, 3600, '40,30,16', 0.16, 2);
  for (const y of [300, 601]) { ctx.fillStyle = 'rgba(40,30,16,0.2)'; ctx.fillRect(0, y, W, 2.5); ctx.fillStyle = 'rgba(235,226,200,0.3)'; ctx.fillRect(0, y + 2.5, W, 2); }      // 접었던 자국
  peelOff(ctx, W, H, 'festival');
  {                                                                                   // 뜯겨 나간 귀퉁이: 바깥은 비우고, 찢긴 가장자리에 하얀 속
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); for (const [k, p] of [...POSTER.inner].reverse().entries()) k ? ctx.lineTo(...p) : ctx.moveTo(...p); ctx.closePath(); ctx.fillStyle = '#dcd6c6'; ctx.fill('evenodd');
    ctx.globalCompositeOperation = 'destination-in'; pathOf(ctx, POSTER.outer); ctx.fill(); ctx.restore();
  }
  for (const [x, y, r] of [[60, 16, -0.5]]) { ctx.save(); ctx.translate(x, y); ctx.rotate(r); ctx.fillStyle = 'rgba(196,184,136,0.72)'; ctx.fillRect(-46, -15, 92, 30); ctx.restore(); }      // 테이프
  return tex(c, { repeat: false });
}

// 벽에서 튀어나온 방 이름표들 (한 줄에 하나)
export function signTexture(names) {
  const w = 512, h = 160, [c, ctx] = canvas(w, h * names.length), rand = rng(5400);
  names.forEach((name, i) => {
    ctx.save(); ctx.beginPath(); ctx.rect(0, i * h, w, h); ctx.clip(); ctx.translate(0, i * h);
    ctx.fillStyle = '#b9b6a8'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#4c5f33'; ctx.fillRect(0, 0, w * 0.45, 26); ctx.fillStyle = '#8a5c33'; ctx.fillRect(w * 0.45, 0, w * 0.55, 26);
    ctx.fillStyle = '#1e1e20'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let size = 84; do ctx.font = `bold ${size--}px ${KO_FONT}`; while (ctx.measureText(name).width > w - 44);
    ctx.fillText(name, w / 2, 96);
    stains(ctx, w, h, rand, 8, '84,68,40', 150, 0.24); speckle(ctx, w, h, rand, 900, '0,0,0', 0.16, 1.4); ctx.restore();
  });
  return tex(c, { repeat: false });
}

// 복도 바닥. 질감 한 장 = 6 m, 1 m 타일 6×6장. 타일마다 색이 조금씩 다르고, 몇 장은 금이 가거나 모서리가 깨졌다.
export function corridorFloorTexture(seed = 929) {
  const n = 6, ts = 256, s = n * ts, [c, ctx] = canvas(s), rand = rng(seed);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = 148 + (rand() - 0.5) * 13 - (rand() < 0.08 ? 13 : 0), t = rand() * 2.5;
    ctx.fillStyle = `rgb(${v + t},${v},${v - t - 2})`; ctx.fillRect(x * ts, y * ts, ts, ts);
  }
  speckle(ctx, s, s, rand, 30000, '50,50,48', 0.3, 2);
  speckle(ctx, s, s, rand, 15000, '225,222,212', 0.3, 2);
  stains(ctx, s, s, rand, 40, '84,74,54', 200, 0.16);
  stains(ctx, s, s, rand, 12, '40,36,30', 90, 0.22);
  stains(ctx, s, s, rand, 16, '205,200,186', 150, 0.12);
  for (let i = 0; i < 130; i++) {                                          // 끌리고 긁힌 자국
    ctx.strokeStyle = rand() < 0.65 ? `rgba(52,48,42,${0.08 + rand() * 0.2})` : `rgba(214,210,200,${0.08 + rand() * 0.18})`;
    ctx.lineWidth = 0.7 + rand() * 1.8;
    const x = rand() * s, y = rand() * s, a = rand() * 6.3, l = 15 + rand() * rand() * 240;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 6, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  for (let i = 0; i <= n; i++) for (const v of [0, 1]) {                    // 줄눈: 때가 끼고 굵기가 고르지 않다
    const line = (o, w, col) => { ctx.fillStyle = col; v ? ctx.fillRect(i * ts - w / 2 + o, 0, w, s) : ctx.fillRect(0, i * ts - w / 2 + o, s, w); };
    line(0, 12, 'rgba(58,52,42,0.12)'); line(0, 4, '#66635c');
    for (let k = 0; k < 44; k++) { const p = rand() * s, l = 6 + rand() * 34, w = 3.5 + rand() * 3; ctx.fillStyle = `rgba(${rand() < 0.6 ? '44,40,34' : '122,117,106'},${0.25 + rand() * 0.4})`; v ? ctx.fillRect(i * ts - w / 2, p, w, l) : ctx.fillRect(p, i * ts - w / 2, l, w); }
  }
  const crackLine = (x, y, x1, y1, w, r) => {                               // 타일 안에서만 갈라진다
    const pts = [[x, y]], k = 14;
    let ox = 0, oy = 0;
    for (let i = 1; i <= k; i++) { ox += (r() - 0.5) * 13; oy += (r() - 0.5) * 13; const e = i === k ? 0 : 1; pts.push([x + (x1 - x) * i / k + ox * e, y + (y1 - y) * i / k + oy * e]); }
    for (const [d, col, lw] of [[1.2, 'rgba(210,206,194,0.16)', w + 0.8], [0, 'rgba(30,27,23,0.95)', w + 0.7]]) { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach(([a, b], i) => (i ? ctx.lineTo(a + d, b + d) : ctx.moveTo(a + d, b + d))); ctx.stroke(); }
    return pts;
  };
  for (const [tx, ty, kind] of [[0, 1, 0], [1, 4, 1], [2, 2, 0], [2, 5, 2], [3, 0, 2], [3, 3, 1], [4, 1, 2], [4, 4, 0], [5, 2, 1], [5, 5, 0], [0, 3, 2], [1, 0, 2]]) {
    const x = tx * ts, y = ty * ts, e = () => { const p = 20 + rand() * (ts - 40); return [[p, 3], [ts - 3, p], [p, ts - 3], [3, p]][Math.floor(rand() * 4)]; };
    ctx.save(); ctx.beginPath(); ctx.rect(x + 2, y + 2, ts - 4, ts - 4); ctx.clip();
    if (kind < 2) {
      let a = e(), b = e(); while (Math.hypot(a[0] - b[0], a[1] - b[1]) < ts * 0.6) b = e();
      const p = crackLine(x + a[0], y + a[1], x + b[0], y + b[1], 1.8, rand);
      if (kind) for (let i = 0; i < 2; i++) { const q = p[4 + Math.floor(rand() * 7)], f = e(); crackLine(q[0], q[1], x + f[0], y + f[1], 1.2, rand); }
    } else {                                                                  // 깨져 나간 모서리: 속의 시멘트가 보인다
      const cx = x + (rand() < 0.5 ? 0 : ts), cy = y + (rand() < 0.5 ? 0 : ts), r = 28 + rand() * 38;
      raggedPath(ctx, cx + 1.5, cy + 2, r, r, rand, 0.2); ctx.fillStyle = 'rgba(30,27,23,0.75)'; ctx.fill();
      raggedPath(ctx, cx, cy, r * 0.92, r * 0.92, rand, 0.2); ctx.fillStyle = '#77716485'; ctx.fill();
      crackLine(cx, cy, x + ts * (0.3 + rand() * 0.4), y + ts * (0.3 + rand() * 0.4), 1.4, rand);
    }
    ctx.restore();
  }
  return tex(c);
}

// 복도 천장 텍스. 질감 한 장 = 2.4 m, 0.6 m 타일 4×4장. 타일마다 바랜 정도가 다르고 몇 장은 물이 샜다.
export function corridorCeilingTexture(seed = 505) {
  const n = 4, ts = 256, s = n * ts, [c, ctx] = canvas(s), rand = rng(seed);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = 176 + (rand() - 0.5) * 24;
    ctx.save(); ctx.beginPath(); ctx.rect(x * ts, y * ts, ts, ts); ctx.clip();
    ctx.fillStyle = `rgb(${v},${v - 3},${v - 12})`; ctx.fillRect(x * ts, y * ts, ts, ts);
    if (rand() < 0.3) for (let k = 0; k < 3; k++) { raggedPath(ctx, x * ts + ts * 0.5, y * ts + ts * 0.5, ts * (0.5 - k * 0.1), ts * (0.45 - k * 0.1), rand, 0.2); ctx.fillStyle = 'rgba(120,86,36,0.09)'; ctx.fill(); ctx.strokeStyle = 'rgba(104,72,28,0.22)'; ctx.lineWidth = 3; ctx.stroke(); }
    ctx.restore();
  }
  stains(ctx, s, s, rand, 22, '92,80,56', 170, 0.16);
  for (let i = 0; i < 1900; i++) {                                         // 흡음 구멍과 물결무늬
    const x = rand() * s, y = rand() * s, a = rand() * 6.3;
    ctx.strokeStyle = 'rgba(92,90,82,0.6)'; ctx.fillStyle = 'rgba(66,64,58,0.65)'; ctx.lineWidth = 1.3; ctx.beginPath();
    if (i % 2) { ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * 4 + 2, y + Math.sin(a) * 4 - 2, x + Math.cos(a) * 8, y + Math.sin(a) * 8); ctx.stroke(); } else { ctx.arc(x, y, 1.4, 0, 6.3); ctx.fill(); }
  }
  for (let i = 0; i <= n; i++) for (const v of [0, 1]) for (const [w, col] of [[9, 'rgba(60,54,42,0.2)'], [4, 'rgba(84,80,70,0.95)']]) { ctx.fillStyle = col; v ? ctx.fillRect(i * ts - w / 2, 0, w, s) : ctx.fillRect(0, i * ts - w / 2, s, w); }
  return tex(c);
}

// 테라조(돌가루) 바닥 타일. 질감 한 장 = 2 m, 타일 4×4장.
export function terrazzoTexture() {
  const s = 1024, n = 4, ts = s / n;
  const [c, ctx] = canvas(s);
  const rand = rng(11);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = 196 + Math.floor(rand() * 12);
    ctx.fillStyle = `rgb(${v},${v},${v - 4})`;
    ctx.fillRect(x * ts, y * ts, ts, ts);
  }
  stains(ctx, s, s, rand, 30, '120,118,110', 140, 0.08);
  stains(ctx, s, s, rand, 24, '170,150,100', 160, 0.1);   // 오래되어 누렇게 뜬 얼룩
  for (let i = 0; i < 60; i++) {                          // 의자 끌린 자국
    ctx.strokeStyle = `rgba(80,75,65,${0.05 + rand() * 0.1})`;
    ctx.lineWidth = 1 + rand() * 2;
    const x = rand() * s, y = rand() * s, a = rand() * Math.PI, l = 20 + rand() * 90;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  speckle(ctx, s, s, rand, 26000, '40,40,40', 0.55, 2.2);
  speckle(ctx, s, s, rand, 9000, '110,105,95', 0.5, 2.6);
  speckle(ctx, s, s, rand, 9000, '255,255,255', 0.6, 2.2);
  ctx.strokeStyle = 'rgba(110,110,105,0.75)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= n; i++) {
    ctx.beginPath(); ctx.moveTo(i * ts, 0); ctx.lineTo(i * ts, s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * ts); ctx.lineTo(s, i * ts); ctx.stroke();
  }
  return tex(c);
}

// 흡음 천장 텍스: 흰 바탕에 작은 물결·Y자 무늬와 구멍. 질감 한 장 = 1.2 m, 2×2장.
export function ceilingTileTexture() {
  const s = 512, n = 2, ts = s / n;
  const [c, ctx] = canvas(s);
  const rand = rng(23);
  ctx.fillStyle = '#e4e4e0';
  ctx.fillRect(0, 0, s, s);
  stains(ctx, s, s, rand, 10, '150,140,120', 90, 0.08);
  ctx.strokeStyle = 'rgba(120,120,115,0.75)';
  ctx.fillStyle = 'rgba(90,90,88,0.8)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 520; i++) {
    const x = rand() * s, y = rand() * s, k = rand();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rand() * Math.PI * 2);
    ctx.beginPath();
    if (k < 0.45) {        // 물결
      ctx.moveTo(-5, 0); ctx.quadraticCurveTo(-2.5, -3, 0, 0); ctx.quadraticCurveTo(2.5, 3, 5, 0);
      ctx.stroke();
    } else if (k < 0.7) {  // Y자
      ctx.moveTo(0, 0); ctx.lineTo(0, 4); ctx.moveTo(0, 0); ctx.lineTo(-3, -3); ctx.moveTo(0, 0); ctx.lineTo(3, -3);
      ctx.stroke();
    } else {               // 구멍
      ctx.arc(0, 0, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(150,150,145,0.9)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= n; i++) {
    ctx.beginPath(); ctx.moveTo(i * ts, 0); ctx.lineTo(i * ts, s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * ts); ctx.lineTo(s, i * ts); ctx.stroke();
  }
  return tex(c);
}

// 밝은 참나무색 나뭇결 (문, 칸막이, 창틀, 교탁)
export function woodTexture(seed = 31, base = [158, 120, 84]) {
  const s = 512;
  const [c, ctx] = canvas(s);
  const rand = rng(seed);
  const [r, g, b] = base;
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, s, s);
  for (let k = 0; k < 220; k++) {
    const x = rand() * s;
    const d = rand() < 0.5 ? -1 : 1;
    ctx.strokeStyle = d < 0 ? `rgba(110,65,25,${rand() * 0.22})` : `rgba(230,190,140,${rand() * 0.15})`;
    ctx.lineWidth = 0.6 + rand() * 2.2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + rand() * 10 - 5, s * 0.33, x + rand() * 10 - 5, s * 0.66, x, s);
    ctx.stroke();
  }
  speckle(ctx, s, s, rand, 2500, '60,35,10', 0.12);
  stains(ctx, s, s, rand, 12, '200,190,170', 100, 0.12);  // 햇빛에 바랜 자국
  for (let i = 0; i < 40; i++) {                          // 긁힌 자국
    ctx.strokeStyle = `rgba(225,200,165,${0.1 + rand() * 0.2})`;
    ctx.lineWidth = 0.6 + rand();
    const x = rand() * s, y = rand() * s, a = rand() * Math.PI * 2, l = 8 + rand() * 50;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  return tex(c);
}

// 세월에 누렇게 바랜 효과 (종이, 깃발 등)
function yellow(ctx, w, h, amount, rand) {
  ctx.fillStyle = `rgba(190,160,90,${amount})`;
  ctx.fillRect(0, 0, w, h);
  stains(ctx, w, h, rand, 8, '160,120,60', Math.max(w, h) * 0.2, amount * 0.8);
}

// 미닫이문: 위쪽 가운데에 세로로 긴 작은 창, 아래에 가로 몰딩.
export function doorTexture() {
  const w = 256, h = 576;
  const [c, ctx] = canvas(w, h);
  ctx.drawImage(woodTexture(41).image, 0, 0, w, h);
  const line = (x0, y0, x1, y1, a) => {
    ctx.strokeStyle = `rgba(70,40,15,${a})`;
    ctx.lineWidth = 3;
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeStyle = 'rgba(240,200,150,0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x0 + 2, y0 + 2, x1 - x0 - 4, y1 - y0 - 4);
  };
  line(14, 14, w - 14, h * 0.6, 0.7);
  line(14, h * 0.6 + 10, w - 14, h - 14, 0.7);
  // 세로 창 (어두운 유리)
  const wx = w / 2 - 16, wy = 70, ww = 32, wh = 150;
  ctx.fillStyle = '#4a3420';
  ctx.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
  const g = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
  g.addColorStop(0, '#1a2026');
  g.addColorStop(0.5, '#2a3440');
  g.addColorStop(1, '#141a20');
  ctx.fillStyle = g;
  ctx.fillRect(wx, wy, ww, wh);
  return tex(c, { repeat: false });
}

// 미술 교과실의 나무 여닫이문 (실제 문의 사진에서 잰 치수, m). 가로는 손잡이 쪽 모서리에서, 세로는 바닥에서 잰다
//   stile 양옆 세로틀의 폭, rails 가로틀(아래, 가운데, 위), win 유리 [x0, x1, y0, y1], bead 유리를 두른 테, knob 손잡이
export const LEAF = { w: 0.948, h: 2.085, stile: 0.118, rails: [[0, 0.14], [0.995, 1.115], [1.94, 2.085]], win: [0.231, 0.349, 1.29, 1.76], bead: 0.014, knob: [0.056, 1.05] };
export function knobDoorTexture() {
  const { w, h, stile, rails, win: [x0, x1, y0, y1], bead } = LEAF, K = 512 / w, W = 512, H = Math.round(h * K), [c, ctx] = canvas(W, H), rand = rng(272), grain = woodTexture(41).image;
  // 나뭇결: 세로틀과 널은 세로로, 가로틀은 가로로
  const wood = (a, b, lo, hi, across) => {
    const [x, y, dx, dy] = [a * K, H - hi * K, (b - a) * K, (hi - lo) * K], [long, wide] = across ? [dx, dy] : [dy, dx];
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, dx, dy); ctx.clip(); ctx.translate(x, y); if (across) { ctx.rotate(-Math.PI / 2); ctx.translate(-dy, 0); }
    ctx.drawImage(grain, rand() * Math.max(0, 512 - wide), 0, Math.min(512, wide), 512, 0, 0, wide, Math.max(long, 1));
    ctx.fillStyle = `rgba(${rand() < 0.5 ? '60,34,12' : '214,170,116'},${rand() * 0.1})`; ctx.fillRect(0, 0, wide, long); ctx.restore();
  };
  wood(0, stile, 0, h); wood(w - stile, w, 0, h);
  for (const [lo, hi] of rails) wood(stile, w - stile, lo, hi, true);
  for (const [lo, hi] of [[rails[0][1], rails[1][0]], [rails[1][1], rails[2][0]]]) wood(stile, w - stile, lo, hi);
  const groove = (a, lo, b, hi) => {
    const vert = a === b;
    for (const [col, lw, o] of [['rgba(38,20,8,0.85)', 3, 0], ['rgba(236,196,146,0.28)', 1.5, 2.5]]) { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(a * K + (vert ? o : 0), H - lo * K + (vert ? 0 : o)); ctx.lineTo(b * K + (vert ? o : 0), H - hi * K + (vert ? 0 : o)); ctx.stroke(); }
  };
  for (const x of [stile, w - stile]) groove(x, 0, x, h);
  for (const y of [rails[0][1], ...rails[1], rails[2][0]]) groove(stile, y, w - stile, y);
  stains(ctx, W, H, rand, 7, '52,34,18', 120, 0.2); speckle(ctx, W, H, rand, 900, '40,24,10', 0.16, 1.8);
  const grub = ctx.createLinearGradient(0, H - 0.35 * K, 0, H); grub.addColorStop(0, 'rgba(34,24,14,0)'); grub.addColorStop(1, 'rgba(34,24,14,0.42)'); ctx.fillStyle = grub; ctx.fillRect(0, 0, W, H);      // 발에 차인 아래쪽
  const hand = ctx.createRadialGradient(LEAF.knob[0] * K, H - LEAF.knob[1] * K, 8, LEAF.knob[0] * K, H - LEAF.knob[1] * K, 0.17 * K); hand.addColorStop(0, 'rgba(30,20,12,0.45)'); hand.addColorStop(1, 'rgba(30,20,12,0)'); ctx.fillStyle = hand; ctx.fillRect(0, 0, W, H);      // 손때
  // 유리 자리는 뚫려 있어서 안 보인다. 왼쪽 반은 테의 색, 오른쪽 반은 열쇠구멍의 검정으로 쓴다
  const m = (x0 + x1) / 2 * K;
  ctx.fillStyle = '#b08a58'; ctx.fillRect((x0 - bead) * K, H - (y1 + bead) * K, (x1 - x0 + bead * 2) * K, (y1 - y0 + bead * 2) * K);
  ctx.fillStyle = '#0c0a08'; ctx.fillRect(m, H - y1 * K, x1 * K - m, (y1 - y0) * K);
  return tex(c, { repeat: false });
}

// 회색 페인트를 칠한 철제 방화문 한 쌍 (문짝 둘, 약 2 m × 2.1 m). 왼쪽 절반만 쓰면 외짝 문
export function fireDoorTexture() {
  const w = 1024, h = 1024, rand = rng(151);
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = '#8d9294';
  ctx.fillRect(0, 0, w, h);
  stains(ctx, w, h, rand, 26, '70,74,76', 260, 0.16);
  stains(ctx, w, h, rand, 12, '176,180,178', 200, 0.12);
  speckle(ctx, w, h, rand, 5000, '40,42,44', 0.14, 1.6);
  for (const x of [0, w / 2]) {
    const W = w / 2;
    // 눌러 찍은 테두리 (한쪽은 그늘, 한쪽은 빛)
    for (const [y0, y1] of [[70, 600], [650, 890]]) {
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(45,48,50,0.55)';
      ctx.strokeRect(x + 60, y0, W - 120, y1 - y0);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(215,220,220,0.4)';
      ctx.strokeRect(x + 65, y0 + 5, W - 130, y1 - y0 - 10);
    }
    // 발에 차이는 아래쪽 보호판
    ctx.fillStyle = 'rgba(58,61,63,0.55)';
    ctx.fillRect(x + 26, h - 112, W - 52, 92);
    // 철망이 든 작은 유리창
    const gx = x + W / 2 - 62, gy = 150, gw = 124, gh = 210;
    ctx.fillStyle = '#5c6163';
    ctx.fillRect(gx - 14, gy - 14, gw + 28, gh + 28);
    ctx.fillStyle = '#11161b';
    ctx.fillRect(gx, gy, gw, gh);
    ctx.save();
    ctx.beginPath(); ctx.rect(gx, gy, gw, gh); ctx.clip();
    ctx.strokeStyle = 'rgba(120,128,130,0.6)';
    ctx.lineWidth = 1.5;
    for (let k = -gh; k < gw + gh; k += 20) {
      ctx.beginPath(); ctx.moveTo(gx + k, gy); ctx.lineTo(gx + k + gh, gy + gh); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(gx + k, gy); ctx.lineTo(gx + k - gh, gy + gh); ctx.stroke();
    }
    ctx.restore();
    // 표지: 방화문
    ctx.fillStyle = '#c9ccc6';
    ctx.fillRect(x + W / 2 - 96, 410, 192, 92);
    ctx.fillStyle = '#9c2a22';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 46px ${KO_FONT}`;
    ctx.fillText('방화문', x + W / 2, 442);
    ctx.fillStyle = '#34383a';
    ctx.font = `bold 21px ${KO_FONT}`;
    ctx.fillText('항상 닫아 두세요', x + W / 2, 482);
    // 가장자리와 아래쪽의 녹, 흘러내린 자국
    for (let i = 0; i < 70; i++) {
      const low = rand() < 0.65, side = rand() < 0.5 ? 6 + rand() * 16 : W - 6 - rand() * 16;
      const rx = x + (low ? rand() * W : side), ry = low ? h - rand() ** 2 * 120 : rand() * h, r = 3 + rand() * 15;
      const g = ctx.createRadialGradient(rx, ry, 0, rx, ry, r);
      g.addColorStop(0, `rgba(96,50,24,${0.3 + rand() * 0.45})`);
      g.addColorStop(1, 'rgba(96,50,24,0)');
      ctx.fillStyle = g;
      ctx.fillRect(rx - r, ry - r, r * 2, r * 2);
      if (rand() < 0.3) { ctx.fillStyle = 'rgba(92,52,28,0.16)'; ctx.fillRect(rx - 1.5, ry, 3, 30 + rand() * 90); }
    }
    // 긁힌 자국
    for (let i = 0; i < 26; i++) {
      const sx = x + 40 + rand() * (W - 80), sy = 480 + rand() * 480;
      ctx.strokeStyle = rand() < 0.5 ? `rgba(205,210,210,${0.2 + rand() * 0.35})` : `rgba(40,42,44,${0.2 + rand() * 0.35})`;
      ctx.lineWidth = 0.8 + rand() * 1.4;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (rand() - 0.5) * 130, sy + (rand() - 0.3) * 40); ctx.stroke();
    }
    // 문짝 사이 틈
    ctx.fillStyle = '#17191a';
    ctx.fillRect(x - 3, 0, 6, h);
    ctx.fillRect(x + W - 3, 0, 6, h);
  }
  ctx.fillStyle = '#17191a';
  ctx.fillRect(0, h - 7, w, 7);
  return tex(c, { repeat: false });
}

// 내려와 닫힌 방화셔터 한 면 (약 4.2 m × 2.35 m). 살의 굴곡은 도형으로 만들고(school.js), 여기서는 틈의 때와 녹만 그린다
export const SHUTTER_SLATS = 27;
export function shutterTexture() {
  const w = 1536, h = 860, rand = rng(207), step = h / SHUTTER_SLATS;
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = '#8b8f8e';
  ctx.fillRect(0, 0, w, h);
  stains(ctx, w, h, rand, 30, '66,70,70', 300, 0.16);
  stains(ctx, w, h, rand, 12, '178,180,174', 220, 0.12);
  // 살마다 조금씩 다른 색
  for (let i = 0; i < SHUTTER_SLATS; i++) {
    ctx.fillStyle = rand() < 0.5 ? `rgba(40,44,46,${rand() * 0.13})` : `rgba(210,212,205,${rand() * 0.08})`;
    ctx.fillRect(0, i * step, w, step);
  }
  speckle(ctx, w, h, rand, 5000, '40,42,44', 0.14, 1.6);
  // 살 사이 틈: 까만 때와, 거기서 흘러내린 녹물
  for (let i = 1; i < SHUTTER_SLATS; i++) {
    const y = i * step;
    ctx.fillStyle = 'rgba(20,21,22,0.8)';
    ctx.fillRect(0, y - 2, w, 4);
    ctx.fillStyle = 'rgba(30,30,30,0.22)';
    ctx.fillRect(0, y - 7, w, 7);
    for (let k = 0; k < 5; k++) {
      if (rand() > 0.25 + 0.5 * (i / SHUTTER_SLATS)) continue;           // 아래로 갈수록 많다
      const x = rand() * w, len = 20 + rand() * 110, g = ctx.createLinearGradient(0, y, 0, y + len);
      g.addColorStop(0, `rgba(98,54,28,${0.2 + rand() * 0.35})`);
      g.addColorStop(1, 'rgba(98,54,28,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, 3 + rand() * 9, len);
    }
  }
  // 레일에 쓸리는 양 끝과 바닥 쪽의 녹
  for (let i = 0; i < 170; i++) {
    const low = rand() < 0.6, x = low ? rand() * w : rand() < 0.5 ? rand() ** 2 * 70 : w - rand() ** 2 * 70, y = low ? h - 30 - rand() ** 2 * 150 : rand() * h, r = 4 + rand() * 20;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(94,48,24,${0.25 + rand() * 0.4})`);
    g.addColorStop(1, 'rgba(94,48,24,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // 긁힌 자국
  for (let i = 0; i < 46; i++) {
    const x = rand() * w, y = h * (0.35 + rand() * 0.6);
    ctx.strokeStyle = rand() < 0.5 ? `rgba(208,212,210,${0.2 + rand() * 0.35})` : `rgba(38,40,42,${0.2 + rand() * 0.35})`;
    ctx.lineWidth = 0.8 + rand() * 1.4;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - 0.5) * 170, y + (rand() - 0.3) * 50); ctx.stroke();
  }
  return tex(c, { repeat: false });
}

// ── 교무실 ──
// 사무용 책상 상판: 연회색 무늬목에 손때와 컵 자국 (한 장 = 1.4 m)
export function officeTopTexture() {
  const s = 1024, rand = rng(311), [c, ctx] = canvas(s);
  ctx.fillStyle = '#b9b2a4';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 420; i++) {                // 가로결
    ctx.strokeStyle = rand() < 0.5 ? `rgba(98,86,70,${rand() * 0.11})` : `rgba(226,220,206,${rand() * 0.13})`;
    ctx.lineWidth = 0.6 + rand() * 2;
    const y = rand() * s;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(s * 0.3, y + (rand() - 0.5) * 14, s * 0.7, y + (rand() - 0.5) * 14, s, y); ctx.stroke();
  }
  stains(ctx, s, s, rand, 16, '70,60,46', 170, 0.16);
  for (let i = 0; i < 6; i++) {                  // 컵 자국
    ctx.strokeStyle = `rgba(74,50,30,${0.18 + rand() * 0.2})`;
    ctx.lineWidth = 2 + rand() * 2;
    const a = rand() * 6.28;
    ctx.beginPath(); ctx.arc(rand() * s, rand() * s, 27 + rand() * 4, a, a + 3.6 + rand() * 2.4); ctx.stroke();
  }
  for (let i = 0; i < 60; i++) {
    const x = rand() * s, y = rand() * s;
    ctx.strokeStyle = `rgba(${rand() < 0.6 ? '236,232,222' : '60,52,42'},${0.1 + rand() * 0.25})`;
    ctx.lineWidth = 0.7 + rand();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - 0.5) * 120, y + (rand() - 0.5) * 60); ctx.stroke();
  }
  speckle(ctx, s, s, rand, 5000, '60,52,42', 0.13, 1.6);
  return tex(c);
}
// 칸막이 천: 바랜 연두색 직물 (한 장 = 0.5 m)
export function officeFabricTexture() {
  const s = 512, rand = rng(317), [c, ctx] = canvas(s);
  ctx.fillStyle = '#b4cb68';
  ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 4) for (let x = 0; x < s; x += 4) {
    const v = rand();
    ctx.fillStyle = (x / 4 + y / 4) % 2 ? `rgba(44,58,16,${0.08 + v * 0.18})` : `rgba(206,222,150,${0.04 + v * 0.14})`;
    ctx.fillRect(x, y, 4, 4);
  }
  stains(ctx, s, s, rand, 9, '44,40,32', 120, 0.14);
  return tex(c);
}
// 종이, 자판, 달력, 쪽지, 책등을 한 장에 모은 것. cells: 이름 → [x, y, 폭, 높이] (픽셀)
const PAGE = [256, 362], BOOKS = [
  ['국어', '#7d2f2a'], ['수학 I', '#2d4a6b'], ['영어', '#3f6a4a'], ['한국사', '#8a6a34'], ['교무수첩', '#23262b'], ['생활기록부', '#d5cfbd'], ['통합과학', '#46517c'],
  ['출석부', '#2c3a2f'], ['학급경영', '#a8a292'], ['공문철', '#c9c3b2'], ['상담일지', '#5b4a63'], ['시험문제', '#ddd8c8'], ['수업지도안', '#6b7276'],
];
export const OFFICE_SHEET = {
  size: 1024, books: BOOKS.length,
  cells: {
    exam: [0, 0, ...PAGE], letter: [256, 0, ...PAGE], table: [512, 0, ...PAGE],
    keys: [0, 370, 480, 152], calendar: [490, 370, 270, 190], pad: [770, 370, 110, 156],
    ...Object.fromEntries([0, 1, 2, 3].map((i) => [`memo${i}`, [780 + (i % 2) * 118, (i >> 1) * 118, 110, 110]])),
    ...Object.fromEntries(BOOKS.map((_, i) => [`book${i}`, [i * 78, 570, 72, 450]])),
  },
};
export function officeSheetTexture() {
  const { size, cells } = OFFICE_SHEET, rand = rng(331), [c, ctx] = canvas(size);
  const at = (name, bg, draw) => {
    const [x, y, w, h] = cells[name];
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.translate(x, y);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = '#23211e';
    draw(w, h);
    ctx.restore();
  };
  const font = (px, bold) => { ctx.font = `${bold ? 'bold ' : ''}${px}px ${KO_FONT}`; };
  const lines = (x, y, w, n, gap, last = 0.6) => {        // 작은 글씨는 줄로만 (낱말마다 끊어서)
    for (let i = 0; i < n; i++) {
      const end = x + w * (i === n - 1 ? last : 0.94 + rand() * 0.06);
      for (let px = x; px < end;) { const l = 6 + rand() * 20; ctx.fillStyle = 'rgba(40,38,34,0.62)'; ctx.fillRect(px, y + i * gap - 1.6, Math.min(l, end - px), 3.2); px += l + 4; }
    }
    ctx.fillStyle = '#23211e';
  };
  const age = (w, h) => { stains(ctx, w, h, rand, 5, '150,126,80', 110, 0.16); speckle(ctx, w, h, rand, 160, '90,76,52', 0.2, 1.4); };
  at('exam', '#e6e2d6', (w, h) => {
    font(17, true); ctx.textAlign = 'center'; ctx.fillText('2학기 기말고사', w / 2, 20); ctx.textAlign = 'left';
    ctx.lineWidth = 1; ctx.strokeStyle = '#444'; ctx.strokeRect(12, 34, w - 24, 20);
    font(10); ctx.fillText('1학년    반    번   이름', 18, 45);
    ctx.beginPath(); ctx.moveTo(w / 2, 62); ctx.lineTo(w / 2, h - 12); ctx.stroke();
    for (const x of [12, w / 2 + 8]) for (let q = 0; q < 4; q++) {
      const y = 72 + q * 72;
      font(11, true); ctx.fillText(`${(x > 20 ? 5 : 1) + q}.`, x, y);
      lines(x + 14, y, w / 2 - 34, 2, 9); lines(x + 14, y + 24, w / 2 - 54, 4, 9, 0.9);
    }
    ctx.strokeStyle = 'rgba(190,30,24,0.8)'; ctx.lineWidth = 3;               // 빨간 채점
    for (const [x, y, ok] of [[18, 72, 1], [18, 144, 0], [18, 216, 1], [18, 288, 0], [w / 2 + 14, 72, 0], [w / 2 + 14, 144, 1]]) {
      ctx.beginPath(); if (ok) ctx.arc(x, y, 14, 0.3, 6.1); else { ctx.moveTo(x + 13, y - 15); ctx.lineTo(x - 11, y + 15); } ctx.stroke();
    }
    age(w, h);
  });
  at('letter', '#e4dfd0', (w, h) => {
    font(19, true); ctx.textAlign = 'center'; ctx.fillText('가 정 통 신 문', w / 2, 30); ctx.textAlign = 'left';
    ctx.fillRect(16, 46, w - 32, 2);
    font(12, true); ctx.fillText('학부모님 안녕하십니까?', 20, 66);
    lines(20, 86, w - 40, 7, 13); lines(20, 192, w - 40, 5, 13);
    ctx.strokeStyle = '#555'; ctx.strokeRect(20, 264, w - 40, 44); lines(28, 276, w - 60, 3, 11);
    font(13, true); ctx.textAlign = 'center'; ctx.fillText('학 교 장', w / 2, h - 28);
    ctx.strokeStyle = 'rgba(176,34,26,0.75)'; ctx.lineWidth = 2; ctx.strokeRect(w / 2 + 36, h - 42, 26, 26);
    age(w, h);
  });
  at('table', '#e3e0d4', (w, h) => {
    font(16, true); ctx.textAlign = 'center'; ctx.fillText('1학년 시간표', w / 2, 24);
    const x0 = 14, y0 = 44, cw = (w - 28) / 6, ch = 38, S = ['국', '수', '영', '사', '과', '체', '음', '미', '정'];
    ctx.strokeStyle = '#4a4844'; ctx.lineWidth = 1;
    for (let r = 0; r < 8; r++) for (let q = 0; q < 6; q++) {
      if (!r || !q) { ctx.fillStyle = 'rgba(120,130,140,0.3)'; ctx.fillRect(x0 + q * cw, y0 + r * ch, cw, ch); ctx.fillStyle = '#23211e'; }
      ctx.strokeRect(x0 + q * cw, y0 + r * ch, cw, ch);
      font(14, !r || !q);
      ctx.fillText(!r ? ['', '월', '화', '수', '목', '금'][q] : !q ? String(r) : S[Math.floor(rand() * S.length)], x0 + (q + 0.5) * cw, y0 + (r + 0.5) * ch);
    }
    age(w, h);
  });
  at('keys', '#1b1b1c', (w, h) => {
    const rows = [16, 15, 14, 13, 12], kh = h / 5;
    rows.forEach((n, r) => {
      const wide = r === 4 ? [1, 1, 1, 5, 1, 1, 1, 1, 1, 1, 1, 1] : Array(n).fill(1), sum = wide.reduce((a, b) => a + b);
      let x = 3;
      for (const k of wide) {
        const kw = (w - 6) * k / sum;
        ctx.fillStyle = '#343536'; ctx.fillRect(x + 1.5, r * kh + 2, kw - 3, kh - 4);
        ctx.fillStyle = '#404244'; ctx.fillRect(x + 3.5, r * kh + 3, kw - 7, kh - 9);
        ctx.fillStyle = 'rgba(196,198,196,0.7)'; ctx.fillRect(x + 6, r * kh + 7, 4 + rand() * 3, 6);
        x += kw;
      }
    });
    speckle(ctx, w, h, rand, 700, '170,160,140', 0.18, 1.5);
  });
  at('pad', '#26272a', (w, h) => {
    ctx.fillStyle = '#5d6b5e'; ctx.fillRect(10, 8, w - 20, 26);
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].forEach((t, i) => {
      const x = 10 + (i % 3) * 31, y = 44 + Math.floor(i / 3) * 27;
      ctx.fillStyle = '#b9b7ae'; ctx.fillRect(x, y, 27, 21);
      ctx.fillStyle = '#222'; font(14, true); ctx.textAlign = 'center'; ctx.fillText(t, x + 13.5, y + 11);
    });
  });
  at('calendar', '#e9e6dc', (w, h) => {
    font(24, true); ctx.fillStyle = '#a02a22'; ctx.fillText('12', 14, 22);
    font(13); ctx.fillStyle = '#444'; ctx.fillText('2026', 52, 24);
    ctx.textAlign = 'center';
    const cw = (w - 20) / 7;
    for (let i = 0; i < 7; i++) { font(11, true); ctx.fillStyle = i ? '#444' : '#a02a22'; ctx.fillText('일월화수목금토'[i], 10 + (i + 0.5) * cw, 48); }
    for (let d = 1; d <= 31; d++) {                                          // 1일 = 화요일
      const k = d + 1, x = 10 + (k % 7 + 0.5) * cw, y = 68 + Math.floor(k / 7) * 25;
      font(13); ctx.fillStyle = k % 7 && d !== 25 ? '#2a2926' : '#a02a22'; ctx.fillText(String(d), x, y);
      if (d < 21) { ctx.strokeStyle = 'rgba(40,50,90,0.55)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x - 8, y + 7); ctx.lineTo(x + 8, y - 7); ctx.stroke(); }
      if (d === 21) { ctx.strokeStyle = 'rgba(186,28,22,0.85)'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(x, y, 11, 0.2, 6.2); ctx.stroke(); }
    }
    age(w, h);
  });
  [['#d8c65e', ['시험지', '금고 확인']], ['#d99aa0', ['월 7교시', '회의']], ['#9cc4d8', ['1-11', '전등 고장']], ['#d8c65e', ['열쇠 반납', '꼭!']]].forEach(([bg, t], i) => at(`memo${i}`, bg, (w, h) => {
    ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.fillRect(0, 0, w, 16);
    ctx.fillStyle = '#2b2f4a'; font(20); ctx.textAlign = 'center';
    t.forEach((s, k) => { ctx.save(); ctx.translate(w / 2, 46 + k * 30); ctx.rotate((rand() - 0.5) * 0.1); ctx.fillText(s, 0, 0); ctx.restore(); });
  }));
  BOOKS.forEach(([t, bg], i) => at(`book${i}`, bg, (w, h) => {
    const light = parseInt(bg.slice(1, 3), 16) > 150;
    ctx.fillStyle = light ? '#2a2824' : '#ddd8c8';
    if (light) { ctx.fillStyle = '#ece8dc'; ctx.fillRect(9, 40, w - 18, 250); ctx.fillStyle = '#2a2824'; } else { ctx.fillRect(0, 26, w, 5); ctx.fillRect(0, h - 40, w, 5); }
    font(38, true); ctx.textAlign = 'center';
    [...t.replace(' ', '')].forEach((ch, k) => ctx.fillText(ch, w / 2, 76 + k * 46));
    speckle(ctx, w, h, rand, 260, '20,18,14', 0.2, 2);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 0, 4, h); ctx.fillRect(w - 4, 0, 4, h);
  }));
  return tex(c, { repeat: false });
}

// 교무실 앞: 출입문 안내문, 종이 상자 앞면, 수납장 번호표, 유리에 붙은 종이
export const FRONT_SHEET = { size: 512, cells: { sign: [0, 0, 300, 232], box: [0, 240, 330, 238], paper: [340, 0, 150, 262], no0: [340, 280, 72, 36], no1: [420, 280, 72, 36], sheet: [340, 324, 130, 184] } };
export function officeFrontTexture() {
  const { size, cells } = FRONT_SHEET, rand = rng(337), [c, ctx] = canvas(size);
  const at = (name, bg, draw) => {
    const [x, y, w, h] = cells[name];
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.translate(x, y);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    draw(w, h);
    stains(ctx, w, h, rand, 4, '110,92,50', 90, 0.14);
    speckle(ctx, w, h, rand, 200, '70,60,40', 0.16, 1.5);
    ctx.restore();
  };
  at('sign', '#b9c93a', (w, h) => {
    ctx.fillStyle = '#23260f'; ctx.font = `bold 47px ${KO_FONT}`;
    ['관계자외', '출입금지'].forEach((t, r) => [...t].forEach((ch, i) => ctx.fillText(ch, w / 2 + (i - 1.5) * 59, h * (0.34 + r * 0.34))));
    peelOff(ctx, w, h, 'office');
  });
  at('box', '#cfcbd4', (w, h) => {                      // 복사용지 상자
    ctx.strokeStyle = 'rgba(40,36,50,0.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 52); ctx.lineTo(w, 52); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, 52); ctx.stroke();
    ctx.fillStyle = '#34387e'; ctx.font = `bold 50px ${KO_FONT}`; ctx.fillText('복사용지', w * 0.42, 112);
    ctx.fillStyle = '#c98f2c'; ctx.fillRect(20, 150, w - 40, 8);
    ctx.fillStyle = '#34387e'; ctx.font = `bold 34px ${KO_FONT}`; ctx.fillText('80g  A4', w - 88, h - 36);
  });
  at('paper', '#7fa3ad', (w, h) => {
    ctx.fillStyle = 'rgba(230,240,240,0.75)'; ctx.fillRect(14, 18, w - 28, 30);
    for (let i = 0; i < 11; i++) { ctx.fillStyle = 'rgba(30,50,60,0.45)'; ctx.fillRect(16, 66 + i * 16, (w - 32) * (0.55 + rand() * 0.45), 5); }
    peelOff(ctx, w, h, 'notice');
  });
  at('sheet', '#d2cdbd', (w, h) => {                    // 바닥에 떨어진 복사용지: 밟힌 자국
    for (let i = 0; i < 13; i++) { ctx.fillStyle = 'rgba(60,58,54,0.3)'; ctx.fillRect(14, 20 + i * 9, (w - 28) * (0.4 + rand() * 0.6), 2.5); }
    ctx.save(); ctx.translate(w * 0.55, h * 0.6); ctx.rotate(0.35);
    for (let i = 0; i < 11; i++) { ctx.fillStyle = `rgba(62,54,42,${0.2 + rand() * 0.25})`; ctx.fillRect(-19 + Math.abs(i - 4), -58 + i * 11, 38 - Math.abs(i - 4) * 2, 6); }
    ctx.restore();
  });
  ['9', '10'].forEach((t, i) => at(`no${i}`, '#dcdad2', (w, h) => { ctx.fillStyle = '#333'; ctx.font = `bold 28px ${KO_FONT}`; ctx.fillText(t, w / 2, h / 2 + 2); }));
  return tex(c, { repeat: false });
}

// 복도 수납장: 문짝 넷, 옆면, 상판 둘. 모서리 코팅이 까져 속 합판이 드러나고, 아래는 물을 먹어 부풀고, 손때와 긁힌 자국이 있다
export const CABINET_SHEET = { w: 1024, h: 640, cells: { d0: [2, 2, 200, 408], d1: [206, 2, 200, 408], d2: [410, 2, 200, 408], d3: [614, 2, 200, 408], side: [820, 2, 180, 408], top0: [2, 416, 480, 206], top1: [490, 416, 480, 206] } };
export function cabinetTexture() {
  const { w: W, h: H, cells } = CABINET_SHEET, rand = rng(611), [c, ctx] = canvas(W, H);
  const blob = (x, y, r, sq = 1) => {
    ctx.beginPath();
    for (let k = 0; k < 11; k++) { const a = k / 11 * Math.PI * 2, q = r * (0.55 + rand() * 0.75); ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * sq); }
    ctx.closePath(); ctx.fill();
  };
  const chip = (x, y, r, sq) => { ctx.fillStyle = '#e2d8c0'; blob(x, y, r * 1.18, sq); ctx.fillStyle = ['#7d5f3f', '#8c6c49', '#6b5036'][Math.floor(rand() * 3)]; blob(x, y, r, sq); };
  for (const [name, [x, y, w, h]] of Object.entries(cells)) {
    const top = name.startsWith('top');
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.translate(x, y);
    ctx.fillStyle = '#bfb196'; ctx.fillRect(0, 0, w, h);
    stains(ctx, w, h, rand, 9, '112,88,48', 90, 0.24);
    stains(ctx, w, h, rand, 5, '60,52,38', 60, 0.2);
    if (!top) {
      const g = ctx.createLinearGradient(0, h * 0.66, 0, h);                 // 아래쪽 물때
      g.addColorStop(0, 'rgba(70,52,28,0)'); g.addColorStop(1, 'rgba(62,45,24,0.62)');
      ctx.fillStyle = g; ctx.fillRect(0, h * 0.66, w, h * 0.34);
      for (let i = 0; i < 9; i++) {                                          // 흘러내린 자국
        const dx = rand() * w, l = h * (0.15 + rand() * 0.5), dy = rand() < 0.6 ? 0 : h * 0.3, d = ctx.createLinearGradient(0, dy, 0, dy + l);
        d.addColorStop(0, `rgba(84,58,28,${0.2 + rand() * 0.25})`); d.addColorStop(1, 'rgba(84,58,28,0)');
        ctx.fillStyle = d; ctx.fillRect(dx, dy, 2 + rand() * 6, l);
      }
      for (let i = 0; i < 9; i++) chip(rand() * w, h - rand() * 7, 6 + rand() * 13, 0.7);
      for (let i = 0; i < 6; i++) chip(rand() < 0.5 ? 0 : w, h * (0.1 + rand() * 0.85), 3 + rand() * 8, 1.7);
      if (name !== 'side') { const hx = name === 'd0' || name === 'd2' ? w - 21 : 21; ctx.fillStyle = 'rgba(58,44,28,0.09)'; for (let i = 0; i < 12; i++) blob(hx + (rand() - 0.5) * 26, h * 0.17 + (rand() - 0.5) * 80, 14 + rand() * 26, 1.3); }   // 손잡이 둘레 손때
    } else {
      for (let i = 0; i < 4; i++) { ctx.strokeStyle = `rgba(86,62,34,${0.2 + rand() * 0.25})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(rand() * w, rand() * h, 13 + rand() * 7, 0, 6.3); ctx.stroke(); }
      for (let i = 0; i < 12; i++) chip(rand() * w, rand() < 0.75 ? h : 0, 4 + rand() * 10, 0.7);
    }
    for (let i = 0; i < 34; i++) {                                           // 긁힌 자국
      ctx.strokeStyle = rand() < 0.5 ? `rgba(236,228,206,${0.15 + rand() * 0.4})` : `rgba(74,56,34,${0.15 + rand() * 0.4})`;
      ctx.lineWidth = 0.6 + rand() * 1.2;
      const sx = rand() * w, sy = rand() * h, a = rand() * 6.3, l = 8 + rand() * rand() * 130;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(sx + Math.cos(a) * l * 0.5 + 4, sy + Math.sin(a) * l * 0.5, sx + Math.cos(a) * l, sy + Math.sin(a) * l); ctx.stroke();
    }
    speckle(ctx, w, h, rand, 420, '58,44,26', 0.35, 1.8);
    if (name === 'd1' || name === 'd2') {                                    // 떼다 만 스티커
      ctx.fillStyle = 'rgba(214,208,190,0.85)'; blob(w * 0.5, h * 0.4, 30, 0.6); ctx.fillStyle = 'rgba(140,122,88,0.5)'; blob(w * 0.56, h * 0.41, 17, 0.6);
    }
    ctx.restore();
  }
  return tex(c, { repeat: false });
}

// ── 칠판과 게시물 ──

function chalkify(ctx, w, h, rand) {
  // 분필 글씨가 거칠게 보이도록 작은 점들을 지운다
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  speckle(ctx, w, h, rand, 9000, '0,0,0', 0.5, 1.4);
  ctx.restore();
}

function boardBase(ctx, w, h, rand, color, swipes) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  // 지우개 자국: 반투명한 흰 호를 여러 번 겹쳐 그린다
  for (let i = 0; i < swipes; i++) {
    ctx.strokeStyle = `rgba(230,235,225,${0.02 + rand() * 0.05})`;
    ctx.lineWidth = 30 + rand() * 50;
    ctx.lineCap = 'round';
    const x = rand() * w, y = rand() * h, r = 60 + rand() * 180;
    ctx.beginPath();
    ctx.arc(x, y, r, rand() * 6, rand() * 6 + 1 + rand() * 2);
    ctx.stroke();
  }
  speckle(ctx, w, h, rand, 5000, '255,255,255', 0.05, 2);
}

export function chalkboardTexture() {
  const w = 1300, h = 550;
  const [c, ctx] = canvas(w, h);
  const rand = rng(51);
  // 판서를 쓰는 층은 따로 만들어 거칠게 깎은 뒤 얹는다
  boardBase(ctx, w, h, rand, '#2b4d3f', 110);
  const [lc, l] = canvas(w, h);
  l.fillStyle = 'rgba(238,238,228,0.55)';
  l.textBaseline = 'top';
  l.font = `44px ${KO_FONT}`;
  l.fillText('12월 21일 (월)', 50, 40);
  l.font = `36px ${KO_FONT}`;
  l.fillText('주번 :', 50, 110);
  l.fillText('<청소 구역>', 50, 190);
  l.font = `32px ${KO_FONT}`;
  ['1분단 - 바닥', '2분단 - 창틀', '3분단 - 복도', '칠판 - 주번'].forEach((t, i) => l.fillText(t, 70, 245 + i * 48));
  l.font = `60px ${KO_FONT}`;
  l.fillText('D-29', w * 0.5, 40);
  l.font = `34px ${KO_FONT}`;
  l.fillText('수행평가 제출 금요일까지', w * 0.66, 170);
  l.fillText('하교 전 창문 닫기', w * 0.66, 230);
  l.strokeStyle = 'rgba(238,238,228,0.5)';
  l.lineWidth = 3;
  l.beginPath(); l.moveTo(w * 0.64, 160); l.lineTo(w * 0.64, 290); l.stroke();
  chalkify(l, w, h, rand);
  ctx.drawImage(lc, 0, 0);
  return tex(c, { repeat: false });
}

export function smallBoardTexture() {
  const w = 512, h = 560;
  const [c, ctx] = canvas(w, h);
  boardBase(ctx, w, h, rng(53), '#2f5d48', 18);
  return tex(c, { repeat: false });
}

export function bulletinTexture() {
  const w = 600, h = 600;
  const [c, ctx] = canvas(w, h);
  const rand = rng(55);
  ctx.fillStyle = '#c8de9e';
  ctx.fillRect(0, 0, w, h);
  stains(ctx, w, h, rand, 8, '255,255,230', 120, 0.25);
  // 시간표
  ctx.fillStyle = '#f7f7f2';
  ctx.fillRect(30, 60, 360, 500);
  ctx.fillStyle = '#2a4a2a';
  ctx.font = `bold 34px ${KO_FONT}`;
  ctx.fillText('시 간 표', 130, 48);
  const days = ['', '월', '화', '수', '목', '금'];
  const subj = ['국어', '수학', '영어', '과학', '사회', '체육', '음악', '미술', '한국사', '기가', '정보', '진로', '도덕'];
  const cw = 60, rh = 56;
  ctx.font = `22px ${KO_FONT}`;
  ctx.strokeStyle = '#6a7a6a';
  ctx.lineWidth = 1.5;
  for (let r = 0; r < 8; r++) for (let k = 0; k < 6; k++) {
    const x = 30 + k * cw, y = 70 + r * rh;
    ctx.strokeRect(x, y, cw, rh);
    let t = '';
    if (r === 0) t = days[k];
    else if (k === 0) t = String(r);
    else if (!(r === 7 && k > 3)) t = subj[Math.floor(rand() * subj.length)];
    ctx.fillStyle = r === 0 || k === 0 ? '#2a4a2a' : ['#334', '#225', '#523', '#353'][Math.floor(rand() * 4)];
    ctx.fillText(t, x + (cw - ctx.measureText(t).width) / 2, y + rh / 2 + 8);
  }
  // 안내문 몇 장
  const notes = [[420, 70, 150, 110, '#fff6b0'], [430, 230, 140, 190, '#ffffff'], [410, 450, 160, 110, '#ffd6e0']];
  for (const [x, y, nw, nh, col] of notes) {
    ctx.save();
    ctx.translate(x + nw / 2, y + nh / 2);
    ctx.rotate((rand() - 0.5) * 0.12);
    ctx.fillStyle = col;
    ctx.fillRect(-nw / 2, -nh / 2, nw, nh);
    ctx.fillStyle = 'rgba(60,60,70,0.6)';
    for (let i = 0; i < nh / 18 - 1; i++) ctx.fillRect(-nw / 2 + 12, -nh / 2 + 16 + i * 18, (nw - 24) * (0.5 + rand() * 0.5), 5);
    ctx.fillStyle = '#c33';
    ctx.beginPath(); ctx.arc(0, -nh / 2 + 6, 5, 0, 7); ctx.fill();
    ctx.restore();
  }
  yellow(ctx, w, h, 0.22, rand);
  return tex(c, { repeat: false });
}

// 뒤쪽 연두색 게시판(화이트보드 재질)
export function backBoardTexture() {
  const w = 1200, h = 320;
  const [c, ctx] = canvas(w, h);
  const rand = rng(57);
  ctx.fillStyle = '#a9d3b9';
  ctx.fillRect(0, 0, w, h);
  stains(ctx, w, h, rand, 20, '255,255,255', 120, 0.12);
  stains(ctx, w, h, rand, 10, '90,120,100', 90, 0.08);
  for (const [x, y, col] of [[330, 140, '#eee'], [720, 210, '#eee'], [690, 90, '#222']]) {
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fill();
  }
  return tex(c, { repeat: false });
}

// 태극기
export function flagTexture() {
  const w = 600, h = 400;
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = '#fafafa';
  ctx.fillRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2, R = h / 4;
  const ang = Math.atan2(2, 3);   // 대각선 기울기
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ang);
  ctx.fillStyle = '#c60c30';
  ctx.beginPath(); ctx.arc(0, 0, R, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#003478';
  ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI); ctx.fill();
  ctx.fillStyle = '#c60c30';
  ctx.beginPath(); ctx.arc(-R / 2, 0, R / 2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#003478';
  ctx.beginPath(); ctx.arc(R / 2, 0, R / 2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // 4괘: [중심 방향 각도, 줄마다 끊김 여부(안쪽→바깥)]
  const bw = R, bh = R / 6, gap = R / 12;
  const gwae = [
    [Math.PI + ang, [0, 0, 0]],        // 건 (왼쪽 위)
    [ang, [1, 1, 1]],                  // 곤 (오른쪽 아래)
    [-ang, [1, 0, 1]],                 // 감 (오른쪽 위)
    [Math.PI - ang, [0, 1, 0]],        // 리 (왼쪽 아래)
  ];
  ctx.fillStyle = '#111';
  for (const [a, bars] of gwae) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    const start = R * 1.5;
    bars.forEach((broken, i) => {
      const x = start + i * (bh + gap);
      if (!broken) ctx.fillRect(x, -bw / 2, bh, bw);
      else {
        ctx.fillRect(x, -bw / 2, bh, bw / 2 - gap / 2);
        ctx.fillRect(x, gap / 2, bh, bw / 2 - gap / 2);
      }
    });
    ctx.restore();
  }
  yellow(ctx, w, h, 0.2, rng(59));
  return tex(c, { repeat: false });
}

// 벽시계 판 (바늘은 따로 메시로 만든다)
export function clockFaceTexture() {
  const s = 512;
  const [c, ctx] = canvas(s);
  const h = s / 2;
  ctx.fillStyle = '#111';
  ctx.beginPath(); ctx.arc(h, h, h, 0, 7); ctx.fill();
  ctx.fillStyle = '#f4f4f0';
  ctx.beginPath(); ctx.arc(h, h, h * 0.9, 0, 7); ctx.fill();
  ctx.fillStyle = '#222';
  ctx.font = `bold 46px ${KO_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 1; i <= 12; i++) {
    const a = i / 12 * Math.PI * 2;
    ctx.fillText(String(i), h + Math.sin(a) * h * 0.72, h - Math.cos(a) * h * 0.72);
  }
  for (let i = 0; i < 60; i++) {
    const a = i / 60 * Math.PI * 2, l = i % 5 ? 0.04 : 0.08;
    ctx.lineWidth = i % 5 ? 2 : 5;
    ctx.strokeStyle = '#333';
    ctx.beginPath();
    ctx.moveTo(h + Math.sin(a) * h * 0.86, h - Math.cos(a) * h * 0.86);
    ctx.lineTo(h + Math.sin(a) * h * (0.86 - l), h - Math.cos(a) * h * (0.86 - l));
    ctx.stroke();
  }
  yellow(ctx, s, s, 0.12, rng(63));
  drawGlassCrack(ctx, s, rng(64), s * 0.62, s * 0.36, s * 0.55, 'rgba(250,250,250,0.85)');
  return tex(c, { repeat: false });
}

// 플라스틱 의자 좌판: 파란 바탕에 길쭉한 구멍들
export function chairPlasticTexture() {
  const s = 256;
  const [c, ctx] = canvas(s);
  ctx.fillStyle = '#4f6a9c';
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = 'rgba(15,25,55,0.85)';
  for (let r = 0; r < 5; r++) for (let k = 0; k < 7; k++) {
    if ((r === 0 || r === 4) && (k === 0 || k === 6)) continue;
    ctx.beginPath();
    ctx.ellipse(40 + k * 29, 60 + r * 34, 4, 9, 0, 0, 7);
    ctx.fill();
  }
  speckle(ctx, s, s, rng(61), 1500, '255,255,255', 0.06);
  stains(ctx, s, s, rng(62), 10, '200,200,190', 60, 0.15);   // 햇빛에 바랜 얼룩
  return tex(c, { repeat: false });
}

// 공기청정기, 충전함 등의 흰 플라스틱 그릴
export function grilleTexture() {
  const s = 256;
  const [c, ctx] = canvas(s);
  ctx.fillStyle = '#e8e8e4';
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = 'rgba(70,70,70,0.55)';
  for (let y = 10; y < s - 6; y += 9) for (let x = 10; x < s - 6; x += 9) ctx.fillRect(x, y, 4, 4);
  return tex(c, { repeat: false });
}

export function labelTexture(text, bg = '#d8d8d8', fg = '#c22') {
  const w = 256, h = 128;
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = fg;
  ctx.font = `bold 52px ${KO_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2);
  return tex(c, { repeat: false });
}

// 창밖 밤 풍경: 남색 하늘, 아파트 실루엣, 드문드문 켜진 창
export function nightCityTexture() {
  const w = 2048, h = 768;
  const [c, ctx] = canvas(w, h);
  const rand = rng(71);
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#05070d');
  sky.addColorStop(0.55, '#121a2a');
  sky.addColorStop(0.75, '#1d2436');
  sky.addColorStop(1, '#0a0c12');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // 먼 건물 → 가까운 건물 순서로
  for (const [layer, top, col, litP] of [[0, 0.42, '#0c1018', 0.05], [1, 0.3, '#07090e', 0.08]]) {
    let x = -20;
    while (x < w) {
      const bw = 90 + rand() * 170;
      const bt = h * (top + rand() * 0.12);
      ctx.fillStyle = col;
      ctx.fillRect(x, bt, bw, h - bt);
      const cell = layer ? 14 : 9;
      for (let yy = bt + 8; yy < h * 0.92; yy += cell * 1.3) {
        for (let xx = x + 6; xx < x + bw - 8; xx += cell) {
          if (rand() < litP) {
            const warm = rand() < 0.8;
            ctx.fillStyle = warm ? `rgba(255,${190 + rand() * 40},${110 + rand() * 40},${0.5 + rand() * 0.4})` : `rgba(150,180,255,${0.4 + rand() * 0.3})`;
            ctx.fillRect(xx, yy, cell * 0.55, cell * 0.7);
          }
        }
      }
      x += bw + rand() * 30;
    }
  }
  // 아래쪽 가로등 불빛
  stains(ctx, w, h, rand, 12, '255,170,90', 60, 0.25);
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(0, h * 0.9, w, h * 0.1);
  return tex(c, { repeat: false });
}

// 손전등 렌즈 무늬(쿠키): 밝은 중심 + 아주 옅은 고리. 실제 손전등처럼 빛이 고르지 않게.
export function flashlightCookie() {
  const s = 256, h = s / 2;
  const [c, ctx] = canvas(s);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, s, s);
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  g.addColorStop(0.0, '#ffffff');
  g.addColorStop(0.22, '#f2f2f2');
  g.addColorStop(0.36, '#d0d0d0');
  g.addColorStop(0.44, '#dadada');
  g.addColorStop(0.6, '#9a9a9a');
  g.addColorStop(0.85, '#6a6a6a');
  g.addColorStop(1.0, '#585858');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  speckle(ctx, s, s, rng(5), 1500, '0,0,0', 0.06);
  return tex(c, { repeat: false });
}

// ── 금, 깨진 유리, 물 자국 ──

// 가장자리로 갈수록 흐려지게 해서 사각형 경계가 안 보이게 한다
function fadeEdges(ctx, s) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.3, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  ctx.restore();
}

// 벽·바닥·천장의 금: 갈라지며 뻗어 나가는 선. 아래쪽에 밝은 선을 겹쳐 틈의 모서리를 표현.
export function crackTexture(seed, { dark = '25,22,18', chips = true } = {}) {
  const s = 512;
  const [c, ctx] = canvas(s);
  const rand = rng(seed);
  const segs = [];
  const branch = (x, y, ang, len, w, depth) => {
    const step = 6;
    for (let i = 0; i < len / step; i++) {
      ang += (rand() - 0.5) * 0.8;
      const nx = x + Math.cos(ang) * step, ny = y + Math.sin(ang) * step;
      segs.push([x, y, nx, ny, w]);
      x = nx; y = ny;
      w = Math.max(0.5, w * 0.986);
      if (depth < 3 && rand() < 0.07) branch(x, y, ang + (rand() < 0.5 ? -1 : 1) * (0.4 + rand() * 0.8), len * (0.25 + rand() * 0.35), w * 0.65, depth + 1);
      if (x < 0 || y < 0 || x > s || y > s) break;
    }
  };
  const ox = s / 2 + (rand() - 0.5) * 80, oy = s / 2 + (rand() - 0.5) * 80;
  const a0 = rand() * Math.PI * 2;
  branch(ox, oy, a0, s * 0.5, 3.2, 0);
  branch(ox, oy, a0 + Math.PI + (rand() - 0.5) * 0.6, s * 0.45, 3, 0);
  if (rand() < 0.6) branch(ox, oy, a0 + Math.PI / 2 + (rand() - 0.5), s * 0.3, 2, 1);
  ctx.lineCap = 'round';
  for (const [x0, y0, x1, y1, w] of segs) {      // 밝은 모서리
    ctx.strokeStyle = 'rgba(255,250,240,0.35)';
    ctx.lineWidth = w + 1.2;
    ctx.beginPath(); ctx.moveTo(x0 + 1, y0 + 1.5); ctx.lineTo(x1 + 1, y1 + 1.5); ctx.stroke();
  }
  for (const [x0, y0, x1, y1, w] of segs) {      // 어두운 틈
    ctx.strokeStyle = `rgba(${dark},0.9)`;
    ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  if (chips) {                                   // 금 주변 떨어져 나간 부스러기
    for (let i = 0; i < 6; i++) {
      const [x, y] = segs[Math.floor(rand() * segs.length)];
      ctx.fillStyle = `rgba(${dark},${0.25 + rand() * 0.3})`;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = k / 6 * Math.PI * 2, r = 2 + rand() * 7;
        k ? ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      ctx.fill();
    }
  }
  fadeEdges(ctx, s);
  return tex(c, { repeat: false });
}

// 거미줄처럼 깨진 유리
function drawGlassCrack(ctx, s, rand, cx, cy, R, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, s / 400);
  const spokes = 11 + Math.floor(rand() * 6);
  const angs = [];
  for (let i = 0; i < spokes; i++) angs.push((i + rand() * 0.6) / spokes * Math.PI * 2);
  const pts = angs.map(() => []);
  angs.forEach((a, i) => {
    let x = cx, y = cy;
    const len = R * (0.6 + rand() * 0.5);
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let d = 0; d < len; d += R / 14) {
      const aa = a + (rand() - 0.5) * 0.25;
      x = cx + Math.cos(aa) * d; y = cy + Math.sin(aa) * d;
      ctx.lineTo(x, y);
      pts[i].push([x, y]);
    }
    ctx.stroke();
  });
  // 동심원 방향 금
  for (const ring of [2, 4, 7, 10]) {
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= spokes; i++) {
      const p = pts[i % spokes][ring];
      if (!p || rand() < 0.15) { started = false; continue; }
      started ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]);
      started = true;
    }
    ctx.stroke();
  }
  // 충격 지점의 하얗게 부서진 부분
  ctx.fillStyle = color.replace(/[\d.]+\)$/, '0.4)');
  ctx.beginPath();
  for (let k = 0; k < 9; k++) {
    const a = k / 9 * Math.PI * 2, r = R * (0.04 + rand() * 0.06);
    k ? ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.fill();
}

export function glassCrackTexture(seed = 81) {
  const s = 512;
  const [c, ctx] = canvas(s);
  drawGlassCrack(ctx, s, rng(seed), s / 2, s / 2, s * 0.48, 'rgba(225,232,240,0.85)');
  fadeEdges(ctx, s);
  return tex(c, { repeat: false });
}

// 천장 물 자국: 누런 얼룩과 진한 테두리
export function waterStainTexture(seed = 91) {
  const s = 512;
  const [c, ctx] = canvas(s);
  const rand = rng(seed);
  for (let ring = 0; ring < 4; ring++) {
    const r0 = s * (0.18 + ring * 0.07);
    ctx.beginPath();
    const n = 40;
    for (let k = 0; k <= n; k++) {
      const a = k / n * Math.PI * 2, r = r0 * (0.8 + rand() * 0.35);
      const x = s / 2 + Math.cos(a) * r * 1.2, y = s / 2 + Math.sin(a) * r;
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.fillStyle = `rgba(150,115,55,${0.07})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(120,85,35,${0.18 + rand() * 0.15})`;
    ctx.lineWidth = 2 + rand() * 3;
    ctx.stroke();
  }
  fadeEdges(ctx, s);
  return tex(c, { repeat: false });
}

// 누렇게 바랜 책상 상판: 긁힘, 칼자국, 오래된 낙서
export function deskTopTexture() {
  const w = 512, h = 356;
  const [c, ctx] = canvas(w, h);
  const rand = rng(101);
  ctx.fillStyle = '#d9cfb0';
  ctx.fillRect(0, 0, w, h);
  stains(ctx, w, h, rand, 14, '185,160,105', 120, 0.18);
  for (let i = 0; i < 160; i++) {
    const light = rand() < 0.5;
    ctx.strokeStyle = light ? `rgba(250,245,230,${rand() * 0.4})` : `rgba(90,80,60,${rand() * 0.25})`;
    ctx.lineWidth = 0.5 + rand();
    const x = rand() * w, y = rand() * h, a = rand() * Math.PI * 2, l = 5 + rand() * 60;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  for (let i = 0; i < 5; i++) {                       // 흐려진 낙서
    ctx.strokeStyle = ['rgba(40,50,120,0.25)', 'rgba(20,20,20,0.22)', 'rgba(120,30,30,0.18)'][i % 3];
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    let x = 60 + rand() * (w - 120), y = 50 + rand() * (h - 100);
    ctx.moveTo(x, y);
    for (let k = 0; k < 12; k++) { x += (rand() - 0.5) * 30; y += (rand() - 0.5) * 18; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.6);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(150,120,60,0.25)');           // 가장자리가 더 누렇다
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  speckle(ctx, w, h, rand, 3000, '0,0,0', 0.08);
  return tex(c, { repeat: false });
}

// 창문을 막은 낡은 판자: 회갈색, 굵은 결, 옹이, 어두운 끝
export function plankTexture(seed = 111) {
  const w = 1024, h = 96;
  const [c, ctx] = canvas(w, h);
  const rand = rng(seed);
  const v = 95 + rand() * 30;
  ctx.fillStyle = `rgb(${v + 12},${v - 4},${v - 22})`;
  ctx.fillRect(0, 0, w, h);
  for (let k = 0; k < 70; k++) {
    const y = rand() * h;
    ctx.strokeStyle = rand() < 0.6 ? `rgba(45,30,18,${0.1 + rand() * 0.3})` : `rgba(190,175,150,${0.08 + rand() * 0.15})`;
    ctx.lineWidth = 0.6 + rand() * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(w * 0.3, y + (rand() - 0.5) * 14, w * 0.7, y + (rand() - 0.5) * 14, w, y + (rand() - 0.5) * 8);
    ctx.stroke();
  }
  for (let i = 0; i < 3; i++) {                        // 옹이
    const x = rand() * w, y = h * (0.3 + rand() * 0.4), r = 5 + rand() * 9;
    for (let k = 3; k >= 0; k--) {
      ctx.strokeStyle = `rgba(40,25,12,${0.25 + k * 0.1})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(x, y, r * (1 + k * 0.7) * 1.8, r * (1 + k * 0.5), 0, 0, 7); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(30,18,8,0.7)';
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.7, 0, 0, 7); ctx.fill();
  }
  stains(ctx, w, h, rand, 10, '170,160,140', 80, 0.2);  // 비바람에 바랜 자국
  for (const x of [0, w - 40]) {                       // 잘린 끝은 더 어둡게
    const g = ctx.createLinearGradient(x, 0, x + 40, 0);
    g.addColorStop(x ? 0 : 1, 'rgba(30,20,10,0)');
    g.addColorStop(x ? 1 : 0, 'rgba(30,20,10,0.5)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 40, h);
  }
  speckle(ctx, w, h, rand, 4000, '0,0,0', 0.15);
  return tex(c, { repeat: false });
}

// 건전지 상자의 앞면과 뚜껑
export function batteryBoxTexture() {
  const [c, ctx] = canvas(384, 192), rand = rng(88);
  ctx.fillStyle = '#b8892c'; ctx.fillRect(0, 0, 384, 192); ctx.fillStyle = '#25221d'; ctx.fillRect(0, 0, 384, 26); ctx.fillRect(0, 150, 384, 42);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#1c1914'; ctx.font = `bold 84px ${KO_FONT}`; ctx.fillText('건전지', 192, 90);
  ctx.fillStyle = '#d9c48c'; ctx.font = `bold 26px ${KO_FONT}`; ctx.fillText('1.5V  15개입', 192, 172);
  stains(ctx, 384, 192, rand, 6, '50,34,12', 90, 0.3); speckle(ctx, 384, 192, rand, 1500, '30,22,10', 0.22, 2);
  return tex(c, { repeat: false });
}
// 미술 교과실에 쓰는 그림들 (artprep.js): 파랑·노랑·흰 장의 문짝, 칠판과 쪽지, 그림, 상자, 물건 색. 칸 이름은 ART_SHEET.cells
const ART_COLORS = { lime: '#7d9333', cream: '#c4bca4', sky: '#7fa3ab', navy: '#22384f', gold: '#b8922a', leaf: '#4f6b34', brown: '#8a6a44', kraft: '#9c7c52' };
export const ART_SHEET = { w: 1536, h: 1280, cells: {
  ...Object.fromEntries(['blue0', 'blue1', 'yellow0', 'yellow1', 'white0', 'white1'].map((k, i) => [k, [i * 254, 0, 250, 600]])),
  side: [0, 604, 200, 330], board: [204, 604, 420, 330], note: [628, 604, 180, 200], carton: [812, 604, 330, 200], flowers: [1146, 604, 190, 150], study: [1340, 604, 190, 150], swatch: [1146, 758, 190, 176], pencils: [1340, 758, 190, 176],
  spray: [628, 808, 180, 126], box_red: [812, 808, 160, 60], box_black: [976, 808, 160, 60], box_white: [812, 872, 160, 60], holes: [976, 872, 160, 60], basket: [0, 1112, 400, 164],
  ...Object.fromEntries(Object.keys(ART_COLORS).map((k, i) => [k, [i * 192, 938, 188, 170]])),
} };
export function artSheetTexture() {
  const { w: W, h: H, cells } = ART_SHEET, [c, ctx] = canvas(W, H), rand = rng(7319);
  const at = (name, base, draw, dirt = 1) => {
    const [x, y, w, h] = cells[name]; ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.translate(x, y); ctx.fillStyle = base; ctx.fillRect(0, 0, w, h); draw?.(w, h);
    if (dirt) {
      stains(ctx, w, h, rand, 7, '64,50,30', Math.max(w, h) * 0.4, 0.2 * dirt); speckle(ctx, w, h, rand, w * h / 110, '0,0,0', 0.14 * dirt, 1.4);
      for (let i = 0; i < w * h / 7000; i++) { ctx.strokeStyle = rand() < 0.55 ? 'rgba(20,18,16,0.24)' : 'rgba(225,222,210,0.2)'; ctx.lineWidth = 0.6 + rand(); const a = rand() * w, b = rand() * h; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(a + (rand() - 0.5) * 40, b + (rand() - 0.5) * 40); ctx.stroke(); }
    }
    ctx.restore();
  };
  const text = (s, x, y, size, col, max, turn = 0) => { ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.fillStyle = col; ctx.font = `bold ${size}px ${KO_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s, 0, 0, max); ctx.restore(); };
  // 붓이나 매직으로 그은 획 (0..1 좌표)
  const stroke = (pts, w, h, lw, col) => { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * w, y * h)); ctx.stroke(); };
  for (const [k, col] of [['blue', '#2f4c8c'], ['yellow', '#bd9a20'], ['white', '#c2c0b9']]) for (const n of [0, 1]) at(k + n, col, (w, h) => {       // 장의 문짝
    for (let i = 0; i < (k === 'white' ? 60 : 260); i++) { ctx.fillStyle = `rgba(${rand() < 0.5 ? '0,0,0' : '255,255,255'},${rand() * 0.03})`; ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 30 + rand() * 150); }
    const g = ctx.createLinearGradient(0, h * 0.6, 0, h); g.addColorStop(0, 'rgba(30,24,16,0)'); g.addColorStop(1, `rgba(30,24,16,${k === 'white' ? 0.2 : 0.5})`); ctx.fillStyle = g; ctx.fillRect(0, h * 0.6, w, h * 0.4);
    if (n && k !== 'white') { ctx.fillStyle = '#cfcab8'; ctx.fillRect(w - 78, 18, 62, 24); ctx.fillStyle = '#3a3a3a'; for (const y of [25, 33]) ctx.fillRect(w - 72, y, 38 + rand() * 12, 2.5); }              // 이름표
    if (k === 'white') { for (let i = 0; i < 4; i++) { const x = rand() * w, q = 60 + rand() * 260, d = ctx.createLinearGradient(0, 0, 0, q); d.addColorStop(0, 'rgba(92,74,44,0.34)'); d.addColorStop(1, 'rgba(92,74,44,0)'); ctx.fillStyle = d; ctx.fillRect(x, 0, 3 + rand() * 12, q); } }      // 위에서 흘러내린 물
    else for (let i = 0; i < 4; i++) { ctx.fillStyle = 'rgba(150,140,118,0.75)'; raggedPath(ctx, rand() < 0.5 ? rand() * 14 : w - rand() * 14, h * (0.3 + rand() * 0.7), 5 + rand() * 9, 8 + rand() * 20, rand, 0.5); ctx.fill(); }       // 모서리가 까져 속이 드러났다
    ctx.strokeStyle = 'rgba(16,14,12,0.6)'; ctx.lineWidth = 4; ctx.strokeRect(0, 0, w, h);
  });
  at('basket', '#c3971c', (w, h) => {                                                  // 구멍이 숭숭한 플라스틱 바구니
    ctx.fillStyle = '#17130a'; for (let y = 26; y < h - 16; y += 15) for (let x = 12; x < w - 14; x += 22) if (Math.floor((x - 12) / 110) % 2 === 0 || y > h * 0.45) ctx.fillRect(x, y, 14, 9);
  }, 0.8);
  at('side', '#a4a29a', (w, h) => { const g = ctx.createLinearGradient(0, h * 0.5, 0, h); g.addColorStop(0, 'rgba(50,40,24,0)'); g.addColorStop(1, 'rgba(50,40,24,0.45)'); ctx.fillStyle = g; ctx.fillRect(0, h * 0.5, w, h * 0.5); });
  at('board', '#c6c8c6', (w, h) => {                                                   // 칸을 나눠 쓰던 하얀 칠판: 글씨는 거의 지워졌다
    ctx.strokeStyle = 'rgba(50,56,64,0.6)'; ctx.lineWidth = 2; for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(w * i / 4, 0); ctx.lineTo(w * i / 4, h * 0.76); ctx.moveTo(0, h * 0.19 * i); ctx.lineTo(w, h * 0.19 * i); ctx.stroke(); }
    for (let i = 0; i < 9; i++) { ctx.fillStyle = `rgba(${rand() < 0.3 ? '150,40,36' : '36,44,66'},${0.25 + rand() * 0.3})`; const x = w * (Math.floor(rand() * 4) / 4 + 0.03), y = h * (0.19 * Math.floor(rand() * 4) + 0.05); for (let k = 0; k < 3; k++) ctx.fillRect(x, y + k * 11, 20 + rand() * 60, 3); }
    text('준비물', w * 0.2, h * 0.88, 40, 'rgba(28,30,34,0.75)'); ctx.fillStyle = 'rgba(198,200,198,0.6)'; ctx.fillRect(w * 0.36, h * 0.78, w * 0.6, h * 0.2);
    ctx.strokeStyle = '#6d6f70'; ctx.lineWidth = 9; ctx.strokeRect(0, 0, w, h);
  });
  at('note', '#c9c3a0', (w, h) => {                                                    // 장에 붙은 쪽지. 굵은 매직으로 삐뚤빼뚤
    ctx.font = `bold 36px ${KO_FONT}`;
    [['NEVER', 0.28, -0.05], ['STOP', 0.52, 0.03], ['LOVING', 0.77, -0.06]].forEach(([s, y, r], n) => [...s].forEach((ch, i) => text(ch, w * 0.5 + (i - (s.length - 1) / 2) * 25 + (rand() - 0.5) * 4, h * y + (i - s.length / 2) * r * 26, 33 + rand() * 7, '#16150f', 60, (rand() - 0.5) * 0.3 + n * 0)));
  }, 0.7);
  at('carton', '#c2c0b8', (w, h) => {                                                  // 거꾸로 놓인 물건 상자
    ctx.save(); ctx.translate(w, h); ctx.rotate(Math.PI); text('전동 드릴', w * 0.24, h * 0.8, 34, '#1d1d1d'); ctx.fillStyle = '#4a4a48'; for (let i = 0; i < 5; i++) ctx.fillRect(w * 0.6, h * (0.7 + i * 0.05), w * (0.2 + rand() * 0.14), 3);
    stroke([[0.02, 0.5], [0.3, 0.55], [0.72, 0.5], [0.86, 0.36], [0.98, 0.1]], w, h, 13, '#161616'); ctx.restore();
  });
  const wash = (w, h, n, cols, r) => { for (let i = 0; i < n; i++) { ctx.globalAlpha = 0.35 + rand() * 0.5; ctx.fillStyle = cols[Math.floor(rand() * cols.length)]; raggedPath(ctx, w * (0.12 + rand() * 0.76), h * (0.15 + rand() * 0.7), r * (0.5 + rand()), r * (0.4 + rand() * 0.8), rand, 0.5); ctx.fill(); } ctx.globalAlpha = 1; };
  at('flowers', '#cfcabb', (w, h) => { wash(w, h, 9, ['#a3352c', '#c07a30', '#8b3f5a'], 20); wash(w, h, 6, ['#4c6b3a', '#6d8142'], 13); }, 0.8);
  at('study', '#56749c', (w, h) => { wash(w, h, 14, ['#8c2f3e', '#d2ccbc', '#33486e'], 13); }, 0.8);
  at('swatch', '#cdcac0', (w, h) => { const cols = ['#c9a92c', '#a93a30', '#2f4f96', '#4c7a44', '#6b4a86', '#c8702c', '#2b2b2b', '#7fb0bc']; for (let i = 0; i < 16; i++) { ctx.fillStyle = cols[Math.floor(rand() * 8)]; ctx.globalAlpha = 0.75; raggedPath(ctx, w * (0.12 + (i % 4) * 0.25), h * (0.14 + Math.floor(i / 4) * 0.24), 12 + rand() * 9, 9 + rand() * 8, rand, 0.45); ctx.fill(); } ctx.globalAlpha = 1; }, 0.7);
  at('pencils', '#8d2a24', (w, h) => { const cols = ['#b8332a', '#cf7c25', '#cdb12e', '#4c8242', '#2f6f9b', '#33438c', '#5c3a80', '#26221f']; for (let r = 0; r < 4; r++) for (let i = 0; i < 24; i++) { ctx.fillStyle = cols[(i + r * 3) % 8]; ctx.fillRect(4 + i * 7.6, 4 + r * 43, 6, 40); } ctx.fillStyle = '#c9c4b2'; ctx.fillRect(w * 0.36, 0, w * 0.28, h); }, 0.6);
  at('spray', '#231f3c', (w, h) => { ctx.fillStyle = '#c3c0b4'; ctx.fillRect(0, h * 0.34, w, h * 0.3); ctx.fillStyle = '#5a4a92'; ctx.fillRect(0, h * 0.72, w, h * 0.1); text('살 충 제', w * 0.5, h * 0.5, 25, '#8c231e'); }, 0.8);
  for (const [k, col, ink] of [['box_red', '#96302a', '#d8cdbd'], ['box_black', '#1d1d1f', '#c4c2ba'], ['box_white', '#bab7ab', '#3a3936']]) at(k, col, (w, h) => { ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 3; ctx.strokeRect(0, 0, w, h); ctx.fillStyle = ink; ctx.fillRect(w * 0.62, h * 0.32, w * 0.28, h * 0.12); ctx.fillRect(w * 0.62, h * 0.54, w * 0.18, h * 0.1); ctx.fillRect(w * 0.08, h * 0.3, w * 0.14, h * 0.4); });
  at('holes', '#7d7f80', (w, h) => { ctx.fillStyle = '#101010'; for (let y = 8; y < h; y += 12) for (let x = 8; x < w; x += 12) { ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); } });
  for (const [k, col] of Object.entries(ART_COLORS)) at(k, col, (w, h) => { if (k !== 'lime') return; ctx.fillStyle = 'rgba(18,24,6,0.55)'; for (let y = 10; y < h; y += 14) for (let x = 8 + (y % 28 ? 6 : 0); x < w - 8; x += 16) ctx.fillRect(x, y, 9, 4); });      // 의자의 숨구멍
  return tex(c, { repeat: false });
}
// 회벽이 떨어져 벽돌이 드러난 자리. 벽돌 사이로 검은 틈이 갈라져 있다
export const BRICK = { w: 1.55, h: 1.75, y0: 0.22, pw: 620, ph: 700, ...ripped([[150, 40, 1], [330, 8, 1], [520, 90, 1], [600, 280, 1], [560, 520, 1], [610, 660, 1], [380, 690, 1], [180, 660, 1], [24, 690, 1], [60, 480, 1], [14, 300, 1], [90, 180, 1]], rng(616), 9, 22, 12) };
export function brickPatchTexture() {
  const { pw: W, ph: H } = BRICK, [c, ctx] = canvas(W, H), rand = rng(626);
  ctx.fillStyle = '#c9c2ae'; ctx.fillRect(0, 0, W, H); ctx.save(); pathOf(ctx, BRICK.inner); ctx.clip();
  ctx.fillStyle = '#77705f'; ctx.fillRect(0, 0, W, H);
  for (let r = 0, y = 0; y < H; r++, y += 26) for (let x = r % 2 ? -40 : 0; x < W; x += 80) { const v = rand(); ctx.fillStyle = `rgb(${128 + v * 46},${92 + v * 34},${74 + v * 28})`; ctx.fillRect(x + 2, y + 2, 75, 21); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x + 2, y + 19, 75, 4); }
  stains(ctx, W, H, rand, 14, '20,16,12', 160, 0.35); speckle(ctx, W, H, rand, 6000, '16,12,8', 0.3, 3);
  const split = (x, y, dx, dy, n, w) => { ctx.strokeStyle = '#050505'; ctx.lineCap = 'round'; for (let i = 0; i < n; i++) { const X = x + dx + (rand() - 0.5) * 34, Y = y + dy + (rand() - 0.5) * 20; ctx.lineWidth = w * (1 - i / n * 0.8) * (0.7 + rand() * 0.6); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(X, Y); ctx.stroke(); x = X; y = Y; if (w > 7 && rand() < 0.5) split(x, y, (rand() - 0.5) * 60, (rand() - 0.5) * 50, 4, w * 0.5); } };
  split(310, 340, -14, -40, 8, 15); split(310, 340, 26, 36, 8, 14); split(310, 340, 44, -24, 6, 11); split(310, 340, -44, 26, 6, 12);
  for (const [x, y, rx, ry] of [[312, 338, 36, 24], [352, 392, 20, 14]]) { ctx.fillStyle = '#030303'; raggedPath(ctx, x, y, rx, ry, rand, 0.4); ctx.fill(); }        // 빠져 버린 벽돌
  ctx.restore(); ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 7; pathOf(ctx, BRICK.inner); ctx.stroke();
  return tex(c, { repeat: false });
}

// 체육관 마룻바닥 (4 m): 동서로 깐 좁은 널, 왁스가 벗겨진 자리와 고무 자국
export function gymFloorTexture() {
  const S = 1024, [c, ctx] = canvas(S), rand = rng(2707), H = 16;
  for (let y = 0; y < S; y += H) for (let x = -rand() * 300; x < S;) { const l = 180 + rand() * 260, v = rand(); ctx.fillStyle = `rgb(${132 + v * 34},${92 + v * 27},${50 + v * 20})`; ctx.fillRect(x, y, l - 1.5, H - 1); ctx.fillStyle = '#2a1a0c'; ctx.fillRect(x, y + H - 1, l, 1); ctx.fillRect(x + l - 1.5, y, 1.5, H); x += l; }
  stains(ctx, S, S, rand, 26, '30,18,8', 170, 0.22); speckle(ctx, S, S, rand, 5000, '20,12,6', 0.2, 3);
  for (let i = 0; i < 22; i++) { ctx.strokeStyle = `rgba(18,14,12,${0.15 + rand() * 0.25})`; ctx.lineWidth = 2 + rand() * 4; const x = rand() * S, y = rand() * S, a = rand() * 6.3, l = 30 + rand() * 90; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 12, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); }
  return tex(c);
}

// 모니터 빛이 번진 자리
export function screenGlowTexture() {
  const [c, ctx] = canvas(64), g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [k, a] of [[0, 0.55], [0.3, 0.32], [0.6, 0.1], [1, 0]]) g.addColorStop(k, `rgba(200,222,255,${a})`);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 64, 64); ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return tex(c, { repeat: false });
}
// 학생자치실 컴퓨터 화면: 바탕 화면 위에 열려 있는 메신저. chat = [['A' | 'B', 글]…] (festival.js)
export function messengerTexture(chat) {
  const W = 1280, H = 720, [c, ctx] = canvas(W, H), rand = rng(77), say = (s, x, y, size, col, o = {}) => { ctx.font = `${o.bold ? 'bold ' : ''}${size}px ${KO_FONT}`; ctx.fillStyle = col; ctx.textAlign = o.align || 'left'; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y); };
  const round = (x, y, w, h, r, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); };
  const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#1d3a55'); g.addColorStop(1, '#0f2233'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ['내 PC', '휴지통', '학생회', '축제 포스터', '예산안'].forEach((s, i) => { round(48, 36 + i * 112, 54, 46, 5, ['#9fb4c4', '#8d979c', '#c9a44c', '#a7664e', '#5f8f6a'][i]); say(s, 75, 102 + i * 112, 17, '#d5dde2', { align: 'center' }); });
  ctx.fillStyle = '#0a141d'; ctx.fillRect(0, H - 40, W, 40); round(10, H - 33, 26, 26, 3, '#5a8fb8'); round(52, H - 36, 176, 32, 3, '#22394c'); say('메신저', 68, H - 20, 16, '#dbe4ea');
  // 창
  const X = 270, Y = 18, w = 800, h = 648;
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(X + 8, Y + 8, w, h); ctx.fillStyle = '#b4c3cc'; ctx.fillRect(X, Y, w, h); ctx.fillStyle = '#34495a'; ctx.fillRect(X, Y, w, 42);
  say('학생회 메신저', X + 18, Y + 21, 19, '#e8eef2', { bold: true }); ['–', '□', '×'].forEach((s, i) => say(s, X + w - 100 + i * 36, Y + 21, 22, '#c3ced6', { align: 'center' }));
  let y = Y + 60;
  chat.forEach(([who, s], i) => {
    const mine = who === 'A'; ctx.font = `23px ${KO_FONT}`; const bw = ctx.measureText(s).width + 34, bx = mine ? X + w - 24 - bw : X + 84;
    if (!mine) { ctx.fillStyle = '#6f8492'; ctx.beginPath(); ctx.arc(X + 48, y + 23, 22, 0, 7); ctx.fill(); ctx.fillStyle = '#b9c7cf'; ctx.beginPath(); ctx.arc(X + 48, y + 17, 8, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(X + 48, y + 38, 14, Math.PI, 0); ctx.fill(); }
    round(bx, y, bw, 46, 9, mine ? '#e6d267' : '#eef1f2'); say(s, bx + 17, y + 24, 23, '#1d2226');
    y += 46 + (chat[i + 1]?.[0] === who ? 8 : 17);
  });
  ctx.fillStyle = '#e6ebee'; ctx.fillRect(X, Y + h - 62, w, 62); round(X + w - 96, Y + h - 50, 80, 38, 4, '#c9b64e'); say('전송', X + w - 56, Y + h - 31, 18, '#2a2a20', { align: 'center' }); ctx.fillStyle = '#333'; ctx.fillRect(X + 20, Y + h - 46, 2, 28);
  // 낡은 화면: 가로줄, 얼룩, 어두운 가장자리
  for (let k = 0; k < H; k += 3) { ctx.fillStyle = 'rgba(0,0,0,0.1)'; ctx.fillRect(0, k, W, 1); }
  stains(ctx, W, H, rand, 7, '10,14,10', 170, 0.2);
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.5, W / 2, H / 2, W * 0.62); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.5)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  return tex(c, { repeat: false });
}

// 스파크: 가운데가 하얗고 바깥이 푸른 빛 덩어리
export function sparkTexture() {
  const s = 128;
  const [c, ctx] = canvas(s);
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  // 화면 밝기 보정으로 몇 배 밝게 그려지므로, 바깥은 아주 옅게 깔아야 파란 공처럼 보이지 않는다
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.1, 'rgba(215,232,255,0.7)');
  g.addColorStop(0.22, 'rgba(180,208,255,0.2)');
  g.addColorStop(0.45, 'rgba(160,195,255,0.05)');
  g.addColorStop(0.75, 'rgba(150,185,255,0.012)');
  g.addColorStop(1, 'rgba(150,185,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = 'rgba(230,240,255,0.9)';
  ctx.lineWidth = 2;
  const rand = rng(121);
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(s / 2, s / 2);
    ctx.lineTo(s / 2 + Math.cos(a) * s * 0.45, s / 2 + Math.sin(a) * s * 0.45);
    ctx.stroke();
  }
  return tex(c, { repeat: false });
}

// 깨진 콘크리트: 거친 회색 바탕에 자갈과 기포, 얼룩. 질감 한 장 = 1.6 m쯤 (cavein.js)
export function concreteTexture(seed = 6310) {
  const s = 512, [c, ctx] = canvas(s), r = rng(seed);
  ctx.fillStyle = '#7d7972'; ctx.fillRect(0, 0, s, s);
  stains(ctx, s, s, r, 30, '44,41,37', 130, 0.42); stains(ctx, s, s, r, 24, '178,173,162', 100, 0.36);
  for (let i = 0; i < 300; i++) {                            // 자갈: 밝고 어두운 알갱이와 그 그늘
    const x = r() * s, y = r() * s, q = 1 + r() ** 3 * 7, v = 92 + r() * 66 | 0, a = r() * 6.3;
    ctx.fillStyle = 'rgba(40,37,33,0.35)'; ctx.beginPath(); ctx.ellipse(x + 1.2, y + 1.6, q, q * 0.75, a, 0, 6.3); ctx.fill();
    ctx.fillStyle = `rgba(${v + 5},${v},${v - 6},0.5)`; ctx.beginPath(); ctx.ellipse(x, y, q, q * 0.75, a, 0, 6.3); ctx.fill();
  }
  speckle(ctx, s, s, r, 5200, '34,31,28', 0.5, 2); speckle(ctx, s, s, r, 5200, '214,208,196', 0.42, 2);
  for (let i = 0; i < 90; i++) { ctx.fillStyle = 'rgba(28,26,23,0.6)'; ctx.beginPath(); ctx.arc(r() * s, r() * s, 0.8 + r() * 2.2, 0, 6.3); ctx.fill(); }
  return tex(c);
}
// 뭉게뭉게 이는 먼지 한 덩이. 가운데가 짙고 가장자리는 덩어리져 흩어진다
export function dustPuffTexture(seed = 6311) {
  const s = 256, [c, ctx] = canvas(s), r = rng(seed);
  for (let i = 0; i < 70; i++) {
    const a = r() * 6.3, d = r() ** 0.6 * s * 0.34, q = s * (0.04 + r() * r() * 0.13), x = s / 2 + Math.cos(a) * d, y = s / 2 + Math.sin(a) * d, v = 205 + r() * 50 | 0, g = ctx.createRadialGradient(x, y, 0, x, y, q);
    g.addColorStop(0, `rgba(${v},${v},${v},${(0.1 + r() * 0.16).toFixed(3)})`); g.addColorStop(1, `rgba(${v},${v},${v},0)`);
    ctx.fillStyle = g; ctx.fillRect(x - q, y - q, q * 2, q * 2);
  }
  return tex(c, { repeat: false });
}

// 금 간 조명 덮개: 흰 바탕 위에 금. 발광 지도로 쓰면 켜졌을 때 금이 어둡게 드러난다.
export function crackedPanelTexture(seed = 131) {
  const s = 512;
  const [c, ctx] = canvas(s);
  ctx.fillStyle = '#f2f2ee';
  ctx.fillRect(0, 0, s, s);
  stains(ctx, s, s, rng(seed), 8, '150,130,90', 120, 0.25);  // 오래되어 누렇게 탄 자국
  ctx.drawImage(crackTexture(seed, { dark: '40,38,34', chips: false }).image, 0, 0);
  ctx.drawImage(crackTexture(seed + 1, { dark: '40,38,34', chips: false }).image, 0, 0);
  return tex(c, { repeat: false });
}

// 열쇠 머리의 오톨도톨한 면: 0.9 mm 간격의 마름모 무늬
export function knurlTexture() {
  const [c, ctx] = canvas(64);
  ctx.fillStyle = '#a9a9a9'; ctx.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) {
    const x = i * 16, y = k * 16;
    ctx.fillStyle = '#6e6e6e'; ctx.fillRect(x, y, 16, 3); ctx.fillRect(x, y, 3, 16);
    ctx.fillStyle = '#ececec'; ctx.fillRect(x + 5, y + 5, 7, 7);
  }
  const t = tex(c);
  t.repeat.set(280, 280); t.rotation = Math.PI / 4;
  return t;
}

// 교무실의 키 큰 아이보리색 나무 장, 전자레인지, 복합기 (office.js)
export const OFFICE_GEAR = { size: 1024, cells: {
  leaf0: [0, 0, 172, 1024], leaf1: [176, 0, 172, 1024], ivory: [352, 0, 160, 500], inside: [352, 504, 160, 300], plastic: [352, 808, 160, 212],
  oven: [516, 0, 508, 300], tray: [516, 304, 508, 170], panel: [516, 478, 400, 130], charcoal: [516, 612, 200, 200], glass: [720, 612, 300, 200], coffee: [720, 816, 300, 204],
  white: [920, 478, 50, 130], metal: [974, 478, 50, 130],
} };
export function officeGearTexture() {
  const { size, cells } = OFFICE_GEAR, rand = rng(6120), [c, ctx] = canvas(size);
  const at = (name, col, draw) => { const [x, y, w, h] = cells[name]; ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.translate(x, y); ctx.fillStyle = col; ctx.fillRect(0, 0, w, h); draw(w, h); ctx.restore(); };
  const shade = (x, y, w, h, x1, y1, a, b) => { const g = ctx.createLinearGradient(x, y, x1, y1); g.addColorStop(0, a); g.addColorStop(1, b); ctx.fillStyle = g; ctx.fillRect(x, y, w, h); };
  const dirt = (w, h, k = 1) => {
    stains(ctx, w, h, rand, 9, '122,98,52', Math.max(w, h) * 0.3, 0.17 * k);
    shade(0, h * 0.7, w, h * 0.3, 0, h, 'rgba(58,44,24,0)', `rgba(58,44,24,${0.42 * k})`);
    for (let i = 0; i < w * h / 6000; i++) { ctx.strokeStyle = rand() < 0.6 ? 'rgba(58,48,32,0.3)' : 'rgba(255,250,232,0.25)'; ctx.lineWidth = 0.5 + rand(); const x = rand() * w, y = rand() * h; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - 0.5) * 34, y + (rand() - 0.5) * 34); ctx.stroke(); }
    speckle(ctx, w, h, rand, w * h / 110, '40,30,16', 0.22, 1.2);
  };
  // 아이보리색 나무: 세로로 흐르는 옅은 나뭇결. 모서리와 아래쪽은 칠이 벗겨져 갈색 속이 드러난다
  const wood = (w, h, doors) => {
    for (let k = 0; k < w * 1.5; k++) {
      const x = rand() * w, sway = (rand() - 0.5) * 5, y = rand() * h * 1.2 - h * 0.2, l = h * (0.15 + rand() * 0.7);
      ctx.strokeStyle = rand() < 0.68 ? `rgba(136,108,68,${0.04 + rand() * 0.13})` : `rgba(255,250,234,${0.05 + rand() * 0.16})`; ctx.lineWidth = 0.5 + rand() * 1.5;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x + sway, y + l * 0.3, x - sway, y + l * 0.7, x + sway * 0.4, y + l); ctx.stroke();
    }
    for (const [cx, cy, a] of doors ? [[w * (0.35 + rand() * 0.3), h * (0.18 + rand() * 0.16), 1], [w * (0.35 + rand() * 0.3), h * (0.62 + rand() * 0.18), 0.8]] : []) for (let k = 1; k < 9; k++) {      // 산 모양 무늬결
      ctx.strokeStyle = `rgba(136,102,56,${0.26 * a * (1 - k / 11)})`; ctx.lineWidth = 1.3; const r = k * 6.2, t = k * 34;
      ctx.beginPath(); ctx.moveTo(cx - r - 6, cy + 190 + t * 0.4); ctx.bezierCurveTo(cx - r, cy + 40, cx - r * 0.5, cy - t, cx, cy - t - 8); ctx.bezierCurveTo(cx + r * 0.5, cy - t, cx + r, cy + 40, cx + r + 6, cy + 190 + t * 0.4); ctx.stroke();
    }
    dirt(w, h, 0.6);
    const chip = (x, y, rx, ry) => { raggedPath(ctx, x, y, rx, ry, rand, 0.3); ctx.fillStyle = '#75583a'; ctx.fill(); ctx.strokeStyle = 'rgba(44,30,16,0.7)'; ctx.lineWidth = 1.2; ctx.stroke(); };
    for (let k = 0; k < (doors ? 7 : 4); k++) chip(rand() < 0.5 ? 0 : w, h * (0.35 + rand() * 0.65), 2 + rand() * 4, 6 + rand() * 20);
    for (let k = 0; k < 5; k++) chip(rand() * w, h, 8 + rand() * 22, 3 + rand() * 12);
    shade(0, h * 0.93, w, h * 0.07, 0, h, 'rgba(52,36,18,0)', 'rgba(52,36,18,0.6)');                 // 물을 먹은 아래쪽
  };
  const IVORY = '#dad3c0';
  for (const i of [0, 1]) at(`leaf${i}`, IVORY, (w, h) => {                        // 장 문짝. leaf1은 긁힌 문
    wood(w, h, true);
    ctx.strokeStyle = 'rgba(70,50,26,0.5)'; ctx.lineWidth = 3; ctx.strokeRect(1, 1, w - 2, h - 2);
    if (i) for (const [x0, y0, n, len] of [[62, 0.4, 4, 300], [40, 0.5, 3, 150]]) for (let k = 0; k < n; k++) { const x = x0 + k * (17 + rand() * 5), y = h * y0 + rand() * 46, l = len * (0.6 + rand() * 0.5); for (const [o, col, lw] of [[1.6, 'rgba(255,250,232,0.4)', 1.2], [0, 'rgba(84,56,28,0.85)', 1.2 + rand() * 2]]) { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x + o, y); ctx.bezierCurveTo(x + o + 7, y + l * 0.3, x + o - 16, y + l * 0.6, x + o - 22, y + l); ctx.stroke(); } }      // 긁힌 자국
  });
  at('ivory', IVORY, (w, h) => wood(w, h, false));
  at('inside', '#2f271b', (w, h) => dirt(w, h, 0.6));
  at('plastic', '#b9b6aa', (w, h) => dirt(w, h, 0.7));
  at('charcoal', '#2b2b2c', (w, h) => speckle(ctx, w, h, rand, 900, '190,186,176', 0.14));
  at('glass', '#0b0c0e', (w, h) => { stains(ctx, w, h, rand, 5, '120,116,100', 90, 0.12); speckle(ctx, w, h, rand, 500, '200,196,184', 0.18); });
  at('coffee', '#4e3a26', (w, h) => {                                              // 말라붙은 커피: 가장자리로 갈수록 짙다
    const g = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.4); g.addColorStop(0, 'rgba(104,82,56,0.7)'); g.addColorStop(0.62, 'rgba(84,62,40,0.4)'); g.addColorStop(1, 'rgba(44,26,12,0.85)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); speckle(ctx, w, h, rand, 900, '30,18,8', 0.3);
  });
  at('oven', '#c3beb0', (w, h) => {                                                // 전자레인지 앞면: 왼쪽 문, 오른쪽 조작부
    ctx.fillStyle = '#17181a'; ctx.fillRect(14, 18, 352, h - 36);
    ctx.fillStyle = '#08090a'; ctx.fillRect(46, 54, 270, h - 108);
    ctx.fillStyle = 'rgba(150,146,134,0.22)'; for (let y = 60; y < h - 58; y += 7) for (let x = 52; x < 312; x += 7) { ctx.beginPath(); ctx.arc(x, y, 1.5, 0, 7); ctx.fill(); }      // 문 유리의 그물 무늬
    shade(46, 54, 270, h - 108, 316, h - 54, 'rgba(210,216,222,0.12)', 'rgba(210,216,222,0)');
    ctx.fillStyle = '#0c0f0e'; ctx.fillRect(388, 26, 100, 40);
    ctx.fillStyle = '#4a4a46'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `bold 15px ${KO_FONT}`;
    ['해동', '데우기', '우유', '간편조리'].forEach((s, i) => { const x = 388 + (i % 2) * 52, y = 80 + (i >> 1) * 32; ctx.fillStyle = '#a5a195'; ctx.fillRect(x, y, 48, 26); ctx.fillStyle = '#35342f'; ctx.fillText(s, x + 24, y + 14, 44); });
    for (const [y, r] of [[190, 28]]) { ctx.fillStyle = '#8c897e'; ctx.beginPath(); ctx.arc(438, y, r, 0, 7); ctx.fill(); ctx.strokeStyle = '#4c4a44'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#33322e'; ctx.fillRect(436, y - r + 3, 4, 16); }
    ctx.fillStyle = '#a5a195'; ctx.fillRect(388, 236, 100, 40); ctx.fillStyle = '#35342f'; ctx.font = `bold 19px ${KO_FONT}`; ctx.fillText('시작 / 정지', 438, 257, 92);
    dirt(w, h, 0.9);
  });
  at('white', '#d9d4c4', () => {}); at('metal', '#8b8d8c', () => {});                 // 서랍과 손잡이의 민무늬 색
  at('tray', '#b9b6aa', (w, h) => {                                                // 복합기 아래쪽: 용지함 두 칸
    for (const [y, t] of [[8, 74], [90, 74]]) {
      ctx.strokeStyle = 'rgba(30,28,24,0.9)'; ctx.lineWidth = 3; ctx.strokeRect(10, y, w - 20, t);
      ctx.fillStyle = '#26262a'; ctx.fillRect(w / 2 - 70, y + t - 30, 140, 20); ctx.fillStyle = '#6d6b63'; ctx.font = `bold 20px ${KO_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('A4', w - 44, y + 24);
    }
    dirt(w, h, 0.8);
  });
  at('panel', '#2b2b2c', (w, h) => {                                               // 복합기 조작부: 꺼진 화면과 버튼
    ctx.fillStyle = '#0a0d0e'; ctx.fillRect(16, 18, 150, 78); shade(16, 18, 150, 78, 166, 96, 'rgba(190,200,204,0.16)', 'rgba(190,200,204,0)');
    for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) { ctx.fillStyle = '#8f8c82'; ctx.beginPath(); ctx.ellipse(210 + k * 34, 28 + r * 24, 12, 8, 0, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#3f6b48'; ctx.beginPath(); ctx.arc(352, 44, 17, 0, 7); ctx.fill(); ctx.fillStyle = '#7c3028'; ctx.beginPath(); ctx.arc(352, 90, 13, 0, 7); ctx.fill();
    speckle(ctx, w, h, rand, 900, '190,186,176', 0.2);
  });
  return tex(c, { repeat: false });
}

// 계단실 방화문(firedoors.js)의 문짝 두 개와 CCTV 안내문. east 문짝은 경첩이 오른쪽, west는 왼쪽 (복도에서 볼 때)
export const FIRE_LEAF = { w: 1024, h: 1120, cells: { west: [0, 0, 508, 830], east: [512, 0, 508, 830], sign: [0, 836, 400, 282] } };
export function fireLeafTexture() {
  const { w: W, h: H, cells } = FIRE_LEAF, rand = rng(2093), [c, ctx] = canvas(W, H);
  const at = (name, draw) => { const [x, y, w, h] = cells[name]; ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.translate(x, y); draw(w, h); ctx.restore(); };
  const blob = (x, y, r, sq) => { ctx.beginPath(); for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2, q = r * (0.5 + rand() * 0.8); ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * sq); } ctx.closePath(); ctx.fill(); };
  for (const name of ['west', 'east']) at(name, (w, h) => {
    ctx.fillStyle = '#c9c2ac'; ctx.fillRect(0, 0, w, h);
    stains(ctx, w, h, rand, 14, '120,104,70', 190, 0.13);
    stains(ctx, w, h, rand, 7, '84,78,62', 120, 0.12);
    const g = ctx.createLinearGradient(0, h * 0.72, 0, h);                       // 아래쪽 물때
    g.addColorStop(0, 'rgba(74,58,34,0)'); g.addColorStop(1, 'rgba(66,48,26,0.5)');
    ctx.fillStyle = g; ctx.fillRect(0, h * 0.72, w, h * 0.28);
    const free = name === 'west' ? w - 32 : 32;                                 // 손잡이 둘레의 손때
    const hand = ctx.createRadialGradient(free, h * 0.55, 20, free, h * 0.55, 150);
    hand.addColorStop(0, 'rgba(60,50,34,0.2)'); hand.addColorStop(1, 'rgba(60,50,34,0)');
    ctx.fillStyle = hand; ctx.fillRect(0, h * 0.4, w, h * 0.35);
    for (let i = 0; i < 9; i++) {                                               // 허리 높이에 부딪혀 벗겨진 칠
      const x = 30 + rand() * (w - 60), y = h * (0.47 + rand() * 0.11), r = 3 + rand() * 9;
      ctx.fillStyle = 'rgba(232,226,208,0.8)'; blob(x, y, r * 1.35, 0.8);
      ctx.fillStyle = rand() < 0.6 ? '#7d7c70' : '#6d5136'; blob(x, y, r, 0.8);
    }
    for (let i = 0; i < 16; i++) {                                              // 바닥에서 올라온 녹
      const x = rand() * w, y = h - rand() * rand() * 70, r = 4 + rand() * 13;
      ctx.fillStyle = `rgba(${96 + rand() * 40 | 0},${54 + rand() * 16 | 0},26,${0.35 + rand() * 0.4})`; blob(x, y, r, 0.6);
    }
    for (let i = 0; i < 7; i++) {                                               // 흘러내린 자국
      const x = rand() * w, y = rand() * h * 0.4, l = 80 + rand() * 260, s = ctx.createLinearGradient(0, y, 0, y + l);
      s.addColorStop(0, 'rgba(98,76,44,0.26)'); s.addColorStop(1, 'rgba(98,76,44,0)');
      ctx.fillStyle = s; ctx.fillRect(x, y, 2 + rand() * 5, l);
    }
    ctx.lineCap = 'round';
    for (let i = 0; i < 22; i++) {                                              // 긁힌 자국
      const x = rand() * w, y = h * (0.35 + rand() * 0.6), a = (rand() - 0.5) * 0.9, l = 10 + rand() * 60;
      ctx.strokeStyle = rand() < 0.5 ? 'rgba(80,72,56,0.35)' : 'rgba(236,230,214,0.35)'; ctx.lineWidth = 0.8 + rand();
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    }
    speckle(ctx, w, h, rand, 1400, '60,50,34', 0.16, 1.3);
    ctx.strokeStyle = 'rgba(70,62,46,0.4)'; ctx.lineWidth = 3; ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
  });
  at('sign', (w, h) => {
    ctx.fillStyle = '#ddd8c9'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1b1b1c'; ctx.lineWidth = 22; ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.fillStyle = '#1b1b1c';                                                  // 카메라 그림
    ctx.fillRect(42, 48, 9, 74); ctx.fillRect(42, 92, 34, 9);
    ctx.save(); ctx.translate(112, 84); ctx.rotate(0.2);
    ctx.beginPath(); ctx.moveTo(-54, -20); ctx.quadraticCurveTo(0, -44, 58, -14); ctx.lineTo(58, 2); ctx.lineTo(-42, 20); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(34, 16, 17, 21, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#ddd8c9'; ctx.beginPath(); ctx.ellipse(36, 17, 9, 12, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#1b1b1c'; ctx.beginPath(); ctx.arc(38, 18, 5, 0, 7); ctx.fill(); ctx.restore();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#a8382c'; ctx.font = `bold 62px ${KO_FONT}`; ctx.fillText('CCTV', 278, 96, 170);
    ctx.fillStyle = '#1b1b1c'; ctx.font = `bold 58px ${KO_FONT}`; ctx.fillText('녹화중입니다', w / 2, 192, w - 76);
    peelOff(ctx, w, h, 'cctv');
    stains(ctx, w, h, rand, 5, '128,98,48', 130, 0.24);
    speckle(ctx, w, h, rand, 200, '70,56,34', 0.2, 1.4);
  });
  return tex(c, { repeat: false });
}

// ── 4층 복도 끝 (corridorend.js) ──
// 계단 방화문 옆 벽의 칠. 한 장 = 문 왼쪽 끝부터 기둥까지. door = 문틀 오른쪽 끝이 놓이는 자리 (m)
export const END_WALL = { w: 8.9, h: 2.7, door: 2.95 };
export function endWallTexture() {
  const { w: W, h: H, door: D } = END_WALL, w = 2560, h = 776, [c, ctx] = canvas(w, h), rand = rng(4111), K = w / W;
  const Yp = (y) => H - y, WHITE = '#c9c5b6', BLUE = '#7690ab', GREY = '#aeaba2', LOW = '#9e9ea1', BROWN = '#6b675f';
  ctx.save(); ctx.scale(K, h / H);
  const fill = (x0, x1, y0, y1, col) => { ctx.fillStyle = col; ctx.fillRect(x0, Yp(y1), x1 - x0, y1 - y0); };
  fill(0, W, 0, H, WHITE);
  fill(0, D + 1.2, 0, H, BLUE);
  fill(D + 1.31, D + 1.99, 1.82, H, BROWN); fill(D + 1.31, D + 1.99, 0, 1.7, BLUE);
  fill(D + 2.11, W, 1.82, H, GREY); fill(D + 2.11, W, 0, 1.7, LOW);
  // 계단 그림: 둥근 네모 안에 내려가는 계단
  ctx.strokeStyle = WHITE; ctx.lineWidth = 0.026; ctx.lineJoin = 'miter';
  const X = D + 0.27, S = 0.43, y = Yp(1.98), r = 0.05;
  ctx.beginPath(); ctx.moveTo(X + r, y); ctx.arcTo(X + S, y, X + S, y + S, r); ctx.arcTo(X + S, y + S, X, y + S, r); ctx.arcTo(X, y + S, X, y, r); ctx.arcTo(X, y, X + S, y, r); ctx.closePath(); ctx.stroke();
  ctx.lineWidth = 0.028; ctx.beginPath(); ctx.moveTo(X + 0.11, y + 0.07);
  for (let i = 0; i < 4; i++) { ctx.lineTo(X + 0.11 + i * 0.054, y + 0.115 + i * 0.066); ctx.lineTo(X + 0.164 + i * 0.054, y + 0.115 + i * 0.066); }
  ctx.lineTo(X + 0.326, y + 0.36); ctx.stroke();
  ctx.restore();
  // 세월: 누렇게 뜬 색, 얼룩, 흘러내린 자국, 바닥 쪽 때
  ctx.fillStyle = 'rgba(150,130,80,0.14)'; ctx.fillRect(0, 0, w, h);
  stains(ctx, w, h, rand, 60, '96,86,60', 230, 0.17);
  stains(ctx, w, h, rand, 22, '226,220,200', 150, 0.1);
  stains(ctx, w, h, rand, 10, '70,80,56', 140, 0.16);
  for (let i = 0; i < 46; i++) {
    const x = (i < 30 ? [D + 0.9, D + 2.9, D + 4.7, 1.2][i % 4] + (rand() - 0.5) * 1.1 : rand() * W) * K, l = (0.25 + rand() * rand() * 2) * K, a = 0.1 + rand() * 0.2;
    const g = ctx.createLinearGradient(0, 0, 0, l); g.addColorStop(0, `rgba(84,64,34,${a})`); g.addColorStop(0.7, `rgba(84,64,34,${a * 0.6})`); g.addColorStop(1, 'rgba(84,64,34,0)');
    ctx.fillStyle = g; ctx.fillRect(x, 0, 4 + rand() * 24, l);
  }
  for (const [a, b, t] of [[0.7, 1, 0.42], [0.1, 0, 0.3]]) { const g = ctx.createLinearGradient(0, h * a, 0, h * b); g.addColorStop(0, 'rgba(56,46,30,0)'); g.addColorStop(1, `rgba(56,46,30,${t})`); ctx.fillStyle = g; ctx.fillRect(0, h * Math.min(a, b), w, h * Math.abs(a - b)); }
  ctx.save(); ctx.scale(K, h / H);
  for (let i = 0; i < 60; i++) {
    const x = rand() * W, y = 1.1 + rand() * 1.4, l = 0.05 + rand() * rand() * 0.8;
    ctx.strokeStyle = rand() < 0.7 ? `rgba(50,46,40,${0.1 + rand() * 0.22})` : `rgba(226,222,208,${0.1 + rand() * 0.2})`; ctx.lineWidth = 0.002 + rand() * 0.004;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + l, y + (rand() - 0.5) * 0.08); ctx.stroke();
  }
  // 벗겨진 칠: 복도의 다른 벽과 같은 모양 (들뜬 그늘, 밝은 회반죽, 깊은 곳은 시멘트)
  const peel = (x, y, r, sq, deep) => {
    const s = Math.floor(rand() * 1e9), shape = (k, d = 0) => raggedPath(ctx, x + d * 0.6, y + d, r * k, r * k * sq, rng(s), 0.3);
    shape(1.02, 0.011); ctx.fillStyle = 'rgba(40,34,24,0.45)'; ctx.fill();
    shape(1); ctx.fillStyle = '#c9c1aa'; ctx.fill(); ctx.strokeStyle = 'rgba(92,82,62,0.6)'; ctx.lineWidth = 0.004; ctx.stroke();
    if (!deep) return;
    raggedPath(ctx, x + r * 0.1, y, r * 0.62, r * 0.62 * sq, rand, 0.34); ctx.fillStyle = '#9a9587'; ctx.fill(); ctx.strokeStyle = 'rgba(74,68,56,0.5)'; ctx.stroke();
  };
  for (const [x, y, r, sq, deep, bits] of [[D + 0.95, 2.42, 0.27, 0.7, 1, 9], [D + 1.62, 0.95, 0.13, 1.5, 0, 6], [D + 1.5, 0.2, 0.16, 0.8, 0, 4], [D + 3.65, 0.22, 0.3, 0.6, 1, 8], [D + 3.95, 1.5, 0.2, 0.8, 1, 9], [D + 5.4, 2.42, 0.24, 0.6, 0, 6], [1.7, 0.16, 0.3, 0.6, 1, 6]]) {
    for (let i = 0; i < bits; i++) { const a = rand() * 6.3, d = r * (1.2 + rand() * 1.5); peel(x + Math.cos(a) * d, y + Math.sin(a) * d * sq, 0.012 + rand() * rand() * 0.07, 0.5 + rand() * 1.2, 0); }
    peel(x, y, r, sq, deep);
  }
  ctx.restore();
  speckle(ctx, w, h, rand, 40000, '0,0,0', 0.08);
  speckle(ctx, w, h, rand, 9000, '255,255,255', 0.06);
  return tex(c, { repeat: false });
}

// 앞면 그림·안내문과, 색칠할 물건에 쓰는 색 칸
const END_COLORS = { white: '#a6a090', black: '#1d1d1e', red: '#561c16', blue: '#294656', green: '#4a5227', orange: '#6f4c1f', navy: '#1a2934', cobalt: '#222f52', beige: '#978b6c', grey: '#8d8d88', mop: '#1f2a4c' };
export const END_SHEET = { w: 1536, h: 1024, cells: {
  hydrant: [0, 0, 480, 800], extinguisher: [484, 0, 180, 426], extsign: [484, 430, 150, 200], label: [484, 634, 180, 100], speaker: [484, 738, 110, 110],
  plan: [668, 0, 460, 336], crate: [668, 340, 300, 160], tag: [972, 340, 120, 50], cabinet: [1132, 0, 400, 536],
  bin_green: [668, 504, 204, 210], bin_white: [876, 504, 204, 210], bin_blue: [668, 718, 204, 210], bin_red: [876, 718, 204, 210],
  ...Object.fromEntries(Object.keys(END_COLORS).map((k, i) => [k, [1088 + (i % 4) * 110, 544 + Math.floor(i / 4) * 150, 106, 146]])),
} };
export function endSheetTexture() {
  const { w: W, h: H, cells } = END_SHEET, rand = rng(4112), [c, ctx] = canvas(W, H);
  const at = (name, draw) => { const [x, y, w, h] = cells[name]; ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.translate(x, y); draw(w, h); ctx.restore(); };
  const text = (s, x, y, size, col, max, bold = true) => { ctx.fillStyle = col; ctx.font = `${bold ? 'bold ' : ''}${size}px ${KO_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y, max); };
  const grime = (w, h, k = 1) => {
    stains(ctx, w, h, rand, 9, '84,68,40', Math.max(w, h) * 0.45, 0.2 * k);
    const g = ctx.createLinearGradient(0, h * 0.55, 0, h); g.addColorStop(0, 'rgba(46,36,22,0)'); g.addColorStop(1, `rgba(46,36,22,${Math.min(0.72, 0.5 * k)})`); ctx.fillStyle = g; ctx.fillRect(0, h * 0.55, w, h * 0.45);
    for (let i = 0; i < w * h / 5000; i++) { ctx.strokeStyle = rand() < 0.6 ? 'rgba(30,26,20,0.28)' : 'rgba(225,220,205,0.22)'; ctx.lineWidth = 0.6 + rand(); const x = rand() * w, y = rand() * h; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - 0.5) * 50, y + (rand() - 0.5) * 26); ctx.stroke(); }
    speckle(ctx, w, h, rand, w * h / 90, '0,0,0', 0.16, 1.4);
  };
  for (const [k, col] of Object.entries(END_COLORS)) at(k, (w, h) => { ctx.fillStyle = col; ctx.fillRect(0, 0, w, h); grime(w, h, k === 'black' ? 0.3 : 1.2); });
  const steel = (w, h) => {
    ctx.fillStyle = '#85837d'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y++) { ctx.fillStyle = rand() < 0.5 ? `rgba(255,255,255,${rand() * 0.07})` : `rgba(0,0,0,${rand() * 0.09})`; ctx.fillRect(0, y, w, 1); }
    const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgba(230,228,220,0.12)'); g.addColorStop(0.5, 'rgba(40,38,34,0.16)'); g.addColorStop(1, 'rgba(230,228,220,0.06)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  };
  const seam = (x, y, w, h) => { ctx.strokeStyle = 'rgba(24,22,20,0.8)'; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h); ctx.strokeStyle = 'rgba(226,224,216,0.35)'; ctx.lineWidth = 1.2; ctx.strokeRect(x + 2.5, y + 2.5, w, h); };
  const brass = (s, x, y, size) => { text(s, x + 2, y + 3, size, 'rgba(18,16,12,0.7)'); text(s, x, y, size, '#8f7a40'); };
  const rust = (w, h, n) => { for (let i = 0; i < n; i++) { const x = rand() * w, y = h - rand() * rand() * h * 0.3, r = 3 + rand() * 12; ctx.fillStyle = `rgba(${92 + rand() * 36 | 0},52,24,${0.25 + rand() * 0.4})`; raggedPath(ctx, x, y, r, r * 0.7, rand, 0.3); ctx.fill(); } };
  at('hydrant', (w, h) => {
    steel(w, h); seam(14, 12, w - 28, 152); seam(14, 184, w - 28, h - 198);
    ctx.fillStyle = '#1a1918';                                                   // 스피커 구멍
    for (let k = 0; k < 5; k++) for (let i = 0, n = k ? k * 7 : 1; i < n; i++) { const a = i / n * Math.PI * 2; ctx.beginPath(); ctx.arc(382 + Math.cos(a) * k * 9, 88 + Math.sin(a) * k * 9, 2.2, 0, 7); ctx.fill(); }
    // 소화전 사용방법
    ctx.save(); ctx.translate(26, 196);  ctx.fillStyle = '#cfc9b8'; ctx.fillRect(0, 0, 160, 124); ctx.fillStyle = '#9c2620'; ctx.fillRect(3, 3, 154, 26); text('소화전 사용방법', 80, 17, 18, '#e2dccb', 140);
    for (let i = 0; i < 4; i++) { const y = 33 + i * 22; ctx.fillStyle = '#9c2620'; ctx.fillRect(3, y, 20, 20); text(i + 1, 13, y + 11, 17, '#e2dccb'); ctx.fillStyle = 'rgba(50,46,40,0.75)'; for (let k = 0; k < 3; k++) ctx.fillRect(28, y + 3 + k * 6, 70 + rand() * 24, 2.4); ctx.strokeStyle = 'rgba(90,40,34,0.8)'; ctx.lineWidth = 1.5; ctx.strokeRect(131, y + 2, 22, 16); ctx.beginPath(); ctx.arc(142, y + 10, 5, 0, 7); ctx.stroke(); }
    peelOff(ctx, 160, 124, 'howto');
    ctx.restore();
    brass('소', 250, 372, 56); brass('화', 250, 500, 56); brass('전', 250, 628, 56);
    brass('방', 140, 712, 48); brass('수', 246, 712, 48); brass('구', 352, 712, 48);
    grime(w, h, 0.8); rust(w, h, 26);
  });
  at('extinguisher', (w, h) => { steel(w, h); seam(8, 8, w - 16, h - 16); brass('소', 112, 90, 44); brass('화', 112, 208, 44); brass('기', 112, 326, 44); grime(w, h, 0.8); rust(w, h, 9); });
  at('extsign', (w, h) => {
    ctx.fillStyle = '#cdc6b4'; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = '#99261f'; ctx.lineWidth = 5; ctx.strokeRect(4, 4, w - 8, h - 8);
    text('소화기', w / 2, 42, 44, '#99261f', w - 24); ctx.fillStyle = '#99261f'; ctx.fillRect(12, 78, w - 24, 108);
    ctx.fillStyle = '#cdc6b4'; ctx.beginPath(); ctx.moveTo(63, 88); ctx.lineTo(87, 88); ctx.lineTo(87, 138); ctx.lineTo(104, 138); ctx.lineTo(75, 178); ctx.lineTo(46, 138); ctx.lineTo(63, 138); ctx.closePath(); ctx.fill();
    for (const x of [28, 122]) { ctx.beginPath(); ctx.ellipse(x, 124, 11, 22, 0, 0, 7); ctx.fill(); ctx.fillRect(x - 5, 92, 10, 12); }
    grime(w, h, 0.7);
    peelOff(ctx, w, h, 'extsign');
  });
  at('label', (w, h) => { ctx.fillStyle = '#4a4b4c'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = 'rgba(190,190,184,0.6)'; for (let i = 0; i < 7; i++) ctx.fillRect(8, 10 + i * 7, 90 + rand() * 30, 2); for (let i = 0; i < 4; i++) ctx.fillRect(12 + i * 28, 66, 22, 24); ctx.fillStyle = '#23261f'; ctx.beginPath(); ctx.arc(154, 26, 9, 0, 7); ctx.fill(); ctx.fillStyle = '#c4c0b2'; ctx.fillRect(148, 50, 12, 38); grime(w, h, 0.6); });
  at('speaker', (w, h) => { ctx.fillStyle = END_COLORS.white; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#2a2927'; for (let k = 0; k < 6; k++) for (let i = 0, n = k ? k * 7 : 1; i < n; i++) { const a = i / n * Math.PI * 2 + k * 0.2; ctx.beginPath(); ctx.arc(w / 2 + Math.cos(a) * k * 9.5, h / 2 + Math.sin(a) * k * 9.5, 2.4, 0, 7); ctx.fill(); } });
  at('tag', (w, h) => { ctx.fillStyle = '#c9c4b3'; ctx.fillRect(0, 0, w, h); text('4F-C', w / 2, h / 2 + 2, 32, '#26241f'); });
  at('plan', (w, h) => {                                                         // 피난안내도 (파란 틀)
    ctx.fillStyle = '#cdcabc'; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = '#2c5a94'; ctx.lineWidth = 14; ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = '#26406f'; ctx.fillRect(12, h - 42, w - 24, 26);
    text('4층 피난안내도', 276, 42, 32, '#27365c', 300);
    ctx.fillStyle = 'rgba(48,52,62,0.65)'; for (let b = 0; b < 2; b++) { ctx.fillRect(28, 60 + b * 108, 66, 13); for (let i = 0; i < 6; i++) ctx.fillRect(28, 82 + b * 108 + i * 12, 58 + rand() * 34, 2.6); }
    ctx.strokeStyle = '#2b2d33'; ctx.lineWidth = 2.4;
    for (let i = 0; i < 11; i++) ctx.strokeRect(140 + i * 26, 214, 26, 30);          // 교실 줄
    ctx.strokeRect(140, 196, 286, 18); for (const x of [150, 246, 300, 398]) ctx.strokeRect(x, 172, 28, 24);
    ctx.strokeRect(238, 76, 22, 120); ctx.strokeRect(260, 76, 40, 50); ctx.strokeRect(300, 76, 104, 62); ctx.beginPath(); ctx.moveTo(300, 76); ctx.lineTo(404, 138); ctx.moveTo(404, 76); ctx.lineTo(300, 138); ctx.stroke();
    ctx.strokeStyle = '#a8322a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(150, 205); ctx.lineTo(416, 205); ctx.moveTo(249, 205); ctx.lineTo(249, 84); ctx.stroke();
    ctx.fillStyle = '#2d6b3a'; ctx.beginPath(); ctx.arc(408, 208, 8, 0, 7); ctx.fill();
    text('● 현위치   → 피난방향   △ 소화기', 284, 268, 15, '#33343a', 290, false);
    grime(w, h, 0.9);
  });
  at('cabinet', (w, h) => {
    ctx.fillStyle = END_COLORS.beige; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { ctx.fillStyle = `rgba(${rand() < 0.6 ? '120,98,60' : '220,208,176'},${rand() * 0.13})`; ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 60 + rand() * 260); }
    ctx.fillStyle = 'rgba(28,22,14,0.85)'; ctx.fillRect(w * 0.44 - 1.5, 0, 3, h - 30); ctx.fillRect(0, h - 32, w, 3);
    grime(w, h, 1.5);
    for (let i = 0; i < 9; i++) { const x = rand() < 0.5 ? rand() * w : w * 0.44 + (rand() - 0.5) * 16, y = h - 34 - rand() * rand() * 160, r = 3 + rand() * 9; raggedPath(ctx, x, y, r * 0.7, r, rand, 0.3); ctx.fillStyle = '#6e5436'; ctx.fill(); }     // 벗겨진 시트지
  });
  at('crate', (w, h) => {
    ctx.fillStyle = END_COLORS.orange; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(34,20,4,0.88)'; for (let y = 34; y < h - 18; y += 13) for (let x = 14 + (y % 2) * 6; x < w - 14; x += 13) if (Math.abs(x - w / 2) > 38 || y > 112) ctx.fillRect(x, y, 7.5, 7.5);
    ctx.fillStyle = 'rgba(90,52,6,0.5)'; ctx.fillRect(0, 24, w, 4); for (const x of [58, w - 62]) ctx.fillRect(x, 24, 4, h); grime(w, h, 1.5);
  });
  const icon = { green: 'Paper', white: 'Vinyl', blue: 'Can', red: 'Plastic' };
  for (const [k, name] of Object.entries(icon)) at(`bin_${k}`, (w, h) => {
    ctx.fillStyle = END_COLORS[k]; ctx.fillRect(0, 0, w, h);
    const ink = k === 'white' ? '#26241f' : 'rgba(20,20,20,0.85)'; ctx.strokeStyle = ink; ctx.lineWidth = 3.5; ctx.strokeRect(80, 80, 44, 44); ctx.lineWidth = 2.6; ctx.beginPath();
    if (k === 'green') { ctx.moveTo(87, 108); ctx.lineTo(103, 116); ctx.lineTo(118, 104); ctx.lineTo(102, 97); ctx.closePath(); ctx.moveTo(92, 96); ctx.lineTo(104, 87); ctx.lineTo(113, 95); }
    else if (k === 'white') { ctx.moveTo(91, 88); ctx.lineTo(94, 100); ctx.lineTo(88, 116); ctx.lineTo(116, 116); ctx.lineTo(110, 100); ctx.lineTo(113, 88); ctx.moveTo(98, 88); ctx.arc(102, 90, 6, Math.PI, 0, true); }
    else { ctx.rect(88, 97, 11, 18); ctx.moveTo(108, 86); ctx.lineTo(114, 86); ctx.lineTo(114, 94); ctx.lineTo(118, 101); ctx.lineTo(118, 116); ctx.lineTo(105, 116); ctx.lineTo(105, 101); ctx.lineTo(108, 94); ctx.closePath(); }
    ctx.stroke(); text(name, 102, 137, 14, ink); ctx.fillStyle = ink; ctx.fillRect(84, 147, 36, 2.5);
    grime(w, h, 1.6);
  });
  return tex(c, { repeat: false });
}

// 화장실 앞에 쓰는 그림들 (restroom.js): 유리문의 유리(붙은 종이까지), 표지판, 안내문, 점자 블록, 청소실 타일. 칸 이름은 REST_SHEET.cells
export const REST_SHEET = { w: 1536, h: 1280, cells: {
  ...Object.fromEntries(['dark1', 'dark2', 'frost1', 'frost2', 'frost0'].map((k, i) => [k, [i * 304, 0, 300, 700]])),
  topdark: [0, 704, 300, 90], topfrost: [304, 704, 300, 90], steel: [608, 704, 300, 90], notice: [912, 704, 130, 90], tact: [1046, 704, 90, 90], band: [1140, 704, 90, 90], picto: [1234, 704, 60, 90], pale: [1298, 704, 60, 90], ceramic: [1362, 704, 80, 90], mud: [1446, 704, 90, 90],
  plateW: [0, 798, 400, 150], plateM: [404, 798, 400, 150], signW: [808, 798, 400, 150], yellow: [1212, 798, 160, 150], rubber: [1376, 798, 160, 150], signM: [954, 952, 400, 150],
  marble: [0, 952, 620, 326], floor: [624, 952, 326, 326],
} };
export function restSheetTexture() {
  const { w: W, h: H, cells } = REST_SHEET, [c, ctx] = canvas(W, H), rand = rng(8213);
  const at = (name, base, draw, dirt = 1) => {
    const [x, y, w, h] = cells[name]; ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.translate(x, y); ctx.fillStyle = base; ctx.fillRect(0, 0, w, h); draw?.(w, h);
    if (dirt) {
      stains(ctx, w, h, rand, 8, '64,50,30', Math.max(w, h) * 0.4, 0.2 * dirt); speckle(ctx, w, h, rand, w * h / 110, '0,0,0', 0.14 * dirt, 1.4);
      for (let i = 0; i < w * h / 7000; i++) { ctx.strokeStyle = rand() < 0.55 ? 'rgba(20,18,16,0.24)' : 'rgba(225,222,210,0.2)'; ctx.lineWidth = 0.6 + rand(); const a = rand() * w, b = rand() * h; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(a + (rand() - 0.5) * 60, b + (rand() - 0.5) * 18); ctx.stroke(); }
    }
    ctx.restore();
  };
  const text = (s, x, y, size, col, max) => { ctx.fillStyle = col; ctx.font = `bold ${size}px ${KO_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y, max); };
  const person = (x, y, h, col, skirt) => {                                              // 화장실 그림 표시. (x, y) = 머리 꼭대기
    const u = h / 10; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y + u, u, 0, 7); ctx.fill(); ctx.beginPath();
    for (const [a, b] of skirt ? [[-1.1, 2.3], [1.1, 2.3], [2.5, 6.8], [1, 6.8], [1, 10], [-1, 10], [-1, 6.8], [-2.5, 6.8]] : [[-1.8, 2.3], [1.8, 2.3], [1.8, 6.2], [1.1, 6.2], [1.1, 10], [-1.1, 10], [-1.1, 6.2], [-1.8, 6.2]]) ctx.lineTo(x + a * u, y + b * u);
    ctx.fill();
  };
  const ban = (x, y, r, col = '#a03028') => {                                            // 금연 표시
    ctx.fillStyle = '#26221f'; ctx.fillRect(x - r * 0.62, y - r * 0.1, r * 1.1, r * 0.24);
    ctx.strokeStyle = col; ctx.lineWidth = r * 0.2; ctx.beginPath(); ctx.arc(x, y, r * 0.88, 0, 7); ctx.moveTo(x - r * 0.62, y - r * 0.62); ctx.lineTo(x + r * 0.62, y + r * 0.62); ctx.stroke();
  };
  const paper = (x, y, w, h, tilt, col, draw) => {                                       // 유리에 붙인 종이
    ctx.save(); ctx.translate(x, y); ctx.rotate(tilt); ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(2, 3, w, h); ctx.fillStyle = col; ctx.fillRect(0, 0, w, h); draw(w, h);
    ctx.fillStyle = 'rgba(96,78,44,0.16)'; ctx.fillRect(0, h * 0.55, w, h * 0.45); ctx.restore();
  };
  const drool = (w, h, n, rgb, a) => { for (let i = 0; i < n; i++) { const x = rand() * w, l = h * (0.2 + rand() * 0.75), t = 2 + rand() * 12, g = ctx.createLinearGradient(0, 0, 0, l); g.addColorStop(0, `rgba(${rgb},${a * (0.4 + rand() * 0.6)})`); g.addColorStop(1, `rgba(${rgb},0)`); ctx.fillStyle = g; ctx.fillRect(x, 0, t, l); } };
  const smear = (w, h, y, n, rgb) => { for (let i = 0; i < n; i++) { const x = w * (0.1 + rand() * 0.8), q = y + (rand() - 0.5) * h * 0.3; ctx.strokeStyle = `rgba(${rgb},${0.05 + rand() * 0.08})`; ctx.lineWidth = 8 + rand() * 16; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, q); ctx.quadraticCurveTo(x + (rand() - 0.5) * 90, q + 30 + rand() * 50, x + (rand() - 0.5) * 70, q + 70 + rand() * 90); ctx.stroke(); } };
  const film = (rgb) => (w, h) => { drool(w, h, 16, rgb, 0.11); smear(w, h, h * 0.5, 9, rgb); const g = ctx.createLinearGradient(0, h * 0.7, 0, h); g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(1, `rgba(${rgb},0.2)`); ctx.fillStyle = g; ctx.fillRect(0, h * 0.7, w, h * 0.3); };
  const night = film('150,142,120'), milk = film('74,62,40');
  const small = (w, h, y, lines, col = 'rgba(40,38,36,0.75)') => { ctx.fillStyle = col; for (let i = 0; i < lines; i++) ctx.fillRect(w * 0.08, y + i * 9, w * (0.6 + rand() * 0.24), 3); };
  const nosmoke = (x, y, tilt) => paper(x, y, 124, 86, tilt, '#c9c5b8', (w, h) => { text('금연구역', w / 2, 30, 29, '#94302a', w - 10); small(w, h, 56, 2); });
  const smoking = (x, y) => { ban(x, y, 19, '#8c3a34'); text('NO SMOKING', x + 62, y - 12, 13, 'rgba(150,60,52,0.9)', 80); text('본 건물은', x + 62, y + 3, 11, 'rgba(150,150,150,0.8)'); text('금연 건물입니다', x + 62, y + 16, 11, 'rgba(150,150,150,0.8)'); };
  at('dark1', '#232a30', (w, h) => { night(w, h); paper(108, 196, 116, 82, 0.03, '#cbc7ba', (a, b) => { text('여교사', a / 2, 28, 28, '#94302a'); text('화장실', a / 2, 58, 25, '#26262a'); }); smoking(120, 312); });
  at('dark2', '#20262c', (w, h) => {
    night(w, h); nosmoke(112, 160, -0.015);
    paper(110, 252, 122, 84, 0.02, '#c9c5b8', (a, b) => { ban(a / 2, 29, 22); ctx.fillStyle = '#8f2d27'; ctx.fillRect(0, b - 28, a, 28); text('흡연금지구역', a / 2, b - 14, 16, '#ddd6c8'); }); smoking(118, 366);
  });
  at('frost1', '#a9b0a8', (w, h) => {
    milk(w, h); nosmoke(62, 236, 0.02); ban(104, 350, 17); small(118, 0, 340, 3); 
    paper(96, 380, 104, 116, -0.02, '#b39a34', (a, b) => { ctx.fillStyle = '#c9c3ae'; ctx.fillRect(8, 40, a - 16, b - 50); text('바른 사용', a / 2, 22, 19, '#26221a'); small(a, b, 52, 6); });
  });
  at('frost2', '#a4aca6', (w, h) => { milk(w, h); smoking(110, 210); paper(150, 330, 74, 52, 0.02, '#a98f3a', (a, b) => small(a, b, 12, 4)); });
  at('frost0', '#a8afa8', milk);
  at('topdark', '#262d33', (w, h) => drool(w, h, 5, '150,142,120', 0.12)); at('topfrost', '#9ea69f', (w, h) => drool(w, h, 7, '74,62,40', 0.2));
  at('steel', '#928f89', (w, h) => { for (let y = 0; y < h; y++) { ctx.fillStyle = rand() < 0.5 ? `rgba(255,255,255,${rand() * 0.09})` : `rgba(0,0,0,${rand() * 0.11})`; ctx.fillRect(0, y, w, 1); } }, 0.6);
  at('notice', '#cdc9bd', (w, h) => { text('물은 내려도', w / 2, 32, 19, '#2a2a2c'); text('물', w / 2 - 44, 32, 19, '#2f5688'); text('양심은 내리지 맙시다', w / 2, 58, 14, '#2a2a2c', w - 8); }, 0.8);
  at('tact', '#a8883a', (w, h) => { for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) { const a = (x + 0.5) * w / 6, b = (y + 0.5) * h / 6; ctx.fillStyle = 'rgba(50,36,8,0.55)'; ctx.beginPath(); ctx.arc(a + 1, b + 1.4, 4.6, 0, 7); ctx.fill(); ctx.fillStyle = '#c9a850'; ctx.beginPath(); ctx.arc(a, b, 4, 0, 7); ctx.fill(); } }, 1.3);
  at('band', '#8ea3b3'); at('picto', '#5f7284', null, 0.6); at('pale', '#c4c6c2', null, 0.6); at('ceramic', '#c2c2bc', (w, h) => drool(w, h, 5, '104,84,46', 0.3), 0.5); at('mud', '#4a4136'); at('rubber', '#23211f', null, 0.4);
  at('yellow', '#b8921c', (w, h) => { ctx.strokeStyle = 'rgba(40,30,8,0.45)'; ctx.lineWidth = 3; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(w * 0.2, h * (0.3 + i * 0.13)); ctx.lineTo(w * 0.8, h * (0.26 + i * 0.13)); ctx.stroke(); } }, 1.6);
  for (const [k, name, sub, col, skirt] of [['plateW', '교직원화장실', 'RESTROOM(W)', '#97324a', true], ['plateM', '교직원화장실', 'RESTROOM(M)', '#3c5f8c', false], ['signW', '화장실', 'RESTROOM(W)', '#97324a', true], ['signM', '화장실', 'RESTROOM(M)', '#3c5f8c', false]]) at(k, '#b9b7ad', (w, h) => {
    ctx.fillStyle = '#3f5a33'; ctx.fillRect(0, 0, w * 0.42, 22); ctx.fillStyle = '#8f5a34'; ctx.fillRect(w * 0.42, 0, w * 0.58, 22); ctx.fillStyle = '#4c7f93'; ctx.fillRect(0, h - 7, w, 7);
    person(58, 36, 92, col, skirt); text(name, 236, 74, name.length > 4 ? 47 : 58, '#1f1f22', 288); text(sub, 236, 116, 18, '#3a3a3c');
  });
  at('marble', '#9b8f86', (w, h) => {                                                    // 청소실 벽: 가로로 긴 대리석 무늬 타일과 검은 띠 (폭 1.6 m, 높이 2.7 m)
    for (let y = 0; y < 9; y++) for (let x = -1; x < 3; x++) { const v = rand() * 12 - 6; ctx.fillStyle = `rgb(${156 + v},${145 + v},${137 + v})`; ctx.fillRect(x * w / 2.67 + 1.5, y * h / 9 + 1.5, w / 2.67 - 3, h / 9 - 3); }
    for (let i = 0; i < 26; i++) { ctx.strokeStyle = `rgba(214,206,198,${0.1 + rand() * 0.2})`; ctx.lineWidth = 0.8 + rand() * 1.4; const x = rand() * w, y = rand() * h; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 40, y + (rand() - 0.5) * 30, x + 60 + rand() * 60, y + (rand() - 0.5) * 34); ctx.stroke(); }
    ctx.fillStyle = '#2a292c'; ctx.fillRect(0, h * 0.4, w, 5); drool(w, h, 12, '70,54,30', 0.24); const g = ctx.createLinearGradient(0, h * 0.7, 0, h); g.addColorStop(0, 'rgba(34,26,14,0)'); g.addColorStop(1, 'rgba(34,26,14,0.55)'); ctx.fillStyle = g; ctx.fillRect(0, h * 0.7, w, h * 0.3);
  });
  at('floor', '#2c2723', (w, h) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const v = rand() * 14 - 7; ctx.fillStyle = `rgb(${92 + v},${82 + v},${71 + v})`; ctx.fillRect(x * w / 4 + 2, y * h / 4 + 2, w / 4 - 4, h / 4 - 4); } stains(ctx, w, h, rand, 10, '20,16,10', 120, 0.5); }, 1.5);
  return tex(c, { repeat: false });
}

// 미술실에 쓰는 그림들 (artroom.js): 대리석 무늬 책상, 그림이 잔뜩 붙은 칠판, 종이 상자로 만든 비행기, 흑백 그림, 줄무늬 블라인드. 칸 이름은 STUDIO_SHEET.cells
export const PLANE = { w: 4.3, h: 0.79, pts: [[0, 0.3], [0.05, 0.15], [0.12, 0.08], [0.24, 0], [3.35, 0], [4.02, 0.2], [4.3, 0.24], [4.27, 0.33], [4.16, 0.38], [4.2, 0.72], [4.1, 0.75], [3.82, 0.47], [3.1, 0.52], [0.72, 0.52], [0.34, 0.47], [0.1, 0.38]] };      // 종이 비행기의 옆모습 (m)
export const STUDIO_SHEET = { w: 1536, h: 1344, cells: {
  marble: [0, 0, 500, 500], plane: [504, 0, 1028, 190], mono: [504, 194, 640, 186], blind: [1148, 194, 180, 400], paintbox: [1332, 194, 200, 150], edge: [1332, 348, 98, 98], metal: [1434, 348, 98, 98], face: [1332, 450, 200, 144],
  ...Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [`pin${i}`, [504 + i * 106, 384, 102, 140]])), peg: [504, 528, 200, 300], screen: [708, 528, 200, 300], notice: [912, 598, 620, 180], mat: [912, 782, 200, 120], papers: [1116, 782, 416, 120],
  chalk: [0, 1000, 1536, 340], fallen0: [0, 504, 160, 220], fallen1: [164, 504, 160, 220], fallen2: [328, 504, 160, 220],
} };
export function studioSheetTexture() {
  const { w: W, h: H, cells } = STUDIO_SHEET, [c, ctx] = canvas(W, H), rand = rng(9127);
  const at = (name, base, draw, dirt = 1) => {
    const [x, y, w, h] = cells[name]; ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.translate(x, y); ctx.fillStyle = base; ctx.fillRect(0, 0, w, h); draw?.(w, h);
    if (dirt) {
      stains(ctx, w, h, rand, 8, '64,50,30', Math.max(w, h) * 0.35, 0.2 * dirt); speckle(ctx, w, h, rand, w * h / 110, '0,0,0', 0.14 * dirt, 1.4);
      for (let i = 0; i < w * h / 7000; i++) { ctx.strokeStyle = rand() < 0.55 ? 'rgba(20,18,16,0.24)' : 'rgba(225,222,210,0.2)'; ctx.lineWidth = 0.6 + rand(); const a = rand() * w, b = rand() * h; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(a + (rand() - 0.5) * 60, b + (rand() - 0.5) * 18); ctx.stroke(); }
    }
    ctx.restore();
  };
  const text = (s, x, y, size, col, turn = 0, max) => { ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.fillStyle = col; ctx.font = `bold ${size}px ${KO_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s, 0, 0, max); ctx.restore(); };
  const line = (pts, lw, col, close) => { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); for (const [x, y] of pts) ctx.lineTo(x, y); if (close) ctx.closePath(); ctx.stroke(); };
  const poly = (pts, col) => { ctx.fillStyle = col; ctx.beginPath(); for (const [x, y] of pts) ctx.lineTo(x, y); ctx.fill(); };
  const shards = (w, h, n, cols, size) => { for (let i = 0; i < n; i++) { const x = rand() * w, y = rand() * h, r = size * (0.4 + rand()), a = rand() * 6.3; poly([0, 1, 2, 3].slice(0, 3 + Math.floor(rand() * 2)).map((k) => [x + Math.cos(a + k * 1.7) * r, y + Math.sin(a + k * 1.7) * r * 0.8]), cols[Math.floor(rand() * cols.length)]); } };
  at('marble', '#a9a9a7', (w, h) => {                                                    // 비스듬히 흐르는 회색 결
    for (let i = 0; i < 90; i++) { let x = rand() * w * 1.4 - w * 0.2, y = rand() * h; const a = 0.75 + (rand() - 0.5) * 0.5, l = 6 + rand() * 16; ctx.strokeStyle = `rgba(${rand() < 0.8 ? '74,77,83' : '215,215,213'},${0.1 + rand() * 0.32})`; ctx.lineWidth = 0.8 + rand() * rand() * 7; ctx.beginPath(); ctx.moveTo(x, y); for (let k = 0; k < l; k++) { x += Math.cos(a + (rand() - 0.5) * 1.5) * 13; y += Math.sin(a + (rand() - 0.5) * 1.5) * 13; ctx.lineTo(x, y); } ctx.stroke(); }
    for (let i = 0; i < 26; i++) { ctx.fillStyle = ['#7c2f2a', '#2f4f86', '#a98724', '#3c6040', '#26221f', '#26221f'][i % 6]; ctx.globalAlpha = 0.35 + rand() * 0.4; raggedPath(ctx, rand() * w, rand() * h, 1.5 + rand() * rand() * 12, 1.5 + rand() * rand() * 9, rand, 0.5); ctx.fill(); } ctx.globalAlpha = 1;      // 말라붙은 물감
  }, 1.2);
  at('edge', '#1d1c1b', null, 0.5); at('metal', '#85868a', null, 0.8);
  const scene = (x, y, w, h) => {                                                        // 비행기 창 속의 알록달록한 그림
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.clip(); ctx.translate(x, y); ctx.fillStyle = '#4a4030'; ctx.fillRect(0, 0, w, h); shards(w, h, 40, ['#8f5a24', '#a33428', '#c08a2c', '#2f5688', '#4d6b3a', '#c9bfa4', '#7a3a5c', '#2a2622'], 20);
    for (let i = 0; i < 5; i++) { ctx.fillStyle = '#b98f6c'; ctx.beginPath(); ctx.arc(rand() * w, h * (0.4 + rand() * 0.5), 6 + rand() * 6, 0, 7); ctx.fill(); } ctx.restore(); ctx.strokeStyle = '#8e8c86'; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.stroke();
  };
  at('plane', '#e2e0d8', (w, h) => {                                                     // 폭 4.3 m, 높이 0.79 m
    poly([[w * 0.03, h * 0.62], [w * 0.075, h * 0.4], [w * 0.165, h * 0.4], [w * 0.195, h * 0.52], [w * 0.17, h * 0.66], [w * 0.04, h * 0.68]], '#27305c'); line([[w * 0.105, h * 0.41], [w * 0.115, h * 0.67]], 4, '#e2e0d8');
    { const P = PLANE.pts.map(([u, v]) => [u / PLANE.w * w, (1 - v / PLANE.h) * h]); line(P, 26, 'rgba(70,64,54,0.13)', true); line(P, 13, 'rgba(60,54,46,0.22)', true); line(P, 4.5, 'rgba(38,34,30,0.7)', true); }      // 그늘진 가장자리
    for (let i = 0; i < 4; i++) scene(w * (0.23 + i * 0.145), h * 0.38, w * 0.105, h * 0.4);
    for (let i = 1; i < 6; i++) line([[w * (0.06 + i * 0.147), h * 0.2], [w * (0.06 + i * 0.147) + (rand() - 0.5) * 6, h]], 1.6, 'rgba(60,54,44,0.5)');
    for (let i = 0; i < 6; i++) { const x = rand() * w; ctx.fillStyle = 'rgba(178,158,112,0.35)'; ctx.fillRect(x, 0, 16, h); }      // 누렇게 뜬 테이프
  }, 1.3);
  at('mono', '#8d8b86', (w, h) => {                                                      // 크게 인쇄한 흑백 그림: 각진 조각들과 놀란 얼굴들
    shards(w, h, 70, ['#1a1a1a', '#262524', '#bdbab2', '#d2cfc6', '#5d5b57', '#3b3a38'], 62);
    for (const [x, y, r] of [[110, 70, 26], [300, 112, 22], [420, 60, 30], [560, 118, 24]]) { ctx.save(); ctx.translate(x, y); ctx.rotate(rand() * 2 - 1); ctx.fillStyle = '#cfccc3'; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.8, r * 1.2, 0, 0, 7); ctx.fill(); for (const s of [-1, 1]) { ctx.strokeStyle = '#1b1a19'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(s * r * 0.3, -r * 0.35 + s * 3, r * 0.2, 0, 7); ctx.stroke(); ctx.fillStyle = '#1b1a19'; ctx.fillRect(s * r * 0.3 - 2, -r * 0.35 + s * 3 - 2, 4, 4); } ctx.beginPath(); ctx.ellipse(0, r * 0.55, r * 0.22, r * 0.34, 0, 0, 7); ctx.fill(); ctx.restore(); }
    for (let i = 0; i < 24; i++) { const x = rand() * w, y = rand() * h; line([[x, y], [x + (rand() - 0.5) * 130, y + (rand() - 0.5) * 70]], 1 + rand() * 3, rand() < 0.6 ? '#171716' : '#d8d5cc'); }
  }, 0.8);
  at('blind', '#b9b79f', (w, h) => { for (let y = 0; y < h; y += 34) { ctx.fillStyle = '#8f9159'; ctx.fillRect(0, y, w, 15); ctx.fillStyle = 'rgba(20,20,10,0.35)'; ctx.fillRect(0, y + 15, w, 2.5); } for (let i = 0; i < 60; i++) { ctx.fillStyle = `rgba(0,0,0,${rand() * 0.05})`; ctx.fillRect(rand() * w, 0, 1, h); } }, 1.3);
  at('paintbox', '#2c4a78', (w, h) => { shards(w, h, 14, ['#c4c2ba', '#1d2c4c', '#6f92b4', '#1c1b1a'], 26); for (let i = 0; i < 9; i++) line([[rand() * w, rand() * h], [rand() * w, rand() * h]], 3 + rand() * 5, rand() < 0.5 ? '#c4c2ba' : '#16171c'); });
  at('face', '#a59f90', (w, h) => { for (let i = 0; i < 5; i++) { ctx.fillStyle = ['#3d5a86', '#8f3a30', '#b3903a', '#4d6b46', '#2b2a28'][i]; ctx.fillRect(12 + i * 37, 20, 28, h - 40); } });
  for (let i = 0; i < 6; i++) at(`pin${i}`, ['#c2beae', '#b7a9a4', '#a9b0a4', '#c4c0b2', '#b0aeb4', '#bdb79c'][i], (w, h) => {
    if (i === 0 || i === 3) { text('미술', w / 2, 24, 24, '#3a3a3a'); for (let y = 46; y < h - 12; y += 11) { ctx.fillStyle = 'rgba(50,46,40,0.45)'; ctx.fillRect(12, y, (w - 24) * (0.5 + rand() * 0.5), 3); } }
    else { shards(w * 0.8, h * 0.7, 12, [['#8c4a52', '#c8b4a0'], ['#3f5f88', '#90a4a8'], ['#5c6a3c', '#c0a850'], ['#6b4a7c', '#b8a8b4'], ['#8a5a2c', '#3a3836']][i % 5], 18); line([[w * 0.3, h * 0.72], [w * 0.5, h * 0.35], [w * 0.72, h * 0.74]], 3, '#2a2826'); text(['', '색', '선', '', '면', '빛'][i], w / 2, h - 18, 20, '#33302c'); }
    ctx.strokeStyle = 'rgba(40,34,26,0.4)'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, w - 2, h - 2);
  });
  at('peg', '#b9b9b5', (w, h) => { ctx.fillStyle = '#44433f'; for (let y = 10; y < h; y += 11) for (let x = 10; x < w; x += 11) ctx.fillRect(x, y, 2.6, 2.6); });
  at('screen', '#c6c6c0', (w, h) => { ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = 7; ctx.strokeRect(0, 0, w, h); for (let i = 0; i < 46; i++) { const x = [0.2, 0.62, 0.86][i % 3] * w + (rand() - 0.5) * 34, l = h * (0.15 + rand() * rand() * 0.8), g = ctx.createLinearGradient(0, 0, 0, l); g.addColorStop(0, 'rgba(92,74,44,0.2)'); g.addColorStop(1, 'rgba(92,74,44,0)'); ctx.fillStyle = g; ctx.fillRect(x, 0, 1 + rand() * 6, l); } }, 1.4);
  at('notice', '#7391a6', (w, h) => { ctx.fillStyle = '#b5b4ac'; ctx.fillRect(0, h - 14, w, 14); ctx.fillRect(0, 0, 8, h); ctx.fillRect(w - 8, 0, 8, h); for (let i = 0; i < 16; i++) { ctx.fillStyle = rand() < 0.3 ? '#cdc9bc' : 'rgba(18,26,34,0.6)'; const x = 20 + rand() * (w - 40), y = 16 + rand() * (h - 50); ctx.fillRect(x, y, 4 + rand() * 8, 3 + rand() * 6); } paperScrap(410, 40); paperScrap(150, 74); });
  function paperScrap(x, y) { poly([[x, y], [x + 26, y + 4], [x + 21, y + 20], [x + 8, y + 15]], '#c8c4b6'); }
  at('mat', '#2f5a48', (w, h) => { ctx.strokeStyle = 'rgba(190,200,170,0.45)'; ctx.lineWidth = 1; for (let i = 0; i <= 10; i++) { ctx.beginPath(); ctx.moveTo(i * w / 10, 0); ctx.lineTo(i * w / 10, h); ctx.moveTo(0, i * h / 6); ctx.lineTo(w, i * h / 6); ctx.stroke(); } });
  at('papers', '#a8a498', (w, h) => { ['#b0523c', '#c08a3c', '#c4b04c', '#5f8250', '#4a7ba0', '#3f4f8c', '#7a5288', '#b8b4a8'].forEach((col, i) => { ctx.fillStyle = col; ctx.fillRect(i * w / 8, 0, w / 8 - 2, h); }); });

  // ── 그림이 붙은 칠판 ── 오른쪽(문 쪽) 절반에 몰려 있다. 왼쪽은 내려온 화면이 가린다. (폭 5.45 m, 높이 1.2 m)
  const leaf = (x, y, w, h, turn, col, draw) => { ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(3, 4, w, h); ctx.fillStyle = col; ctx.fillRect(0, 0, w, h); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); draw(w, h); stains(ctx, w, h, rand, 3, '70,54,30', w * 0.6, 0.3); ctx.restore(); };
  const words = (list, x, y, size, step) => list.forEach(([s, col, k = 1], i) => text(s, x + (i % 2) * 2, y + i * step, size * k, col));
  const wave = (w, y, amp, col, lw) => line(Array.from({ length: 24 }, (_, i) => [i * w / 23, y + Math.sin(i * 0.9) * amp]), lw, col);
  const sunset = (w, h) => { const g = ctx.createLinearGradient(0, 0, 0, h * 0.5); g.addColorStop(0, '#5f86a0'); g.addColorStop(0.6, '#c49a3a'); g.addColorStop(1, '#b56a2c'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h * 0.5); ctx.fillStyle = '#23405f'; ctx.fillRect(0, h * 0.5, w, h * 0.5); for (let i = 0; i < 26; i++) { ctx.fillStyle = rand() < 0.4 ? '#c4a04c' : '#17304c'; ctx.fillRect(rand() * w, h * (0.52 + rand() * 0.46), 6 + rand() * 22, 2); } poly([[w * 0.1, h * 0.5], [w * 0.3, h * 0.36], [w * 0.5, h * 0.42], [w * 0.7, h * 0.32], [w * 0.95, h * 0.5]], '#141a22'); };
  at('chalk', '#d3d4cf', (w, h) => {
    for (let i = 0; i < 22; i++) { ctx.strokeStyle = `rgba(60,66,84,${0.04 + rand() * 0.07})`; ctx.lineWidth = 14 + rand() * 26; ctx.beginPath(); const x = rand() * w, y = rand() * h; ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 90, y + (rand() - 0.5) * 70, x + 190, y + (rand() - 0.5) * 50); ctx.stroke(); }      // 지운 자국
    const X = w * 0.52;
    leaf(X + 10, 18, 74, 150, -0.03, '#c6c1b2', (a, b) => { words([['미술은', '#2a2a2a'], ['감정', '#8f3a5a', 1.25], ['이다', '#2a2a2a']], a / 2, 30, 20, 34); shards(a, 30, 6, ['#a0603c', '#57708c'], 9); });
    leaf(X + 14, 178, 70, 122, 0.05, '#bdb8a6', (a, b) => { shards(a, b, 9, ['#a03a30', '#3a5c86', '#b8963c', '#4d6b46'], 13); });
    leaf(X + 96, 14, 84, 176, 0.015, '#c9c5b8', (a, b) => { words([['미술은', '#1f1f1f', 1.15]], a / 2, 24, 21, 34); ctx.fillStyle = '#c0982c'; ctx.fillRect(10, 44, a - 20, 84); words([['몰', '#8c2a22'], ['입', '#8c2a22']], a / 2, 66, 40, 40); text('이다', a / 2, 150, 25, '#1f1f1f'); });
    leaf(X + 192, 16, 84, 150, 0.02, '#a9bcc4', (a, b) => { words([['미술은', '#27567e'], ['파도', '#27567e', 1.4], ['다', '#27567e']], a / 2, 28, 21, 32); wave(a, 118, 7, '#2f6a94', 6); wave(a, 134, 7, '#c9d2d0', 5); });
    leaf(X + 100, 200, 74, 118, -0.02, '#c6c1b4', (a, b) => { words([['미술은', '#2a2a2a'], ['야구', '#2a2a2a', 1.3]], a / 2, 20, 17, 24); line([[a * 0.3, 66], [a * 0.66, 72], [a * 0.36, 90], [a * 0.7, 108]], 9, '#a2332a'); });
    leaf(X + 194, 176, 84, 66, -0.05, '#8fa0b8', (a, b) => { words([['표현', '#22304c']], a / 2, 24, 22, 20); shards(a, b, 5, ['#c9b45c', '#3a5688'], 9); });
    leaf(X + 178, 236, 126, 92, 0.1, '#23405f', sunset);
    leaf(X + 312, 214, 100, 84, -0.09, '#7c2f28', (a, b) => { for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) { ctx.fillStyle = ['#6e3a2c', '#3b5c50', '#8c5a34', '#2f3f50'][Math.floor(rand() * 4)]; ctx.fillRect(x * a / 8 + 1, y * b / 6 + 1, a / 8 - 2, b / 6 - 2); } });
    leaf(X + 424, 236, 108, 86, 0.13, '#c2b878', (a, b) => { line(Array.from({ length: 40 }, (_, i) => { const t = i / 39 * Math.PI * 2; return [a / 2 + 1.75 * 16 * Math.sin(t) ** 3, b * 0.44 - 1.75 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]; }), 6, '#2a2a28', true); });
    leaf(X + 420, 20, 100, 142, 0.02, '#c8c4b8', (a, b) => { text('모둠 활동', a / 2, 20, 16, '#2f2f2f'); ctx.strokeStyle = 'rgba(40,40,40,0.5)'; ctx.lineWidth = 1.2; for (let i = 0; i < 8; i++) { ctx.strokeRect(8, 36 + i * 12, a - 16, 12); } for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(8 + i * (a - 16) / 5, 36); ctx.lineTo(8 + i * (a - 16) / 5, 132); ctx.stroke(); } });
    leaf(X + 540, 34, 110, 130, -0.04, '#c4bf9c', (a, b) => { for (const r of [40, 28, 14]) { ctx.strokeStyle = '#4d6b46'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(a / 2, b / 2, r, 0, 7); ctx.stroke(); } text('약속', a / 2, b / 2, 16, '#3a3a34'); });
    leaf(X + 556, 178, 98, 104, 0.06, '#c9c5ba', (a, b) => { for (let i = 0; i < 5; i++) line([[14, 22 + i * 17], [14 + rand() * 60 + 14, 20 + i * 17]], 3, i === 2 ? '#a0522c' : 'rgba(50,50,56,0.6)'); });
    text('번호에 맞게', X + 350, 78, 24, 'rgba(40,44,60,0.75)', -0.05);
    for (const [x, y, col] of [[X + 46, 22, '#a33a30'], [X + 138, 18, '#2f5688'], [X + 234, 20, '#3c6b3c'], [X + 470, 26, '#a33a30'], [X + 594, 40, '#b8902c']]) { ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.arc(x + 2, y + 3, 7, 0, 7); ctx.fill(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, 6.5, 0, 7); ctx.fill(); }      // 자석
  }, 1.4);
  at('fallen0', '#c4bf9c', (w, h) => { words([['미술은', '#2a2a2a'], ['꿈', '#3f5f88', 2.2], ['이다', '#2a2a2a']], w / 2, 50, 34, 62); });
  at('fallen1', '#23405f', sunset); at('fallen2', '#c3beb0', (w, h) => { shards(w, h * 0.8, 16, ['#a2332a', '#b8963c', '#2f5688', '#1f1f1f'], 26); });
  return tex(c, { repeat: false });
}
