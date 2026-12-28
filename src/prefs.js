// 플레이어가 고르는 설정 (일시정지 화면). 이 브라우저에 저장되고, 개발자가 정한 값(settings.json)에 곱해진다
const LIST = [
  { key: 'bright', label: '밝기', min: 0.5, max: 2, step: 0.05 },
  { key: 'volume', label: '소리', min: 0, max: 1.5, step: 0.05 },
  { key: 'sens', label: '마우스 감도', min: 0.2, max: 3, step: 0.05 },
  { key: 'scale', label: '해상도 (낮추면 덜 끊김)', min: 0.4, max: 1, step: 0.05 },
];
const SLOT = 'horror.prefs';
export const prefs = { bright: 1, volume: 1, sens: 1, scale: 1 };
try {
  const saved = JSON.parse(localStorage.getItem(SLOT)) || {};
  for (const { key, min, max } of LIST) if (Number.isFinite(saved[key])) prefs[key] = Math.min(max, Math.max(min, saved[key]));
} catch { /* 저장된 것이 없다 */ }

export function buildPrefs(box, onChange) {
  for (const def of LIST) {
    const wrap = document.createElement('div');
    wrap.className = 'slider';
    wrap.innerHTML = `<div class="row"><label for="p-${def.key}">${def.label}</label><span class="val"></span></div>
      <input type="range" id="p-${def.key}" min="${def.min}" max="${def.max}" step="${def.step}">`;
    const input = wrap.querySelector('input'), val = wrap.querySelector('.val'), show = () => { val.textContent = `${Math.round(prefs[def.key] * 100)}%`; };
    input.value = prefs[def.key]; show();
    input.addEventListener('input', () => {
      prefs[def.key] = Number(input.value); show(); onChange();
      try { localStorage.setItem(SLOT, JSON.stringify(prefs)); } catch { /* 이번에만 */ }
    });
    input.addEventListener('change', () => input.blur());
    box.appendChild(wrap);
  }
}
