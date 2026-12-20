# -*- coding: utf-8 -*-
"""静态 Preview 发布清单必须覆盖仓库中的全部模型与 AIGC 标记。"""
import json
import re
import struct
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "assets"
GLB_REF = re.compile(r"assets/[A-Za-z0-9_./-]+\.glb")
LICENSE_REF = re.compile(r"assets/[A-Za-z0-9_./-]+-LICENSE\.txt")


def _glb_asset_extras(path):
    data = path.read_bytes()
    assert data[:4] == b"glTF", f"不是 GLB 文件：{path}"
    chunk_len = struct.unpack_from("<I", data, 12)[0]
    assert data[16:20] == b"JSON", f"GLB 缺少 JSON 首块：{path}"
    document = json.loads(data[20:20 + chunk_len].rstrip(b" \t\r\n\0").decode("utf-8"))
    return document.get("asset", {}).get("extras", {})


def test_credits_lists_every_tracked_glb_and_target_license_sidecar():
    credits = (ROOT / "CREDITS.md").read_text(encoding="utf-8")
    models = {path.relative_to(ROOT).as_posix() for path in ASSETS.rglob("*.glb")}
    sidecars = {
        path.relative_to(ROOT).as_posix()
        for path in ASSETS.rglob("*-LICENSE.txt")
    }

    assert models == set(GLB_REF.findall(credits)), "CREDITS.md 的 GLB 路径必须与仓库清单一一对应"
    assert sidecars == set(LICENSE_REF.findall(credits)), "CREDITS.md 必须链接全部逐项 LICENSE sidecar"


def test_aigc_notice_matches_every_glb_with_tuanjie_metadata():
    notice = (ASSETS / "targets" / "AIGC-NOTICE.txt").read_text(encoding="utf-8")
    marked = set()
    for path in ASSETS.rglob("*.glb"):
        extras = _glb_asset_extras(path)
        author = str(extras.get("author", "")).strip('"').lower()
        copyright_tag = str(extras.get("copyright", "")).strip('"').lower()
        if author == "unity" and copyright_tag == "tjai":
            marked.add(path.relative_to(ROOT).as_posix())

    disclosed = set(GLB_REF.findall(notice))
    assert marked == disclosed, "AIGC-NOTICE.txt 必须与 GLB 内嵌团结 AI 标记精确一致"
