"""地面采样必须与真实渲染三角网格一致，且尊重场地和可见性。"""
import json
import subprocess
from pathlib import Path
import pytest


@pytest.fixture(scope='module')
def sample():
    r = subprocess.run(['node', str(Path(__file__).with_name('ground_sampler_drive.mjs'))],
                       capture_output=True, text=True, encoding='utf-8', timeout=45)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_near_dunes_match_rendered_triangles(sample):
    assert sample['nearError'] < 1e-5, sample


def test_far_dunes_match_rendered_triangles(sample):
    assert sample['farError'] < 1e-5, sample


def test_terrain_and_visibility_are_authoritative(sample):
    assert sample['shared'] and sample['flat'] == 0 and sample['hidden'] == 0, sample
