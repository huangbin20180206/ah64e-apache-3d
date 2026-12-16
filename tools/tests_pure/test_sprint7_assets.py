# -*- coding: utf-8 -*-
"""Sprint 7 资产瘦身纯验收：GLB 内嵌纹理全部转 WebP 且保留 meshopt 压缩与结构。"""
import json
import struct
from pathlib import Path

TARGETS = Path(__file__).resolve().parents[2] / "assets" / "targets"


def _gltf(p):
    b = p.read_bytes()
    n = struct.unpack("<I", b[12:16])[0]
    return json.loads(b[20:20 + n])


def test_all_embedded_textures_are_webp():
    bad = []
    webp_imgs = 0
    for p in sorted(TARGETS.glob("*.glb")):
        j = _gltf(p)
        for im in j.get("images", []):
            if "bufferView" in im:
                webp_imgs += 1
                if im.get("mimeType") != "image/webp":
                    bad.append((p.name, im.get("mimeType")))
    assert webp_imgs > 200, webp_imgs
    assert not bad, bad[:10]


def test_meshopt_and_normals_kept():
    for p in sorted(TARGETS.glob("*.glb")):
        j = _gltf(p)
        assert "EXT_meshopt_compression" in (j.get("extensionsUsed") or []), p.name
        acc = j.get("accessors", [])
        for m in j.get("meshes", []):
            for pr in m.get("primitives", []):
                i = pr.get("attributes", {}).get("NORMAL")
                if i is not None and p.name != "survivor.glb":
                    assert acc[i].get("componentType") == 5126, p.name


def test_no_intact_jpeg_png_left():
    for p in sorted(TARGETS.glob("*.glb")):
        j = _gltf(p)
        for im in j.get("images", []):
            assert im.get("mimeType") not in ("image/jpeg", "image/png"), (p.name, im.get("mimeType"))
