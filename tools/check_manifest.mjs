// ============================================================
// tools/check_manifest.mjs — 核对 test-manifest.json 与磁盘 test_*.py 双向一致
// ============================================================
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const TESTS_DIR = join(ROOT, 'tools', 'tests');
const MANIFEST_PATH = join(TESTS_DIR, 'test-manifest.json');

const raw = readFileSync(MANIFEST_PATH, 'utf8').replace(/^\uFEFF/, '');
const manifest = JSON.parse(raw);
if (!Array.isArray(manifest.tests)) {
  throw new Error('check_manifest: test-manifest.json 缺少 tests 数组');
}

const manifestNames = [];
const dup = new Set();
const seen = new Set();
for (const entry of manifest.tests) {
  const name = typeof entry === 'string' ? entry : entry && entry.name;
  if (!name) throw new Error('check_manifest: 清单存在空测试项');
  if (seen.has(name)) dup.add(name);
  seen.add(name);
  manifestNames.push(name);
}
if (dup.size) {
  throw new Error(`check_manifest: 清单存在重复项：${[...dup].join(', ')}`);
}

const diskNames = readdirSync(TESTS_DIR)
  .filter(f => /^test_.*\.py$/.test(f))
  .map(f => f.replace(/\.py$/, ''))
  .sort();
const diskSet = new Set(diskNames);

const missingOnDisk = manifestNames.filter(n => !diskSet.has(n));
const unregistered = diskNames.filter(n => !seen.has(n));

if (missingOnDisk.length || unregistered.length) {
  const parts = [];
  if (missingOnDisk.length) parts.push(`清单有但磁盘缺失：${missingOnDisk.join(', ')}`);
  if (unregistered.length) parts.push(`磁盘存在但未入清单：${unregistered.join(', ')}`);
  throw new Error(`check_manifest: 测试清单与磁盘不一致（${parts.join('；')}）`);
}

console.log(`check_manifest PASS: ${manifestNames.length} entries match disk test_*.py 1:1`);
