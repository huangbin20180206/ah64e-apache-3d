// ============================================================
// tools/build_meta.mjs — 构建元数据与产物自检（v8-g4，纯函数，build.mjs 与纯测试共用）
// ============================================================
// 1) 模块顺序：按数字前缀、再按「码点」排序——不用 localeCompare（结果随 ICU /
//    系统区域设置变化，大小写混排文件名在不同机器上会拼出不同顺序的产物）。
// 2) 版本标签：package.json 的 version + git 短哈希，构建期替换模板占位符
//    __APP_VERSION__；同一提交在任何机器上得到同一标签（不取时间、不取提交计数——
//    浅克隆的提交计数恒为 1，不可复现）。
// 3) dist 自检：占位符全部替换、构建身份唯一、内联 JS 与 app-check.mjs 逐字节一致、
//    发布必带的许可/署名文件齐全。任何一项不满足直接构建失败。
// ============================================================
import fs from 'node:fs';
import path from 'node:path';

// 数字前缀优先；前缀相同按 UTF-16 码点比较（与区域设置无关）
export function compareAppModules(a, b) {
  const d = (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0);
  if (d) return d;
  return a < b ? -1 : a > b ? 1 : 0;
}

export function sortAppModules(files) {
  return [...files].sort(compareAppModules);
}

// version 只认 semver 形态（可带预发布后缀），否则构建失败——防止把空串/占位写进页面
export function readAppVersion(pkgText) {
  let pkg;
  try { pkg = JSON.parse(pkgText); } catch (e) { throw new Error('package.json 不是合法 JSON：' + e.message); }
  const v = pkg && pkg.version;
  if (typeof v !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(v)) {
    throw new Error('package.json version 不是合法版本号：' + JSON.stringify(v));
  }
  return v;
}

export function versionLabel(version, gitSha) {
  const sha = /^[0-9a-f]{7,40}$/.test(String(gitSha || '')) ? String(gitSha).slice(0, 7) : 'unknown';
  return 'v' + version + ' · ' + sha;
}

export const VERSION_MARK = '__APP_VERSION__';

export function injectVersion(html, label) {
  const n = html.split(VERSION_MARK).length - 1;
  if (n !== 1) throw new Error('template.html 必须恰好包含 1 个版本占位符 ' + VERSION_MARK + '（实际 ' + n + '）');
  // 标签只含版本号与十六进制短哈希，不会引入 HTML 特殊字符；仍做一次转义兜底
  const safe = String(label).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return html.replace(VERSION_MARK, () => safe);
}

// 发布产物必须随附的说明文件（源码许可、第三方代码声明、素材署名）
export const REQUIRED_DIST_DOCS = ['LICENSE', 'THIRD-PARTY-NOTICES.md', 'CREDITS.md'];

// 返回问题列表（空数组 = 通过）；build.mjs 在末尾调用，非空即抛错
export function verifyDist(distDir, opts = {}) {
  const problems = [];
  const idx = path.join(distDir, 'index.html');
  const chk = path.join(distDir, 'app-check.mjs');
  if (!fs.existsSync(idx)) return ['缺少 index.html'];
  if (!fs.existsSync(chk)) problems.push('缺少 app-check.mjs');
  const html = fs.readFileSync(idx, 'utf8');
  for (const mark of ['/*__THREE__*/', '/*__LOADER__*/', '/*__APP__*/', '/*__PRODUCT_STYLES__*/', VERSION_MARK]) {
    if (html.includes(mark)) problems.push('index.html 残留占位符 ' + mark);
  }
  const heads = html.match(/__b\.git_sha\s*=\s*"[^"]*"/g) || [];
  const bundles = html.match(/__b\.bundle_sha256\s*=\s*'([0-9a-f]{64})'/g) || [];
  if (heads.length !== 1 || bundles.length !== 1) problems.push('index.html 构建身份（git_sha / bundle_sha256）必须各出现 1 次');
  if (fs.existsSync(chk)) {
    const bundle = fs.readFileSync(chk, 'utf8');
    const at = html.indexOf(bundle);
    if (!bundle || at < 0 || html.indexOf(bundle, at + 1) >= 0) problems.push('index.html 未逐字节唯一内联 app-check.mjs');
    if (opts.bundleSha) {
      const m = /__b\.bundle_sha256\s*=\s*'([0-9a-f]{64})'/.exec(html);
      if (!m || m[1] !== opts.bundleSha) problems.push('bundle_sha256 与实际 JS 包不符');
    }
  }
  if (opts.versionLabel && !html.includes(opts.versionLabel)) problems.push('index.html 未写入版本标签 ' + opts.versionLabel);
  for (const f of (opts.requiredDocs || REQUIRED_DIST_DOCS)) {
    const p = path.join(distDir, f);
    if (!fs.existsSync(p) || fs.statSync(p).size === 0) problems.push('缺少发布说明文件 ' + f);
  }
  return problems;
}

// dist 全树指纹（相对路径排序 + 逐文件 SHA-256），用于「同一输入构建两次逐字节一致」自证
export async function distTreeDigest(distDir) {
  const { createHash } = await import('node:crypto');
  const out = [];
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out.push(path.relative(distDir, p).split(path.sep).join('/'));
    }
  };
  walk(distDir);
  out.sort();
  const h = createHash('sha256');
  for (const rel of out) {
    h.update(rel + '\0');
    h.update(createHash('sha256').update(fs.readFileSync(path.join(distDir, rel))).digest('hex') + '\n');
  }
  return { files: out.length, sha256: h.digest('hex') };
}
