"""最高档 SSAO（40-post.js + 05-config.js）静态契约守护。"""
from pathlib import Path

SRC = Path(__file__).resolve().parents[2] / "src" / "app"


def test_quality_presets_ssao_gate():
    cfg = (SRC / "05-config.js").read_text(encoding="utf-8")
    assert "'0.75': {" in cfg and "ssao: false" in cfg
    assert "'1':    {" in cfg
    assert "'1.5':  {" in cfg and "ssao: true" in cfg
    assert "'2':    {" in cfg


def test_composer_ssao_lifecycle_and_shader():
    post = (SRC / "40-post.js").read_text(encoding="utf-8")
    for sym in ("this.aoPass", "this.aoBlur", "_ensureAo()", "_releaseAo()", "_dropStaleRefs()", "this._aoActive"):
        assert sym in post
    assert "const wantAo = !!P.ssao && wantDof;" in post
    assert "if (uAoOn > 0.5)" in post
    assert "&& !this.thermal" in post
