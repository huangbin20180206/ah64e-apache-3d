# -*- coding: utf-8 -*-
# 2026-12-31 画面硬伤 + 快赢工作包纯逻辑回归（node 驱动，无浏览器）：
# D6 4 处反向 smoothstep / D3 格内随机偏移星点 / D8 补光色随预设 /
# D5 天气粒子按环境明度缩放 / D2 远景地标 proxy 颜色对比 / D4 热成像本批保持不改。
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
NODE = "node"
DRIVER = HERE / "visual_fixes_drive.js"


def drive(case: str) -> dict:
    r = subprocess.run([NODE, str(DRIVER), case], capture_output=True, text=True,
                       timeout=60, cwd=str(HERE), encoding="utf-8", errors="replace")
    assert r.returncode == 0, f"{case} 驱动失败: {r.stderr}"
    return json.loads(r.stdout)


def test_reversed_smoothstep_edges_flipped():
    """D6：4 处 edge0>=edge1 的 smoothstep 改为 1.0 - smoothstep(low, high, x) 且语义等价。"""
    out = drive("smoothstep_static")
    assert out["oldPresent"] == {"postVignette": False, "skyHorizon": False,
                                 "theaterRim": False, "waterShallow": False}, out["oldPresent"]
    assert out["newPresent"] == {"postVignette": True, "skyHorizon": True,
                                 "theaterRim": True, "waterShallow": True}, out["newPresent"]


def test_no_new_reversed_literal_smoothstep():
    """本批 4 个 GLSL 宿主文件不得残留任何字面量反向 smoothstep（历史遗留已全部翻正）。"""
    out = drive("smoothstep_static")
    assert out["reversedLiterals"] == [], out["reversedLiterals"]


def test_stars_are_point_stars_inside_cells():
    """D3：夜空星星改为格内随机偏移点状星，保留闪烁/高度淡化/uStars 乘子。"""
    out = drive("stars_shader")
    assert out["found"], out
    for key in ("hasFloor", "hasFract", "hasTwoHashes", "hasOffsetPoint",
                "pointSmoothstep", "twinkle", "heightFade", "uStarsMul"):
        assert out[key] is True, (key, out)
    assert out["oldGridFill"] is False, out


def test_fill_light_color_follows_preset():
    """D8：applyPreset 后补光颜色 = horizon 向 sunCol 混 35%，六档预设全部生效。"""
    out = drive("fill_color")
    assert len(out["presets"]) == 6 and [r["key"] for r in out["rows"]] == out["presets"], out
    for row in out["rows"]:
        assert row["diff"] < 1e-6, row
        assert row["intensity"] > 0, row


def test_weather_particles_scale_with_ambient_light():
    """D5：沙尘/雨丝材质色按 k=clamp(sun/3.3+hemi*0.3,0.18,1.2) 缩放，昼夜有别且缓存不逐帧写。"""
    out = drive("weather_light")
    for key in ("day", "night", "low", "high", "day2"):
        row = out[key]
        assert row["dustDiff"] < 1e-6 and row["rainDiff"] < 1e-6, (key, row)
    assert abs(out["night"]["k"] - 0.2026666667) < 1e-6, out["night"]
    assert out["low"]["k"] == 0.18 and out["high"]["k"] == 1.2, out
    # 夜间粒子应比白天暗（不再比背景亮）
    assert sum(out["night"]["dust"]) < sum(out["day"]["dust"]) * 0.4, out
    # 缓存：稳定后连续 5 帧不重复写材质色；k 变化超阈值后仅写一次
    assert out["steady"] == {"dustCopies": 0, "rainCopies": 0}, out["steady"]
    assert out["afterChange"]["dustCopies"] == 1 and out["afterChange"]["rainCopies"] == 1, out["afterChange"]
    assert out["duskDiff"] < 1e-6, out
    # 无 sun/hemi 的旧测试世界不得抛错、不得改色
    assert out["noLightThrew"] is False and out["noLightDiff"] == 0, out


def test_theater_proxy_tinted_toward_light():
    """D2：远景地标 proxy 颜色 = spec[4] 向 0xe2dccb lerp 35%，18 战区均不同于地面底色。"""
    out = drive("proxy_color")
    assert out["hasProxyMat"] and out["exprOk"], out
    assert out["profileCount"] == 18, out["profileCount"]
    for row in out["rows"]:
        assert row["diff"] < 1e-6 and row["delta"] > 0.02, row


def test_thermal_remains_post_aces_with_existing_luma_weights():
    """D4：本批保持热成像在 ACES 之后与既有 luma 权重（0.3/0.59/0.11），不改变夜视观感。"""
    out = drive("thermal_guard")
    assert out["acesAfterFlare"] is True, out
    assert out["thermalAfterAces"] is True, out
    assert out["keepsWeights"] is True, out
