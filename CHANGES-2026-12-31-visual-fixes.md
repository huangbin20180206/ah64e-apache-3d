# CHANGES 2026-12-31 · 画面硬伤 + 快赢（WP1 子批）

## 改动

- `src/app/40-post.js:478`：暗角 `smoothstep(0.86, 0.18, r2*1.55)` → `1.0 - smoothstep(0.18, 0.86, r2*1.55)`（D6，反向 edge 等价翻转）。
- `src/app/20-scene.js:85`：地平线以下渐变 `smoothstep(0.0, -0.13, h)` → `1.0 - smoothstep(-0.13, 0.0, h)`（D6）。
- `src/app/31-theater.js:234`：台地边缘 `smoothstep(-11, -16.5, bz)` → `1 - smoothstep(-16.5, -11, bz)`（D6）。
- `src/app/30-world.js:286`：浅水带 `smoothstep(12.0 + shoreNz*2.8, 0.0, r)` → `1.0 - smoothstep(0.0, 12.0 + shoreNz*2.8, r)`（D6）。
- `src/app/20-scene.js:113-124`：夜空星星改为格内随机偏移点状星（`c=floor(sp), f=fract(sp), r=vec2(hash(c),hash(c+7.1))`，`1.0 - smoothstep(0.02, 0.09, length(f-0.2-0.6r))`，`step(0.992, hash(c+3.3))` 稀疏化），保留闪烁/高度淡化/uStars/云遮挡（D3）。
- `src/app/32-envpreset.js:44-45`：`applyPreset` 新增 `W.fill.color.setHex(P.horizon).lerp(W.sun.color, 0.35)`（D8）。
- `src/app/31-theater.js:450-451`：远景 LOD2 地标 proxy 材质色改为 `new THREE.Color(spec[4]).lerp(new THREE.Color(0xe2dccb), 0.35)`（D2）。
- `src/app/79-weather.js`：新增 `_syncParticleLight()`，按 `k=clamp(sun.intensity/3.3 + hemi.intensity*0.3, 0.18, 1.2)` 缩放沙尘/雨丝材质色；首次记录基准色，k 变化 < 0.01 跳过写材质；无 `sun/hemi` 的旧测试世界直接返回（D5）。

## 测试

- 新增 `tools/tests_pure/test_visual_fixes_20261231.py` + `tools/tests_pure/visual_fixes_drive.js`（7 项静态/纯逻辑断言，先红后绿）。
- 未改任何既有断言。

## 本批未做（记录备后续）

- D4 热成像：`40-post.js:466` luma 权重 `dot(col, vec3(0.3, 0.59, 0.11))` 本身正确（≈Rec.709 0.2126/0.7152/0.0722 的常用近似，权重和 1.0），且热成像位于 `col = aces(col)` 之后属于现有设计；移动顺序会改变夜视/热成像观感并可能触碰夜视断言，本批仅加守护断言不改。
- D1 每战区 accent 主色：18 条数据 + 着色/截图回归风险高，留待后续。
- 发现但不在本批授权范围内的同类反向 smoothstep 历史遗留（未顺手改）：`30-world.js:115`（`smoothstep(9.0, 6.5, r)` 顶点海浪钳制）、`30-world.js:277`（`smoothstep(14.5, 1.5, washD)` 下洗）、`40-post.js:452`（`smoothstep(gr, gr * 0.22, gd)` 光斑链）、`23-washmedia.js:130`（`smoothstep(13.0*altK, 1.2, r)`）及 JS 侧 `16-valley.js:79`（`smoothstep(-11, -16.5, z)` 被 16-valley 内消费，与 31-theater:234 同式，数值等价但 JS 版属另一文件）。建议下批统一翻转。
