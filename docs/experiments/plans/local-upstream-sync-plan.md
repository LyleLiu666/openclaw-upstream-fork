---
summary: "Staged plan to sync upstream OpenClaw changes into this local repo with minimal conflict and regression risk."
owner: "liu_y"
status: "in-progress"
last_updated: "2026-03-07"
title: "Local Upstream Sync Plan"
---

# Local Upstream Sync Plan

## Scope and repos

Source of truth (we file issues and PRs here):

- https://github.com/LyleLiu666/openclaw

Upstream reference only (do not file issues/PRs there unless explicitly requested):

- https://github.com/openclaw/openclaw

Non negotiables:

- Every change follows: issue -> PR -> regression -> merge.
- Keep each PR small, testable, and easy to revert.
- Prefer behavior fixes over refactors while we are in sync mode.

## Status snapshot (2026-03-07)

Current synced `main` head:

- `b51b75798`

Completed:

- Local prerequisite: issue #15 / PR #16 merged.
- Step 1 GPT-5.4 support: issue #20 / PR #30 merged.
- Step 1.1 WS reasoning effort mapping: issue #21 / PR #31 merged.
- Step 1.2 default thinking = high: issue #22 / PR #32 merged.
- Step 2 core stability patch pack: PRs #33, #34, #35, #36, #37 all merged under issue #23.
- Step 3 Mattermost first patch: issue #24 / PR #38 merged.
- Step 3 Feishu first patch: issue #25 / PR #39 merged.

In progress:

- Plan reprioritization and remaining sync execution.

Pending:

- Agent / performance batch reprioritized ahead of remaining channel work.
- Step 3 Mattermost remaining candidates.
- Step 3 Discord patch pack.
- Step 3 Telegram patch pack.
- Step 3 Feishu remaining candidates (intentionally last for now).
- Step 4 high-impact refactors.

Bookkeeping still open:

- Tracking issue #19 is still open.
- Issue #23 can be closed once we clean up tracking-only items.
- Issue #17 / PR #18 are still open if we still want the local-repo-scope README note tracked separately.

## Current queue (local prerequisites)

Before porting upstream work, merge or explicitly pause local PRs that are both:

- functional, and
- likely to cause conflicts in later ports.

Current items:

- Local issue #15, PR #16: MEDIA relative local paths should resolve against allowed roots.
  - Status: done
  - Issue: https://github.com/LyleLiu666/openclaw/issues/15
  - PR: https://github.com/LyleLiu666/openclaw/pull/16
- Local issue #17, PR #18: clarify local repo scope (README note; docs-only).
  - Status: pending
  - Issue: https://github.com/LyleLiu666/openclaw/issues/17
  - PR: https://github.com/LyleLiu666/openclaw/pull/18

Dependabot:

- Do not merge Dependabot PRs while we are landing functional sync steps unless a step explicitly needs it.

## Baseline (Step 0)

Status: mostly done in practice, but the baseline section itself still needs one cleanup pass if we want the document to be fully self-contained.

Goal: make later ports boring by pinning a baseline and a "must run" regression set.

Baseline pins (fill at execution time):

- Baseline branch: `main`
- Baseline commit SHA: `git rev-parse HEAD`
- Runtime: `node -v`, `pnpm -v` (and `bun -v` if relevant to the change)

"Must run" regression set for this sync plan:

```bash
pnpm check
pnpm vitest run \
  src/agents/model-selection.test.ts \
  src/agents/model-catalog.test.ts \
  src/agents/model-compat.test.ts
```

Rule:

- Every step PR runs the must-run set plus its step-specific tests (documented below).

## Step map (issues and PRs)

Tracking issue for this plan:

- Local issue #19: https://github.com/LyleLiu666/openclaw/issues/19

Planned work:

- Step 1 (GPT-5.4 support): local issue #20
  - Status: done via PR #30
  - https://github.com/LyleLiu666/openclaw/issues/20
  - upstream reference: openclaw/openclaw#36590
- Step 1.1 (WS reasoning effort mapping): local issue #21
  - Status: done via PR #31
  - https://github.com/LyleLiu666/openclaw/issues/21
- Step 1.2 (default thinking = high when unspecified): local issue #22
  - Status: done via PR #32
  - https://github.com/LyleLiu666/openclaw/issues/22
- Step 2 (core stability patch pack): local issue #23
  - Status: implementation done via PRs #33-#37; tracking issue still open
  - https://github.com/LyleLiu666/openclaw/issues/23
- Step 3 (channel patch packs):
  - Mattermost: local issue #24
    - Status: in progress; PR #38 merged
    - https://github.com/LyleLiu666/openclaw/issues/24
  - Feishu: local issue #25
    - Status: in progress; PR #39 merged
    - https://github.com/LyleLiu666/openclaw/issues/25
  - Discord: local issue #26
    - Status: not started
    - https://github.com/LyleLiu666/openclaw/issues/26
  - Telegram: local issue #27
    - Status: not started
    - https://github.com/LyleLiu666/openclaw/issues/27
- Step 4 (high impact refactors, defer): local issue #28
  - Status: not started
  - https://github.com/LyleLiu666/openclaw/issues/28

## Next priority queue (reprioritized on 2026-03-07)

These move ahead of remaining Mattermost / Feishu follow-ups for now.

1. Agent / performance: openclaw/openclaw#35489
   - `feat(agents): flush reply pipeline before compaction wait`
   - Why first: direct user-facing latency improvement across channels; replies stop waiting behind long compaction.
   - Local tracking: issue #40
2. Agent stability: openclaw/openclaw#35934
   - `fix(embedded): classify model_context_window_exceeded as context overflow, trigger compaction`
   - Why second: prevents long-session failures from surfacing as generic run crashes.
3. Agent failover policy: openclaw/openclaw#38301
   - `fix(agents): handle overloaded failover separately`
   - Why third: useful but broader-scope than the first two, so it should land after the smaller reliability wins.
4. Agent skill guardrail: openclaw/openclaw#38452
   - `Agents: add skill API rate-limit guardrail`
   - Why fourth: small and low-risk, but less urgent than the runtime/perf fixes above.

Channel follow-ups are intentionally deferred until the four items above are settled.

## Pre step merge local functional PRs

### Merge PR 16 (MEDIA relative paths)

Status: done

Primary goal:

- Merge #16 early to avoid later conflicts in any media related sync (Feishu/Discord/Telegram frequently touch media paths).

Regression:

```bash
pnpm check
pnpm vitest run src/web/media.test.ts src/auto-reply/reply/get-reply-run.media-only.test.ts
```

Acceptance:

- Relative local MEDIA paths do not resolve against process cwd.
- Queued follow-up prompts include the MEDIA hint consistently.

### Merge PR 18 (README repo scope note)

Status: pending

Primary goal:

- Make it explicit that we only open issues/PRs against this local repo.

Regression:

```bash
pnpm check
```

## Step 1 GPT-5.4 support (must land first)

Status: done via issue #20 / PR #30

Tracking:

- local issue #20: https://github.com/LyleLiu666/openclaw/issues/20

Upstream reference:

- openclaw/openclaw#36590 feat(openai): add gpt-5.4 support for API and Codex OAuth

User facing target:

- OpenAI (API key) models can be selected:
  - `openai/gpt-5.4`
  - `openai/gpt-5.4-pro`
- OpenAI Codex OAuth models can be selected:
  - `openai-codex/gpt-5.4`
- Default Codex model switches to `openai-codex/gpt-5.4`.

Regression (targeted; keep this step isolated from channels):

```bash
pnpm check
pnpm vitest run \
  src/agents/model-selection.test.ts \
  src/agents/model-catalog.test.ts \
  src/agents/model-compat.test.ts \
  src/agents/pi-embedded-runner/model.forward-compat.test.ts \
  src/commands/models/list.list-command.forward-compat.test.ts \
  src/auto-reply/thinking.test.ts
```

## Step 1.1 Fix reasoning effort mapping for WebSocket transport

Status: done via issue #21 / PR #31

Tracking:

- local issue #21: https://github.com/LyleLiu666/openclaw/issues/21

Why this matters:

- WS path currently reads `options.reasoningEffort`, but Pi SDK `SimpleStreamOptions` provides `options.reasoning`.
- If WS is the chosen transport, reasoning effort may silently not apply.

Regression:

```bash
pnpm check
pnpm vitest run src/agents/openai-ws-stream.test.ts
```

## Step 1.2 Default thinking is high when unspecified

Status: done via issue #22 / PR #32

Tracking:

- local issue #22: https://github.com/LyleLiu666/openclaw/issues/22

Goal:

- For reasoning capable models, when thinking is not explicitly set, default to `high` (not `low`).

Regression:

```bash
pnpm check
pnpm vitest run src/agents/model-selection.test.ts src/auto-reply/thinking.test.ts
```

## Step 2 Core stability patch pack

Status: implementation done; issue #23 can be closed when we want tracking cleaned up.

Tracking:

- local issue #23: https://github.com/LyleLiu666/openclaw/issues/23

Completed ports:

- PR #33: classify `insufficient_quota` 400s as billing
- PR #34: skip compaction when session has no real messages
- PR #35: hash merged schema cache key to avoid `RangeError`
- PR #36: enforce `600/700` perms for cron store and run logs
- PR #37: restore direct fallback after announce failure

Curated upstream shortlist:

- openclaw/openclaw#36603 fix(config): hash merged schema cache key to prevent RangeError with many channels
- openclaw/openclaw#36451 fix(agents): skip compaction API call when session has no real messages
- openclaw/openclaw#36783 fix(agents): classify insufficient_quota 400s as billing
- openclaw/openclaw#36078 fix: enforce 600 perms for cron store and run logs
- openclaw/openclaw#36177 fix(cron): restore direct fallback after announce failure in best-effort mode

Follow-up agent candidates now prioritized ahead of channel work:

- openclaw/openclaw#35489 feat(agents): flush reply pipeline before compaction wait
- openclaw/openclaw#35934 fix(embedded): classify `model_context_window_exceeded` as context overflow
- openclaw/openclaw#38301 fix(agents): handle overloaded failover separately
- openclaw/openclaw#38452 Agents: add skill API rate-limit guardrail

## Step 3 Channel patch packs (Mattermost, Feishu, Discord, Telegram)

Current priority note:

- Remaining channel work is temporarily deprioritized behind the agent/performance batch above.
- Channel order after the current agent/performance batch: Mattermost first, then Discord / Telegram if needed, and Feishu last.
- Feishu follow-ups stay deferred until the higher-priority agent/performance items and other selected channel work are settled.

Tracking:

- Mattermost: local issue #24 https://github.com/LyleLiu666/openclaw/issues/24
- Feishu: local issue #25 https://github.com/LyleLiu666/openclaw/issues/25
- Discord: local issue #26 https://github.com/LyleLiu666/openclaw/issues/26
- Telegram: local issue #27 https://github.com/LyleLiu666/openclaw/issues/27

Guideline:

- Each channel gets 1-2 upstream PRs per package.
- Avoid channel stack rewrites; prefer fixes that are easy to validate and roll back.

### Mattermost

Status: in progress

Completed:

- PR #38 merged
  - upstream: openclaw/openclaw#27160
  - scope: honor `chatmode: "onmessage"` mention override and add gating diagnostics coverage

Remaining likely candidates:

- openclaw/openclaw#19957 feat(mattermost): add interactive buttons support
- openclaw/openclaw#36480 Mattermost: switch plugin-sdk imports to scoped subpaths

### Feishu

Status: intentionally deferred to the back of the remaining channel queue

Completed:

- PR #39 merged
  - upstream: openclaw/openclaw#36430
  - scope: add HTTP timeout to prevent per-chat queue deadlocks

Known existing test debt:

- `pnpm vitest run extensions/feishu/src/**/*.test.ts` still has a pre-existing failure in `extensions/feishu/src/targets.test.ts`
  - `channel:oc_*` currently resolves to `user_id` instead of the expected `chat_id`
  - this was reproduced during PR #39 validation and is outside the scope of the timeout fix

Remaining likely candidates:

- openclaw/openclaw#36500 fix(feishu): avoid media regressions from global HTTP timeout
- openclaw/openclaw#36016 fix(feishu): strip bot mention in group context so slash commands are recognized
- openclaw/openclaw#36333 fix(feishu): detect group @mentions by stable ID
- openclaw/openclaw#30252 fix(feishu): normalize all mentions in inbound agent context

Priority inside Feishu once channel work resumes:

- First: openclaw/openclaw#36500
- Then: openclaw/openclaw#36016, openclaw/openclaw#36333
- Then: openclaw/openclaw#30252

### Discord

Status: not started

Likely candidates:

- openclaw/openclaw#36602 Discord: separate inbound worker timeout from listener timeout
- openclaw/openclaw#35321 Fix: TUI messages routed to Discord DM instead of TUI (only if relevant)

### Telegram

Status: not started

Likely candidates:

- openclaw/openclaw#36746 fix(telegram): clear DM draft after materialize to prevent duplicate display
- openclaw/openclaw#36547 Harden Telegram poll gating and schema consistency

Deferred within Telegram:

- openclaw/openclaw#36683 feat(telegram/acp): Topic Binding, Pin Binding Message, Fix Spawn Param Parsing

Minimum manual smoke for each channel package:

- send text
- send image or file
- reply or thread if applicable for that channel

## Step 4 High impact refactors (defer)

Status: not started

Tracking:

- local issue #28: https://github.com/LyleLiu666/openclaw/issues/28

Guideline:

- Each refactor is its own issue and PR.
- Add extra regression and a clear rollback story.
