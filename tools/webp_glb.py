# -*- coding: utf-8 -*-
"""Sprint 7 资产瘦身：把 assets/targets/*.glb 内嵌纹理转 WebP 并同结构重打包 GLB。

原理：GLB 内嵌图片以 bufferView 存在 buffer 0；meshopt 压缩的几何数据也放在同一
BIN 块的 buffer 0 尾部（由 EXT_meshopt_compression.byteOffset 引用）。脚本按原始
偏移顺序收集 buffer 0 的所有「段」（图片视图 + meshopt 压缩段 + 其它视图），用
Pillow 把图片重编码为 WebP(quality 82)，再紧凑重排并 4 字节对齐，同步更新
bufferView.byteOffset 与 ext.byteOffset，其它 JSON（节点/材质/访问器/meshopt 解码
参数）原样保留。解压后顶点/索引数据逐字节不变（无损）。
用法：uv run --offline --with pillow python tools/webp_glb.py [--apply] [files...]
"""
import io
import json
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TARGETS = ROOT / "assets" / "targets"


def _segments(j):
    """返回 buffer0 上的所有段：[(start, end, kind, ref)]，按偏移排序"""
    segs = []
    for vi, bv in enumerate(j.get("bufferViews", [])):
        if bv.get("buffer", 0) == 0 and "byteOffset" in bv:
            segs.append((bv["byteOffset"], bv["byteOffset"] + bv["byteLength"], "view", vi))
    for i, bv in enumerate(j.get("bufferViews", [])):
        ext = (bv.get("extensions") or {}).get("EXT_meshopt_compression")
        if ext and ext.get("buffer", 0) == 0:
            segs.append((ext["byteOffset"], ext["byteOffset"] + ext["byteLength"], "ext", i))
    segs.sort()
    return segs


def rebuild(src: Path, dst: Path, quality=82):
    from PIL import Image
    b = src.read_bytes()
    magic, ver, total = struct.unpack("<III", b[:12])
    assert magic == 0x46546C67 and ver == 2 and total == len(b)
    n, typ = struct.unpack("<II", b[12:20])
    assert typ == 0x4E4F534A
    jraw = b[20:20 + n]
    j = json.loads(jraw)
    off = 20 + n
    bn, btyp = struct.unpack("<II", b[off:off + 8])
    assert btyp == 0x004E4942
    bin0 = b[off + 8:off + 8 + bn]
    assert off + 8 + bn == len(b), "expect single BIN chunk"
    img_view_to_image = {im["bufferView"]: im for im in j.get("images", []) if "bufferView" in im}
    if not img_view_to_image:
        dst.write_bytes(src.read_bytes())
        return {"before": len(b), "after": len(b), "images": 0}
    segs = _segments(j)
    # 覆盖检查：图片视图不应与 meshopt 段重叠
    for s in segs:
        if s[2] == "ext":
            for v in segs:
                if v[2] == "view" and v[3] in img_view_to_image:
                    assert v[1] <= s[0] or v[0] >= s[1], ("overlap", src.name, v, s)
    # 重编码图片
    webp = {}
    for vi, im in img_view_to_image.items():
        bv = j["bufferViews"][vi]
        raw = bin0[bv["byteOffset"]:bv["byteOffset"] + bv["byteLength"]]
        pic = Image.open(io.BytesIO(raw))
        if pic.mode in ("RGBA", "LA", "P"):
            if pic.mode != "RGBA":
                pic = pic.convert("RGBA")
        else:
            pic = pic.convert("RGB")
        buf = io.BytesIO()
        pic.save(buf, format="WEBP", quality=quality, method=4)
        webp[vi] = buf.getvalue()
        im["mimeType"] = "image/webp"
    # 紧凑重排
    out = bytearray()
    new_off = {}
    for start, end, kind, idx in segs:
        pad = (4 - (len(out) % 4)) % 4
        if pad:
            out += b"\x00" * pad
        pos = len(out)
        if kind == "view" and idx in img_view_to_image:
            data = webp[idx]
            j["bufferViews"][idx]["byteLength"] = len(data)
            j["bufferViews"][idx]["byteOffset"] = pos
        elif kind == "view":
            data = bin0[start:end]
            j["bufferViews"][idx]["byteOffset"] = pos
        else:
            data = bin0[start:end]
            j["bufferViews"][idx]["extensions"]["EXT_meshopt_compression"]["byteOffset"] = pos
        out += data
    pad = (4 - (len(out) % 4)) % 4
    out += b"\x00" * pad
    j["buffers"][0]["byteLength"] = len(out)
    jout = json.dumps(j, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    jout += b" " * ((4 - (len(jout) % 4)) % 4)
    total = 12 + 8 + len(jout) + 8 + len(out)
    res = struct.pack("<III", 0x46546C67, 2, total) + struct.pack("<II", len(jout), 0x4E4F534A) + jout
    res += struct.pack("<II", len(out), 0x004E4942) + bytes(out)
    dst.write_bytes(res)
    return {"before": len(b), "after": len(res), "images": len(webp),
            "before_img": sum(j["bufferViews"][vi]["byteLength"] for vi in []),
            }


def verify_structure(old: Path, new: Path):
    """校验：除 images.mimeType/bufferView 偏移外，JSON 结构一致（屏蔽段偏移/长度后比较）"""
    def load(p):
        b = p.read_bytes()
        n = struct.unpack("<I", b[12:16])[0]
        return json.loads(b[20:20 + n])
    a, c = load(old), load(new)
    for k in ("nodes", "meshes", "materials", "accessors", "scenes", "samplers", "textures", "asset"):
        assert a.get(k) == c.get(k), ("structure changed", k)
    assert (a.get("extensionsUsed") or []) == (c.get("extensionsUsed") or [])
    ia_list = a.get("images", []); ic_list = c.get("images", [])
    assert len(ia_list) == len(ic_list)
    for ia, ic in zip(ia_list, ic_list):
        assert ic.get("mimeType") == "image/webp"
    return True


def main():
    args = sys.argv[1:]
    apply = "--apply" in args
    files = [Path(a) for a in args if not a.startswith("--")] or sorted(TARGETS.glob("*.glb"))
    total_b = total_a = n_img = 0
    for f in files:
        if apply:
            orig = f.with_suffix(".glb.orig")
            orig.write_bytes(f.read_bytes())
            tmp = f.with_suffix(".glb.tmp")
            info = rebuild(orig, tmp)
            verify_structure(orig, tmp)
            tmp.replace(f)
            orig.unlink()
            total_b += info["before"]; total_a += info["after"]; n_img += info["images"]
        else:
            b = f.read_bytes(); n = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + n])
            total_b += len(b); n_img += len(j.get("images", []))
    print("files=%d images=%d before=%.2fMB after=%.2fMB saved=%.2fMB (%.1f%%)" % (
        len(files), n_img, total_b / 1e6, total_a / 1e6, (total_b - total_a) / 1e6,
        (0 if not total_a else (1 - total_a / total_b) * 100)))


if __name__ == "__main__":
    main()
