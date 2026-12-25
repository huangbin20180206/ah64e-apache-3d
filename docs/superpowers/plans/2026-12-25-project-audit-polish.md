# Project Audit Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the confirmed non-GPU release risks found in the v7 audit: replay modal keyboard focus isolation, startup error announcement semantics, and CI/local gate drift.

**Architecture:** Reuse the existing `HOST.dialogs` stack for replay instead of introducing a second focus manager. Keep the startup error path as a small ARIA state update on the existing loading text. Make CI invoke the same pinned Playwright package and static self-tests already used by the local gate, while leaving GPU and subjective visual checks in the manual acceptance list.

**Tech Stack:** Vanilla JavaScript, static HTML, GitHub Actions YAML, Node.js, Python/pytest pure tests, existing `HOST.dialogs` and `tools/tests_pure` harness.

## Global Constraints

- Do not change rendering, physics, audio, weather, or camera composition without GPU evidence.
- Keep the authoritative Playwright dependency at `playwright==1.62.0` in every release test entry point.
- Keep the full browser gate and GPU/manual acceptance workflow unchanged in scope; this plan adds deterministic checks only.
- Run targeted unit/static tests for changed areas; do not run the 125-test full browser gate in this iteration.

### Task 1: Make the replay overlay a real modal dialog

**Files:**
- Modify: `src/app/70-replay.js:171-201`
- Modify: `src/template.html:1664`
- Test: `tools/tests_pure/v5_g2_drive.js`
- Test: `tools/tests_pure/test_v5_g2_settle.py`

**Interfaces:**
- Consumes: `HOST.dialogs.open(root, options)` and `HOST.dialogs.close(root)` from `src/app/01-host.js`.
- Produces: replay start/stop calls that set `aria-hidden`, delegate focus trapping to `HOST.dialogs`, and restore the pre-replay focus on every close path.

- [x] **Step 1: Add a failing contract test** for the replay dialog options and focus restoration call sequence in `v5_g2_drive.js`, then assert it in `test_v5_g2_settle.py`.
- [x] **Step 2: Run the targeted replay test** and confirm it fails because `70-replay.js` does not open/close the dialog stack.
- [x] **Step 3: Implement the minimal lifecycle**: declare the overlay `aria-hidden="true"` in the template; on start call `HOST.dialogs.open(ov, { initialFocus: UI('btn-replay-skip'), onClose: replayStop })`; on stop call `HOST.dialogs.close(ov)` before releasing the camera, while retaining the existing fallback Esc listener when the host stack is unavailable.
- [x] **Step 4: Run the targeted replay test** and confirm the dialog opens once, closes once, uses the skip button as initial focus, and restores focus through the host stack.

### Task 2: Announce startup failures to assistive technology

**Files:**
- Modify: `src/template.html:1773-1790`
- Modify: `src/app/70-app.js:49-57`
- Modify: `tools/tests_pure/context_loading_drive.js`
- Test: `tools/tests_pure/test_context_loading.py`
- Test: `tools/tests_pure/test_release_contracts.py`

**Interfaces:**
- Consumes: existing `window.__showErr()` and WebGL context restoration path.
- Produces: `#load-txt` with `role="alert"` and `aria-live="assertive"` only while an error is shown, restored to its loading semantics after context recovery.

- [x] **Step 1: Add a failing source contract test** for the error announcement attributes and their removal on context recovery.
- [x] **Step 2: Run the targeted contract test** and confirm it fails.
- [x] **Step 3: Add the attributes in `__showErr` and remove them in `webglcontextrestored`; set the reload button `type="button"`.
- [x] **Step 4: Run `uv run --with pytest pytest -q tools/tests_pure/test_context_loading.py tools/tests_pure/test_release_contracts.py` and verify error states are assertive while restored states return to polite loading semantics.

### Task 3: Remove CI/local release-gate drift

**Files:**
- Modify: `.github/workflows/browser-regression.yml:10,35-91`
- Modify: `tools/run_tests.ps1:245-255`
- Test: `tools/tests_pure/test_release_contracts.py`

**Interfaces:**
- Consumes: the existing local gate command and CI browser workflow.
- Produces: identical Playwright pinning, explicit undefined-global self-test coverage, and correct schedule documentation.

- [x] **Step 1: Add failing contract assertions** for the pinned version in install/smoke/full-regression commands, `check_undefined_selftest.mjs`, and the corrected schedule comment.
- [x] **Step 2: Run the contract test** and confirm it fails against the current workflow.
- [x] **Step 3: Pin every CI Playwright invocation to `1.62.0`, run `node tools/check_undefined_selftest.mjs` in the CI static checks and local gate, and correct the Asia/Shanghai weekday comment.
- [x] **Step 4: Re-run the contract test and `node tools/check_undefined_selftest.mjs`.

### Task 4: Targeted verification and release handoff update

**Files:**
- Modify: `HANDOFF-v7-verification-2026-12-25.md` (outside repository if maintained externally)
- Modify: `TEST-v7-manual-2026-12-25.md` (outside repository if maintained externally)

- [x] **Step 1:** Run `uv run --with pytest pytest -q tools/tests_pure/test_context_loading.py tools/tests_pure/test_v4_replay.py tools/tests_pure/test_v5_g2_settle.py tools/tests_pure/test_v7_fix_runtime.py tools/tests_pure/test_release_contracts.py` (`45 passed`).
- [x] **Step 2:** Run `npm run check` (`check_manifest PASS`, topology selftest `8/8`, undefined selftest `7/7`, syntax check passed).
- [x] **Step 3:** Inspect `git diff`, record the remaining GPU/manual checks, and do not claim the full 125-item gate was rerun.

## Deferred findings

- `80-music.js` and `78-cinematic.js` timer wakeups are low-cost lifecycle polish with no confirmed functional defect; changing them would add timer lifecycle complexity without a measurable release benefit.
- The weather width-axis comment/geometry and all glow, rain, shadow, and mobile performance judgments require GPU or device evidence and remain manual acceptance items.
- GitHub Pages `workflow_dispatch` remains an intentionally controlled emergency path; tightening it would change release policy rather than fix a confirmed code defect, so it is documented for release review instead of silently changing behavior.
