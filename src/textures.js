import * as THREE from 'three';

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

// 연회색 페인트 벽. 아래쪽과 손 닿는 높이에 옅은 손때.
export function paintTexture(base = '#cfd0ce', seed = 7) {
  const s = 512;
  const [c, ctx] = canvas(s);
  const rand = rng(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);
  stains(ctx, s, s, rand, 30, '90,90,85', 110, 0.12);
  stains(ctx, s, s, rand, 14, '255,255,250', 80, 0.1);
  speckle(ctx, s, s, rand, 7000, '0,0,0', 0.06);
  speckle(ctx, s, s, rand, 2500, '255,255,255', 0.08);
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
export function woodTexture(seed = 31, base = [184, 132, 80]) {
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
  return tex(c);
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
  boardBase(ctx, w, h, rand, '#2d5242', 60);
  const [lc, l] = canvas(w, h);
  l.fillStyle = 'rgba(238,238,228,0.88)';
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
  l.strokeStyle = 'rgba(238,238,228,0.8)';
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
  return tex(c, { repeat: false });
}

// 비상구 유도등
export function exitSignTexture() {
  const w = 512, h = 200;
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = '#19a55a';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f2fff6';
  ctx.fillRect(16, 16, 150, h - 32);
  // 달리는 사람
  ctx.strokeStyle = '#19a55a';
  ctx.fillStyle = '#19a55a';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(104, 50, 14, 0, 7); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(95, 72); ctx.lineTo(80, 120);           // 몸
  ctx.moveTo(80, 120); ctx.lineTo(108, 140); ctx.lineTo(100, 170); // 앞다리
  ctx.moveTo(80, 120); ctx.lineTo(62, 150); ctx.lineTo(40, 150);   // 뒷다리
  ctx.moveTo(93, 80); ctx.lineTo(120, 100); ctx.lineTo(138, 88);   // 앞팔
  ctx.moveTo(93, 80); ctx.lineTo(68, 92); ctx.lineTo(55, 80);      // 뒷팔
  ctx.stroke();
  ctx.fillStyle = '#f2fff6';
  ctx.font = `bold 78px ${KO_FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('비상구', 190, h / 2 + 4);
  return tex(c, { repeat: false });
}

// 콤비 블라인드: 불투명 띠와 반투명 띠가 번갈아
export function blindTexture() {
  const w = 64, h = 256;
  const [c, ctx] = canvas(w, h);
  const bands = 8;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 ? '#a9a68c' : '#cfcab0';
    ctx.fillRect(0, i * h / bands, w, h / bands);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, (i + 1) * h / bands - 2, w, 2);
  }
  return tex(c);
}

// 플라스틱 의자 좌판: 파란 바탕에 길쭉한 구멍들
export function chairPlasticTexture() {
  const s = 256;
  const [c, ctx] = canvas(s);
  ctx.fillStyle = '#3d66b8';
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = 'rgba(15,25,55,0.85)';
  for (let r = 0; r < 5; r++) for (let k = 0; k < 7; k++) {
    if ((r === 0 || r === 4) && (k === 0 || k === 6)) continue;
    ctx.beginPath();
    ctx.ellipse(40 + k * 29, 60 + r * 34, 4, 9, 0, 0, 7);
    ctx.fill();
  }
  speckle(ctx, s, s, rng(61), 1500, '255,255,255', 0.06);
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
