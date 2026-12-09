#!/usr/bin/env node
// swap-asset: 3D 에셋 파일(glb/gltf/fbx/obj/dae/3ds/stl/ply/zip)을 glb로 변환해
// Three.js 단일 HTML 안의 지정 오브젝트(나무/자동차 등)를 교체한 새 HTML을 만든다.
//
// 사용법:
//   node swap.mjs --html <HTML 경로> --target tree --asset <에셋 경로> [옵션]
//   node swap.mjs --html <HTML 경로> --target building --gen <생성기.js> --variants 4 --prompt "부서진 건물"   (코드로 만든 모델로 교체)
//   node swap.mjs --html <HTML 경로> --list                   (교체 가능 대상 보기)
//   node swap.mjs --scan [폴더 ...]                           (HTML·에셋이 어디 있는지 찾기. 폴더를 안 주면 현재 폴더)
//
// 옵션:
//   --out <파일>      출력 경로 (기본: <원본>_swapped.html, 이미 있으면 번호를 붙임. 원본은 절대 덮어쓰지 않음)
//   --rotate-y <도>   모델 방향 보정 (예: 90, 180)
//   --flip            앞뒤 반전 (= --rotate-y 180)
//   --height <m>      나무 등 높이 기준 대상의 목표 높이
//   --credit "<문구>" 출처/라이선스 문구를 HTML 주석으로 기록
//   --gen <파일.js>   생성기(코드로 모델 짓기). 여러 번·--asset 과 혼용 가능. --variants N(변형 수) --seed S --param k=v(생성기 값) --prompt "요청"
//   --max-mb <n>      glb 용량 경고 기준 (기본 4)
//   --dry-run         변환/검사만 하고 파일은 만들지 않음

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.resolve(HERE, '..');
const MODEL_EXT = ['.glb', '.gltf', '.fbx', '.obj', '.dae', '.3ds', '.stl', '.ply', '.blend']; // .blend 는 PC에 Blender가 있을 때만(아래 blendToGlb)
const SKIP_EXT = new Set(['.max', '.ma', '.mb', '.c4d', '.skp']); // 변환 불가: 안내만

const die = (msg, code = 1) => { console.error('✗ ' + msg); process.exit(code); };
const log = (msg) => console.log(msg);

/* ---------- 인자 ---------- */
function parseArgs(argv) {
  const a = { flip: false, list: false, dry: false, maxMb: 4 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], next = () => argv[++i];
    if (k === '--html') a.html = next();
    else if (k === '--target') a.target = next();
    else if (k === '--asset') (a.assets ||= []).push(next());   // 여러 번 쓰면 한 대상에 모델을 섞어 사용
    else if (k === '--out') a.out = next();
    else if (k === '--rotate-y') a.rotY = Number(next());
    else if (k === '--flip') a.flip = true;
    else if (k === '--height') a.height = Number(next());
    else if (k === '--credit') a.credit = next();
    else if (k === '--gen') (a.gens ||= []).push(next());            // 코드로 만드는 모델(생성기 JS 파일). --asset 과 섞어 써도 됨
    else if (k === '--variants') a.variants = Number(next());        // 생성기 파일마다 시드를 바꿔 N개 변형
    else if (k === '--seed') a.seed = Number(next());
    else if (k === '--param') { const [pk, ...pv] = next().split('='); (a.params ||= {})[pk] = pv.join('='); }   // 생성기에 넘기는 값(key=value)
    else if (k === '--prompt') a.prompt = next();                    // 사용자 요청 문구(결과 HTML 주석에 기록)
    else if (k === '--max-mb') a.maxMb = Number(next());
    else if (k === '--list') a.list = true;
    else if (k === '--scan') { (a.scan ||= []); if (argv[i + 1] && !argv[i + 1].startsWith('--')) a.scan.push(argv[++i]); }   // 폴더를 안 주면 현재 폴더
    else if (k === '--dry-run') a.dry = true;
    else die(`알 수 없는 옵션: ${k}`);
  }
  return a;
}

/* ---------- 에셋 찾기 ---------- */
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

function resolveAsset(input) {
  let p = path.resolve(input);
  if (!fs.existsSync(p)) die(`에셋을 찾을 수 없습니다: ${input}\n  → assets 폴더에 파일을 넣었는지, 파일 이름이 맞는지 확인해 주세요.`);

  if (fs.statSync(p).isFile() && path.extname(p).toLowerCase() === '.zip') {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swap-asset-'));
    // Windows 기본 tar(bsdtar)가 zip을 풀 수 있다. Git Bash의 GNU tar는 'C:' 경로를 원격 호스트로 오해하므로
    // 파일명만 넘기고 cwd 를 zip 폴더로 둔다.
    const winTar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
    const tarBin = process.platform === 'win32' && fs.existsSync(winTar) ? winTar : 'tar';
    const r = spawnSync(tarBin, ['-xf', path.basename(p), '-C', tmp], { cwd: path.dirname(p), encoding: 'utf8' });
    if (r.status !== 0) die(`zip 압축을 풀지 못했습니다: ${r.stderr || r.error}`);
    p = tmp;
  }

  if (fs.statSync(p).isDirectory()) {
    const models = walk(p).filter((f) => MODEL_EXT.includes(path.extname(f).toLowerCase()));
    if (models.length === 0) {
      const bad = walk(p).filter((f) => SKIP_EXT.has(path.extname(f).toLowerCase()));
      die(bad.length
        ? `변환할 수 없는 형식입니다(${[...new Set(bad.map((f) => path.extname(f)))].join(', ')}). 원본 프로그램에서 glb/fbx/obj 로 내보내기(Export) 한 파일이 필요합니다.`
        : `폴더 안에서 3D 모델 파일(${MODEL_EXT.join(' ')})을 찾지 못했습니다.`);
    }
    if (models.length > 1) {
      // 같은 모델이 glb + fbx + obj 로 같이 들어 있는 팩이 흔하다 → 같은 이름이면 glb 우선
      const byStem = new Map();
      for (const f of models) {
        const stem = path.basename(f, path.extname(f)).toLowerCase();
        const cur = byStem.get(stem);
        if (!cur || MODEL_EXT.indexOf(path.extname(f).toLowerCase()) < MODEL_EXT.indexOf(path.extname(cur).toLowerCase())) byStem.set(stem, f);
      }
      const uniq = [...byStem.values()];
      if (uniq.length > 1) {
        die('모델 파일이 여러 개입니다. 어느 것을 쓸지 파일을 지정해 주세요:\n' +
          uniq.slice(0, 40).map((f) => '  - ' + path.relative(process.cwd(), f)).join('\n') +
          (uniq.length > 40 ? `\n  … 외 ${uniq.length - 40}개` : ''), 2);
      }
      return uniq[0];
    }
    return models[0];
  }

  const ext = path.extname(p).toLowerCase();
  if (SKIP_EXT.has(ext)) die(`${ext} 는 변환할 수 없습니다. 원본 프로그램에서 glb/fbx/obj 로 내보내기 한 파일이 필요합니다.`);
  if (!MODEL_EXT.includes(ext)) die(`지원하지 않는 형식입니다: ${ext}  (지원: ${MODEL_EXT.join(' ')} zip)`);
  return p;
}

/* ---------- 변환 (assimpjs) ---------- */
function loadAssimp() {
  const req = createRequire(path.join(SKILL, 'package.json'));
  try { return req('assimpjs'); } catch {
    log('… 변환 도구(assimpjs)를 처음 한 번 설치합니다 (인터넷 필요, 약 몇 MB)');
    const r = spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: SKILL, shell: true, stdio: 'inherit' });
    if (r.status !== 0) die('assimpjs 설치에 실패했습니다. 인터넷 연결과 Node.js 설치를 확인해 주세요.');
    return req('assimpjs');
  }
}

/* .blend: assimpjs 가 못 읽으므로, PC에 Blender 가 있으면 창 없이(-b) 실행해 glb 로 내보낸다.
 * 없으면 안내하고 멈춘다(Blender 설치를 강요하지 않음). 환경변수 BLENDER 로 경로 지정 가능. */
function findBlender() {
  const cands = [];
  if (process.env.BLENDER) cands.push(process.env.BLENDER);
  if (process.platform === 'win32') {
    for (const root of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)) {
      const base = path.join(root, 'Blender Foundation');
      if (!fs.existsSync(base)) continue;
      const vers = fs.readdirSync(base).filter((d) => /^Blender/i.test(d)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const v of vers) cands.push(path.join(base, v, 'blender.exe'));
    }
  } else if (process.platform === 'darwin') cands.push('/Applications/Blender.app/Contents/MacOS/Blender');
  else cands.push('/usr/bin/blender', '/snap/bin/blender', '/usr/local/bin/blender');
  for (const c of cands) if (fs.existsSync(c)) return c;
  const w = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['blender'], { encoding: 'utf8' });
  return w.status === 0 ? w.stdout.split(/\r?\n/)[0].trim() || null : null;
}

function blendToGlb(blendPath) {
  const exe = findBlender();
  if (!exe) die('.blend 파일을 변환하려면 Blender가 필요한데 이 PC에서 찾지 못했습니다.\n  → Blender에서 File > Export > glTF 2.0 (.glb) 로 내보낸 파일을 assets 폴더에 넣어 주세요.');
  log('… .blend → glb 변환 중 (Blender 창 없이 실행, 잠시 걸릴 수 있어요)');
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'swap-asset-blend-')), 'out.glb').split(path.sep).join('/');
  const py = "import bpy\nbpy.ops.export_scene.gltf(filepath=r'" + out + "', export_format='GLB')";
  const r = spawnSync(exe, ['-b', blendPath, '--python-expr', py], { encoding: 'utf8', timeout: 180000 });
  if (!fs.existsSync(out)) die('Blender 변환에 실패했습니다.\n' + String(r.stderr || r.stdout || r.error || '').split('\n').slice(-8).join('\n'));
  return fs.readFileSync(out);
}

async function toGlb(modelPath) {
  const ext = path.extname(modelPath).toLowerCase();
  if (ext === '.glb') return fs.readFileSync(modelPath);
  if (ext === '.blend') return blendToGlb(modelPath);

  log(`… ${ext} → glb 변환 중 (assimpjs)`);
  const ajs = await loadAssimp()();
  const dir = path.dirname(modelPath);
  const fl = new ajs.FileList();
  fl.AddFile(path.basename(modelPath), fs.readFileSync(modelPath)); // 첫 파일이 메인 모델
  let n = 0, bytes = 0;
  for (const f of walk(dir)) {
    if (f === modelPath) continue;
    const st = fs.statSync(f);
    if (st.size > 30e6 || bytes > 150e6 || n > 300) continue;    // 텍스처/mtl/bin 등 곁파일만, 상한 있음
    fl.AddFile(path.relative(dir, f).split(path.sep).join('/'), fs.readFileSync(f));
    n++; bytes += st.size;
  }
  const res = ajs.ConvertFileList(fl, 'glb2');
  if (!res.IsSuccess() || res.FileCount() === 0) die(`변환 실패 (${res.GetErrorCode()}). 파일이 깨졌거나 지원하지 않는 변형일 수 있습니다. 다른 형식(glb/fbx/obj)으로 다시 내보내 보세요.`);
  return Buffer.from(res.GetFile(0).GetContent());
}

/* 외부 텍스처 처리: glb 안 이미지가 파일 경로(uri)만 가리키면 브라우저에서 못 읽는다.
 *  - 모델 폴더에서 같은 이름 파일을 찾으면 glb 안에 data URI 로 포함시키고,
 *  - 못 찾으면(또는 브라우저가 못 읽는 형식이면) 텍스처 참조를 제거해 색만으로라도 표시되게 한다.
 * 반환: { glb, embedded:[이름], missing:[이름] } */
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
function fixTextures(buf, modelDir) {
  if (buf.length < 20 || buf.readUInt32LE(0) !== 0x46546c67) return { glb: buf, embedded: [], missing: [] };
  const jsonLen = buf.readUInt32LE(12);
  const j = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  const images = j.images || [];
  const embedded = [], missing = [], badImg = new Set();
  if (!images.some((im) => im.uri && !im.uri.startsWith('data:'))) return { glb: buf, embedded, missing };

  const files = walk(modelDir);
  images.forEach((im, i) => {
    if (!im.uri || im.uri.startsWith('data:')) return;
    const name = decodeURIComponent(im.uri).split(/[\\/]/).pop();
    const hit = files.find((f) => path.basename(f).toLowerCase() === name.toLowerCase());
    const mime = hit && MIME[path.extname(hit).toLowerCase()];
    if (hit && mime) { im.uri = `data:${mime};base64,${fs.readFileSync(hit).toString('base64')}`; embedded.push(name); }
    else { badImg.add(i); missing.push(hit ? `${name} (브라우저가 못 읽는 형식)` : name); }
  });

  if (badImg.size) {
    const badTex = new Set((j.textures || []).map((t, i) => (badImg.has(t.source) ? i : -1)).filter((i) => i >= 0));
    const strip = (o) => {
      if (!o || typeof o !== 'object') return;
      for (const k of Object.keys(o)) {
        if (/Texture$/.test(k) && o[k] && badTex.has(o[k].index)) delete o[k];
        else strip(o[k]);
      }
    };
    (j.materials || []).forEach(strip);
  }

  let js = Buffer.from(JSON.stringify(j), 'utf8');
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);   // JSON 청크는 공백으로 4바이트 정렬
  const rest = buf.slice(20 + jsonLen);                                       // BIN 청크 등
  const head = Buffer.alloc(20);
  buf.copy(head, 0, 0, 20);
  head.writeUInt32LE(js.length, 12);
  head.writeUInt32LE(12 + 8 + js.length + rest.length, 8);
  return { glb: Buffer.concat([head, js, rest]), embedded, missing };
}

/* glb 헤더 검사 + 메시/재질 개수 요약 */
function inspectGlb(buf) {
  if (buf.length < 20 || buf.readUInt32LE(0) !== 0x46546c67) die('유효한 glb 가 아닙니다.');
  const jsonLen = buf.readUInt32LE(12);
  const j = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  let tris = 0;
  for (const m of j.meshes || []) for (const p of m.primitives || []) {
    if (p.indices !== undefined) tris += (j.accessors[p.indices].count / 3) | 0;
    else if (p.attributes?.POSITION !== undefined) tris += (j.accessors[p.attributes.POSITION].count / 3) | 0;
  }
  return { meshes: (j.meshes || []).length, materials: (j.materials || []).length, textures: (j.textures || []).length, tris, skinned: (j.skins || []).length > 0 };
}

/* ---------- HTML 주입 ---------- */
const RT_START = '<!--swap-runtime:start-->', RT_END = '<!--swap-runtime:end-->';
const dataMarks = (t) => [`<!--swap-data:${t}:start-->`, `<!--swap-data:${t}:end-->`];

const replaceBetween = (html, s, e, block) => {
  const i = html.indexOf(s), j = html.indexOf(e);
  if (i < 0 || j < 0) return null;
  return html.slice(0, i) + block + html.slice(j + e.length);
};

function inject(html, profile, target, tcfg, b64, credit) {
  const loader = fs.readFileSync(path.join(SKILL, 'vendor', 'GLTFLoader.r128.js'), 'utf8');
  const runtime = fs.readFileSync(path.join(HERE, 'gen-lib.js'), 'utf8') + '\n' + fs.readFileSync(path.join(HERE, 'runtime.js'), 'utf8');   // 도우미 → 런타임 순서
  // three.js MIT 라이선스는 사본마다 고지를 유지해야 하므로 삽입하는 로더 앞에 전문을 주석으로 붙인다
  const license = fs.readFileSync(path.join(SKILL, 'vendor', 'THREE_LICENSE.txt'), 'utf8').replace(/\*\//g, '* /');
  const banner = `/*! three.js r128 examples (GLTFLoader) — 아래 라이선스를 유지해야 합니다\n${license}*/\n`;
  const rtBlock = `${RT_START}<script>\n${banner}${loader}\n${runtime}\n</script>${RT_END}`;
  const [ds, de] = dataMarks(target);
  const dataBlock = `${ds}<script>` +
    `${credit ? `/* asset credit [${target}]: ${credit.replace(/\*\//g, '* /')} */` : ''}` +
    `__SWAP.assets[${JSON.stringify(target)}]=${JSON.stringify(b64).replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--')};` +   // 항목: glb(base64) 문자열 또는 {gen:true,code,...}; script 닫힘 태그로 HTML 이 깨지지 않게 이스케이프
    `__SWAP.cfg[${JSON.stringify(target)}]=${JSON.stringify(tcfg)};</script>${de}`;

  // 1) 런타임(+GLTFLoader): 있으면 최신으로 교체, 없으면 메인 스크립트 앞에 삽입
  let out = replaceBetween(html, RT_START, RT_END, rtBlock);
  if (out === null) {
    const m = profile.mainScriptRe.exec(html);
    if (!m) die('HTML에서 메인 스크립트 위치를 찾지 못했습니다(프로필 mainScriptRe).');
    out = html.slice(0, m.index) + rtBlock + '\n' + html.slice(m.index);
  }

  // 2) 대상별 데이터: 있으면 교체, 없으면 런타임 블록 바로 뒤에 삽입
  const rep = replaceBetween(out, ds, de, dataBlock);
  if (rep !== null) out = rep;
  else {
    const k = out.indexOf(RT_END) + RT_END.length;
    out = out.slice(0, k) + '\n' + dataBlock + out.slice(k);
  }

  // 3) 코드 훅 (이미 있으면 건너뜀)
  for (const p of profile.patches) {
    if (out.includes(p.marker)) continue;
    if (p.legacy && out.includes(p.legacy)) { out = out.replace(p.legacy, () => p.replaceLegacy); continue; }   // 이전 버전 훅 업그레이드
    const idx = out.indexOf(p.find);
    if (idx < 0) die(`훅을 넣을 코드 위치를 찾지 못했습니다: ${p.find.slice(0, 50)}…\n  → HTML 버전이 프로필과 다릅니다. profiles/ 를 확인해 주세요.`);
    out = out.slice(0, idx) + p.replace + out.slice(idx + p.find.length);
  }
  return out;
}

function nextFree(file) {
  if (!fs.existsSync(file)) return file;
  const { dir, name, ext } = path.parse(file);
  for (let i = 2; ; i++) { const f = path.join(dir, `${name}_${i}${ext}`); if (!fs.existsSync(f)) return f; }
}

/* ---------- 프로필 / 스캔 ---------- */
async function loadProfiles() {
  const profDir = path.join(HERE, 'profiles');
  const out = [];
  for (const f of fs.readdirSync(profDir).filter((f) => f.endsWith('.mjs'))) out.push((await import(pathToFileURL(path.join(profDir, f)).href)).default);
  return out;
}

/* --scan: HTML·에셋이 어느 폴더에 있든 찾아 준다(프로젝트 구조를 가정하지 않기 위함).
 * 지원되는 HTML(프로필이 알아보는 것)과 3D 에셋 후보를 상대 경로로 나열한다. 깊이 4, node_modules 와 점(.)으로 시작하는 폴더(.git, 에이전트/도구 설정·임시 폴더 등)는 건너뜀. */
async function scan(dirs) {
  const skip = (name) => name === 'node_modules' || name.startsWith('.');
  const profiles = await loadProfiles();
  const htmls = [], assets = [];
  const rec = (dir, depth) => {
    let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (depth < 4 && !skip(e.name)) rec(p, depth + 1); continue; }
      const ext = path.extname(e.name).toLowerCase();
      if (ext === '.html' || ext === '.htm') htmls.push(p);
      else if (MODEL_EXT.includes(ext) || ext === '.zip') assets.push(p);
    }
  };
  for (const d of dirs) {
    if (!fs.existsSync(d) || !fs.statSync(d).isDirectory()) die(`스캔할 폴더가 없습니다: ${d}`);
    rec(path.resolve(d), 0);
  }
  const rel = (p) => path.relative(process.cwd(), p) || p;
  const mb = (p) => (fs.statSync(p).size / 1048576).toFixed(1) + 'MB';
  log('교체할 수 있는 HTML:');
  let n = 0;
  for (const f of [...new Set(htmls)].sort()) {
    let size; try { size = fs.statSync(f).size; } catch { continue; }
    if (size > 80e6) continue;
    const text = fs.readFileSync(f, 'utf8');
    const p = profiles.find((x) => x.detect(text));
    if (p) { log(`  - ${rel(f)}  (${mb(f)}, 프로필 ${p.name}${/_swapped(_\d+)?\.html?$/i.test(f) ? ', 이전 결과물' : ''})`); n++; }
  }
  if (!n) log('  (없음 — 이 스킬이 아는 구조의 HTML을 못 찾았습니다. SKILL.md 의 "새 HTML 지원하기" 참고)');
  log('3D 에셋 후보:');
  const list = [...new Set(assets)].sort();
  list.slice(0, 60).forEach((f) => log(`  - ${rel(f)}  (${mb(f)})`));
  if (!list.length) log('  (없음)');
  if (list.length > 60) log(`  … 외 ${list.length - 60}개`);
  process.exit(0);
}

/* ---------- main ---------- */
const a = parseArgs(process.argv.slice(2));
if (a.scan) await scan(a.scan.length ? a.scan : [process.cwd()]);
if (!a.html) die('--html <대상 HTML> 이 필요합니다. (어디 있는지 모르면 --scan 으로 찾을 수 있습니다)');
const htmlPath = path.resolve(a.html);
if (!fs.existsSync(htmlPath)) die(`HTML 파일이 없습니다: ${a.html}`);
const html = fs.readFileSync(htmlPath, 'utf8');

let profile = (await loadProfiles()).find((p) => p.detect(html)) || null;
if (!profile) die('이 HTML은 아직 지원되는 구조가 아닙니다 (일치하는 profiles/*.mjs 없음).\n  → SKILL.md 의 "새 HTML 지원하기" 절차로 프로필을 먼저 만들어야 합니다.', 3);

if (a.list || !a.target) {
  log(`프로필: ${profile.name}\n교체 가능한 대상:`);
  for (const [k, t] of Object.entries(profile.targets)) log(`  - ${k} (${t.aliases.join(', ')}): ${t.desc}`);
  log(`미지원: ${profile.unsupported.join(', ')}`);
  process.exit(0);
}

const want = a.target.trim().toLowerCase();
const target = Object.keys(profile.targets).find((k) => k === want || profile.targets[k].aliases.some((x) => x.toLowerCase() === want));
if (!target) die(`'${a.target}' 은(는) 교체할 수 없는 대상입니다. 가능한 대상: ${Object.keys(profile.targets).join(', ')}\n  미지원: ${profile.unsupported.join(', ')}`);
if (!a.assets?.length && !a.gens?.length) die('--asset <파일|폴더|zip> 또는 --gen <생성기.js> 가 필요합니다. (여러 모델을 섞어 쓰려면 여러 번)');

const b64s = [];
for (const input of a.assets || []) {
  const modelPath = resolveAsset(input);
  log(`에셋: ${path.relative(process.cwd(), modelPath)}`);
  const fixed = fixTextures(await toGlb(modelPath), path.dirname(modelPath));
  const glb = fixed.glb;
  if (fixed.embedded.length) log(`  텍스처 포함: ${fixed.embedded.join(', ')}`);
  if (fixed.missing.length) log(`  ! 텍스처 이미지 파일을 찾지 못해 색만 적용합니다: ${fixed.missing.join(', ')}\n    → 이 이미지를 모델 파일과 같은 폴더(또는 하위 폴더)에 넣고 다시 실행하면 입혀집니다.`);
  const info = inspectGlb(glb);
  const mb = glb.length / 1048576;
  log(`  glb: ${mb.toFixed(2)}MB · 메시 ${info.meshes} · 재질 ${info.materials} · 텍스처 ${info.textures} · 삼각형 ${info.tris.toLocaleString()}`);
  if (info.meshes === 0) die('모델 안에 메시가 없습니다.');
  if (info.skinned) log('  ! 뼈대/애니메이션이 있는 모델입니다. 정지 포즈로만 표시될 수 있습니다.');
  if (mb > a.maxMb) log(`  ! glb가 ${mb.toFixed(1)}MB 입니다. base64로 HTML에 넣으면 약 ${(mb * 1.34).toFixed(1)}MB가 늘어납니다. 가벼운(저폴리) 모델을 권장합니다.`);
  if (target === 'tree' && info.tris > 20000) log(`  ! 나무는 수백 그루가 복제됩니다. 삼각형 ${info.tris.toLocaleString()}개면 느려질 수 있습니다(권장 ~5천 이하).`);
  b64s.push(glb.toString('base64'));
}

/* 생성기: 코드로 만드는 모델. 파일 내용을 그대로 HTML 에 넣고 런타임이 실행한다(용량 거의 없음).
 * 계약: 파일 내용 = 함수 본문, 인자 (THREE, G, rnd, params, index), THREE.Object3D 를 return. 여기서는 문법만 검사하고 실제 실행은 브라우저에서 한다. */
for (const gf of a.gens || []) {
  const gp = path.resolve(gf);
  if (!fs.existsSync(gp)) die(`생성기 파일을 찾을 수 없습니다: ${gf}`);
  const code = fs.readFileSync(gp, 'utf8');
  try { new Function('THREE', 'G', 'rnd', 'params', 'index', code); } catch (e) { die(`생성기 문법 오류 (${gf}): ${e.message}`); }
  if (!/\breturn\b/.test(code)) die(`생성기에 return 이 없습니다 (${gf}). THREE.Object3D 를 반환해야 합니다.`);
  const nv = Math.max(1, Math.floor(a.variants || 1));
  log(`생성기: ${path.relative(process.cwd(), gp)}  (변형 ${nv}개, 시드 ${a.seed || 1}~)`);
  for (let v = 0; v < nv; v++) b64s.push({ gen: true, name: path.basename(gp), code, seed: (a.seed || 1) + v, params: a.params || {} });
}
if (a.gens?.length && !a.credit) a.credit = '코드로 생성한 모델(에이전트가 직접 작성, 외부 에셋 아님)' + (a.prompt ? ': ' + a.prompt : '');

const base = profile.targets[target];
const tcfg = {
  by: base.by,
  size: target === 'tree' && a.height ? a.height : base.size,
  rotY: (a.rotY || 0) + (a.flip ? 180 : 0),
  ...(base.kinds ? { kinds: base.kinds } : {}),
};

const out = inject(html, profile, target, tcfg, b64s, a.credit);
const outPath = a.out ? path.resolve(a.out) : nextFree(path.join(path.dirname(htmlPath), path.basename(htmlPath, '.html').replace(/_swapped(_\d+)?$/, '') + '_swapped.html'));
if (outPath === htmlPath) die('원본을 덮어쓸 수 없습니다. 다른 --out 을 지정해 주세요.');
if (a.dry) { log('(dry-run) 파일은 만들지 않았습니다.'); process.exit(0); }
fs.writeFileSync(outPath, out);
log(`✓ 완료: ${outPath}  (${(out.length / 1048576).toFixed(2)}MB, 대상=${target}, 모델 ${b64s.length}개${a.gens?.length ? ' (생성 포함)' : ''})`);
log(`  방향이 어긋나면 --rotate-y 90 / --flip, 크기가 어긋나면 --height 로 조정해 다시 실행하세요.`);
