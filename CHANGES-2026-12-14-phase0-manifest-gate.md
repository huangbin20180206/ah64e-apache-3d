# 2026-12-14 阶段 0：清单补齐与全量门禁对齐

- **主线定位**：确立以 `ah64e-apache-3d`（本仓库）作为唯一产品主线。
- **清单补齐（109 → 118）**：将磁盘上已存在但尚未录入 [`tools/tests/test-manifest.json`](tools/tests/test-manifest.json) 的 9 项浏览器专项测试补入全量门禁清单：
  - `test_campaign_continuity`
  - `test_director_upgrade`（`pillow: true`）
  - `test_failure_mission_debrief`
  - `test_mission_preparation`
  - `test_natural_mission_e2e`
  - `test_threat_feedback`
  - `test_visual_identity`
  - `test_weapon_feedback`
  - `test_weather_quality_budget`
- **门禁兼容隔离**：
  - [`tools/tests/test_mission_preparation.py`](tools/tests/test_mission_preparation.py) 在门禁批次（`GATE_RUN_ID` 存在）下将输出目录隔离到 `$APACHE_TEST_OUT/mission-preparation`，避免与同批次前序测试的 `last_result.json` / `evidence.json` 碰撞，同时保留独立运行时的防覆盖保护。
  - [`tools/tests/test_threat_feedback.py`](tools/tests/test_threat_feedback.py) 在指定 `APACHE_TEST_OUT` 时输出至临时目录，避免在门禁运行期间覆写仓库内已归档的 `docs/evidence/stage2-threat-feedback/` 文件。
- **防漏校验闭环**：新增 [`tools/check_manifest.mjs`](tools/check_manifest.mjs) 核对 `test-manifest.json` 与磁盘 `tools/tests/test_*.py` 1:1 双向一致，并接入 `package.json`（`npm run check`）、[`tools/run_tests.ps1`](tools/run_tests.ps1) 与 [`.github/workflows/browser-regression.yml`](.github/workflows/browser-regression.yml)。
