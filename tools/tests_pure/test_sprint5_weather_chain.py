# -*- coding: utf-8 -*-
"""Sprint 5 新气象与可破坏连锁纯逻辑回归（无浏览器）：
1) ChainModule：供电站削弱 SAM / 油库 30 秒浓烟 / 桥梁断增援 / reset 清零；
2) WeatherFX：rain/snow 模式 + beginTransition 渐变 + 雾乘数 + 新增雨池不推进 rnd 序列；
3) 源码契约：warmup 含 weather.rain、reduced-motion/光照测试不破、雪原地形/天气 chip 已挂载。
"""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _run_node(script: str):
    res = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True,
                         text=True, encoding="utf-8", timeout=30)
    assert res.returncode == 0, res.stdout + res.stderr


def test_chain_weaken_sam_smoke_and_bridge():
    _run_node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const HOST = {};
const ctx = vm.createContext({ HOST, Math, Number, Object, Array, isFinite });
vm.runInContext(fs.readFileSync('src/app/99-chain.js', 'utf8'), ctx);
const c = HOST.makeChain({ baseCenter: { x: 0, z: 42 }, offset: null });
let st = c.state();
assert.equal(st.objects.power.alive, true);
assert.equal(st.objects.oil.alive, true);
assert.equal(st.objects.bridge.alive, true);
assert.equal(st.samPowerMul, 1);
assert.equal(c.smokeActive(), false);
assert.equal(c.convoyCut(), false);
// 供电站 hp2：第一发未毁（still 1），第二发摧毁 → SAM 速率削弱
const p = st.objects.power;
let hit = c.hitTest({ x: p.x, y: 0.8, z: p.z }, 1);
assert.ok(hit && hit.alive, '第一发未摧毁供电站');
assert.equal(c.state().samPowerMul, 1, '未摧毁不削弱');
c.hitTest({ x: p.x, y: 0.8, z: p.z }, 1);
assert.equal(c.state().objects.power.alive, false);
assert.equal(c.state().samPowerMul, 0.45, '供电站被毁后 SAM 响应应削弱');
// 油库 hp1：一发改毁 → 浓烟 30 秒
const o = c.state().objects.oil;
c.hitTest({ x: o.x, y: 0.8, z: o.z }, 1);
assert.equal(c.state().objects.oil.alive, false);
assert.equal(c.smokeActive(), true);
assert.equal(c.smokeLeft(), 30, '油库浓烟应持续 30 秒');
c.update(10);
assert.equal(c.smokeLeft(), 20);
// 浓烟遮日：相机在烟柱—太阳连线下方时贡献 > 0
const cam = { x: o.x, y: 4, z: o.z - 6 };
const occ0 = c.smokeSunOcc(cam, { x: 0, y: 0.5, z: 0.866 });
assert.ok(occ0 > 0.1, '视线穿过油库浓烟应有遮蔽贡献');
c.update(25);
assert.equal(c.smokeActive(), false, '30 秒后浓烟消散');
assert.equal(c.smokeSunOcc(cam, { x: 0, y: 0.5, z: 0.866 }), 0);
// 桥梁 hp2：两发改毁 → 切断增援车队
const b = c.state().objects.bridge;
c.hitTest({ x: b.x, y: 0.8, z: b.z }, 1);
c.hitTest({ x: b.x, y: 0.8, z: b.z }, 1);
assert.equal(c.convoyCut(), true, '桥梁被毁后应切断增援车队');
// killEvent 队列：三个设施各产一条
const keys = [];
let ev; while ((ev = c._consume())) keys.push(ev.key);
assert.deepEqual(keys.sort(), ['bridge', 'oil', 'power']);
// reset 全部清零（任务重开/切地形/补给路径）
c.reset();
const r = c.state();
assert.equal(r.objects.power.alive && r.objects.oil.alive && r.objects.bridge.alive, true);
assert.equal(r.samPowerMul, 1);
assert.equal(r.smokeActive, false);
assert.equal(c.convoyCut(), false);
""")
print('chain ok')


def test_weather_rain_snow_and_transition():
    _run_node(r"""
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const THREE = await import('data:text/javascript;base64,' + fs.readFileSync('src/three.module.min.js').toString('base64'));
let seed=20260827, randomCalls=0;
const ctx=vm.createContext({THREE, HOST:{}, Float32Array, Math,
  rnd:()=>{randomCalls++;return ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)},
  TAU:Math.PI*2, lerp:(a,b,k)=>a+(b-a)*k, damp:(k,dt)=>1-Math.pow(k,dt),
  clamp:(x,a,b)=>Math.max(a,Math.min(b,x)), windVec:()=>[1,2]});
vm.runInContext(fs.readFileSync('src/app/05-config.js','utf8')+'\n'+fs.readFileSync('src/app/79-weather.js','utf8'),ctx);
const world=()=>({scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),
  skyMat:{uniforms:{uSand:{value:0},uLflash:{value:0},uSnow:{value:0}}}});
const w=ctx.HOST.makeWeather(null,world(),null,0.75);
assert.equal(randomCalls,280*8,'初始化随机调用次数保持不变（不消耗既有序列）');
assert.ok(w.rain && w.rain.isInstancedMesh);
assert.equal(w.rain.visible,false);
// rain：雨丝可见 + 雾乘数 2.2 + 矩阵有限
w.setWeather('rain');
assert.equal(w.state().mode,'rain');
assert.equal(w.rain.visible,true);
w.update(1/60,1);
assert.equal(w.state().fogMul,2.2);
assert.ok(Array.from(w.rain.instanceMatrix.array.slice(0,360*16)).every(Number.isFinite));
// v7-fix：雨丝池随画质档缩放（同沙尘按 effects）。本用例在 0.75 档：活跃 = round(360×0.55) = 198。
// 原断言 count===360 是“不缩放”时的精确值；改为同样精确的按档期望值，并额外锁定池容量仍为 360、
// 只上传活跃前缀——断言强度不降。
assert.equal(w.rain.count,198);
assert.equal(w.rain.count,Math.round(360*ctx.qualityPreset(0.75).effects));
assert.equal(w.rain.instanceMatrix.count,360,'池容量不变（升档无需重建）');
assert.equal(w.rain.instanceMatrix.updateRanges[0].count,198*16,'只上传活跃前缀');
// snow：uSnow 缓变上升 + 雾乘数 1.8
w.setWeather('snow');
for(let i=0;i<120;i++) w.update(1/30,i/30);
const sn=w.state();
assert.ok(sn.snow>0.5, '雪原 uSnow 应缓变上升');
assert.equal(sn.fogMul,1.8);
// none：隐藏雨丝、雾回 1
w.setWeather('none');
w.update(1/60,5);
assert.equal(w.rain.visible,false);
assert.equal(w.state().fogMul,1);
// beginTransition：持续时间内逐步改变雾强度，到期回调一次并切换目标天气
let done=0;
w.beginTransition('sand', 0.5, ()=>{done++;});
assert.equal(w.state().transTarget,'sand');
for (let i=0;i<3;i++) w.update(1/30, i/30);
assert.ok(w.state().fogMul > 1 && w.state().fogMul < 3.2, '过渡中雾强度应处于起止值之间');
assert.equal(w.state().mode,'none','渐变完成前保持来源天气');
for (let i=3;i<20;i++) w.update(1/30, i/30);
assert.equal(done,1,'渐变完成应回调一次');
assert.equal(w.state().mode,'sand','渐变结束应切到目标天气');
// 人工切换取消待执行渐变，旧目标不应在计时结束时覆盖新天气
w.beginTransition('none', 1);
w.setWeather('rain');
for(let i=0;i<90;i++) w.update(1/30, 10+i/30);
assert.equal(w.state().mode,'rain');
console.log('weather ok');
""")
print('weather ok')


def test_sprint5_source_contracts():
    app = ROOT / "src" / "app"
    read = lambda n: (app / n).read_text(encoding="utf-8")
    tpl = (ROOT / "src" / "template.html").read_text(encoding="utf-8")
    # 天气：雨池进预热、暴雨/雪原 chip、雪原地形、uSnow
    st = read("70-start.js")
    assert "pushHidden(weather.rain)" in st
    assert 'data-weather="rain"' in tpl and 'data-weather="snow"' in tpl
    assert 'data-terrain="snow"' in tpl
    assert "uSnow" in read("20-scene.js") and "uSnow" in read("79-weather.js")
    assert "beginTransition" in read("79-weather.js")
    # 连锁：接入 samwar 速率/浓烟遮日/车队拦截/任务重置清零
    assert "samPowerMul" in read("70-combat.js")
    assert "smokeSunOcc" in read("70-hud.js")
    assert "convoyCut" in read("70-battlefield.js")
    ms = read("70-mission.js")
    assert "chainFx.reset" in ms
    assert "chainFx.reset(deployment ? deployment.offset" in ms
    assert "HOST.makeChain" in st
    bf = read("70-battlefield.js")
    assert "convoyCut" in bf and "if (a.op === 'targets.converge')" in bf
    # 局内环境渐变必须每帧插值，不是只在计时结束时切预设。
    env_ui = read("72-uibind.js")
    assert "mixEnvTrend(t)" in env_ui and "_envTrendColors" in env_ui
    # 局内时段渐变：uibind 调度 + loop 消费
    assert "_tickEnvTrend" in read("70-loop.js")
    assert "_beginEnvTrend" in env_ui
    # 只读遥测出口
    assert "get chain()" in read("72-uibind.js")
