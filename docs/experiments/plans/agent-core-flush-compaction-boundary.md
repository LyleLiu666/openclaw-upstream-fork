---
summary: "Agent Core subplan for reducing reply flush / compaction boundary entropy with small, test-first steps."
owner: "liu_y"
status: "in-progress"
last_updated: "2026-03-09"
title: "Agent Core Flush And Compaction Boundary Plan"
---

# Agent Core Flush And Compaction Boundary Plan

## Why this plan exists

The staged upstream sync plan intentionally deferred high-conflict Agent Core work into local issue #28.
That bucket is too broad to execute safely as one stream of code changes.

This plan narrows the next Agent Core batch to one seam:

- reply flush timing
- compaction wait / retry state
- lifecycle ordering around agent end, tool boundaries, unsubscribe, and restart

The goal is not to redesign Agent Core in one pass.
The goal is to reduce entropy with small commits that lock behavior first and only then simplify structure.

## Current local baseline

Already landed in local repo:

- PR #41 / upstream #35489
  - flush reply pipeline before compaction wait
- PR #43 / upstream #35934
  - classify `model_context_window_exceeded` as context overflow
- PR #45 / upstream #38301
  - handle overloaded failover separately
- PR #47 / upstream #38452
  - skill API rate-limit guardrail

This means the next Agent Core work should not repeat those patches.
It should build on them and harden the remaining boundary semantics.

## Upstream context

Relevant upstream references:

- openclaw/openclaw#35489
- openclaw/openclaw#25268
- openclaw/openclaw#25427
- openclaw/openclaw#25482
- openclaw/openclaw#25339
- openclaw/openclaw#40324

Key takeaway:

- upstream has repeatedly patched this seam
- there is no single final refactor to port wholesale
- our local strategy should match that reality: small, test-first, easy-to-revert steps

## In-scope seam

Primary code paths:

- `src/agents/pi-embedded-runner/run/attempt.ts`
- `src/agents/pi-embedded-subscribe.ts`
- `src/agents/pi-embedded-subscribe.handlers.lifecycle.ts`
- `src/agents/pi-embedded-subscribe.handlers.tools.ts`
- `src/auto-reply/reply/agent-runner-execution.ts`
- `src/auto-reply/reply/reply-delivery.ts`

Primary state/coordination points:

- `onBlockReplyFlush`
- `flushBlockReplyBuffer()`
- `waitForCompactionRetry()`
- `pendingCompactionRetry`
- `resolveCompactionRetry()`
- `maybeResolveCompactionWait()`
- `directlySentBlockKeys`
- unsubscribe / abort / restart cleanup

## Non-goals

This plan explicitly does not include:

- broad failover policy rewrites
- auth-profile strategy changes
- channel-specific delivery changes
- prompt/system-prompt restructuring
- ACP or outbound routing redesign beyond the flush / compaction seam

## Safety rules

Every implementation step must follow these rules:

- tests first for behavioral seams
- one semantic change per commit
- cleanup commits separated from behavior commits
- each PR must explain rollback in one sentence
- if a change touches more than one seam, split it or stop

## Boundary invariants

These invariants must hold after every step:

1. final reply flush must not be blocked behind post-turn compaction wait once the agent has already completed generation
2. tool execution boundaries must not overtake buffered reply blocks
3. `waitForCompactionRetry()` must never stay unresolved after unsubscribe / abort / teardown
4. compaction wait rejection after teardown must surface as cancellation, not false success
5. direct block sends and pipeline flushes must not duplicate the same user-visible payload
6. `handleAgentEnd` ordering must remain explicit and test-covered
7. when compaction is retried multiple times, waiters must resolve only after the final retry drains
8. restart / teardown logic must not leave embedded runs waiting on stale compaction promises

## Execution phases

### Phase 1: Characterization

Goal:

- add or tighten tests that pin the current contract before any structural cleanup

Expected output:

- no intended behavior change
- stronger tests around lifecycle ordering, compaction wait semantics, and teardown

Candidate tests:

- `handleAgentEnd` chooses `resolveCompactionRetry()` vs `maybeResolveCompactionWait()` correctly
- `waitForCompactionRetry()` does not resolve early across multiple retries
- unsubscribe rejects existing and future compaction waits with `AbortError`
- flush callback ordering remains `flushBlockReplyBuffer()` before `onBlockReplyFlush`
- runner waits for flush before compaction wait begins
- no duplicate user-visible payload when direct send and later final payload coexist

Regression minimum:

```bash
pnpm vitest run \
  src/agents/pi-embedded-runner/run/attempt.test.ts \
  src/agents/pi-embedded-subscribe.handlers.lifecycle.test.ts \
  src/agents/pi-embedded-subscribe.subscribe-embedded-pi-session.calls-onblockreplyflush-before-tool-execution-start-preserve.test.ts \
  src/agents/pi-embedded-subscribe.subscribe-embedded-pi-session.waits-multiple-compaction-retries-before-resolving.test.ts \
  src/agents/pi-embedded-runner.guard.waitforidle-before-flush.test.ts
```

### Phase 2: Flush boundary consolidation

Goal:

- reduce duplicated flush-boundary decisions without changing semantics

Expected output:

- shared helper or narrower boundary helper usage
- fewer duplicated `onBlockReplyFlush` timing decisions
- no new policy changes

Acceptance:

- same tests as Phase 1 stay green
- diff is mostly movement / callsite consolidation, not new behavior

### Phase 3: Compaction wait state hardening

Goal:

- make teardown, retry wait, and restart behavior easier to reason about

Expected output:

- tighter state transitions around pending retries and teardown
- explicit handling for stale waiters / restart drain
- likely partial local follow-up to upstream #40324

Acceptance:

- waiters cannot hang indefinitely after teardown
- restart semantics are bounded and testable

### Phase 4: Optional follow-up seams

Only after the above are stable:

- failover/auth-profile pipeline cleanup
- broader lifecycle contract cleanup

These require separate issues and separate PRs.

## Issue breakdown

Recommended local issues to create and execute in order:

1. Agent Core: characterize reply flush and compaction boundary
2. Agent Core: consolidate flush boundary helpers without changing behavior
3. Agent Core: harden compaction retry wait and teardown semantics

Do not open issue 2 or 3 until issue 1 has landed or proven insufficient.

## Commit strategy

For issue 1, use this commit shape:

1. `Agents: lock flush and compaction boundary invariants`
2. if needed, a tiny follow-up semantic fix:
   `Agents: fix <single boundary behavior>`
3. if needed, a cleanup-only commit:
   `Agents: extract compaction boundary test helpers`

For issue 2 and 3, keep the same rule:

- semantic commit first
- cleanup commit second
- never mix both in one commit unless the diff is trivially reviewable

## Immediate next step

Start with Phase 1.

Definition of done for the first working step in this branch:

- create local issue for Phase 1
- add missing characterization tests
- run the phase-specific Vitest set
- if tests expose a real bug, fix only that bug
- stop before any consolidation refactor
