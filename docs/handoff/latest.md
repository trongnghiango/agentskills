# Context Handoff — v7.4.0 Final Polish & Adversarial Self-Hardening

## Focus
Ship v7.4.0: make every gate and every documented number provable. The suite keeps its 15 host-agnostic skills; this release hardens the *verification layer* rather than adding capability.

## Handoff reason
`phase-complete`

## Repo state
- **Branch**: `feat/v7.4-final-hardening`, branched off `main` @ `5a44c48`
- **HEAD commit**: the v7.4.0 work in this branch (see `git log -1`); not yet merged or tagged
- **Tags pushed**: `v7.1.0`, `v7.2.0`, `v7.3.0`, `v7.3.1`, `v7.3.2` (no `v7.4.0` tag yet)
- **PR workflow**: active — `gh` authenticated; merge this branch through a PR, do not force-push
- **Working tree**: clean — the v7.4.0 change set is committed on this branch
- **Docs fact state**: `node scripts/sync-facts.mjs --check` exits 0 (see Verification)

## State
The suite is at **15 host-agnostic skills** with two execution tiers, mechanical T2 gates, **85 eval cases**, **~1454 catalog tokens**, **123 runtime assertions**, and **21 rule pins**. v7.4.0 made the guard rails self-testing: the lint rules, the rule pins, the eval parser, and now the documented numbers each have negative fixtures proving they fail when they should.

## Verification
- **Last known result**: PASS locally (every command below was re-run for this handoff; CI will confirm on the PR)
- Exact command:
  ```bash
  python3 scripts/lint-skills.py
  bash scripts/test-lint-skills.sh
  python3 scripts/check-rule-pins.py
  bash scripts/test-rule-pins.sh
  node scripts/run-evals.mjs
  node scripts/test-run-evals.mjs
  node scripts/run-evals.mjs --mode heuristic --min-pct 95
  bash scripts/test-state-manager.sh
  node scripts/sync-facts.mjs && node scripts/sync-facts.mjs --check
  ```
- **Numbers**: lint `15 skill | 0 error | 0 warn`; lint fixtures `23 passed, 0 failed`; rule pins `21 checked, 0 error` + `24 passed, 0 failed`; evals `85 cases` / catalog `~1454 tokens (5815 chars)` / `static: 0 error, 0 warn`; eval self-test `23 passed, 0 failed`; heuristic `77/79 (97.5%)`; runtime `123 passed, 0 failed`; facts `15 skills | 85 eval cases | ~1454 catalog tokens | 123 runtime assertions | 21 rule pins`.
- **Not run in this session**: `--mode llm` live routing (needs an endpoint + key); last recorded baseline was `76/79 (96.2%)` at v7.3.2 and is *not* re-measured here.

## Constraints
- **Zero private project leaks**: denylist lives in `scripts/private-leak-terms.txt`; lint fails on a missing/empty list.
- **Self-contained `skills/`**: every backticked reference and relative Markdown link must resolve inside `skills/`.
- **Non-bypassable Tier 3–4**: destructive schema and live ops always require explicit typed confirmation + rollback plan; fast-track may auto-confirm Tier 1–2 only.
- **Single snippet source**: `templates/AGENTS.md.snippet` with three marker pairs; `init-workflow.js` upserts all, `enable-intake.py` extracts intake only.
- **Skill size ceiling**: `WARN_LINES=150` is a soft ceiling (warn, not error); the hard lint limit stays 300 lines.
- **No force push** (`git-guardian` R4); history rewrites of published branches need explicit user approval.

## Risk context
- **Current operation**: documentation/handoff (Tier 1).
- **Next risky operation if any**: merging this branch to `main` — review the diff first; a `--mode llm` run afterwards only reads an external endpoint.

## Artifacts
- Core rules: `AGENTS.md`, `README.md`, `SKILL_THEME.md`, `NEW_PROJECT_SETUP.md`, `standards/ENGINEERING_PRINCIPLES.md`
- Skills (15): `skills/git-guardian/`, `ka-intake/`, `ka-plan/`, `ka-workflow/`, `ka-handoff/`, `ka-be/`, `ka-fe/`, `ka-db-schema/`, `ka-contract/`, `ka-ops/`, `ka-test/`, `ka-verify/`, `ka-debug/`, `ka-review/`, `ka-pr/`
- Self-testing: `scripts/lint-skills.py`, `scripts/test-lint-skills.sh`, `scripts/rule-pins.txt`, `scripts/check-rule-pins.py`, `scripts/test-rule-pins.sh`, `scripts/run-evals.mjs`, `scripts/test-run-evals.mjs`, `scripts/sync-facts.mjs`, `scripts/test-state-manager.sh`
- Runtime: `runtime-templates/state-manager.js`, `runtime-templates/workflow.json` + `workflow.lite.json`
- Init/snippet: `scripts/init-workflow.js`, `scripts/enable-intake.py` (`--snippet`, byte-preserving upsert), `templates/AGENTS.md.snippet`
- CI: `.github/workflows/skills-ci.yml`, `.githooks/pre-commit`

## Decisions
- **Final Polish & Adversarial Self-Hardening (v7.4.0)**: a gate only counts when something proves it fails. Every guard added this cycle — lint fixtures, rule-pin fixtures, eval-parser self-test, doc-number drift guard — ships with a planted-violation test, so "0 error" cannot mean "silently skipped".
- **`git-guardian` was trimmed 252 → 101 lines**: the safety rules kept their force by moving detail into references; the pinned sentences still gate CI via rule pins (9 → 21 pins).
- **Facts are computed, never hand-written**: `sync-facts.mjs` derives skills / eval cases / catalog tokens / runtime assertions / rule pins from the real scripts, rewrites the canonical sentences, and now rejects any *other* bare number sitting next to one of those keywords (one distinct error code per fact).
- **Script syntax coverage is now 100%**: every `scripts/*.js` (incl. `init-workflow.js`), `*.mjs`, `*.py`, `*.sh`, and the hook is parsed by CI and by `pre-commit`.
- **`enable-intake.py` is a true byte-preserving upsert**: re-running it cannot duplicate or reorder markers; `--snippet <path>` points the script at an alternate source snippet instead of `templates/AGENTS.md.snippet` (used to simulate upstream drift), and `--dry-run` reports what would change without writing.
- **Deep references are wired, not shelved**: the deep references — `ka-review/references/blast-radius.md` (cited from `ka-plan` pre-flight and `ka-review` step 2), `ka-test/references/benchmark-checklist.md` (cited from the ka-test RED/measurement step), and `ka-workflow/references/multi-agent-orchestration.md` + `git-guardian/references/worktree-and-pr-safety.md` (cited from `ka-workflow` Step 3) — are now cited from the action steps, so an agent actually reaches them instead of only listing them.
- **Review & debug got sharper**: `ka-review` added BLOCKER evidence, comment/AI-slop hygiene, and a mistake-elimination ladder; `ka-debug` added Attack-the-Premise; `ka-test` added a benchmark checklist and RED assertion quoting.
- **Boundary split**: unit/integration tests → `ka-test`; driving the real app + evidence → `ka-verify`; PR lifecycle and conflict resolution → `ka-pr`; destructive git rules stay in `git-guardian`.
- **Mechanical over prose**: facts, pins, fixtures, and `--approved-by-user` audit logs beat instructions alone.

## Next steps
1. Review the branch diff, merge `feat/v7.4-final-hardening` to `main` via PR, then tag `v7.4.0`.
2. *(Optional)* Re-run live routing before tagging if descriptions changed materially:
   `EVAL_BASE_URL=... EVAL_MODEL=... EVAL_API_KEY=... node scripts/run-evals.mjs --mode llm --verbose`
   The last recorded live baseline was 76/79 (v7.3.2, not re-measured this cycle). The two *heuristic* (offline lexical) misses are `ka-be#2` and `ka-plan#3`: both are genuinely ambiguous, and each is asserted by `scripts/test-run-evals.mjs` as the expected 97.5% baseline rather than tuned away.
3. *(Housekeeping)* `origin/chore/agentskills-tdd-hardening` is a divergent pre-v7 snapshot; keep as archive or delete deliberately.

## Blockers
N/A

## Prior handoff
`docs/handoff/2026-11-30-093000_handoff-v7.3.2-release.md`

## Suggested skills
- `ka-handoff` — next session packaging.
- `ka-review` — before merging this branch.
- `ka-test` — if adjusting eval cases or routing thresholds.
- `git-guardian` — before any history rewrite or forced branch operation.
