# -*- coding: utf-8 -*-
"""Sprint 10 资源审计：统计 GLB/贴图/音频体积与 GLB 内嵌图片分布。

只读操作。默认扫描 assets/，可用 --out 写入 JSON；不改资源文件。
"""
import argparse
import json
from pathlib import Path
import struct

ROOT = Path(__file__).resolve().parents[1]


def glb_info(path):
    raw = path.read_bytes()
    if len(raw) < 20 or struct.unpack_from('<I', raw, 0)[0] != 0x46546C67:
        return {}
    n = struct.unpack_from('<I', raw, 12)[0]
    try:
        doc = json.loads(raw[20:20 + n])
    except (ValueError, UnicodeDecodeError):
        return {}
    images = doc.get('images', [])
    views = doc.get('bufferViews', [])
    image_bytes = 0
    for image in images:
        vi = image.get('bufferView')
        if isinstance(vi, int) and vi < len(views):
            image_bytes += int(views[vi].get('byteLength', 0) or 0)
    return {
        'images': len(images),
        'imageBytes': image_bytes,
        'meshopt': 'EXT_meshopt_compression' in json.dumps(doc.get('extensionsUsed', [])),
        'mimeTypes': sorted({str(i.get('mimeType', '')) for i in images}),
    }


def audit(root):
    rows = []
    for path in sorted(root.rglob('*')):
        if not path.is_file() or path.name.startswith('.'):
            continue
        row = {'path': path.relative_to(ROOT).as_posix(), 'bytes': path.stat().st_size}
        if path.suffix.lower() == '.glb':
            row.update(glb_info(path))
        rows.append(row)
    rows.sort(key=lambda r: r['bytes'], reverse=True)
    total = sum(r['bytes'] for r in rows)
    return {'root': root.relative_to(ROOT).as_posix(), 'files': len(rows), 'bytes': total,
            'top': rows[:30], 'all': rows}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--root', default='assets', help='相对仓库根的扫描目录')
    parser.add_argument('--out', default='', help='相对仓库根的 JSON 输出路径')
    args = parser.parse_args()
    result = audit((ROOT / args.root).resolve())
    if args.out:
        out = (ROOT / args.out).resolve()
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding='utf-8')
    print('files=%d total=%.2fMB' % (result['files'], result['bytes'] / 1e6))
    for row in result['top'][:15]:
        print('%8.2fMB %s' % (row['bytes'] / 1e6, row['path']))


if __name__ == '__main__':
    main()
