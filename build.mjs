// ============================================================
// build.mjs — 把 three + GLTFLoader + src/app/*.js 打进单个 HTML
// 用法：node build.mjs
// 产物：dist/index.html + dist/assets/（GLB 与蒙皮保持外部文件）
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertDomIds } from './tools/check_dom_ids.mjs';
import { assertTopology, analyze } from './tools/check_topology.mjs';
import { stripAppComments } from './tools/strip_comments.mjs';
import { loadAppManifest } from './tools/app_manifest.mjs';
import { readAppVersion, versionLabel, injectVersion, verifyDist } from './tools/build_meta.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const APP_MANIFEST = loadAppManifest(ROOT);
const SRC = path.join(ROOT, 'src');
const VENDOR = path.join(ROOT, 'vendor');
// v8-g4：APACHE_DIST_DIR 可把产物写到别处（复现性自证：同一输入构建两次比对全树哈希）。
// 输出目录会被整体删除重建，所以拒绝仓库根、仓库的上级目录和 src/assets 等源码目录。
const DIST = (() => {
  const want = process.env.APACHE_DIST_DIR;
  if (!want) return path.join(ROOT, 'dist');
  const d = path.resolve(want);
  const rel = path.relative(d, ROOT);
  const insideSrc = ['src', 'assets', 'tools', 'vendor', 'docs', '.git'].some(x => {
    const r = path.relative(path.join(ROOT, x), d);
    return r === '' || (!r.startsWith('..') && !path.isAbsolute(r));
  });
  if (d === ROOT || rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)) || insideSrc) {
    throw new Error('APACHE_DIST_DIR 不能指向仓库根、其上级目录或源码目录：' + d);
  }
  if (fs.existsSync(d) && fs.readdirSync(d).length && !fs.existsSync(path.join(d, 'index.html'))) {
    throw new Error('APACHE_DIST_DIR 非空且不像旧产物目录（无 index.html），拒绝清空：' + d);
  }
  return d;
})();

// Phase 1-B：模块依赖拓扑检查（无反向引用 / 依赖≤契约 / 引用符号入契约）
// —— 与 DOM id 契约同性质：违规直接构建失败（契约见 docs/module-contracts.md）
assertTopology();

// 读入即归一化 CRLF→LF：构建输入可能因仓库 checkout 配置（core.autocrlf）残留
// 陈旧 CRLF 工作区副本（实测 vendor/GLTFLoader.js 曾有 4663 个 CR），而 blob/新
// 克隆是 LF——产物字节必须与工作区换行状态解耦，任何机器、任何 clone 配置下
// dist 逐字节可复现（Phase 0-0.7 跨机器复现修复，2026-09-04）
const read = p => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

// ---------- 1. three.module.min.js -> const THREE = {...} ----------
function buildThree() {
  let js = read(path.join(SRC, 'three.module.min.js'));
  const m = js.match(/export\s*\{([^}]*)\}\s*;?\s*$/);
  if (!m) throw new Error('未在 three.module.min.js 尾部找到 export {...}');
  const pairs = m[1].split(',').map(s => s.trim()).filter(Boolean).map(e => {
    const a = e.split(/\s+as\s+/);
    // `x as Y` -> `Y:x`；裸 `x` -> `x:x`
    return a.length === 2 ? `${a[1]}:${a[0]}` : `${a[0]}:${a[0]}`;
  });
  const names = pairs.map(p => p.split(':')[0]);
  js = js.slice(0, m.index) + `\nconst THREE = {${pairs.join(',')}};\n`;
  return { js, names: new Set(names) };
}

// ---------- 2. vendor 模块：去掉 import / export 关键字 ----------
// 返回 {js, needs:Set<string>}，needs 是它从 'three' 里取的符号
function stripModule(file) {
  let js = read(path.join(VENDOR, file));
  const needs = new Set();

  // 头部 `import { ... } from 'three';`
  js = js.replace(/import\s*\{([\s\S]*?)\}\s*from\s*['"]three['"]\s*;?/g, (_, body) => {
    for (const n of body.split(',').map(s => s.trim()).filter(Boolean)) needs.add(n);
    return '';
  });
  // 其它相对路径 import（BufferGeometryUtils 已内联，直接删）
  js = js.replace(/import\s*\{[\s\S]*?\}\s*from\s*['"]\.[^'"]*['"]\s*;?/g, '');
  // 尾部 export 列表
  js = js.replace(/export\s*\{[\s\S]*?\}\s*;?/g, '');
  // `export function foo` / `export class Foo` / `export const foo`
  js = js.replace(/^export\s+(?=(function|class|const|let|var)\b)/gm, '');
  return { js, needs };
}

// ---------- 3. 按数字前缀拼接 app 模块 ----------
function buildApp() {
  const dir = APP_MANIFEST.appDir;
  const files = APP_MANIFEST.files;
  console.log('app 模块顺序：' + files.join(' → '));
  // 2026-11-07 P2-1：产物里剥掉「整行独占注释」（app 包 17.4%），源码注释
  // 完整保留。保守策略与自证见 tools/strip_comments.mjs / _selftest.mjs；
  // 线上要带注释调试时设 APACHE_KEEP_COMMENTS=1 重建。
  const keep = process.env.APACHE_KEEP_COMMENTS === '1';
  let nLines = 0, nBytes = 0;
  const parts = files.map(f => {
    const raw = read(path.join(dir, f));
    if (keep) return `\n// ===== ${f} =====\n` + raw;
    const r = stripAppComments(raw);
    nLines += r.removedLines; nBytes += r.removedBytes;
    return `\n// ===== ${f} =====\n` + r.code;
  });
  const all = parts.join('\n');
  // 防 IIFE 破坏：app 代码禁止出现模块语法（会逃逸单 IIFE 共享作用域约定）。
  // from 后跟任意引号内容都算；`import(` 动态导入同样破坏单文件形态
  if (/\bimport\s*[\{(]|from\s*['"]/.test(all)) {
    const bad = files.filter(f => /\bimport\s*[\{(]|from\s*['"]/.test(read(path.join(dir, f))));
    throw new Error('app 模块出现 import 语法（IIFE 约定禁止）：' + bad.join(', '));
  }
  console.log(keep
    ? '构建期注释剥离：已关闭（APACHE_KEEP_COMMENTS=1，产物含完整注释）'
    : `构建期注释剥离：${nLines} 行 / ${(nBytes / 1024).toFixed(1)} KB（APACHE_KEEP_COMMENTS=1 可关闭）`);
  return all;
}

// ---------- 3.5 资源引用存在性检查 ----------
// 代码/模板里写死的 assets/... 路径必须在磁盘存在、且真的被复制进 dist。
// 只认带引号的完整路径字面量，并跳过整行注释——文档里的示例、"已删除件"
// （如 62-detailparts.js 注释里提到的 nose.glb）不是真实引用，不能误报。
// 动态拼接路径（'assets/audio/sfx/' + name + '.mp3' 等）由下方各段的
// readdirSync 隐式保证：目录不存在或为空，构建本就会失败。
function assertAssetRefs() {
  const files = [
    ...APP_MANIFEST.files.map(f => path.join(APP_MANIFEST.appDir, f)),
    path.join(SRC, 'template.html'),
  ];
  const re = /['"`](assets\/[A-Za-z0-9_./-]+\.(?:glb|jpg|png|webp|mp3|wav|txt))['"`]/g;
  const refs = new Set();
  for (const f of files) {
    const code = read(f).split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
    for (const m of code.matchAll(re)) refs.add(m[1]);
  }
  const missing = [...refs].filter(r => !fs.existsSync(path.join(DIST, r)));
  if (missing.length) {
    throw new Error('代码引用的资源未进 dist（文件缺失或复制清单漏项）：' + missing.join(', '));
  }
  return refs.size;
}

// ---------- 3.6 全部顶层声明冲突检查 ----------
// 直接复用拓扑 tokenizer 的物理作用域结果，覆盖 function/var/const/let/class；
// 不再用逐行正则漏掉多行声明，也不让单文件测试绕过整包冲突。
function assertNoDuplicateFunctions() {
  const analysis = analyze(), seen = new Map(), dup = [];
  for (const file of analysis.perFile) {
    for (const name of file.symbols) {
      if (seen.has(name) && seen.get(name) !== file.file) dup.push(`${name}: ${seen.get(name)} / ${file.file}`);
      else seen.set(name, file.file);
    }
  }
  if (dup.length) throw new Error('顶层声明重名（单 IIFE 共享作用域不允许覆盖）：' + dup.join(' | '));
  return seen.size;
}

// ---------- 主流程 ----------
// 构建前静态检查 UI(id) 契约：拼错或改 template 漏改会在运行时才炸，
// 而且往往藏在切场地/进 FPV 之后才走的分支里，冒烟测试抓不到。
// 与上面的禁 import 检查同性质——宁可构建失败，不要发出坏产物。
{
  const r = assertDomIds(ROOT);
  console.log(`id 契约检查：template ${r.defined.size} 个 / 代码引用 ${r.used.size} 个 / 死引用 0`);
}
console.log('顶层声明冲突检查：' + assertNoDuplicateFunctions() + ' 个顶层符号，0 重名');

const three = buildThree();
const bgu = stripModule('BufferGeometryUtils.js');
const gltf = stripModule('GLTFLoader.js');
// meshoptimizer 官方解码器（MIT，内嵌 wasm，~29KB）：assets/*.glb 已做 EXT_meshopt_compression
// 无损压缩（不量化，顶点/索引逐三角形等价），GLTFLoader 必须注入解码器才能读
const meshopt = stripModule('meshopt_decoder.js');

// 两个 vendor 文件所需符号的并集，一次性从 THREE 解构出来
const needs = [...new Set([...bgu.needs, ...gltf.needs])].sort();
const missing = needs.filter(n => !three.names.has(n));
if (missing.length) throw new Error('three 未导出这些符号：' + missing.join(', '));
const destructure = `const {\n  ${needs.join(',\n  ')}\n} = THREE;\n`;

const loaderJs = [
  // 包一层 IIFE：three 压缩后有大量单字母顶层名，避免与内联代码撞名
  '(function(){',
  destructure,
  '// ===== BufferGeometryUtils.js（已内联）=====',
  bgu.js,
  '// ===== GLTFLoader.js（已内联）=====',
  gltf.js,
  '// ===== meshopt_decoder.js（已内联）=====',
  meshopt.js,
  // 统一注入：app 里所有 new THREE.GLTFLoader() 自动具备 meshopt 解码能力，app 代码零改动
  // 2026-10-23 vis1：loader.priority=true 的（目标车辆）插队到队首——车辆是画面主角，不该排在几十个道具后面。
  // 2026-10-21 首屏优先：机体 GLB 先下，其余 GLB 等机体就位（或 8 秒兜底）后排队、最多 4 个同时下载。
  // 旧行为是几十个目标/道具 GLB 与机体同时抢带宽，机体（首屏唯一必需）被拖慢。
  'const _gqNet = () => { try { const c = navigator.connection; if (!c) return 4; if (c.saveData) return 2; const e = c.effectiveType; return e === "slow-2g" || e === "2g" ? 1 : e === "3g" ? 2 : 4; } catch (e) { return 4; } };',
  'const _GQ = { open: false, active: 0, q: [], MAX: _gqNet() };',   // 2026-10-25：按网络档位定并发下载数（未知=4）
  // 2026-10-26：网络档位变化（WiFi↔蜂窝/ Signal 强弱）时重算并发上限；connection 为 null 的浏览器（Safari）无事件，保持初值
  'try { const _c = navigator.connection; if (_c && _c.addEventListener) _c.addEventListener("change", () => { _GQ.MAX = _gqNet(); _gqPump(); }); } catch (e) {}',
  'const _gqPump = () => { while (_GQ.open && _GQ.active < _GQ.MAX && _GQ.q.length) { const f = _GQ.q.shift(); _GQ.active++; f(); } };',
  'const _gqOpen = () => { if (!_GQ.open) { _GQ.open = true; _gqPump(); } };',
  'setTimeout(_gqOpen, 8000);',
  'const _gqTimeoutMs = () => { const lanes = _gqNet(); return lanes === 1 ? (navigator.connection.effectiveType === "slow-2g" ? 180000 : 120000) : lanes === 2 ? 90000 : 60000; };',
  'const _gqFetchParse = (loader, url, onLoad, onProgress, onError) => {',
  '  const controller = new AbortController(), timeout = _gqTimeoutMs(); let settled = false, timer = 0;',
  '  const finish = (cb, value) => { if (settled) return; settled = true; clearTimeout(timer); if (cb) cb(value); };',
  '  const fail = error => finish(onError, error);',
  // v9：超时按“无进展时长”计——每收到一块数据就重新计时。慢但持续在下载的连接（无 Network
  // Information API 的 Safari/Firefox 会被判为 4 档、只给 60 秒）不会因总时长被误杀；真正卡死仍会释放名额。
  '  const arm = () => { clearTimeout(timer); timer = setTimeout(() => { const error = new Error("GLB queue download stalled for " + timeout + "ms"); error.name = "GLBQueueTimeout"; error.code = "GLB_QUEUE_TIMEOUT"; try { controller.abort(error); } catch (_) { try { controller.abort(); } catch (__) {} } fail(error); }, timeout); };',
  '  arm();',
  '  const readBody = async response => {',
  '    const rawTotal = Number(response.headers && response.headers.get("content-length"));',
  '    const total = Number.isFinite(rawTotal) && rawTotal > 0 ? rawTotal : 0;',
  '    if (!response.body || typeof response.body.getReader !== "function") { const body = await response.arrayBuffer(); if (onProgress) onProgress({ loaded: body.byteLength, total, lengthComputable: total > 0 }); return body; }',
  '    const reader = response.body.getReader(), chunks = []; let loaded = 0;',
  '    while (true) { const part = await reader.read(); if (part.done) break; if (settled) return new ArrayBuffer(0); arm(); chunks.push(part.value); loaded += part.value.byteLength; if (onProgress) onProgress({ loaded, total, lengthComputable: total > 0 }); }',
  '    const bytes = new Uint8Array(loaded); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; } return bytes.buffer;',
  '  };',
  '  fetch(url, { signal: controller.signal, credentials: "same-origin" }).then(response => { if (!response.ok) { const error = new Error("HTTP " + response.status + " " + response.statusText); error.response = response; throw error; } return readBody(response); }).then(buffer => { if (settled) return; clearTimeout(timer); const resolved = new URL(url, document.baseURI || location.href); const base = resolved.href.slice(0, resolved.href.lastIndexOf("/") + 1); loader.parse(buffer, base, value => finish(onLoad, value), fail); }).catch(fail);',
  '};',
  'THREE.GLTFLoader = class extends GLTFLoader {',
  '  constructor(m) { super(m); this.setMeshoptDecoder(MeshoptDecoder); }',
  '  load(url, onLoad, onProgress, onError) {',
  '    // 2026-11-07：app 里多处 GLB 的 onError 是空函数，404/解码失败静默降级、',
  '    // 玩家只看到模型缺失。统一在此补一条带 URL 的告警（原回调照常执行，行为不变）。',
  '    const _fail = (e) => { console.warn("[GLB] 加载失败: " + url, e); if (onError) onError(e); else console.error(e); };',
  '    const request = (loaded, failed) => {',
  '      if (typeof fetch === "function" && typeof AbortController === "function") return _gqFetchParse(this, url, loaded, onProgress, failed);',
  '      return super.load(url, loaded, onProgress, failed);',
  '    };',
  '    if (/apache_v2\\.glb$/.test(url)) {',
  '      return request(g => { _gqOpen(); if (onLoad) onLoad(g); }, e => { _gqOpen(); _fail(e); });',
  '    }',
  '    const done = () => { _GQ.active--; _gqPump(); };',
  '    const f = () => request(g => { done(); if (onLoad) onLoad(g); }, e => { done(); _fail(e); });',
  '    if (this.priority) { f.p = 1; let i = 0; while (i < _GQ.q.length && _GQ.q[i].p) i++; _GQ.q.splice(i, 0, f); } else _GQ.q.push(f);',
  '    _gqPump();',
  '  }',
  '};',
  'THREE.MeshoptDecoder = MeshoptDecoder;',
  '})();',
].join('\n');

const mainGlbBytes = fs.statSync(path.join(ROOT, 'assets', 'apache_v2.glb')).size;
const appSource = buildApp().replace("'__MAIN_GLB_BYTES__'", String(mainGlbBytes));
if (appSource.includes('__MAIN_GLB_BYTES__')) throw new Error('主机体 GLB 大小占位符未替换');
const appJs = '(function(){\n' + appSource + '\n})();';

// 内联的 JS 里若出现 </script> 会提前闭合标签
for (const [name, js] of [['three', three.js], ['loader', loaderJs], ['app', appJs]]) {
  if (/<\/script/i.test(js)) throw new Error(`${name} 中含有 </script，会破坏 HTML`);
}

let html = read(path.join(SRC, 'template.html'));
// 产品界面样式单独维护，交付时仍内联，保持零外部样式请求。
const productStyles = read(path.join(SRC, 'styles', 'product.css'));
if (/<\/style/i.test(productStyles)) throw new Error('产品样式中含有闭合style标签');
if (!html.includes('/*__PRODUCT_STYLES__*/')) throw new Error('template.html 缺少产品样式占位符');
html = html.replace('/*__PRODUCT_STYLES__*/', () => productStyles);
for (const [mark, js] of [['/*__THREE__*/', three.js], ['/*__LOADER__*/', loaderJs], ['/*__APP__*/', appJs]]) {
  if (!html.includes(mark)) throw new Error('template.html 缺少占位符 ' + mark);
  html = html.replace(mark, () => js);
}

// Phase 13 证据闭环（复核一轮项二）：构建身份注入。
// 页面运行时暴露不可伪造的构建身份：git HEAD SHA + 内联 app 包 SHA-256。
// bundle_sha256 定义为"内联 JS 包（three+loader+app 拼接体，即 dist/app-check.mjs
// 内容）"的 SHA-256——与页面 HTML 解耦，无自引用固定点问题；该内容同时落盘为
// dist/app-check.mjs，A/B 采样器可在服务端对同一 worktree 的 dist/app-check.mjs
// 独立重算哈希并与页面读数比对，双端一致才可信。HEAD 解析失败记 'unknown'。
let gitSha;
try {
  gitSha = execSync('git rev-parse HEAD', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
} catch {
  gitSha = 'unknown';
}
// v8-g4：版本标签（package.json version + git 短哈希）写入暂停页页脚，
// 不进 __BUILD_ID（package_web.py 要求 __BUILD_ID 与 {git_sha,bundle_sha256} 全等）
const appVersion = readAppVersion(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const appVersionLabel = versionLabel(appVersion, gitSha);
html = injectVersion(html, appVersionLabel);
const publicBuild = process.env.APACHE_PUBLIC_BUILD === '1';
const appBundle = three.js + '\n' + loaderJs + '\n' + appJs;
const bundleSha = crypto.createHash('sha256').update(appBundle, 'utf8').digest('hex');
// 默认构建保持 __BUILD_ID 仅含 git_sha 与 bundle_sha256，避免破坏 package_web.py 全等校验；
// 仅 APACHE_PUBLIC_BUILD=1 时写入 public_build=true 以关闭 window.__dbg 诊断出口。
const buildIdJs = `\n<script>\n;(function(){ try { var __b = window.__BUILD_ID = window.__BUILD_ID || {}; ` +
  `__b.git_sha = ${JSON.stringify(gitSha)}; ` +
  `__b.bundle_sha256 = '${bundleSha}'; ` +
  (publicBuild ? `__b.public_build = true; ` : '') +
  `} catch(e){} })();\n</script>\n`;
html = html.replace(/<\/body>\s*<\/html>\s*$/, `${buildIdJs}</body>\n</html>`);
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
fs.writeFileSync(path.join(DIST, 'index.html'), html);
// 公开 Preview 必须把可读署名清单随静态产物一起发布，不能只留在仓库根目录。
fs.copyFileSync(path.join(ROOT, 'CREDITS.md'), path.join(DIST, 'CREDITS.md'));
// v8-g4：源码许可与第三方代码声明（three.js / GLTFLoader / meshoptimizer 均为 MIT，
// MIT 要求随副本附带版权与许可声明）随产物发布
fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(DIST, 'LICENSE'));
fs.copyFileSync(path.join(ROOT, 'THIRD-PARTY-NOTICES.md'), path.join(DIST, 'THIRD-PARTY-NOTICES.md'));
console.log('版本标签：' + appVersionLabel);
console.log(publicBuild
  ? '构建模式：公开构建（APACHE_PUBLIC_BUILD=1，已关闭 window.__dbg 诊断出口）'
  : '构建模式：默认预览构建（保留 window.__dbg；设 APACHE_PUBLIC_BUILD=1 可关闭）');
console.log('buildId git_sha=%s bundle_sha256=%s', gitSha, bundleSha);

// GLB 已 meshopt 压缩（4.7MB→2.9MB），仍保持外部文件由浏览器流式下载
fs.mkdirSync(path.join(DIST, 'assets'), { recursive: true });
for (const f of ['apache_v2.glb']) {
  fs.copyFileSync(path.join(ROOT, 'assets', f), path.join(DIST, 'assets', f));
}
// Phase 13-A1：真实音频样本（自合成 WAV，≤1.5MB 预算）——18-audio fetch
// 相对路径 assets/audio/*.wav，缺失会 404 静默降级，但清单必须同步（约束 A1）
fs.mkdirSync(path.join(DIST, 'assets', 'audio'), { recursive: true });
let _audioN = 0;
for (const f of fs.readdirSync(path.join(ROOT, 'assets', 'audio'))) {
  if (f.endsWith('.wav')) {
    fs.copyFileSync(path.join(ROOT, 'assets', 'audio', f), path.join(DIST, 'assets', 'audio', f));
    _audioN++;
  }
}
// P5-G1：真实录音武器音效（CC0，assets/audio/sfx/*.mp3 + LICENSE.txt）
fs.mkdirSync(path.join(DIST, 'assets', 'audio', 'sfx'), { recursive: true });
let _sfxN = 0;
for (const f of fs.readdirSync(path.join(ROOT, 'assets', 'audio', 'sfx'))) {
  if (f.endsWith('.mp3') || f.endsWith('.txt')) {
    fs.copyFileSync(path.join(ROOT, 'assets', 'audio', 'sfx', f), path.join(DIST, 'assets', 'audio', 'sfx', f));
    if (f.endsWith('.mp3')) _sfxN++;
  }
}
// 公开 Preview：无线电仅保留字幕，条款未明确的语音文件不进入发布产物。
// 即使本地仍留存 mp3，构建也只复制说明文件。
fs.mkdirSync(path.join(DIST, 'assets', 'audio', 'radio'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'assets', 'audio', 'radio', 'NOTE.txt'),
  path.join(DIST, 'assets', 'audio', 'radio', 'NOTE.txt'));
// AI 生成的高质量靶标模型（FBX 原始产物体积大，不入库不复制）
fs.mkdirSync(path.join(DIST, 'assets', 'targets'), { recursive: true });
let _tgtN = 0;
let _tgtNoteN = 0;
for (const f of fs.readdirSync(path.join(ROOT, 'assets', 'targets'))) {
  if (f.endsWith('.glb') && !f.includes('_raw')) {   // _raw 原始件不入 dist
    fs.copyFileSync(path.join(ROOT, 'assets', 'targets', f), path.join(DIST, 'assets', 'targets', f));
    _tgtN++;
  } else if (f.endsWith('.txt')) {
    // AIGC 披露与逐模型许可记录随对应 GLB 一并发布。
    fs.copyFileSync(path.join(ROOT, 'assets', 'targets', f), path.join(DIST, 'assets', 'targets', f));
    _tgtNoteN++;
  }
}
// P10 重点部件细节件（Blender 受控低模，仅独立小 GLB；高模/源资产绝不复制）
// 远景树线贴图图集（31-scenery，CC0 Poly Haven 渲染图拼合）
fs.mkdirSync(path.join(DIST, 'assets', 'scenery'), { recursive: true });
for (const f of fs.readdirSync(path.join(ROOT, 'assets', 'scenery'))) {
  if (f.endsWith('.webp') || f.endsWith('.txt')) {
    fs.copyFileSync(path.join(ROOT, 'assets', 'scenery', f), path.join(DIST, 'assets', 'scenery', f));
  }
}
// 装备图鉴（71-armory）：Wikimedia Commons 照片 assets/armory/*.webp + LICENSE.txt
fs.mkdirSync(path.join(DIST, 'assets', 'armory'), { recursive: true });
for (const f of fs.readdirSync(path.join(ROOT, 'assets', 'armory'))) {
  if (f.endsWith('.webp') || f.endsWith('.txt')) fs.copyFileSync(path.join(ROOT, 'assets', 'armory', f), path.join(DIST, 'assets', 'armory', f));
}
fs.mkdirSync(path.join(DIST, 'assets', 'details'), { recursive: true });
let _detN = 0;
for (const f of fs.readdirSync(path.join(ROOT, 'assets', 'details'))) {
  if (f.endsWith('.glb')) {
    fs.copyFileSync(path.join(ROOT, 'assets', 'details', f), path.join(DIST, 'assets', 'details', f));
    _detN++;
  }
}
// trial/ez-tree：离线烘焙低模树 GLB（36-trees 运行时加载，仅峡谷/城镇场景）
fs.mkdirSync(path.join(DIST, 'assets', 'trees'), { recursive: true });
let _treeN = 0;
for (const f of fs.readdirSync(path.join(ROOT, 'assets', 'trees'))) {
  if (f.endsWith('.glb') || f.endsWith('.txt') || f === 'trees-manifest.json') {
    fs.copyFileSync(path.join(ROOT, 'assets', 'trees', f), path.join(DIST, 'assets', 'trees', f));
    if (f.endsWith('.glb')) _treeN++;
  }
}

// 供 node --check 做语法体检（内容与注入 buildId 的 appBundle 完全一致）
fs.writeFileSync(path.join(DIST, 'app-check.mjs'), appBundle);

// 复制清单已全部落盘，此刻校验"代码写了要加载的文件"是否真在产物里。
// CI 只 checkout 已跟踪文件：本地有、没 git add 的资源会在 CI 构建阶段直接拦下。
console.log('资源引用检查：' + assertAssetRefs() + ' 个静态引用，dist 全覆盖');
{
  const problems = verifyDist(DIST, { bundleSha, versionLabel: appVersionLabel });
  if (problems.length) throw new Error('dist 自检失败：' + problems.join('；'));
  console.log('dist 自检：占位符 0 残留、构建身份唯一、JS 包逐字节内联、LICENSE / 第三方声明 / 署名齐全');
}

const kb = n => (n / 1024).toFixed(0) + ' KB';
console.log('dist/index.html  ' + kb(Buffer.byteLength(html)));
console.log('  three          ' + kb(Buffer.byteLength(three.js)));
console.log('  loader         ' + kb(Buffer.byteLength(loaderJs)) + '（解构 ' + needs.length + ' 个符号）');
console.log('  app            ' + kb(Buffer.byteLength(appJs)));
console.log('dist/            CREDITS.md + assets/targets/' + _tgtN + ' glb + ' + _tgtNoteN + ' attribution txt + details/' + _detN + ' glb + audio/' + _audioN + ' wav + sfx/' + _sfxN + ' mp3 + radio/NOTE.txt（仅字幕） + scenery/* + trees/' + _treeN + ' glb');

// 2026-11-08 P2-1 选项 A：报告部署侧压缩后的真实传输量。线上 GitHub Pages
// 由 CDN 自动 gzip/brotli，本地 tools/serve_dist.py 复现同一效果。只算体积、
// 不生成 .gz/.br 到 dist（避免 Pages artifact 里多出用不上的文件）。
{
  const raw = Buffer.byteLength(html);
  const gz = zlib.gzipSync(html, { level: 9 }).length;
  const br = zlib.brotliCompressSync(html, {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 },
  }).length;
  console.log('部署压缩后      gzip ' + kb(gz) + ' / brotli ' + kb(br) +
    '（相对原始 −' + ((1 - br / raw) * 100).toFixed(1) + '%）');
}
