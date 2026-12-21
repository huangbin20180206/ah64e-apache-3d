"""晨星走廊：叙事完整性、远距出发、集结安全与战役布场契约。"""
import json
import math
from pathlib import Path
import subprocess

import pytest


@pytest.fixture(scope='module')
def levels():
    driver = Path(__file__).with_name('operation_data_drive.js')
    run = subprocess.run(['node', str(driver)], capture_output=True, text=True,
                         encoding='utf-8', timeout=30, check=True)
    return json.loads(run.stdout)


def test_profiles_and_compatible_identity(levels):
    assert [l['id'] for l in levels] == [
        '1-1', '1-2', '1-3', '1-4', '2-1', '2-2', '2-3', '3-1', '3-2',
        '3-3', '4-1', '4-2', '4-3', '5-1', '5-2', '5-3', '5-4', '5-5']
    assert [l['scene']['profile'] for l in levels] == [
        'airfield', 'quarry', 'riverbed', 'meadow', 'outpost', 'delta', 'saltflat',
        'mesa', 'river', 'urban', 'canyon', 'rail', 'headquarters', 'badlands',
        'reservoir', 'mine', 'plateau', 'pass']
    assert all(l['scene']['terrain'] in ('grass', 'desert') for l in levels)
    assert [l['variant'] for l in levels] == [
        'train_flight', 'train_weapons', 'train_hellfire', 'train_rescue',
        'standard', 'timed_rescue', 'limited_ammo', 'sead_strike',
        'air_superiority', 'urban_strike', 'canyon_run', 'low_radar_run', 'finale',
        'standard', 'multi_rescue', 'limited_ammo', 'sead_strike', 'convoy_escort']


def test_story_is_complete_and_only_last_level_ends_operation(levels):
    for l in levels:
        story = l['story']
        assert story['operation'] == '晨星走廊'
        assert all(isinstance(story[k], str) and len(story[k]) >= 4 for k in
                   ('situation', 'outcome', 'handoff', 'location', 'time'))
        assert l['intro'] == story['situation']
    assert len({l['story']['location'] for l in levels}) == 18
    assert len({l['story']['outcome'] for l in levels}) == 18
    hq = next(l for l in levels if l['id'] == '4-3')
    assert '区域总部' in hq['name'] and '北撤' in hq['story']['outcome']
    assert '荒原' in hq['story']['handoff']
    assert all('行动结束' not in l['story']['outcome'] for l in levels[:-1])
    assert '行动结束' in levels[-1]['story']['outcome']
    assert '战役地图' in levels[-1]['story']['handoff']


def test_departure_and_rally_are_before_combat(levels):
    for l in levels[:4]:
        assert l['sortie']['offset'] == {'x': 0, 'z': 0}
        assert l['sortie']['returnRequired'] is False
    offsets = set()
    for l in levels[4:]:
        so = l['sortie']; off = so['offset']; rally = so['rally']
        assert -240 <= off['x'] <= 240 and 800 <= off['z'] <= 1050
        assert so['returnRequired'] is True and so['cruiseSpeed'] == 36
        center_x, center_z = off['x'], off['z'] + 75
        assert 0 < rally['z'] < center_z
        assert abs(rally['x'] - center_x * rally['z'] / center_z) < 0.01
        gap = math.hypot(center_x-rally['x'], center_z-rally['z'])
        assert any(abs(gap-d) < 0.01 for d in (300, 340))
        offsets.add((off['x'], off['z']))
        # 全往返预算之外，仍留出至少三分钟执行任务。
        assert l['timeout'] - 2 * math.hypot(off['x'], off['z']) / so['cruiseSpeed'] >= 180
    assert len(offsets) == 14


def test_entire_patrol_envelopes_clear_home_and_rally(levels):
    for l in levels[4:]:
        off = l['sortie']['offset']; rally = l['sortie']['rally']
        layout = l.get('layout', {})
        # 基地设施与空战环也属于威胁，不能只验载具初始位置。
        areas = [(0, 75, 45)]
        if 'airAnchor' in layout:
            a = layout['airAnchor']; areas.append((a['x'], a['z'], 60))
        for u in layout.get('units', []):
            m = u.get('mov', {}); radius = 0
            x, z = u['x'], u['z']
            if m.get('kind') == 'circle':
                x, z, radius = m['cx'], m['cz'], m['r']
            elif m.get('kind') == 'line':
                radius = m['half']
            areas.append((x, z, radius))
            # 每条路径线段在凸包内；节点包围圆下界保守覆盖整条路径。
            if m.get('kind') == 'path':
                pts = m['loop']; cx = sum(p[0] for p in pts) / len(pts)
                cz = sum(p[1] for p in pts) / len(pts)
                areas.append((cx, cz, max(math.hypot(p[0]-cx, p[1]-cz) for p in pts)))
        for x, z, radius in areas:
            wx, wz = x + off['x'], z + off['z']
            assert math.hypot(wx, wz) - radius >= 600, l['id']
            assert math.hypot(wx-rally['x'], wz-rally['z']) - radius >= 180, l['id']


def test_expedition_encounters_keep_counts_and_distinct_routes(levels):
    expedition = levels[13:]
    assert [len(l['layout']['units']) for l in expedition] == [7, 6, 10, 10, 10]
    rescue = expedition[1]
    assert rescue['layout']['rescueAt'] == {'x': 0, 'z': 42}
    assert all(u.get('mov', {}).get('kind') == 'path' for u in
               rescue['layout']['units'] if u['type'] == 'truck')
    finale_tanks = [u for u in expedition[-1]['layout']['units'] if u['type'] == 'tank']
    assert any(u['x'] < -30 for u in finale_tanks)
    assert any(u['x'] > 30 for u in finale_tanks)
    # 镜像或平移保留两点距离；第五章各组的距离谱须与原挑战不同。
    def signature(units):
        return sorted(round(math.hypot(a['x']-b['x'], a['z']-b['z']), 2)
                      for i, a in enumerate(units) for b in units[i+1:])
    for old, new in zip((4, 5, 6, 7, 11), range(13, 18)):
        assert signature(levels[old]['layout']['units']) != signature(levels[new]['layout']['units'])
