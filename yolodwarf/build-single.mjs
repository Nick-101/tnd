// 화면·엔진·데이터를 HTML 한 파일로 묶는다. 쓰는 법: node build-single.mjs → dist/yolodwarf51-single.html
// 웹에 올리는 용도다. 묶은 파일은 <html>/<body> 없이 내용만 담는다(올리는 곳이 감싼다. 브라우저로 직접 열어도 된다).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
const read = f => readFileSync(join(root, f), 'utf8');
const strip = src => src.replace(/^import .*$/gm, '').replace(/^export /gm, '');
const data = JSON.stringify(JSON.parse(read('data/yolodwarf5_data.json'))).replace(/</g, '\\u003c');
const body = read('index.html').match(/<body>([\s\S]*?)<noscript>/)[1].trim();
// 엔진은 'import * as E'로 쓰이므로 한 덩어리(E)로 감싼다. 나머지는 이름으로 가져다 쓰므로 그대로 잇는다.
const engineSrc = read('js/engine.js');
const names = [...engineSrc.matchAll(/^export (?:async )?(?:function\*?|const|let|class) ([A-Za-z_$][\w$]*)/gm)].map(m => m[1]);
if (/^export \{|^export default/m.test(engineSrc)) throw new Error('engine.js: 묶지 못하는 export 꼴이 있다');
const engine = `// ── js/engine.js\nconst E = (() => {\n${strip(engineSrc)}\nreturn { ${names.join(', ')} };\n})();`;
const js = [engine, ...['js/rng.js', 'js/game.js', 'js/ui.js'].map(f => `// ── ${f}\n${strip(read(f))}`)].join('\n');

const html = `<title>욜로드워프 데모 5.1</title>
<meta name="claude:viewport-fit-sides" content="cover">
<style>
${read('css/style.css')}
html, body { height: 100%; }
main { padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); }
</style>
${body}
<script type="module">
globalThis.__YOLO_DATA__ = ${data};
${js}
</script>
`;
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist/yolodwarf51-single.html'), html);
console.log(`dist/yolodwarf51-single.html (${(html.length / 1024).toFixed(0)}KB)`);
