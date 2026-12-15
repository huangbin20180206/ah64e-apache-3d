# Standing operating procedures (WSL)

## Escalation（拿不准就停）
- 出错/口径不明/要密码要确认时：停下来，贴原文+中文解释+选项问人，不擅自往下走。
- 网页视觉问题：生成截图文件（如 `shot_*.jpg`）留档，由人在 Windows 侧双击验收。
  Agent 无屏幕，看不到图形界面，不承诺截图确认。

## Web search (in order, stop at first that works)
1. Built-in `websearch` tool.
2. `tools/tinyfish-search.sh "query" [news|web]` — FREE (12k/day). Prefer over paid APIs.
3. `tools/tavily-search.sh "query"` / `tools/brave-search.sh "query"` — paid, use when TinyFish 429/402.
4. `webfetch` / `firecrawl scrape` for page content. Keys live in `~/.search_env`
   (auto-sourced by scripts); never print key values, only lengths/hashes.

## Merge gate（完工三件套，全绿才算完）1. `node build.mjs` 通过（含 UI id 契约检查）。
2. `node --check dist/app-check.mjs` 语法体检通过。
3. 页面截图验证（起飞/开火/改动点），截图留档。
4. 动了 `src/app/` 必须跑浏览器回归：日常改动跑 `npm run test:smoke`（核心冒烟 + 改动相关项 `tools/run_smoke.ps1 -ExtraTests ...`）；大版本/跨分支合流或改门禁基建时跑全量 `npm run test:browser`。
5. 每个功能在 `CHANGES-*.md` 记一笔；注释/UI文案/文档一律中文。

## Browser automation (logged-in sites: xiaohongshu/bilibili/zhihu/...)
- Before ANY `opencli` browser/adapter command, run `tools/opencli-chrome-ensure.sh`
  first: it starts Windows Chrome via interop if needed and waits for the
  Browser Bridge profile. Only proceed on `READY`.
- Skills: `.agents/skills/opencli-browser`, `.agents/skills/opencli-usage`.
- Lesson 2026-10-16: `opencli twitter tweets` returns raw firehose (RTs included,
  occasional ~2min ordering glitches). For "latest N posts" queries always pull
  `--limit 25`, re-sort by `created_at` yourself, and label 原创 vs 转推.
  Pure RTs do NOT match what the profile UI shows. Verify against ground truth.
