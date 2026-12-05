# AGENTS.md

This file guides AI coding agents (DeepSeek Harness, Claude Code, Codex, Antigravity) working in this repository or using the `ka-*` skill suite.

---

## 1. Core Design Philosophy (v7.0 — Universal & Adaptive)

1. **Follow-the-Repo First**: Skills inspect the target repository's existing language, framework, folder layout, ORM, router, and test runner before proposing changes. Never force alien frameworks or 4-layer ceremony onto simple/flat projects, and never leak private project-specific names into this shared repository.
2. **Two-Tier Adaptive Execution**:
   - **Tier 1 — Zero-Setup (Default)**: When `.agents/scripts/state-manager.js` is absent, every skill runs standalone using native repo tools and direct chat confirmations for high-risk actions.
   - **Tier 2 — Enforced Runtime (Opt-in)**: When initialized via `node scripts/init-workflow.js <repo> [--profile lite|full]`, `ka-workflow` / `ka-plan` / `ka-test` enforce per-feature state (`--feature <slug>`), script-executed RED/GREEN tests (`state-manager.js test`), and `--approved-by-user` audit logs.
3. **Focused Skills (Zero Alias Clutter)**:
   - *Orchestration & Discovery*: `ka-intake`, `ka-plan`, `ka-workflow`, `ka-handoff`
   - *Implementation*: `ka-be`, `ka-fe`, `ka-db-schema`, `ka-contract`, `ka-ops`
   - *Quality, Verification, Debugging & Safety*: `ka-test`, `ka-verify`, `ka-debug`, `ka-review`, `ka-pr`, `git-guardian`
4. **Language Contract**: Internal reasoning, commands, code, commits, and JSON state run in English; user-facing questions, confirmations, and summaries mirror the user's input language (Vietnamese or English). Reference: `standards/ENGINEERING_PRINCIPLES.md`.

---

## 2. Verification & Maintenance Commands

Run all checks after modifying any skill, template, or runtime script:

| Check | Command | What it verifies |
|---|---|---|
| Skill Linter | `python3 scripts/lint-skills.py` | Valid non-duplicate YAML, desc ≤500 chars, trigger+anti-trigger, ≤300 lines, self-contained paths inside `skills/`, zero private project leaks. |
| Static Evals | `node scripts/run-evals.mjs` | Validates all `eval-cases.md` files and catalog token footprint. |
| Fact Sync | `node scripts/sync-facts.mjs --check` | Fails when numbers quoted in README/AGENTS/setup docs drift from the real skill, eval, and assertion counts. |
| Rule Pins | `python3 scripts/check-rule-pins.py && bash scripts/test-rule-pins.sh` | Fails when a pinned Tier 3–4 safety sentence disappears, plus fixture tests proving each failure mode fires. |
| Heuristic Routing | `node scripts/run-evals.mjs --mode heuristic --min-pct 95` | Offline lexical routing check; CI fails below the 95% floor (`--mode llm` tests a real model endpoint). |
| Runtime Tests | `bash scripts/test-state-manager.sh` | 196 assertions covering `lite` + `full` profiles, human gate quotes, script-run RED/GREEN gates, and byte-exact `enable-intake.py` upsert. |
| Init Target Repo | `node scripts/init-workflow.js <repo> --profile lite` | Bootstraps optional Tier-2 `.agents/` runtime + `AGENTS.md` intake block in 1 command. |
| Lint Negative Fixtures | `bash scripts/test-lint-skills.sh` | Proves each lint rule actually fails on a planted violation (no silent-pass checks). |
| Eval Parser Self-Test | `node scripts/test-run-evals.mjs` | Proves the heuristic anti-trigger parser and `--min-pct` floor fail loudly. |
| Fact Sync Fixtures | `bash scripts/test-sync-facts.sh` | Proves the doc-rewrite loop keeps surrounding text byte-identical when a number changes width and repeats on one line, plus row/missing-fact/bad-root failures. |
| Cold-Start Pickup | `node .agents/scripts/state-manager.js pickup [--json]` (after `init-workflow.js`) | Read-only verdict `CLEAN_MATCH` / `FORWARD_DRIFT` / `DIVERGED` / `NO_HANDOFF` from `docs/handoff/latest.md` anchors; exit 5 on DIVERGED so a session never overwrites lost work. |
| Script Syntax | `for f in runtime-templates/*.js scripts/*.js scripts/*.mjs; do node --check "$f"; done; for f in scripts/*.py; do python3 -m py_compile "$f"; done; for f in scripts/*.sh .githooks/pre-commit; do bash -n "$f"; done` | Every script in the repo parses — JS, Python and shell alike; also enforced by `.githooks/pre-commit`. |

---

## 3. Key References

- Engineering principles: `standards/ENGINEERING_PRINCIPLES.md`
- Target project setup guide: `NEW_PROJECT_SETUP.md`
- Skill architecture overview: `SKILL_THEME.md`
- Gate & profile specifications: `skills/ka-workflow/references/gates.md`
- Action payload schemas: `skills/ka-workflow/references/option-schemas.md`
- Design handoff schema: `skills/ka-plan/references/handoff-schema.md`
