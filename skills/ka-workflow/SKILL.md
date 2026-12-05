---
name: ka-workflow
description: "Feature lifecycle orchestrator & risk-tiered router. Dùng khi điều phối feature nhiều bước (design → build → test → review → deploy), hỏi 'đang ở đâu', 'bước tiếp theo', định tuyến backend/frontend/schema/contract/test/ops theo rủi ro. Cold-start mở phiên mới: 'tiếp tục', 'làm tiếp', 'continue', 'resume' → đọc docs/handoff/latest.md rồi chạy tiếp bước còn dở. Do NOT use for câu hỏi thiết kế thuần (ka-plan) hay sửa một lỗi nhỏ."
license: Proprietary - internal ka-team use only
compatibility: Universal & host-agnostic. Works zero-setup in any repo (Tier 1), or enforces mechanical gates when `.agents/scripts/state-manager.js` is present (Tier 2).
metadata:
  version: "7.0.0"
  risk: high
  source: custom-ka-team
user-invocable: true
---

# Adaptive Workflow Orchestrator (ka-workflow)

> **Language & Interaction Policy**: Internal commands, payloads, and logs use English. Every user-facing prompt (gate approvals, risk confirmations, status reports) mirrors the user's language (Vietnamese when prompted in Vietnamese).

## 0. Cold-Start Session Pickup

Trigger: the user opens a fresh session asking to continue ("tiếp tục", "làm tiếp", "continue", "resume", "tiếp tục công việc phiên trước") without naming a new task.

**Step 1 — Read the seam and inspect ground truth.** Tier 2 (`.agents/scripts/state-manager.js` exists): run `node .agents/scripts/state-manager.js pickup`. Tier 1: read `docs/handoff/latest.md`, then run `git status --porcelain` + `git rev-parse HEAD HEAD^{tree}`. *Never-continued project (no `latest.md`, no `.agents/memory/`): check `git status` + `git log -n 5 --oneline`, summarize the real state in 2 lines, and ask one compact question about direction.*

**Step 2 — Classify the ground truth mechanically. Never start working blind.**

| Verdict | Condition | Action |
|---|---|---|
| **`CLEAN_MATCH`** | `HEAD` **and** `Tree SHA` equal `latest.md`, working tree clean | Print exactly 3 lines (`Handoff anchor` · `Git state` · `Executing step #1 now`) and run `Next steps #1` immediately — do not ask "what do you want to do?". Only stop for a Risk Tier 3–4 confirmation. |
| **`FORWARD_DRIFT`** | `HEAD` legitimately advanced past `latest.md` (handoff HEAD is an ancestor), tree clean | Inspect `git log <handoff_head>..HEAD --oneline`, drop `Next steps` items already done, report the extra progress in 2 lines, then execute the first unfinished item. |
| **`DIVERGED` / damaged** | Source files/dirs missing; `Tree SHA` or working tree deleted/abnormally modified; branch switched mid-work; or a `Verification` command from the handoff fails | **`HARD STOP` — never auto-overwrite.** Report the lost/drifted files (`git diff --stat <handoff_head>`), offer the standard restore from `<handoff_head>` or a rebuild from `Contract & Invariants`, and wait for confirmation. |

A `Tree SHA` mismatch on an otherwise clean tree is `DIVERGED`, not `FORWARD_DRIFT`: content moved without a commit, so something was lost or edited outside git.

## 1. Role & Two-Tier Adaptive Mode

Coordinates multi-step features across `ka-plan` and worker skills (`ka-be`, `ka-fe`, `ka-db-schema`, `ka-contract`, `ka-test`, `ka-ops`) while adapting to the target repository:

| Mode | Detection | How state & gates work |
|---|---|---|
| **Tier 1 — Zero-Setup** *(default)* | `.agents/scripts/state-manager.js` does **not** exist | Never fail or demand setup. Track progress in chat/todos, run the project's native test runner for RED/GREEN, and enforce Risk Tiers 3–4 + review/deploy approvals directly in chat. |
| **Tier 2 — Enforced State Machine** *(opt-in)* | `.agents/scripts/state-manager.js` exists | Persist per-feature state (`--feature <slug>`), run RED/GREEN via `state-manager.js test`, and pass `--approved-by-user "<verbatim reply>"` on human gates. |

Diagrams: `assets/architecture-overview.mermaid`, `assets/lifecycle-state-machine.mermaid`.

## 2. Tier-2 State Store Commands (only when `.agents/` exists)

```bash
node .agents/scripts/state-manager.js list
node .agents/scripts/state-manager.js get    --feature <slug>
node .agents/scripts/state-manager.js test   --feature <slug> --phase red|green --cmd "<native test cmd>" [--expect "<assertion text>"]
node .agents/scripts/state-manager.js note   --feature <slug> --decision "<what>" --why "<reason>" --evidence "<pointer>" --result "<state>"
node .agents/scripts/state-manager.js update --feature <slug> --proposal <KEY> [--approved-by-user "<reply>"]
```

- Pass `--feature <slug>` so concurrent features stay isolated.
- Human gates refuse to advance (exit 4) without `--approved-by-user` containing the user's actual reply — never fabricate it.
- Profiles: `lite` (`IN_PROGRESS → TEST_GATE → COMPLETION_GATE`, default for most projects) or `full` (adds `DESIGN_NEEDED`, `ADR_GATE`, `REVIEW_GATE`). Full rules: `references/gates.md`.

## 3. Execute & Risk-Tier Routing

### Step 1 — Resolve Action & Payload
1. If `.agents/memory/decisions.json` has an unconsumed `status: "locked"` entry for this feature (or design was just agreed in this session), adopt its `action`, `options`, and `risk_tier` without re-asking.
2. Otherwise infer `action` (`backend | frontend | schema | contract | test | ops`) and options from the user's request; only ask if a required field in `references/option-schemas.md` is genuinely missing.

### Step 2 — Enforce Risk Tier (applies in BOTH Tier 1 and Tier 2)

| Risk Tier | Default Scope | Required Confirmation |
|:-:|---|---|
| **1** | `frontend`, `test` | Proceed directly |
| **2** | `backend`, `contract` | Proceed if aligned in session; otherwise compact `yes/no` |
| **3** | `schema` (destructive/alter), auth, billing/money, tenant isolation | User must type the action name (`schema` / `backend`) 🛑 |
| **4** | `ops` (deploy, rollback, production/staging infra) | User must type `ops` **and** confirm target env + rollback plan 🛑 |

**Fast-track or autonomous loops may auto-confirm Tier 1–2 only.** Tier 3–4 always stop for human confirmation.

### Step 3 — Route to Worker & Verify
Dispatch to `ka-be`, `ka-fe`, `ka-db-schema`, `ka-contract`, `ka-test`, or `ka-ops`.
- **Split or attack before spawning?** When the task splits into independent slices, or needs competing designs / adversarial review, declare the shape from `references/multi-agent-orchestration.md` (Fan-out / Race / Arena / Adversarial) and judge rubric-blind, keeping only findings proven by a run. If the host cannot spawn subagents, run the slices sequentially and say so — never fake parallel results.
- **Isolate every writer**: one worktree per worker per `../git-guardian/references/worktree-and-pr-safety.md`, never two writers in one checkout; workers that must not push stay read-only, and the parent reads the final diff and owns the summary.
- Every code/schema change goes through RED → GREEN test verification (`ka-test` / native runner, or `state-manager.js test` in Tier 2) before review/completion.
- Mark `consumed_at` in `decisions.json` if a file handoff was used.

## 4. Practical Interaction Budget

Keep stops proportional to blast radius — batch adjacent review + completion confirmations whenever nothing changes between them:
- **Small / Lite**: 1–2 user stops total.
- **Standard multi-step feature**: 3–4 stops (clarify/design → review+complete).
- **High-risk / Complex**: 5–7 stops (+ ADR, Tier 3–4 / deploy confirmation).

## 5. Error Recovery
- After 3 consecutive verification failures on the same step, stop retrying (`BLOCKED`), summarize root blockers, and ask the user whether to adjust scope or design.
- In long sessions (>15 turns), suggest saving context via `ka-handoff`.

## References
- `references/gates.md` — gate definitions, batching rules, and `lite` vs `full` profiles.
- `references/option-schemas.md` — payload schemas per action.
- `references/multi-agent-orchestration.md` — optional fan-out/race/arena/adversarial contract, isolation and aggregation rules.
- `references/eval-cases.md` — routing & risk-tier evals.
- `assets/architecture-overview.mermaid`, `assets/lifecycle-state-machine.mermaid`.
