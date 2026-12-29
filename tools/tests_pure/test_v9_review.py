"""v9 复审补强：运行错误提示条、GLB 无进展超时（驱动脚本见 v9_review_drive.mjs）。"""
import pathlib
import subprocess

ROOT = pathlib.Path(__file__).resolve().parents[2]


def test_v9_review_runtime_badge_and_stall_timeout():
    r = subprocess.run(['node', 'tools/tests_pure/v9_review_drive.mjs'], cwd=ROOT,
                       capture_output=True, text=True, timeout=180)
    assert r.returncode == 0, r.stdout + r.stderr
    assert 'PASS' in r.stdout
