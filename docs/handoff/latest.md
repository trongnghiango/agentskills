# Context Handoff — v7.0 Universal Adaptive Skills Suite

## Focus
Merge/release the v7.0 universal adaptive `ka-*` skill suite into `main` and optionally run live LLM semantic routing evaluations (`--mode llm`) and pilot tests on real repositories.

## Handoff reason
`user-initiated`

## Repo state
- **Branch**: `feature/skills-feasibility-hardening` (synced with `origin/feature/skills-feasibility-hardening`, 18 commits ahead of `main` at `6c5b8eb`)
- **HEAD commit**: `f9f4241aacc31d00b62eef776a3e1a31ee0e1991` (`docs: rewrite README, AGENTS, setup and architecture guides for v7 universal suite`)
- **Working tree (`git status --short` prior to writing handoff)**: clean (only `docs/handoff/` added by this handoff)

## State
The `ka-*` skill suite has been refactored and hardened to **v7.0 (Universal & Adaptive)**: reduced to 13 self-contained, host-agnostic skills with zero deprecated alias clutter, zero private project leaks, Follow-the-Repo stack adaptation, mechanical Tier-2 gate enforcement in `state-manager.js`, and default zero-setup Tier-1 execution across any IT project. All static linters, evals, and 52 runtime assertions pass cleanly; the branch is ready to be squash-merged into `main`.

## Verification
- **Last known result**: PASS
  - `lint-skills.py`: `13 skill | 0 error | 0 warn`
  - `run-evals.mjs`: `skills: 13 | eval cases: 72 | catalog: ~1027 tokens | static: 0 error, 0 warn`
  - `test-state-manager.sh`: `state-manager tests: 52 passed, 0 failed`
- **Exact re-verify command**:
  ```bash
  python3 scripts/lint-skills.py && node scripts/run-evals.mjs && bash scripts/test-state-manager.sh
  ```

## Constraints
- **Zero private project leaks**: Never introduce proprietary/internal project names or package scopes into this shared repository (enforced automatically by `scripts/lint-skills.py`).
- **Self-contained `skills/`**: Every file referenced inside `skills/<name>/SKILL.md` must resolve within `skills/` so global symlinking (`~/.agents/skills/`) never breaks.
- **Non-bypassable Tier 3–4 safety floor**: Fast-track and autonomous modes may auto-confirm Tier 1–2 only; destructive DB changes (`ka-db-schema`) and live deployments (`ka-ops`) must always require explicit user confirmation + rollback plan.
- **IDE Markdown Editor caution**: Avoid opening/saving `.md` files with WYSIWYG Markdown extensions while AI edits are on disk; use the standard `Text Editor` to prevent buffer auto-merge duplication.

## Risk context
- **Current operation (`ka-handoff` / doc write)**: Tier 1 (low risk).
- **Upcoming `main` merge (`git-guardian` DANGEROUS/WARNING)**: Requires explicit user confirmation; prefer **Squash and Merge** so intermediate fix commits on `feature/skills-feasibility-hardening` collapse into a single clean v7.0 release commit on `main`.

## Artifacts
- Core architecture & agent rules: `AGENTS.md`, `README.md`, `SKILL_THEME.md`, `NEW_PROJECT_SETUP.md`, `standards/ENGINEERING_PRINCIPLES.md`
- Tier-2 runtime & bootstrapper: `runtime-templates/state-manager.js`, `runtime-templates/workflow.json`, `runtime-templates/workflow.lite.json`, `scripts/init-workflow.js`
- Quality & CI suite: `scripts/lint-skills.py`, `scripts/run-evals.mjs`, `scripts/test-state-manager.sh`, `.github/workflows/skills-ci.yml`
- Key commits on branch: `48b6405`, `ec3443d`, `d9012da`, `592a3e4`, `6316e94`, `cfd90b4`, `b4a6ab2`, `f9f4241`

## Decisions
- **2-Tier Adaptive Execution (Chosen Option B)**: Tier 1 (default) runs zero-setup in any repository without `.agents/` or Node.js; Tier 2 (opt-in via `node scripts/init-workflow.js <repo> [--profile lite|full]`) activates `state-manager.js` with `--feature <slug>` isolation, script-executed RED/GREEN test gates, and `--approved-by-user` audit logs.
- **13 Universal Skills**: Removed deprecated aliases (`ka-execute`, `ka-think`), eliminated duplicate root templates/standards, enabled `user-invocable: true` across workers, and embedded self-enforced high-risk confirmations directly inside `ka-db-schema` and `ka-ops`.
- **Follow-the-Repo Principle**: Workers inspect the target repo's existing language, framework, ORM, router, and test runner first rather than imposing a fixed stack or 4-layer ceremony on simple projects.

## Next steps
1. Commit `docs/handoff/` on `feature/skills-feasibility-hardening` (or leave untracked if preferred) and **Squash and Merge** `feature/skills-feasibility-hardening` into `main` to replace the outdated `6c5b8eb` tree (which still exposes old private-project reference files).
2. *(If publishing the repo publicly)*: Scrub historical commits prior to v7.0 (`git filter-repo` or fresh root commit) so removed private-project reference files in `6c5b8eb` cannot be read from old git history.
3. Run semantic routing evaluation against your production LLM endpoint:
   `EVAL_BASE_URL=... EVAL_MODEL=... EVAL_API_KEY=... node scripts/run-evals.mjs --mode llm --verbose`
4. *(Optional hardening)*: Add a lightweight host `PreToolUse` hook to verify `--approved-by-user` quotes against the latest user turn when running Tier-2 workflows autonomously.

## Blockers
N/A

## Prior handoff
N/A

## Suggested skills
- `git-guardian` — Safely execute the squash-merge into `main` and clean up merged feature branches.
- `ka-test` — Guide pilot TDD runs or evaluate `--mode llm` routing accuracy adjustments.
- `ka-ops` — Configure GitHub branch protection or release tags after merging to `main`.
