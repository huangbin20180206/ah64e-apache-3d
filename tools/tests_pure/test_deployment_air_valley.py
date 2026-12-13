"""战役出生、敌机活动域和可平移峡谷的生产源码契约。"""
import json
import subprocess
from pathlib import Path


def test_deployment_air_and_valley():
    result = subprocess.run(
        ['node', str(Path(__file__).with_name('deployment_air_valley_drive.mjs'))],
        capture_output=True, text=True, encoding='utf-8', timeout=45,
    )
    assert result.returncode == 0, result.stderr
    assert json.loads(result.stdout) == {'passed': 5, 'failed': 0}
