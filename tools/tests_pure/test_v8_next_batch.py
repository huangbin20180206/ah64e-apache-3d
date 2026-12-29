import ast
import re
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
DRIVE = ROOT / 'tools/tests_pure/v8_next_batch_drive.mjs'


def test_v8_next_batch_runtime_regressions():
    run = subprocess.run(['node', str(DRIVE)], cwd=ROOT, capture_output=True, text=True, encoding='utf-8', timeout=30)
    assert run.returncode == 0, run.stdout + run.stderr
    assert 'v8 next batch regression checks PASS' in run.stdout


def test_release_gate_fingerprint_covers_package_and_license_inputs():
    run_tests = (ROOT / 'tools/run_tests.ps1').read_text(encoding='utf-8')
    package = (ROOT / 'tools/package_web.py').read_text(encoding='utf-8')
    scope = re.search(r'^\$CERT_SRC_PATHS = @\((.+)\)$', run_tests, re.MULTILINE)
    package_scope = re.search(r'^CERT_PATHS = (\[.+\])$', package, re.MULTILINE)
    assert scope and package_scope
    paths = ast.literal_eval('[' + scope.group(1) + ']')
    assert paths == ast.literal_eval(package_scope.group(1))
    assert {'package.json', 'LICENSE', 'THIRD-PARTY-NOTICES.md'} <= set(paths)
    assert 'git ls-files -- @CERT_SRC_PATHS' in run_tests
    assert '$srcBefore = Get-CertSourceFingerprint' in run_tests
    assert '$srcAfter = (Get-CertSourceFingerprint).Hash' in run_tests
    assert 'docs/' in package_scope.group(1)
