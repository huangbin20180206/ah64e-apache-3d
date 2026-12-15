"""Sprint 3 打击沉浸与座舱声学：源码契约断言（纯静态，无浏览器）。"""
from pathlib import Path

APP = Path(__file__).resolve().parents[2] / 'src' / 'app'


def read(name):
    return (APP / name).read_text(encoding='utf-8')


def test_delayed_rumble_after_explosion():
    a = read('18-audio.js')
    assert "type === 'explo' && dm >= 60" in a
    assert 'clamp(0.3 + dm / 2400, 0.3, 0.8)' in a  # 额外延迟 0.3~0.8s
    assert "type === 'rumble'" in a
    assert 'lpHz: Math.min(spatial.lpHz, 420)' in a  # 更闷


def test_blade_slap_and_doppler():
    a = read('18-audio.js')
    assert '_bladeSlap(slap)' in a and 'cab.slap' in a
    assert "type === 'doppler'" in a
    assert 'exponentialRampToValueAtTime(520, t + 1.2)' in a
    assert 'cockpit.slap = S._slap' in read('70-loop.js')


def test_recoil_and_cockpit_damage_hooks():
    s = read('70-start.js')
    assert '_recoilKick(weapon)' in s
    assert '_cockpitHit(isHeavy)' in s
    assert "playSfx('doppler'" in s
    h = read('70-hud.js')
    for sym in ('function _recoilKick', 'function _cockpitHit', 'function _tickCockpitFx'):
        assert sym in h
    assert '_tickCockpitFx(rawDt);' in h
    # 无障碍：降低动态偏好下后坐力衰减、惯性/EMI 关闭、红闪不频闪
    assert 'S._reducedMotion ? 0.25 : 1' in h
    assert 'const rm = !!S._reducedMotion' in h
    assert 'rm ? 0.12' in h


def test_damage_visuals_reset():
    assert 'S._crack = 0' in read('70-hud.js')
    assert 'S._crack = 0' in read('70-combat.js')
