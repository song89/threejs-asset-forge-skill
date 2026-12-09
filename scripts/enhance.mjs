#!/usr/bin/env node
// enhance: 교체가 끝난(또는 원본) Three.js 단일 HTML에 그래픽 향상(블룸 + 앰비언트 오클루전 + 조명 보정)을 주입한다.
// 원본은 덮어쓰지 않고 새 파일로 낸다. 여러 번 실행해도 안전하다(마커로 교체).
//
// 사용법:
//   node enhance.mjs --html <HTML 경로> [--out <파일>]
//
// 주입된 HTML에서: 주소 뒤에 ?fx=off | bloom | full 로 단계를 고정, G 키로 순환, 기본은 느리면 자동으로 낮춤.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.resolve(HERE, '..');
const die = (msg, code = 1) => { console.error('✗ ' + msg); process.exit(code); };

const a = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--html') a.html = argv[++i];
  else if (argv[i] === '--out') a.out = argv[++i];
  else die(`알 수 없는 옵션: ${argv[i]}`);
}
if (!a.html) die('--html <대상 HTML> 이 필요합니다.');
const htmlPath = path.resolve(a.html);
if (!fs.existsSync(htmlPath)) die(`HTML 파일이 없습니다: ${a.html}`);
const html = fs.readFileSync(htmlPath, 'utf8');

const profDir = path.join(HERE, 'profiles');
let profile = null;
for (const f of fs.readdirSync(profDir).filter((f) => f.endsWith('.mjs'))) {
  const p = (await import(pathToFileURL(path.join(profDir, f)).href)).default;
  if (p.detect(html)) { profile = p; break; }
}
if (!profile) die('이 HTML은 아직 지원되는 구조가 아닙니다 (일치하는 profiles/*.mjs 없음).', 3);
if (!profile.fx) die(`프로필 '${profile.name}' 에 그래픽 향상(fx) 훅 정의가 없습니다.`, 3);

// three r128 후처리 스크립트(비모듈) — 순서 중요
const ORDER = ['SimplexNoise', 'CopyShader', 'LuminosityHighPassShader', 'SSAOShader', 'GammaCorrectionShader',
  'EffectComposer', 'MaskPass', 'ShaderPass', 'RenderPass', 'UnrealBloomPass', 'SSAOPass'];
const vendor = ORDER.map((n) => fs.readFileSync(path.join(SKILL, 'vendor', 'postfx', n + '.js'), 'utf8')).join('\n');
const fx = fs.readFileSync(path.join(HERE, 'fx.js'), 'utf8');
const S = '<!--swap-fx:start-->', E = '<!--swap-fx:end-->';
// three.js MIT 라이선스는 사본마다 고지를 유지해야 하므로 삽입하는 코드 앞에 전문을 주석으로 붙인다
const license = fs.readFileSync(path.join(SKILL, 'vendor', 'THREE_LICENSE.txt'), 'utf8').replace(/\*\//g, '* /');
const banner = `/*! three.js r128 examples (EffectComposer, UnrealBloomPass, SSAOPass 등) — 아래 라이선스를 유지해야 합니다\n${license}*/\n`;
const block = `${S}<script>\n${banner}${vendor}\n${fx}\n</script>${E}`;

let out;
const i = html.indexOf(S), j = html.indexOf(E);
if (i >= 0 && j >= 0) out = html.slice(0, i) + block + html.slice(j + E.length);
else {
  const m = profile.mainScriptRe.exec(html);
  if (!m) die('HTML에서 메인 스크립트 위치를 찾지 못했습니다(프로필 mainScriptRe).');
  out = html.slice(0, m.index) + block + '\n' + html.slice(m.index);
}

for (const p of profile.fx.patches) {
  if (out.includes(p.marker)) continue;
  const idx = out.indexOf(p.find);
  if (idx < 0) die(`훅을 넣을 코드 위치를 찾지 못했습니다: ${p.find.slice(0, 50)}…\n  → HTML 버전이 프로필과 다릅니다.`);
  out = out.slice(0, idx) + p.replace + out.slice(idx + p.find.length);
}

function nextFree(file) {
  if (!fs.existsSync(file)) return file;
  const { dir, name, ext } = path.parse(file);
  for (let k = 2; ; k++) { const f = path.join(dir, `${name}_${k}${ext}`); if (!fs.existsSync(f)) return f; }
}
const outPath = a.out ? path.resolve(a.out)
  : nextFree(path.join(path.dirname(htmlPath), path.basename(htmlPath, '.html').replace(/_swapped(_\d+)?$/, '') + '_swapped.html'));
if (outPath === htmlPath) die('원본을 덮어쓸 수 없습니다. 다른 --out 을 지정해 주세요.');
fs.writeFileSync(outPath, out);
console.log(`✓ 완료: ${outPath}  (${(out.length / 1048576).toFixed(2)}MB)`);
console.log('  주소 뒤에 ?fx=full | bloom | off 로 단계 고정, 화면에서 G 키로 순환(기본: 느리면 자동으로 낮춤).');
