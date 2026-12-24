# -*- coding: utf-8 -*-
# v6-g1 画质/效率打磨（src/app 00..35）：真实源码 + 真实 three 的 node 回归（无浏览器）
# 覆盖：草地压痕消退每帧 4MB 上传、远景沙丘外缘断崖、阴影纹素光空间对齐、
#       湖面逐像素波浪法线、战区地形细节图、scenery.sync 每帧分配、树木受爆局部上传。
# 回归性：同一驱动对基线 2146744 运行 7 项全部失败（见 work/v6/g1.md）。
import json
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
_CACHE = {}


def _run():
    if 'd' not in _CACHE:
        r = subprocess.run(["node", str(HERE / "v6_g1_drive.mjs")], capture_output=True, text=True,
                           timeout=120, encoding="utf-8", errors="replace")
        assert r.returncode == 0, r.stderr
        _CACHE['d'] = json.loads(r.stdout)
    return _CACHE['d']


CHECKS = [
    'grass_imprint_fade_throttled_and_terminates',
    'dune_far_outer_edge_continuous',
    'shadow_texel_snap_in_light_space',
    'water_fragment_per_pixel_wave_normal',
    'theater_terrain_detail_shared_and_injected',
    'scenery_sync_steady_state_and_force_resync',
    'tree_blast_uploads_only_dirty_ranges',
]


def test_drive_ran_all_checks():
    d = _run()
    assert d['passed'] + len(d['failures']) == len(CHECKS), d
    assert sorted(d['results'].keys()) == sorted(CHECKS)


@pytest.mark.parametrize('name', CHECKS)
def test_v6_g1_check(name):
    d = _run()
    fails = {f['name']: f['error'] for f in d['failures']}
    assert d['results'].get(name) is True, fails.get(name, 'missing')


def test_metrics_are_material():
    m = _run()['metrics']
    # 草地压痕：60/120fps 消退档数一致、远少于逐帧
    assert m['imprint60']['uploads'] <= 122 and m['imprint60']['uploads'] == m['imprint120']['uploads']
    # 沙丘外缘无断崖
    assert m['duneFar']['maxGrad'] < 3.0
    # 树木局部上传 ≪ 整块
    assert m['treeUpload']['floats'] * 100 < m['treeUpload']['full']
