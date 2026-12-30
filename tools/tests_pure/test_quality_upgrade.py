# -*- coding: utf-8 -*-
"""2026-12-29 质量升级：任务信息层级、截图降峰值和降低动态契约。"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_quality_upgrade_plan_has_scope_and_release_boundary():
    doc = (ROOT / "docs/QUALITY-UPGRADE-2026-12-29.md").read_text(encoding="utf-8")
    for text in ["画质", "交互", "影像", "效率", "合理性", "完整 125 项浏览器门禁", "Q1", "Q2", "Q3"]:
        assert text in doc


def test_mission_status_semantics_and_stage_feedback_contract():
    source = (ROOT / "src/app/70-mission.js").read_text(encoding="utf-8")
    css = (ROOT / "src/styles/product.css").read_text(encoding="utf-8")
    assert 'id="mission-primary" class="mission-primary" role="status"' in source
    assert 'aria-live="polite" aria-atomic="true"' in source
    assert 'id="mission-next" class="mhint" role="status" aria-live="polite"' in source
    assert 'class="mission-stats" role="group" aria-label="任务进度"' in source
    assert "mission-stage-change" in source
    assert ".mission-primary.mission-stage-change" in css
    assert "@media (prefers-reduced-motion: reduce)" in css


def test_active_mission_stats_have_compact_visual_hierarchy():
    css = (ROOT / "src/styles/product.css").read_text(encoding="utf-8")
    assert "#mission.active .mission-stats" in css
    assert "grid-template-columns:repeat(2,minmax(0,1fr))" in css
    assert "#mission.active .mission-stats .mrow" in css
    assert "background:rgba(15,35,43,.72)" in css


def test_screenshot_uses_blob_without_removing_legacy_fallback():
    source = (ROOT / "src/app/70-camera.js").read_text(encoding="utf-8")
    assert "canvas.toBlob" in source
    assert "canvas.toDataURL" in source
    assert "URL.createObjectURL" in source
    assert "URL.revokeObjectURL" in source
    assert "截图失败：" in source


def test_hud_surfaces_environment_and_weather_context():
    template = (ROOT / "src/template.html").read_text(encoding="utf-8")
    hud = (ROOT / "src/app/70-hud.js").read_text(encoding="utf-8")
    css = (ROOT / "src/styles/product.css").read_text(encoding="utf-8")
    assert 'id="hud-context"' in template
    assert "_HUD_WEATHER_LABELS" in hud
    assert "ENV_PRESETS[S.env]" in hud
    assert "HOST.theater.landmark" in hud
    assert "hud-context" in css


def test_killcam_respects_reduced_motion_and_has_skip_control():
    source = (ROOT / "src/app/70-killcam.js").read_text(encoding="utf-8")
    assert "S._reducedMotion" in source
    assert 'id="killcam-skip"' in source
    assert 'aria-live", "polite"' in source or "aria-live=\"polite\"" in source or "setAttribute('aria-live', 'polite')" in source
    assert "跳过特写" in source
    assert "#killcam-skip" in source


def test_preparation_explains_weapon_priority_for_fairness():
    ui = (ROOT / "src/app/70-operationui.js").read_text(encoding="utf-8")
    css = (ROOT / "src/styles/product.css").read_text(encoding="utf-8")
    assert "preparation-advice" in ui
    assert "优先用" in ui and "坦克" in ui
    assert ".preparation-advice" in css


def test_weather_particle_upload_writes_instance_buffer_directly():
    source = (ROOT / "src/app/79-weather.js").read_text(encoding="utf-8")
    assert "this._rd = this.rain.instanceMatrix.array" in source
    assert "attr.array.set(this._rdView)" not in source
    assert "attr.addUpdateRange(0, N * 16)" in source


def test_short_portrait_map_keeps_first_task_in_view():
    css = (ROOT / "src/styles/product.css").read_text(encoding="utf-8")
    assert "max-width:360px" in css and "max-height:650px" in css
    assert "#levelmap .lm-operation-lead{display:none}" in css
    assert "#levelmap .lm-tools{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr)" in css
    assert "#levelmap .lm-tools label:first-child{flex-basis:auto;grid-column:1}" in css
    assert "#levelmap .lm-tools label:nth-child(2){grid-column:2}" in css


def test_short_landscape_map_hides_nonessential_context_panels():
    css = (ROOT / "src/styles/product.css").read_text(encoding="utf-8")
    short_landscape = css.index("@media(pointer:coarse) and (orientation:landscape) and (max-height:390px)")
    short_rules = css[short_landscape:]
    assert "#levelmap .lm-career,#levelmap .lm-operation-lead{display:none}" in short_rules


def test_short_landscape_active_mission_leaves_control_gap():
    css = (ROOT / "src/styles/product.css").read_text(encoding="utf-8")
    short_landscape = css.rindex("@media(pointer:coarse) and (orientation:landscape) and (max-height:390px)")
    short_rules = css[short_landscape:]
    assert "body.mission-active.app-play #mission.active:not(.result){max-height:calc(100dvh - 270px);overflow-y:auto}" in short_rules


def test_short_landscape_guide_uses_center_column_and_clears_controls():
    css = (ROOT / "src/styles/product.css").read_text(encoding="utf-8")
    short_landscape = css.rindex("@media(pointer:coarse) and (orientation:landscape) and (max-height:390px)")
    short_rules = css[short_landscape:]
    assert ".app-play:not(.sortie-visible) #guide{left:132px;right:auto;width:min(400px,calc(100vw - 427px));max-width:calc(100vw - 138px);box-sizing:border-box}" in short_rules
    assert "body.app-play.sortie-visible #guide{left:132px;right:auto;transform:none;width:min(400px,calc(100vw - 427px));max-width:calc(100vw - 138px);box-sizing:border-box}" in short_rules
    assert "body.app-play #mfire{right:127px}" in short_rules


def test_short_landscape_sortie_fire_avoids_radar_and_navigation():
    css = (ROOT / "src/styles/product.css").read_text(encoding="utf-8")
    assert "@media(pointer:coarse) and (orientation:landscape) and (min-width:844px) and (max-height:390px)" in css
    assert "body.app-play.sortie-visible #mfire{left:calc(50% + 118px);right:auto;bottom:32px}" in css
    assert "@media(pointer:coarse) and (orientation:landscape) and (min-width:601px) and (max-width:843px) and (max-height:390px)" in css
    assert "body.app-play.sortie-visible #mfire{bottom:14px}" in css


def test_short_landscape_fpv_fire_area_avoids_telemetry():
    css = (ROOT / "src/styles/product.css").read_text(encoding="utf-8")
    assert "@media(pointer:coarse) and (orientation:landscape) and (min-width:601px) and (max-width:900px) and (max-height:480px)" in css
    assert "body.app-play.sortie-visible.fp-mode #mf-start{display:none}" in css
    assert "body.app-play.sortie-visible.fp-mode #mfire{left:auto;right:148px;bottom:50px;grid-template-columns:repeat(3,48px)}" in css


def test_short_landscape_service_panel_leaves_guide_gap():
    css = (ROOT / "src/styles/product.css").read_text(encoding="utf-8")
    assert "@media(pointer:coarse) and (orientation:landscape) and (min-width:601px) and (max-width:843px) and (max-height:390px)" in css
    assert "body.app-play #service-panel{width:276px}" in css


def test_sortie_feedback_header_remains_visible_during_sortie():
    css = (ROOT / "src/styles/product.css").read_text(encoding="utf-8")
    template = (ROOT / "src/template.html").read_text(encoding="utf-8")
    assert ".app-play #sortie-feedback::before{content:none!important}" not in css
    assert ".app-play:not(.sortie-visible) #sortie-feedback::before{content:none!important}" in css
    assert ".app-play.sortie-visible #sortie-feedback::before{content:'行动消息 · 上下滑动'" in template


def test_short_landscape_result_tail_stays_inside_scrollport():
    css = (ROOT / "src/styles/product.css").read_text(encoding="utf-8")
    short_landscape = css.rindex("@media(pointer:coarse) and (orientation:landscape) and (max-height:390px)")
    short_rules = css[short_landscape:]
    assert "#mission.result .mission-report > .mhint{margin-top:2px}" in short_rules


def test_short_portrait_sortie_reserves_message_and_fire_rows():
    css = (ROOT / "src/styles/product.css").read_text(encoding="utf-8")
    assert "@media(pointer:coarse) and (orientation:portrait) and (max-width:360px) and (max-height:650px)" in css
    assert "body.app-play.sortie-visible #mission.active:not(.result){width:calc(100vw - 140px);max-height:104px}" in css
    assert "body.app-play.sortie-visible #mfire{bottom:62px}" in css
    assert "body.app-play.sortie-visible #sortie-feedback{top:calc(var(--hud-guide-bottom,350px) + 8px);bottom:162px}" in css


def test_visual_fixture_restores_high_viewport_scroll_on_owner():
    source = (ROOT / "tools/tests/product_workspace_visuals.py").read_text(encoding="utf-8")
    assert "node.scrollTop = end ? node.scrollHeight - node.clientHeight : 0" in source
    assert "node.dispatchEvent(new Event('scroll',{bubbles:true}))" in source
    assert "pg.set_viewport_size(viewport)\n        pg.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')" in source

