# -*- coding: utf-8 -*-
# 91-levels（关卡表/星级/附加目标/目标清单）+ 92-progress（存档 schema 迁移/解锁/战役情报）纯逻辑回归
import json
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent


@pytest.fixture(scope="module")
def d():
    r = subprocess.run(["node", str(HERE / "levels_drive.js")], capture_output=True, text=True,
                       timeout=60, cwd=str(HERE), encoding="utf-8", errors="replace")
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


OLD13 = ["1-1", "1-2", "1-3", "1-4", "2-1", "2-2", "2-3", "3-1", "3-2", "3-3", "4-1", "4-2", "4-3"]
NEW5 = ["5-1", "5-2", "5-3", "5-4", "5-5"]


def test_production_continuity_collector_requires_strict_observed_sead_fact(d):
    values = d["continuityCollector"]
    assert values[0] == {"name": "confirmed", "result": {"version": 1, "radarSuppressed": True}}
    assert len(values) == 16
    for value in values[1:]:
        assert value["result"] is None, value


def test_frozen_done_and_failed_complete_mission_calls_leave_state_and_storage_untouched(d):
    assert d["frozenCompletion"] == [
        {"phase": phase, "writes": 0, "sameMission": True, "unchanged": True}
        for phase in ("done", "failed")
    ]


def test_legacy_key_loads_reject_invalid_versions_but_keep_true_v1_compatibility(d):
    rows = d["legacyKeyLoads"]
    for value in rows[:5]:
        assert value["totals"]["stars"] == 0 and value["totals"]["cleared"] == 0, value
        assert value["score"] == 0 and value["open31"] is False, value
        assert value["intel"] is None and value["oldKeyPreserved"] is True, value
        assert value["migratedFrom"] is None, value
    for value in rows[5:]:
        assert value["totals"]["stars"] > 0 and value["score"] == 999, value
        assert value["open31"] is True and value["oldKeyPreserved"] is True, value
        assert value["intel"] is None and value["migratedFrom"] == 1, value


def test_table_shape(d):
    ids = [t["id"] for t in d["table"]]
    # 旧 13 关顺序前缀保持不动；第五章 5 关追加在后（长度一律派生，不硬编码总数）
    assert ids[:13] == OLD13 and ids[13:] == NEW5
    assert [t["ch"] for t in d["table"]][:13] == [1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4]
    assert [t["ch"] for t in d["table"]][13:] == [5] * 5
    for t in d["table"]:
        assert t["okVariant"], t
        if t["ready"]:
            assert t["nObj"] >= 1 and t["nBonus"] >= 1, t


def test_all_existing_variants_reachable_from_table(d):
    # P2：原有战役玩法保持可达，并将车队护航接入战役终章。
    assert set(d["variants"]).issubset(d["coveredVariants"])
    assert d["coveredVariants"] == sorted(set(d["variants"]) | {"convoy_escort", "multi_rescue", "low_radar_run"})


def test_stars(d):
    # 2-1: two=B three=A；4-1: two=A three=S；无评级=0
    assert d["stars"] == [1, 2, 2, 3, 3, 2, 3, 0]


def test_bonus_and_objectives(d):
    assert d["bonus"] == [True, False, True, False, False, True]
    assert d["obj"] == [False, True, "6/6"]
    assert d["bonus2"] == [True, False]
    assert d["fin"][0] == [[False, ""], [False, "未开始"], [False, "未开始"]]
    assert d["fin"][1] == [[True, ""], [False, "地面 7 · 敌机 2"], [False, "未开始"]]
    assert d["fin"][3] == [[True, ""], [True, ""], [True, ""]]
    assert d["course"] == [[True, "3/3"], [False, "4/10s"], [False, ""], [True, "3/3"], [True, ""], [True, ""]]
    assert d["escort"] == [
        {"label": "护送补给与撤离车队通过山口", "ok": False, "prog": "42%"},
        {"label": "护送补给与撤离车队通过山口", "ok": True, "prog": "100%"},
    ]
    assert d["rescueChain"] == [
        {"label": "分批接回 3 名侦察组员并送抵停机坪", "ok": False, "prog": "2/3"},
        {"label": "分批接回 3 名侦察组员并送抵停机坪", "ok": True, "prog": "3/3"},
    ]
    assert d["lowRadarLevel"] == [
        {"label": "保持离地高度不超过 18 米，穿越雷达区并抵达北侧标记点", "ok": False, "prog": "暴露 0.32 · 待抵达"},
        {"label": "保持离地高度不超过 18 米，穿越雷达区并抵达北侧标记点", "ok": True, "prog": "暴露 0.32 · 已抵达"},
    ]


def test_unlock_chain(d):
    n = len(d["table"])
    # 新档：只有第一个可玩关（2-1）解锁；制作中的关永远锁（长度派生）
    assert d["fresh"] == [True] + [False] * (n - 1)
    assert d["afterC"] == {"stars": 1, "unlockedNext": True, "next": "2-2", "open22": True, "open23": False}
    assert d["afterA"]["stars"] == 3 and d["afterA"]["unlockedNext"] is False
    assert d["afterA"]["best"] == {"stars": 3, "bestGrade": "A", "bestScore": 100, "clears": 2, "diff": "veteran"}
    assert d["persisted"] == d["afterA"]["best"] and d["reload"] == 3
    assert d["totals"] == {"stars": 3, "maxStars": 3 * n, "cleared": 1, "ready": n, "total": n}
    # 2-1 unlockAfter=1-1：首飞通过即开放实战，训练关 1-2 起照常串行
    assert d["before11"] == [False, False]
    assert d["after11"] == [True, True, False]
    assert d["next42"] == "4-3" and d["next43"] == "5-1" and d["next55"] is None
    # 第五章解锁语义：4-3 通关 → 5-1 解锁、5-2 仍锁定
    assert d["open51"] is True and d["open52"] is False


def test_v1_migration(d):
    m = d["mig"]
    # 旧 0(A)/3(S) 都映射到 2-1 → 取最优 S；旧档无 bonus → 最多 2 星
    assert m["l21"] == {"stars": 2, "bestGrade": "S", "bestScore": 1200, "clears": 1, "diff": ""}
    assert m["l22"]["stars"] == 2 and m["l22"]["bestGrade"] == "B"
    # 旧 unlocked=3 覆盖的 2-3 保持解锁（只增不减），3-1 未覆盖仍锁
    assert m["l23"]["stars"] == 0 and m["open23"] is True and m["open31"] is False
    assert m["written"] and m["v1kept"] and m["from"] == 1
    assert m["schema"] == 3 and m["campaignIntel"] == {} and m["intel"] is None


def test_v2_migration_preserves_progress_unlocks_and_defaults_intel_to_unknown(d):
    m = d["v2Migration"]
    assert m["schema"] == 3 and m["writtenSchema"] == 3
    assert m["levels"] == {
        "2-3": {"stars": 2, "bestGrade": "A", "bestScore": 810, "clears": 3, "diff": "veteran"},
        "3-1": {"stars": 1, "bestGrade": "B", "bestScore": 510, "clears": 1, "diff": "standard"},
    }
    assert m["extraUnlocked"] == ["3-1"] and m["migratedFrom"] == 1 and m["allUnlocked"] is False
    assert m["open31"] and m["open32"]
    assert m["intel"] is None and m["writtenIntel"] == {} and m["writes"] == 1
    assert m["v2Backup"] and '"schema_version":2' in m["v2Backup"].replace(' ', '')
    assert d["v2AllUnlocked"] == {"value": True, "isAllUnlocked": True, "lastReadyUnlocked": True}
    assert d["freshIntel"] == {"schema": 3, "intel": None, "campaignIntel": {}}


def test_campaign_intel_sanitize_accepts_only_confirmed_3_1_fact(d):
    assert d["intelSanitize"] == {
        "known": {"version": 1, "radarSuppressed": True},
        "wrongSource": None,
        "stored": {"3-1": {"version": 1, "radarSuppressed": True}},
    }
    assert d["invalidIntelSanitize"] == {"intel": None, "stored": {}}
    assert d["corruptIntel"] is None and d["futureIntel"] is None
    for value in d["invalidIntelValues"]:
        assert value["intel"] is None and value["stored"] == {}, value


def test_unsupported_import_versions_do_not_replace_valid_progress_or_write_storage(d):
    for value in d["invalidVersionImports"]:
        assert value["accepted"] is False, value
        assert value["memoryUnchanged"] is True and value["persistedUnchanged"] is True, value
        assert value["writes"] == 0, value
        assert value["intel"] == {"version": 1, "radarSuppressed": True}, value


def test_true_v1_and_unversioned_legacy_imports_stay_compatible(d):
    assert d["legacyImports"] == [
        {"kind": kind, "accepted": True, "schema": 3, "score": 456, "open22": True,
         "intel": None, "writes": 1}
        for kind in ("schema1", "unversioned")
    ]


def test_campaign_intel_is_written_atomically_and_missing_or_foreign_facts_do_not_replace_it(d):
    value = d["intelRecord"]
    assert value["writes"] == 1 and value["sameProgressKey"] is True
    assert value["transactionHasLevel"] is True
    expected = {"3-1": {"version": 1, "radarSuppressed": True}}
    assert value["transactionIntel"] == expected
    assert value["afterMissingAndForeignFacts"] == expected
    assert value["clearsAfterRepeatedRecords"] == 2


def test_reset_clears_campaign_intel_with_level_progress(d):
    assert d["intelReset"]["intel"] is None
    assert d["intelReset"]["levels"] == {}
    assert d["intelReset"]["persisted"]["campaignIntel"] == {}


def test_campaign_intel_survives_export_import_reload_and_v2_import_migrates(d):
    value = d["intelTransfer"]
    expected = {"version": 1, "radarSuppressed": True}
    assert value["importOk"] is True and value["importedSchema"] == 3
    assert value["imported"] == expected and value["reload"] == expected
    assert value["importedLevel"]["bestScore"] == 900
    assert value["v2ImportOk"] is True and value["v2ImportedSchema"] == 3
    assert value["v2Intel"] is None and value["v2Open32"] is True


def test_corrupt_and_degraded(d):
    assert d["corrupt"] == 0 and d["future"] == 0
    assert d["corruptIntel"] is None and d["futureIntel"] is None
    assert d["throwing"] == 2   # storage 抛异常 → 内存降级，记档照常


def test_save_system_and_all_unlocked(d):
    s = d["saveSystem"]
    assert s["beforeToggle"] is False
    assert s["duringToggle"] is True
    assert s["afterToggle"] is False
    assert s["importOk"] is True
    assert s["importedStars"] >= 1
    assert s["importedScore"] == 888

