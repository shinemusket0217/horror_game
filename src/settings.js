// 화면 옆 슬라이더로 조절하는 값들. 저장 버튼은 이 값들을 settings.json으로 내려받는다.

export const SLIDERS = [
  { key: 'exposure',        label: '전체 밝기',      min: 0.2, max: 3,   step: 0.05, unit: '' },
  { key: 'ambient',         label: '주변광',         min: 0,   max: 0.6, step: 0.005, unit: '' },
  { key: 'minLight',        label: '최저 밝기',      min: 0,   max: 1,   step: 0.01, unit: '' },
  { key: 'moon',            label: '창밖 달빛',      min: 0,   max: 4,   step: 0.01, unit: '' },
  { key: 'height',          label: '키',             min: 1.0, max: 1.9, step: 0.01, unit: 'm' },
  { key: 'bodyWidth',       label: '몸 폭',          min: 0.25, max: 0.7, step: 0.01, unit: 'm' },
  { key: 'lampBrightness',  label: '천장 등 밝기',   min: 0,   max: 3,   step: 0.05, unit: '×' },
  { key: 'flashIntensity',  label: '손전등 밝기',    min: 0,   max: 150, step: 1,    unit: '' },
  { key: 'flashAngle',      label: '손전등 각도',    min: 8,   max: 60,  step: 1,    unit: '°' },
  { key: 'flashSoftness',   label: '손전등 가장자리', min: 0,   max: 1,   step: 0.01, unit: '' },
  { key: 'fogDistance',     label: '안개 거리',      min: 3,   max: 40,  step: 0.5,  unit: 'm' },
  { key: 'noise',           label: '노이즈 세기',    min: 0,   max: 0.4, step: 0.005, unit: '' },
  { key: 'vignette',        label: '가장자리 어둡게', min: 0,   max: 1.5, step: 0.01, unit: '' },
  { key: 'stepVolume',      label: '발소리 크기',    min: 0,   max: 1.5, step: 0.05, unit: '' },
  { key: 'heartVolume',     label: '심장 소리 크기',  min: 0,   max: 1.5, step: 0.05, unit: '' },
  { key: 'musicVolume',     label: '추격 음악 크기',  min: 0,   max: 1.5, step: 0.05, unit: '' },
  { key: 'renderScale',     label: '렌더 해상도',    min: 0.3, max: 1,   step: 0.05, unit: '×' },
];

export const DEFAULTS = {
  exposure: 0.4,
  ambient: 0.04,
  minLight: 0.4,        // 빛이 전혀 안 닿는 곳도 이만큼은 보인다 (사방에서 고르게 비추는 빛)
  moon: 0.54,
  height: 1.5,
  bodyWidth: 0.4,
  lampBrightness: 0.4,    // 교실 천장 등 (켰을 때) 밝기 배율
  flashIntensity: 150,
  flashAngle: 26,
  flashSoftness: 0.55,
  fogDistance: 20.5,
  noise: 0.055,
  vignette: 0.75,
  stepVolume: 0.3,
  heartVolume: 0.8,       // 숨어 있을 때 뛰는 심장
  musicVolume: 0.5,       // 괴물에게 쫓기는 동안의 음악
  renderScale: 1,   // 화면(CSS 픽셀) 대비 실제로 그리는 해상도. 노이즈가 덮어 줘서 낮춰도 티가 덜 난다.
};

// 알 수 없는 키는 버리고, 범위를 벗어난 값은 잘라 낸다.
export function sanitize(obj) {
  const out = { ...DEFAULTS };
  if (!obj || typeof obj !== 'object') return out;
  for (const s of SLIDERS) {
    const v = Number(obj[s.key]);
    if (Number.isFinite(v)) out[s.key] = Math.min(s.max, Math.max(s.min, v));
  }
  return out;
}

// 이 폴더의 settings.json이 있으면 불러온다. 없으면 기본값.
export async function loadInitialSettings() {
  try {
    const res = await fetch('settings.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    return { values: sanitize(await res.json()), from: 'settings.json' };
  } catch {
    return { values: { ...DEFAULTS }, from: '기본값' };
  }
}

export function downloadSettings(values) {
  const data = { ...values, savedAt: new Date().toISOString() };
  const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'settings.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
