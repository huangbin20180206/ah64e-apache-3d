# -*- coding: utf-8 -*-
# v5-g1 交付打磨（src/app 00..35）：真实源码 + 真实 three 的 node 回归（无浏览器）
# 覆盖：受损烟出射程冻结、曳光/RPG 逐帧分配、步兵/平民跟随战区部署偏移、
#       步兵隔山开火、RPG 穿山、城镇皮肤半毁压暗本色、smoothstep 退化 NaN、热气球逐帧 new Color。
import json
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
_CACHE = {}


def _run():
    if 'd' not in _CACHE:
        r = subprocess.run(["node", str(HERE / "v5_g1_drive.mjs")], capture_output=True, text=True,
                           timeout=120, encoding="utf-8", errors="replace")
        assert r.returncode == 0, r.stderr
        _CACHE['d'] = json.loads(r.stdout)
    return _CACHE['d']


CHECKS = [
    'smoothstep_degenerate_edges_not_nan',
    'damage_smoke_follows_heli_outside_aa_range',
    'range_update_tracer_rpg_loops_do_not_allocate',
    'range_tracer_still_hits_after_scratch_refactor',
    'infantry_follows_operation_offset',
    'infantry_no_fire_through_terrain',
    'infantry_rpg_detonates_on_ridge',
    'life_follows_base_and_town_offset',
    'town_skin_damage_tint_keeps_base_color',
    'balloon_burn_no_per_frame_color',
]


def test_drive_ran_all_checks():
    d = _run()
    assert d['passed'] + len(d['failures']) == len(CHECKS), d


@pytest.mark.parametrize('name', CHECKS)
def test_v5_g1_check(name):
    d = _run()
    bad = [f for f in d['failures'] if f.startswith(name + ':')]
    assert not bad, bad[0]
