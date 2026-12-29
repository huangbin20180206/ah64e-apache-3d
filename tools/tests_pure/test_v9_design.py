"""v9 设计四项（Kyle 2026-12-27 定）的纯测，驱动脚本见 v9_design_drive.mjs。"""
import pathlib
import subprocess

ROOT = pathlib.Path(__file__).resolve().parents[2]


def test_v9_design_decisions():
    r = subprocess.run(['node', 'tools/tests_pure/v9_design_drive.mjs'], cwd=ROOT,
                       capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stdout + r.stderr
    assert 'PASS' in r.stdout
