"""模板内运行时创建的元素也参与 DOM 契约，同时保留拼写错误检查。"""
import json
import subprocess
from pathlib import Path


def test_template_runtime_id_and_misspelling(tmp_path):
    src = tmp_path / 'src'
    app = src / 'app'
    app.mkdir(parents=True)
    (app / 'manifest.json').write_text('{"schema":1,"files":["01-fixture.js"]}', encoding='utf-8')
    (src / 'template.html').write_text("<script>var b = document.createElement('button'); b.id = 'runtime';</script>", encoding='utf-8')
    (app / '01-fixture.js').write_text(
        "const html = '<label><input id=\"workspace-search\"></label>';"
        "UI('runtime'); UI('workspace-search'); UI('workspace-seach'); UI('typo');", encoding='utf-8')
    checker = Path(__file__).resolve().parents[1] / 'check_dom_ids.mjs'
    result = subprocess.run(['node', '-e',
        "import(process.argv[1]).then(m => console.log(JSON.stringify(m.checkDomIds(process.argv[2]).missing)))",
        checker.as_uri(), str(tmp_path)], capture_output=True, text=True, encoding='utf-8', timeout=20)
    assert result.returncode == 0, result.stderr
    assert json.loads(result.stdout) == ['typo', 'workspace-seach']
