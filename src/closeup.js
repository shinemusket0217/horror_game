// 물건을 눈앞에 크게 띄워 보는 화면: 게시판 포스터 읽기, 도어락 숫자판 누르기.
// 마우스를 풀면 게임이 멈추므로, 잡힌 채로 두고 화면 속 커서를 따로 움직인다. 그래서 보고 있는 동안에도 시간은 흐른다.
export class CloseUp {
  constructor(el, player) {
    this.el = el; this.player = player; this.on = false;
    this.body = el.querySelector('.body'); this.cursor = el.querySelector('.cursor'); this.tip = el.querySelector('.tip');
    document.addEventListener('mousemove', (e) => {
      if (!this.on || !this.view.press || !player.locked) return;
      this.x = Math.min(innerWidth - 2, Math.max(0, this.x + e.movementX));
      this.y = Math.min(innerHeight - 2, Math.max(0, this.y + e.movementY));
      this.point();
    });
  }

  // view: { node, tip, press(글쇠)?, key(e.code)?, close()? }   press가 있으면 커서가 보이고 [data-key]를 누를 수 있다
  open(view) {
    this.view = view; this.on = true; this.player.frozen = true;
    this.body.replaceChildren(view.node); this.tip.innerHTML = view.tip;
    this.cursor.hidden = !view.press;
    this.x = innerWidth * 0.5; this.y = innerHeight * 0.62;
    this.el.classList.add('show'); document.body.classList.add('reading');
    this.point();
  }

  point() {
    this.cursor.style.transform = `translate(${this.x}px, ${this.y}px)`;
    const at = this.view.press && document.elementFromPoint(this.x, this.y)?.closest('[data-key]');
    if (at !== this.over) { this.over?.classList.remove('over'); at?.classList.add('over'); this.over = at; }
  }

  click() { if (this.over) this.view.press(this.over.dataset.key); }

  // 눌린 글쇠를 여기서 다 쓴다
  key(code) {
    if (code === 'KeyE') { this.close(); return; }
    const n = /^(?:Digit|Numpad)(\d)$/.exec(code);
    if (this.view.press) this.view.press(n ? n[1] : code === 'Backspace' ? '*' : null);
  }

  close() {
    if (!this.on) return;
    this.on = false; this.player.frozen = false; this.player.keys.clear();
    this.over = null;
    this.el.classList.remove('show'); document.body.classList.remove('reading');
    this.view.close?.();
  }
}

// 포스터처럼 보기만 하는 그림
export function pictureView(image, lit) {
  const c = document.createElement('canvas');
  c.width = image.width; c.height = image.height; c.className = `picture${lit ? '' : ' dark'}`;
  c.getContext('2d').drawImage(image, 0, 0);
  return { node: c, tip: '<b>E</b> 그만 보기' };
}

// 도어락 숫자판. 네 자리를 채우면 저절로 맞춰 본다. sound('key' | 'wrong' | 'ok'), done(): 맞고 나서 잠시 뒤
export function keypadView(code, { sound, done }) {
  const node = document.createElement('div');
  node.className = 'keypad';
  node.innerHTML = `<div class="dots">${'<i></i>'.repeat(4)}</div><div class="keys">${'123456789*0#'.split('').map((k) => `<span data-key="${k}">${k}</span>`).join('')}</div><div class="brand"></div>`;
  const dots = [...node.querySelectorAll('i')];
  let typed = '', wait = 0;
  const show = () => dots.forEach((d, i) => d.classList.toggle('on', i < typed.length));
  const press = (k) => {
    if (!k || wait) return;
    const b = node.querySelector(`[data-key="${k}"]`);
    b.classList.add('down'); setTimeout(() => b.classList.remove('down'), 130);
    sound('key');
    if (k === '*') typed = ''; else if (k !== '#') typed += k;
    show();
    if (typed.length < 4) return;
    const right = typed === code;
    wait = setTimeout(() => {
      node.classList.add(right ? 'ok' : 'wrong'); sound(right ? 'ok' : 'wrong');
      wait = setTimeout(() => { wait = 0; typed = ''; show(); node.classList.remove('wrong'); if (right) done(); }, right ? 750 : 900);
    }, 260);
  };
  return { node, press, tip: '<b>E</b> 그만두기 &nbsp; 숫자키로도 누를 수 있다', close: () => clearTimeout(wait) };
}
