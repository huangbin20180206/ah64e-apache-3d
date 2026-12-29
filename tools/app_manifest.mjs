// 唯一 app 模块清单：构建、拓扑、DOM 与测试共用；禁止各处重新排序。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const compareAppNames = (a, b) => (parseInt(a, 10) - parseInt(b, 10)) || (a < b ? -1 : a > b ? 1 : 0);   // v8-g4：码点比较，产物顺序可复现

export function loadAppManifest(root = DEFAULT_ROOT) {
  const appDir = path.join(root, 'src', 'app');
  const file = path.join(appDir, 'manifest.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const errors = [];
  if (data.schema !== 1 || !Array.isArray(data.files)) errors.push('schema/files 无效');
  const files = Array.isArray(data.files) ? data.files : [];
  if (new Set(files).size !== files.length) errors.push('存在重复项');
  if (files.some(f => typeof f !== 'string' || !/^\d{2}-[A-Za-z0-9-]+\.js$/.test(f))) errors.push('文件名不符合 NN-name.js');
  const sorted = files.slice().sort(compareAppNames);
  if (files.some((f, i) => f !== sorted[i])) errors.push('加载顺序未按数字前缀和文件名排列');
  const disk = fs.readdirSync(appDir).filter(f => f.endsWith('.js')).sort(compareAppNames);
  const listed = new Set(files), onDisk = new Set(disk);
  const missing = disk.filter(f => !listed.has(f)), absent = files.filter(f => !onDisk.has(f));
  if (missing.length) errors.push('未登记：' + missing.join(', '));
  if (absent.length) errors.push('已登记但磁盘缺失：' + absent.join(', '));
  if (errors.length) throw new Error('app manifest 校验失败：' + errors.join('；'));
  return { root, appDir, file, files: files.slice() };
}

export function readAppFiles(root = DEFAULT_ROOT) {
  const manifest = loadAppManifest(root);
  return manifest.files.map(file => ({ file, src: fs.readFileSync(path.join(manifest.appDir, file), 'utf8') }));
}
