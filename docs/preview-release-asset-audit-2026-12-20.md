# Browser Preview 发布资产核查（2026-12-20）

## 范围与分类

- 仅核查 `apache_web-main` 仓库，目标为 Chrome / Edge 静态网页 Preview；外层 `Afterlight` 不在范围内。
- 当前盘点 64 个 GLB：19 个 CC BY 4.0 第三方模型、1 个 CC0 第三方模型、39 个带团结 AI 元数据的 AIGC 模型、4 个项目方原创模型，以及 1 个来源尚待核实的模型 `assets/targets/tank.glb`。其中 4 个原创模型由项目方在本轮明确确认可公开发布。
- 其它追踪素材：14 张装备图鉴 WebP（逐张记录在 `assets/armory/LICENSE.txt`）、2 张 scenery WebP（树木图集有 Poly Haven CC0 记录；封面是项目场景截图）、12 个 Red Library MP3（四个 Archive 条目元数据标为 CC0）、4 个由项目脚本生成的 WAV；仓库不包含随包字体。
- `assets/audio/radio/` 当前只有说明文本；历史合成语音 MP3 不在追踪清单或 Preview build 中。

## 已执行的收口

- `CREDITS.md` 现在按第三方许可、项目原创、AIGC 和待核实项目分类，并显式列出全部 64 个模型文件。
- 补充 MQ-1 模型的署名 sidecar；来源/许可字符串来自 GLB 内嵌元数据，完整外部来源页尚未独立归档。
- `build.mjs` 将 `CREDITS.md`、目标模型 sidecar/AIGC 披露和 scenery sidecar 一并复制到 `dist`；启动页提供可点击完整署名清单入口。
- `tools/tests_pure/test_asset_release_inventory.py` 校验 GLB 清单与内嵌 AIGC 标记，避免新增模型漏记。
- 项目方确认公开版涉及的产品名称/标识已获授权；授权凭证未存入仓库，应由发行方单独归档。

## 未闭环事项（不得宣称发行资产全绿）

1. `assets/skin_army.jpg`：项目方已说明是第三方素材，作者、来源 URL 和许可稍后补充。文件当前仍会进入 `dist/assets/skin_army.jpg`；补证或从 Preview build 移除前，候选包保持发行阻塞。
2. `assets/targets/tank.glb`：项目方回忆为 CC0，但没有原作/作者/来源页面或同名许可 sidecar，当前只能记录为“待核实”，不能作为已验证 CC0。
3. 团结 AI 条款：AIGC 说明引用《Tuanjie Codely 服务条款》第 4、8.4 条；当前仓库没有对应时点的条款快照，需要发行归档补上可复核凭证。
4. MQ-1：GLB 内嵌 `CC-BY-4.0` 与 Sketchfab 来源 URL，已记录处理说明；发行前建议归档来源页的作者/许可状态快照。

因此，当前能完成代码与门禁认证，但**不能把 Preview 候选宣称为资产授权全部闭环**。待上列证据补齐或相关素材排除后，再关闭发布资产阻塞。
