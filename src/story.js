// 이야기 진행: 시작 컷신(눈 뜨기), 목표 표시, 퀵바(가진 물건).

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ease = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
// 구간 [a, b]에서 0 → 1
const span = (t, a, b) => ease((t - a) / (b - a));
const lerp = (a, b, k) => a + (b - a) * k;

// ── 시작 컷신: 통로 의자에 앉아 고개를 떨군 채 졸다 깨어난다. 눈을 몇 번 깜빡이고, 고개를 들어
// 둘러본 뒤 의자에서 일어나 앞으로 한 발 나선다.
// 카메라만 직접 움직이고, 끝나면 플레이어에게 조작을 돌려준다.
export class WakeUpIntro {
  constructor({ eyesEl, skipEl, canvas }) {
    this.eyes = eyesEl;
    this.top = eyesEl.querySelector('.lid.top');
    this.bottom = eyesEl.querySelector('.lid.bottom');
    this.skipEl = skipEl;
    this.canvas = canvas;
    this.t = 0;
    this.active = true;      // 시작 전(클릭 전)에도 눈은 감겨 있다
    this.started = false;
    this.onDone = null;
    this.setLids(0);
    this.canvas.style.filter = 'blur(10px)';
  }

  static DURATION = 17.4;

  start() {
    if (this.started) return;
    this.started = true;
    this.skipEl.classList.add('show');
  }

  // 눈꺼풀: 0 = 감음, 1 = 다 뜸
  setLids(open) {
    const h = `${(62 * (1 - open)).toFixed(2)}vh`;
    this.top.style.height = h;
    this.bottom.style.height = h;
  }

  // 시간 t에 눈을 얼마나 떴는지
  static openAt(t) {
    if (t < 1.4) return 0;
    if (t < 2.0) return 0.22 * span(t, 1.4, 2.0);            // 살짝 떴다가
    if (t < 2.35) return 0.22 * (1 - span(t, 2.0, 2.35));    // 다시 감고
    if (t < 3.3) return 0.5 * span(t, 2.6, 3.3);             // 반쯤
    if (t < 3.55) return lerp(0.5, 0.15, span(t, 3.3, 3.55)); // 무겁게 깜빡
    return lerp(0.15, 1, span(t, 3.55, 4.6));
  }

  // 카메라 자세: 눈높이, 위아래(pitch), 좌우(yaw 더하기), 기울기(roll),
  // move = 앉은 자리 → 선 자리로 옮겨 간 정도 (0..1)
  // 흐름: 눈 뜨기(~4.6초) → 고개 들기(4.4~6.0) → 1초 쉼 → 둘러보기(7.0~13.6: 처음 보던 오른쪽을 조금 더
  // 보고 잠깐 멈춤 → 왼쪽 끝까지 쭉 훑고 잠깐 멈춤 → 가운데로) → 1초 쉼 → 일어나며 칠판 쪽으로 몸 돌리기(14.6~16.9) → 조작 넘김
  // (둘러보기·일어나기는 처음 버전의 0.7배 속도)
  static poseAt(t, standEye) {
    const sitEye = standEye * 0.8;
    const lift = span(t, 4.4, 6.0);            // 떨군 고개를 든다
    const stand = span(t, 14.6, 16.9);         // 의자에서 일어나 한 발 앞으로
    const slump = 0.1 * (1 - lift);            // 고개를 떨구면 눈도 조금 낮다
    // 일어날 때는 상체를 앞으로 숙였다가 편다
    const lean = Math.sin(stand * Math.PI) * 0.28;
    const eye = lerp(sitEye - slump, standEye, stand) - Math.sin(stand * Math.PI) * 0.06;
    // 둘러보기 (+ = 왼쪽, 라디안): 오른쪽으로 조금 더 → (멈춤) → 왼쪽 끝까지 넓게 → (멈춤) → 가운데
    // 구간 길이는 고개 돌리는 가장 빠른 속도가 처음 버전의 0.7배쯤(≈1.1 rad/s)이 되게 잡았다
    const R = -0.75, L = 1.25;
    const look = t < 8.5 ? lerp(0, R, span(t, 7.0, 8.0))
      : t < 11.5 ? lerp(R, L, span(t, 8.5, 11.4))
      : lerp(L, 0, span(t, 11.9, 13.6));
    // 둘러볼 때 고개도 살짝 위아래로 (왼쪽 끝에서 조금 내려다본다)
    const lookPitch = -0.06 * span(t, 9.5, 11.4) * (1 - span(t, 11.9, 13.6));
    const sway = Math.sin(t * 0.8) * 0.03 * (1 - lift);
    const pitch = lerp(-0.85, -0.05, lift) * (1 - stand) + lookPitch - lean + Math.sin(t * 1.3) * 0.015 * (1 - stand);
    const roll = lerp(0.08, 0, lift) + Math.sin(t * 0.9) * 0.012 * (1 - stand);
    return { eye, pitch, yaw: look + sway, roll, move: stand };
  }

  // 반환: 카메라 자세. 컷신이 끝나면 null
  update(dt, standEye) {
    if (!this.active) return null;
    if (this.started) this.t += dt;
    const t = this.t;
    this.setLids(WakeUpIntro.openAt(t));
    const blur = t < 3.6 ? 10 : 10 * (1 - span(t, 3.6, 6.5));
    this.canvas.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : '';
    if (t >= WakeUpIntro.DURATION) { this.finish(); return null; }
    return WakeUpIntro.poseAt(t, standEye);
  }

  skip() {
    if (this.active && this.started) this.finish();
  }

  finish() {
    this.active = false;
    this.setLids(1);
    this.canvas.style.filter = '';
    this.skipEl.classList.remove('show');
    this.onDone?.();
  }
}

// ── 영화관 비율(2.39:1) 검은 띠: 컷신 동안 위아래에서 밀려 들어온다. 그동안 HUD(목표·퀵바·안내)는 숨김 ──
export class Letterbox {
  constructor(el) { this.el = el; this.on = false; }
  set(on) {
    if (on === this.on) return;
    this.on = on;
    this.el.classList.toggle('show', on);
    document.body.classList.toggle('cinema', on);
  }
}

const pathLength = (path) => path.slice(1).reduce((n, p, i) => n + Math.hypot(p.x - path[i].x, p.z - path[i].z), 0);
// 꺾은선 길을 d미터 갔을 때의 자리
function along(path, d) {
  let { x, z } = path[0];
  for (let i = 0; i + 1 < path.length && d > 0; i++) {
    const a = path[i], b = path[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z), k = Math.min(1, d / len);
    x = lerp(a.x, b.x, k);
    z = lerp(a.z, b.z, k);
    d -= len;
  }
  return { x, z };
}

// ── 방 조사 뒤 컷신의 카메라 ──
// 바라보던 TV가 떨어지고(1초쯤에 쾅) → 5초쯤 조용한 채로 TV를 보다가 → 멀리서 발소리가 나자 앞문 쪽을 보며 → 천천히 뒷걸음질치고
// → 다가오는 사람이 창으로 보이기 직전에 끝난다. (복도의 사람은 intruder.js, TV는 hideout.js)
export class RoomCutscene {
  static LOOK_TV = [0, 0.45];       // 떨어지는 TV를 화면 가운데로 잡는 구간 (초)
  static LOOK_DOOR = [6.8, 8.2];    // 앞문 쪽으로 돌리는 구간
  static STEPS_AT = 6.0;            // 복도에서 발소리와 불빛이 시작되는 때
  static BACK_AT = 8.0;             // 뒷걸음질을 시작하는 때
  static END = 12.4;
  static STRIDE = 0.36;             // 뒷걸음 보폭 (m)
  constructor({ onStep, onDone } = {}) { this.active = false; this.onStep = onStep; this.onDone = onDone; }

  // path: 물러날 길 [{x, z}, …] (첫 점 = 지금 자리), speed: 뒷걸음 속도 (m/s)
  // lead: 떨어지는 TV를 피해 얼른 비켜서는 길 (없으면 null). tv, door: 바라볼 곳 (tv는 움직인다)
  start({ yaw, pitch, tv, door, lead, path, speed }) {
    this.from = { yaw, pitch };
    this.seen = {};
    this.tv = tv; this.door = door;
    this.path = path;
    this.speed = speed;
    this.length = pathLength(path);
    this.lead = lead;
    this.leadLength = lead ? pathLength(lead) : 0;
    this.steps = 0;
    this.t = 0;
    this.active = true;
  }

  // 지금 자리에서 p를 보는 각도. 짧은 쪽으로 돌도록 지난 프레임(없으면 ref)과 이어지는 값을 고른다
  _aim(key, p, x, eyeY, z, ref) {
    const dx = p.x - x, dz = p.z - z, raw = Math.atan2(-dx, -dz), last = this.seen[key] ?? ref;
    const yaw = this.seen[key] = last + Math.atan2(Math.sin(raw - last), Math.cos(raw - last));
    return { yaw, pitch: Math.atan2(p.y - eyeY, Math.hypot(dx, dz)) };
  }

  // 반환: 이번 프레임의 { x, z, yaw, pitch, bob, zoomTv(0..1), zoom(0..1) }. 다 끝나면 finish()
  update(dt, eyeY) {
    this.t += dt;
    const C = RoomCutscene, s = Math.max(0, this.t - C.BACK_AT);
    const d = Math.min(this.length, this.speed * (s < 0.6 ? s * s / 1.2 : s - 0.3));   // 0.6초에 걸쳐 제 속도로
    const n = Math.floor(d / C.STRIDE);
    if (n !== this.steps) { this.steps = n; this.onStep?.(); }
    const bob = -Math.abs(Math.sin(d / C.STRIDE * Math.PI)) * 0.012;
    const { x, z } = this.lead && s === 0
      ? along(this.lead, this.leadLength * span(this.t, 0, 0.2 + this.leadLength / 2.5))
      : along(this.path, d);
    const tv = this._aim('tv', this.tv, x, eyeY, z, this.from.yaw);
    const door = this._aim('door', this.door, x, eyeY, z, tv.yaw);
    const a = span(this.t, ...C.LOOK_TV), b = span(this.t, ...C.LOOK_DOOR);
    const pose = {
      x, z, bob,
      yaw: lerp(lerp(this.from.yaw, tv.yaw, a), door.yaw, b),
      pitch: lerp(lerp(this.from.pitch, tv.pitch, a), door.pitch, b) + Math.sin(this.t * 1.6) * 0.004 * a,   // 가만히 볼 때도 숨 쉬는 만큼 흔들린다
      zoomTv: span(this.t, 0, 1.3) * (1 - b), zoom: b,
    };
    if (this.t >= C.END) this.finish();
    return pose;
  }

  finish() { if (this.active) { this.active = false; this.onDone?.(); } }
}

// ── 목표: 화면 가운데에 크게 떴다가 왼쪽 위 구석으로 줄어들며 옮겨 가 반투명하게 남는다 ──
export class Objective {
  constructor(el) {
    this.el = el;
    this.textEl = el.querySelector('.text');
    this.timers = [];
  }

  set(text, { announce = true } = {}) {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.textEl.textContent = text;
    this.el.classList.remove('done');
    if (!announce) { this.el.className = 'show corner'; return; }
    this.el.className = '';
    // 다음 프레임에 보이기 시작 (처음 상태에서 서서히 나타나게)
    requestAnimationFrame(() => requestAnimationFrame(() => this.el.classList.add('show')));
    this.timers.push(setTimeout(() => this.el.classList.add('corner'), 3200));
  }

  complete() {
    this.el.classList.add('done');
  }
}

// ── 퀵바: 주운 물건이 순서대로 1, 2, … 칸에 들어간다. 숫자키로 꺼내고 같은 키로 넣는다 ──
const ICONS = {
  flashlight: `<svg viewBox="0 0 48 48"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round">
    <rect x="6" y="19" width="22" height="10" rx="2"/><path d="M28 19 L36 14 V34 L28 29 Z"/><path d="M36 14 H40 V34 H36"/>
    <path d="M14 19 v-3 h5 v3" /></g></svg>`,
  fuse: `<svg viewBox="0 0 48 48"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round">
    <rect x="13" y="17" width="22" height="14" rx="3"/><rect x="7" y="16" width="6" height="16" rx="1.5"/><rect x="35" y="16" width="6" height="16" rx="1.5"/>
    <path d="M3 24 H7 M41 24 H45"/><path d="M21 17 V31 M27 17 V31" stroke-width="1.6"/></g></svg>`,
};

export class Quickbar {
  constructor(el, { slots = 5, labels = {} } = {}) {
    this.el = el;
    this.labels = labels;
    this.items = [];          // 칸 순서대로 물건 이름
    this.selected = -1;       // 손에 든 칸 (-1 = 빈손)
    this.slotEls = [];
    for (let i = 0; i < slots; i++) {
      const s = document.createElement('div');
      s.className = 'slot';
      s.innerHTML = `<span class="key">${i + 1}</span><span class="icon"></span><span class="name"></span>`;
      el.appendChild(s);
      this.slotEls.push(s);
    }
  }

  has(item) { return this.items.includes(item); }
  get held() { return this.selected >= 0 ? this.items[this.selected] : null; }

  add(item) {
    if (this.has(item) || this.items.length >= this.slotEls.length) return -1;
    this.items.push(item);
    const i = this.items.length - 1;
    const s = this.slotEls[i];
    s.querySelector('.icon').innerHTML = ICONS[item] || '';
    s.querySelector('.name').textContent = this.labels[item] || item;
    s.classList.add('filled', 'new');
    setTimeout(() => s.classList.remove('new'), 900);
    this.el.classList.add('show');
    return i;
  }

  // 다 쓴 물건을 뺀다. 뒤 칸들이 한 칸씩 당겨진다. 손에 들고 있었으면 빈손이 된다.
  remove(item) {
    const i = this.items.indexOf(item);
    if (i < 0) return;
    const heldItem = this.held;
    this.items.splice(i, 1);
    this.slotEls.forEach((s, k) => {
      const it = this.items[k];
      s.querySelector('.icon').innerHTML = it ? ICONS[it] || '' : '';
      s.querySelector('.name').textContent = it ? this.labels[it] || it : '';
      s.classList.toggle('filled', !!it);
    });
    this.selected = heldItem && heldItem !== item ? this.items.indexOf(heldItem) : -1;
    this.slotEls.forEach((s, k) => s.classList.toggle('selected', k === this.selected));
  }

  // 숫자키: 그 칸을 손에 든다. 이미 들고 있으면 넣는다. 빈 칸이면 아무 일 없음.
  // 손에 든 것을 집어넣는다
  putAway() { if (this.selected >= 0) this.select(this.selected); }

  select(i) {
    if (i >= this.items.length) return false;
    this.selected = this.selected === i ? -1 : i;
    this.slotEls.forEach((s, k) => s.classList.toggle('selected', k === this.selected));
    return true;
  }
}
