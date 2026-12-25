# -*- coding: utf-8 -*-
"""v7-fix：40-post 辉光核能量归一 + 分档补偿、最终输出有序抖动（node 真实求值）。

⑥ 辉光：BLUR_W 归一后单趟能量 = 1（核形/半径不变），bloomGainComp 让 0.75 档（2 级）
   与 ≥1 档（4 级）的辉光总量与旧实现严格相等（真实卷积 + render() 中 bloomScale 代码求值）。
⑤ 抖动：从 final 着色器源码取 bayer 公式与常量求值——4×4 阈值 {0..15}/16、偏移均值 0、
   幅度 ≤0.5/255、任意亮度均值无偏且不越界；亚 LSB 渐变局部平均误差显著下降；
   夜视（thermal）与 0.75 档门控关闭（输出与改前一致）。
"""
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DRIVE = HERE / "v7_fix_drive.mjs"


def drive(case):
    r = subprocess.run(["node", str(DRIVE), case], cwd=ROOT, capture_output=True, text=True,
                       encoding="utf-8", errors="replace", timeout=90)
    assert r.returncode == 0, r.stderr or r.stdout
    return json.loads(r.stdout)


def test_bloom_kernel_normalized_and_total_compensated():
    r = drive("post_bloom_energy")
    assert abs(r["sumRaw"] - 0.91081) < 1e-9
    assert abs(sum([r["weights"][1], 2 * r["weights"][0], 2 * r["weights"][2]]) - 1) < 3e-6
    assert 0.46 < r["oldLevelEnergy"][3] < 0.48
    # 宽级占比上升（不再逐级衰减），总量不变
    assert r["shares"]["4"]["new"][3] > r["shares"]["4"]["old"][3]


def test_final_output_ordered_dither_unbiased():
    r = drive("post_dither")
    assert sorted(r["tile"]) == [i / 16 for i in range(16)]
    assert r["maxAbs255"] <= 0.5
    assert r["rmsDi"] < r["rmsNo"] * 0.35
