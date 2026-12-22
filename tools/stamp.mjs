// 캐시 무효화 도장 찍기: node tools/stamp.mjs
//
// GitHub Pages는 파일을 약 10분 동안 캐시하게 한다. 그래서 push 직후에 열면
// 예전 JS 모듈이 그대로 쓰이거나, 새 파일과 옛 파일이 섞여 실행될 수 있다.
// 이 스크립트는 각 파일 내용의 해시를 주소 뒤에 ?v=… 로 붙인 import map을
// index.html에 써 넣는다. 내용이 바뀐 파일만 주소가 바뀌므로, 새 index.html을
// 받는 순간 바뀐 모듈만 새로 내려받는다.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const hash = (p) => createHash('sha1').update(readFileSync(join(root, p))).digest('hex').slice(0, 8);

const files = [
  ...readdirSync(join(root, 'src')).filter((f) => f.endsWith('.js')).sort().map((f) => `src/${f}`),
  'vendor/three/three.module.js',
  'vendor/three/three.core.js',
];
const imports = { three: `./vendor/three/three.module.js?v=${hash('vendor/three/three.module.js')}` };
for (const f of files) imports[`./${f}`] = `./${f}?v=${hash(f)}`;

// 전체 빌드 번호: 모든 해시를 합친 것 (패널 아래에 표시)
const build = createHash('sha1').update(Object.values(imports).join('|') + hash('src/style.css') + hash('maps/school-map.json')).digest('hex').slice(0, 7);

const indexPath = join(root, 'index.html');
let html = readFileSync(indexPath, 'utf8');
const map = JSON.stringify({ imports }, null, 2).replace(/\n/g, '\n    ');
html = html.replace(/<script type="importmap">[\s\S]*?<\/script>/, `<script type="importmap">\n    ${map}\n  </script>`);
html = html.replace(/href="src\/style\.css(\?v=[^"]*)?"/, `href="src/style.css?v=${hash('src/style.css')}"`);
// (예전 버전은 첫 도장 뒤 './src/…'로 바뀐 주소를 못 찾아 main.js 주소가 갱신되지 않았다)
html = html.replace(/<script type="module" src="(\.\/)?src\/main\.js(\?v=[^"]*)?"><\/script>/, `<script type="module" src="${imports['./src/main.js']}"></script>`);
html = html.replace(/<meta name="build" content="[^"]*"\s*\/?>/, `<meta name="build" content="${build}" />`);
writeFileSync(indexPath, html);
console.log(`build ${build}`);
