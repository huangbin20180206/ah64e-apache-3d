# -*- coding: utf-8 -*-
"""C7 首屏资源体量守护：步兵 / 平民 / 敌机换壳三类 GLB 不得在构造期（首屏）加载，
必须延后到首次进入任务的 update/激活路径（_loadModels / _loadShells 且带防重入标志）。"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / "src" / "app"


def _src(name):
    return (APP / name).read_text(encoding="utf-8")


def _ctor_body(src, cls):
    i = src.index("class %s" % cls)
    j = src.index("  constructor(", i)
    # 构造函数体：到下一个同级方法（两个空格 + 标识符 + "(" ) 为止
    m = re.search(r"\n  [A-Za-z_$][\w$]*\s*\(", src[j + 10:])
    return src[j: j + 10 + (m.start() if m else len(src))]


def test_infantry_glb_loads_deferred_to_mission():
    src = _src("27-infantry.js")
    ctor = _ctor_body(src, "Infantry")
    assert "GLTFLoader" not in ctor, "Infantry 构造函数不得在首屏发起 GLB 加载"
    assert "INF_URL" not in ctor or "for (const k of INF_KINDS) L.load(INF_URL[k]" not in ctor
    assert "this._modelsStarted = false" in ctor
    assert "_loadModels()" in src and "if (this._modelsStarted) return;" in src
    upd = src[src.index("  update(env) {"): src.index("  update(env) {") + 600]
    assert "_loadModels()" in upd and "env.can" in upd, "步兵模型应首次进任务(env.can)时懒加载"


def test_life_glb_loads_deferred_to_mission():
    src = _src("27-life.js")
    ctor = _ctor_body(src, "BattleLife")
    assert "GLTFLoader" not in ctor, "BattleLife 构造函数不得在首屏发起 GLB 加载"
    assert "this._modelsStarted = false" in ctor
    assert "  _loadModels() {" in src and "for (const k of CIV_KINDS) L.load(CIV_URL[k]" in src
    upd = src[src.index("  update(env) {"): src.index("  update(env) {") + 900]
    assert "this._loadModels()" in upd and "env.base || env.town" in upd, "生命模型应首次进任务时懒加载"


def test_enemyvis_shells_deferred_to_mission():
    src = _src("88-enemyvis.js")
    ctor = _ctor_body(src, "EnemyVis")
    # 构造期只声明 _shellDefs 数据表，不得真的发起 GLB 请求（GLTFLoader/load 调用）
    assert "GLTFLoader" not in ctor and "new THREE.GLTFLoader" not in ctor, "EnemyVis 构造函数不得在首屏加载敌机换壳 GLB"
    assert "this._shellsStarted = false" in ctor and "this._shellDefs = [" in ctor
    assert "  _loadShells() {" in src and "if (this._shellsStarted) return;" in src
    upd = src[src.index("  update(dt) {"): src.index("  update(dt) {") + 300]
    assert "if (E.active) this._loadShells();" in upd, "敌机换壳应在 enemyAir 激活后懒加载"
