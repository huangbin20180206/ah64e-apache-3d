"""天气预算纯测：真实 Three 对象，覆盖切档、矩阵范围与对象身份。"""
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[2]

def test_weather_quality_budget():
    script = r"""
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
  skyMat:{uniforms:{uSand:{value:0},uLflash:{value:0}}}});
const w=ctx.HOST.makeWeather(null,world(),null,0.75);
assert.equal(w.state().dustActive,154,'低档启动必须只有154活跃实例');
assert.equal(w.state().dustAllocated,280);
assert.equal(randomCalls,280*8,'初始化保持原容量随机调用次数');
const mesh=w.dust, geo=mesh.geometry, mat=mesh.material, attr=mesh.instanceMatrix, arr=attr.array;
assert.equal(arr.length,280*16);
const sameResources=()=>{assert.equal(w.dust,mesh);assert.equal(mesh.geometry,geo);assert.equal(mesh.material,mat);assert.equal(mesh.instanceMatrix,attr);assert.equal(attr.array,arr)};
const unchanged=()=>({version:attr.version, data:Array.from(arr), positions:Array.from(w._dp), life:Array.from(w._dl)});
let before=unchanged(); w.setQuality('0.75'); assert.deepEqual(unchanged(),before,'同预算切档须无副作用');
w.setWeather('sand');
arr.fill(9876,154*16); w._d.fill(9876,154*16); w._dp.fill(9876,154*3);
w.update(1/60,1);
assert.ok(Array.from(arr.slice(0,154*16)).every(Number.isFinite));
assert.ok(Array.from(arr.slice(154*16)).every(x=>x===9876),'低档不能复制非活跃矩阵');
assert.ok(Array.from(w._d.slice(154*16)).every(x=>x===9876),'低档不能写非活跃矩阵');
assert.ok(Array.from(w._dp.slice(154*3)).every(x=>x===9876),'低档不能更新非活跃粒子');
assert.equal(attr.updateRanges.length,1); assert.equal(attr.updateRanges[0].start,0); assert.equal(attr.updateRanges[0].count,154*16);
// 模拟渲染器消费范围，再升档；count 写入时新矩阵必须已有效。
w._dp.fill(0,154*3); attr.clearUpdateRanges();
let count=mesh.count; Object.defineProperty(mesh,'count',{get:()=>count,set:n=>{
  if(n>count) for(let i=count;i<n;i++){assert.ok(Array.from(arr.slice(i*16,i*16+16)).every(Number.isFinite));assert.equal(arr[i*16+15],1)} count=n;
}});
w.setQuality(1); assert.equal(mesh.count,280); sameResources();
for(const q of [1.5,2,'unknown',undefined,null]){before=unchanged();w.setQuality(q);assert.equal(mesh.count,280);assert.deepEqual(unchanged(),before);sameResources()}
for(const mode of ['none','storm']){w.setWeather(mode);before=unchanged();w.update(1/60,2);assert.deepEqual(unchanged(),before,'非沙暴逐帧不能写矩阵或粒子')}
w.setQuality(0.75); assert.equal(mesh.count,154); sameResources();
assert.equal(attr.updateRanges[0].count,154*16,'降档须收窄尚未消费的上传范围');
w.setQuality('bad'); assert.equal(mesh.count,280); sameResources();
assert.ok(Array.from(arr).every(Number.isFinite));
console.log('PASS weather quality budget');
"""
    result = subprocess.run(['node', '--input-type=module', '-'], input=script, text=True, encoding='utf-8',
                            cwd=ROOT, capture_output=True, timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr
