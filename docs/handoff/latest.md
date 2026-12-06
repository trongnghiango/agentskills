# Context Handoff — v7.5.0 Zero-Drop Session Continuity

## Focus

Ship v7.5.0 across 15 host-agnostic skills: cold-start session pickup (`state-manager.js pickup` + ka-workflow §0), a v2.0 anti-pollution `ka-handoff`, and a ≥10× faster `sync-facts` test suite. The 15-skill ceiling and catalog budget stay untouched.

## Handoff reason

`phase-complete`

## Repo state

- **Branch**: `feat/v7.5-seamless-continuity` — ahead 3, behind 0 vs `origin/main` (pushed; PR #7 open)
- **HEAD**: `ffbbb71afbefea25cea8ed2833ddece232488cc2` — `chore(v7.4.0): final polish & adversarial self-hardening (#6)` (merge-base of this branch and `origin/main`)
- **Tree SHA**: `f3756ca25fb80661129918f423e04855c7100837` (tree of that merge-base)
- **Dirty**: `clean`

Anchored to the merge-base on purpose: this PR merges with `--squash --delete-branch`, which creates a new commit on `main` whose parent is `ffbbb71` and deletes every PR-branch commit. Anchoring to a branch SHA would make a fresh clone of `main` read `DIVERGED: handoff HEAD does not exist` — a false data-loss alarm. On this branch `pickup` therefore reports `FORWARD_DRIFT` (3 commits past the anchor, clean fast-forward), which is correct; on `main` after the squash it becomes `CLEAN_MATCH`.

## State

PR #7 is open against `main` with CI green; the branch is pushed and pushed again after the v7.5.1 pickup-repair commit. All four v7.5.0 work items are implemented and every gate is green locally. Three `pickup` defects found by running it on the real branch are fixed and pinned by tests: the `Next steps #1` parser dropped its four Ready-to-Execute sub-bullets, the `Verification` extractor kept trailing `# comments` so joining the gates with `&&` commented out every command after the first, and the handoff anchor pointed at a PR-branch commit that `--squash --delete-branch` orphans. Nothing is left to implement — only the squash merge remains.

## Contract & Invariants

- **15 skills, never 16** — a new capability goes into an existing skill or a reference; adding a skill directory breaks the catalog budget contract. Breaks: catalog token estimate and every routing eval.
- **Catalog ≤ 1,550 est. tokens, every `SKILL.md` ≤ 140 lines** — descriptions are part of the routing contract, so editing one changes heuristic accuracy. Breaks: `node scripts/run-evals.mjs` token budget and `lint-skills.py` line ceiling.
- **`skills/` is self-contained** — every backticked path and relative Markdown link must resolve inside `skills/`; `standards/` is banned from inside skills. Breaks: a global symlink of `skills/` resolves to dangling paths.
- **Handoff is Locked Current Truth only** — no conversation diary, no rejected drafts; abandoned directions survive only as one-line `Dead ends`. Breaks: the next session acts on superseded context and repeats a killed approach.
- **`pickup` compares HEAD *and* Tree SHA** — a clean tree with a different `Tree SHA` is `DIVERGED`, not progress. Breaks: silently writing over lost or corrupted work.
- **DIVERGED is a hard stop** — recovery is `git restore --source=<handoff_head>`, never `git reset --hard`. Breaks: irreversible loss of uncommitted work (git-guardian R2/R8).
- **Facts are computed, never hand-written** — `sync-facts.mjs` derives skills / eval cases / catalog tokens / runtime assertions / 29 rule pins from real scripts. Breaks: documentation silently lies about the repo.
- **Zero runtime dependencies** — Node core + Python stdlib + PyYAML only. Breaks: every Tier-1 zero-setup adoption path.

## Verification

- **Last known result**: `PASS` — full gate chain green: 90 eval cases, ~1462 catalog tokens, 206 runtime assertions, 29 rule pins, `0 error / 0 warn` on every check
- **Re-verify command**:
  ```bash
  python3 scripts/lint-skills.py                      # 15 skill | 0 error | 0 warn
  bash scripts/test-lint-skills.sh                     # 29 passed, 0 failed
  python3 scripts/check-rule-pins.py                   # 27 checked, 0 error
  bash scripts/test-rule-pins.sh                       # 24 passed, 0 failed
  node scripts/run-evals.mjs                           # 90 eval cases, ~1462 tokens
  node scripts/test-run-evals.mjs                      # 24 passed, 0 failed
  node scripts/run-evals.mjs --mode heuristic --min-pct 95   # 82/84 (97.6%)
  bash scripts/test-state-manager.sh                   # 196 passed, 0 failed
  node scripts/sync-facts.mjs --check                  # 5 docs scanned, 0 drift
  bash scripts/test-sync-facts.sh                      # 36 passed, 0 failed, ~1.2s
  ```
- **Not run this session**: `node scripts/run-evals.mjs --mode llm` (needs a live endpoint + key). Last recorded baseline was 76/79 at v7.3.2 and is not re-measured here.

## Constraints

- Do not create a 16th skill directory; the 15-skill ceiling is architectural.
- Do not edit `skills/git-guardian/SKILL.md` pinned sentences or `scripts/rule-pins.txt` phrases without regenerating pins — CI gates them verbatim.
- Do not run `git reset --hard`, `git push --force`, or `git clean -fd` (git-guardian R2/R4/R8).
- Stop before merging: PR must be approved by the user, then merged with `--match-head-commit`.
- `docs/handoff/latest.md` is both this document and the v2.0 dogfood example — keep its section order fixed.

## Risk context

- **Current operation**: Tier 1 — documentation/skill edits plus local test scripts.
- **Next risky operation**: pushing the branch and opening the PR (writes to a shared remote); merging to `main` requires explicit user approval and must be pinned to the reviewed SHA.

## Artifacts

- `skills/ka-workflow/SKILL.md` — new `## 0. Cold-Start Session Pickup` (CLEAN_MATCH / FORWARD_DRIFT / DIVERGED)
- `skills/ka-handoff/SKILL.md` + `skills/ka-handoff/references/handoff-template.md` — handoff v2.0 contract and canonical skeleton
- `runtime-templates/state-manager.js` — read-only `pickup [--feature] [--json]` command
- `scripts/test-state-manager.sh` — 73 new assertions incl. the delete-half-of-`src/` disaster test
- `scripts/sync-facts.mjs` + `scripts/test-sync-facts.mjs` + `scripts/test-sync-facts.sh` — dual CLI/pure-module refactor and the fast suite
- `scripts/rule-pins.txt` — 29 pins (anti-pollution, Tree SHA, HARD STOP, pickup, squash-merge anchor safety)
- `templates/AGENTS.md.snippet` — cold-start pickup bullet in the gate rule block
- Research input: `.research/pstack-claude/` (gitignored, not shipped)

## Decisions

- **Cold-start is ka-workflow's job, not ka-handoff's** — handoff writes the document; workflow consumes it and decides whether to proceed. Keeps both descriptions uncontested and preserves `ka-handoff#1`.
- **Routing fixed by description surgery, measured not guessed** — five variants were scored against the full 84-case corpus before landing. Final: 97.6% with all 5 cold-start prompts landing on `ka-workflow` and the handoff-summary prompt still on `ka-handoff`.
- **`pickup` excludes `docs/handoff/**` and `.agents/memory/**` from the clean-source test** — a handoff is written after its commit, so counting those as source drift would make `CLEAN_MATCH` unreachable in real use.
- **DIVERGED bias is layered** — a fast-forward is only promoted to `FORWARD_DRIFT` after `merge-base --is-ancestor` succeeds *and* the diff contains no `D`/`T`/`U`. Committed deletions therefore read as DIVERGED, not progress.
- **Test suites must not shell out to test text logic** — the old `sync-facts` suite tar-copied the repo per fixture and re-ran 700+ child processes; pure functions are now driven directly with one real CLI integration case retained.
- **Handoff template split from SKILL.md** — the skeleton lives in `references/handoff-template.md`, keeping SKILL.md at 67 lines while the template carries 15 sections of guidance.

## Dead ends (Do NOT retry)

- Splitting anti-trigger only on `/do not use/i` — produced zero penalty for `NOT use for` / `Không dùng cho`; one shared regex now drives both split and tokenizer.
- Resolving `../../` refs against the owning skill root — escaped `skills/` and raised false `dot-escape`; resolve per-candidate and accept when any candidate lands inside.
- Adding `"làm"` / `"việc"` to the global stopword list to fix cold-start routing — broke `ka-intake#1` and `ka-workflow#1`; description surgery scored 97.6% without touching stopwords.
- Iterating `applyRules` matches left-to-right with pre-edit offsets — corrupted text when a number changed width and repeated (`skilll`); reverse-iterate and replace only the captured digit run.
- Keeping `sync-facts` fixtures as full-repo tar copies — 28.7s for text-rewrite tests; pure-function tests run in ~1.2s (23×).

## Next steps

1. **Ready-to-Execute**
   - **Target files**: PR #7 (`feat/v7.5-seamless-continuity` → `main`); no source edits
   - **Action**: squash-merge PR #7 into `main` with `gh pr merge 7 --squash --delete-branch --match-head-commit <sha>`, pinned to the reviewed head SHA
   - **Verify command**: `gh pr checks 7 && gh pr view 7 --json mergeable,headRefOid` — expect all checks `pass` and `mergeable=MERGEABLE` before merging
   - **Risk Tier**: 2 (writes to the shared `main` branch); requires explicit user approval, never force-push
2. After merging, re-verify on `main`: `python3 scripts/lint-skills.py`, `node scripts/sync-facts.mjs --check`, and `node runtime-templates/state-manager.js pickup` from an initialized project — the splice anchor should now resolve to `CLEAN_MATCH`.
3. Tag `v7.5.0` on the squash commit once `main` is green.

## Blockers

`N/A`

## Prior handoff

This same document is committed as `docs/handoff/2026-12-05-235858_handoff-v7.5-pickup-repair.md` (byte-identical copy). The previous timestamped file in the chain is `docs/handoff/2026-11-30-093000_handoff-v7.3.2-release.md`; the v7.4.0 handoff was written directly to `latest.md` without a timestamped copy.

## Suggested skills

- `ka-handoff` — write the timestamped copy of this handoff once the branch is committed.
- `ka-review` — review the `git diff main...HEAD` before merging (blast radius on routing descriptions).
- `ka-pr` — open the PR, read red CI, resolve conflicts.
- `git-guardian` — before the push and before the merge step.
