# Context Handoff — v7.3.0 PR-lifecycle skills suite

## Focus
Continue from the released v7.3.0 suite: optionally validate routing with a live LLM (`--mode llm`), and add multi-agent orchestration only when a real task needs it.

## Handoff reason
`phase-complete`

## Repo state
- **Branch**: `main`, synced with `origin/main`
- **HEAD commit**: `main` at the v7.3.2 release commit (see `git log -1`)
- **Tags pushed**: `v7.1.0`, `v7.2.0`, `v7.3.0`, `v7.3.1`, `v7.3.2`
- **PR workflow**: active — `gh` authenticated, remote on HTTPS with a repo-local credential helper; PR #1 and #2 merged with `--match-head-commit`
- **Working tree**: clean apart from this handoff

## State
The suite is at **15 host-agnostic skills** with two execution tiers, mechanical T2 gates, 85 eval cases, CI-enforced facts, safety pins, and a 95% routing floor. Two lifecycle skills were added: `ka-verify` (project-local verification skill + feature map) and `ka-pr` (open PR, red CI, conflicts, review comments). Multi-agent orchestration lives as an optional contract under `ka-workflow`, not as a 16th skill. Live routing baseline (`ka.digest`): **76/79 (96.2%)**.

## Verification
- **Last known result**: PASS (locally; GitHub Actions green for every merged PR)
- Exact command:
  ```bash
  python3 scripts/lint-skills.py
  bash scripts/test-lint-skills.sh
  python3 scripts/check-rule-pins.py && bash scripts/test-rule-pins.sh
  node scripts/run-evals.mjs
  node scripts/run-evals.mjs --mode heuristic --min-pct 95
  bash scripts/test-state-manager.sh
  node scripts/sync-facts.mjs --check
  ```
- **Numbers**: lint `15 skill | 0 error | 0 warn`; lint fixtures `6/6`; rule pins `9 checked` + `6/6`; evals `85 cases`, catalog `~1454 tokens`; heuristic `77/79 (97.5%)`; live LLM `76/79 (96.2%)` with `ka.digest`; runtime `63 passed`; facts check passes.

## Constraints
- **Zero private project leaks**: denylist lives in `scripts/private-leak-terms.txt`; lint fails on a missing/empty list.
- **Self-contained `skills/`**: every backticked reference and relative Markdown link must resolve inside `skills/`.
- **Non-bypassable Tier 3–4**: destructive schema and live ops always require explicit typed confirmation + rollback plan; fast-track may auto-confirm Tier 1–2 only.
- **Single snippet source**: `templates/AGENTS.md.snippet` with three marker pairs; `init-workflow.js` upserts all, `enable-intake.py` extracts intake only.
- **No force push** (`git-guardian` R4); history rewrites of published branches need explicit user approval.

## Risk context
- **Current operation**: documentation/handoff (Tier 1).
- **Next risky operation if any**: none planned; a future `--mode llm` run only reads an external endpoint.

## Artifacts
- Core rules: `AGENTS.md`, `README.md`, `SKILL_THEME.md`, `NEW_PROJECT_SETUP.md`, `standards/ENGINEERING_PRINCIPLES.md`
- New skills: `skills/ka-verify/`, `skills/ka-pr/`
- Self-testing: `scripts/sync-facts.mjs`, `scripts/rule-pins.txt`, `scripts/check-rule-pins.py`, `scripts/test-lint-skills.sh`, `scripts/test-rule-pins.sh`
- Runtime: `runtime-templates/state-manager.js` (`--expect`, `note`, `evidence_history`), `runtime-templates/workflow.json` (`require_expect` in full)
- Orchestration contract: `skills/ka-workflow/references/multi-agent-orchestration.md`
- Research: `docs/research/pstack-vs-agentskills-2026-11-29.md` (historical, numbers from v7.0 era)

## Decisions
- **15 skills, catalog ≤ ~1600 tokens**: new capability goes into a reference unless it has an independent trigger and output (`ka-verify`, `ka-pr` passed that test).
- **Boundary split**: unit/integration tests → `ka-test`; driving the real app + evidence → `ka-verify`; PR lifecycle and conflict resolution → `ka-pr`; destructive git rules stay in `git-guardian`.
- **RED must fail for the right reason**: `--expect`/`--expect-regex` probes full, ANSI-stripped output; infrastructure exits 124–127 never count; full profile requires a probe.
- **Mechanical over prose**: facts, pins, fixtures, and `--approved-by-user` audit logs beat instructions alone.

## Next steps
1. *(Optional)* Re-run live routing when skill descriptions change materially:
   `EVAL_BASE_URL=... EVAL_MODEL=... EVAL_API_KEY=... node scripts/run-evals.mjs --mode llm --verbose`
   Baseline is 76/79; the three remaining misses (`ka-be#2`, `ka-intake#2`, `ka-intake#5`) are genuinely ambiguous and documented rather than tuned away.
2. *(Housekeeping)* `origin/chore/agentskills-tdd-hardening` is a divergent pre-v7 snapshot; keep as archive or delete deliberately.
3. *(Optional)* Exercise the orchestration contract on a real parallel task and tighten it from that run; only then consider a standalone skill.

## Blockers
N/A

## Prior handoff
`docs/handoff/2026-11-29-230335_handoff-v7-universal-skills-release.md`

## Suggested skills
- `ka-test` — if adjusting eval cases or routing thresholds.
- `ka-handoff` — next session packaging.
- `git-guardian` — before any history rewrite or forced branch operation.
