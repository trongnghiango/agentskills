# Context Handoff — v7.5.0 Zero-Drop Session Continuity

## Focus

Ship v7.5.0 across 15 host-agnostic skills: cold-start session pickup (`state-manager.js pickup` + ka-workflow §0), a v2.0 anti-pollution `ka-handoff`, and a ≥10× faster `sync-facts` test suite. The 15-skill ceiling and catalog budget stay untouched.

## Handoff reason

`phase-complete`

## Repo state

- **Branch**: `feat/v7.5-seamless-continuity` — ahead 0, behind 0 vs `main` (branch is local; not yet pushed, so no upstream)
- **HEAD**: `ffbbb71afbefea25cea8ed2833ddece232488cc2` — `chore(v7.4.0): final polish & adversarial self-hardening (#6)`
- **Tree SHA**: `f3756ca25fb80661129918f423e04855c7100837`
- **Dirty**: the uncommitted v7.5.0 change set is the work in progress — 12 files modified plus `skills/ka-handoff/references/handoff-template.md` and `scripts/test-sync-facts.mjs` untracked. Switching branches or deleting files loses this work; commit before any branch operation.

Both anchors above describe the last commit, not the working tree. After committing this change set the `Tree SHA` changes — re-record it then.

## State

All four v7.5.0 work items are implemented and every gate is green locally. Nothing is pushed; PR is not open yet. The branch is feature-complete pending one commit, an adversarial self-break pass, and PR creation.

## Contract & Invariants

- **15 skills, never 16** — a new capability goes into an existing skill or a reference; adding a skill directory breaks the catalog budget contract. Breaks: catalog token estimate and every routing eval.
- **Catalog ≤ 1,550 est. tokens, every `SKILL.md` ≤ 140 lines** — descriptions are part of the routing contract, so editing one changes heuristic accuracy. Breaks: `node scripts/run-evals.mjs` token budget and `lint-skills.py` line ceiling.
- **`skills/` is self-contained** — every backticked path and relative Markdown link must resolve inside `skills/`; `standards/` is banned from inside skills. Breaks: a global symlink of `skills/` resolves to dangling paths.
- **Handoff is Locked Current Truth only** — no conversation diary, no rejected drafts; abandoned directions survive only as one-line `Dead ends`. Breaks: the next session acts on superseded context and repeats a killed approach.
- **`pickup` compares HEAD *and* Tree SHA** — a clean tree with a different `Tree SHA` is `DIVERGED`, not progress. Breaks: silently writing over lost or corrupted work.
- **DIVERGED is a hard stop** — recovery is `git restore --source=<handoff_head>`, never `git reset --hard`. Breaks: irreversible loss of uncommitted work (git-guardian R2/R8).
- **Facts are computed, never hand-written** — `sync-facts.mjs` derives skills / eval cases / catalog tokens / runtime assertions / 27 rule pins from real scripts. Breaks: documentation silently lies about the repo.
- **Zero runtime dependencies** — Node core + Python stdlib + PyYAML only. Breaks: every Tier-1 zero-setup adoption path.

## Verification

- **Last known result**: `PASS` — full gate chain green: 90 eval cases, ~1462 catalog tokens, 196 runtime assertions, 27 rule pins, `0 error / 0 warn` on every check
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
- `scripts/rule-pins.txt` — 21 → 27 pins (anti-pollution, Tree SHA, HARD STOP, pickup)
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
   - **Target files**: `docs/handoff/latest.md`, `AGENTS.md`, `README.md`, `scripts/sync-facts.mjs` (drop the stale fixture literal), then the whole change set
   - **Action**: run `node scripts/sync-facts.mjs` to re-sync documented numbers to 196 assertions / 27 pins / 90 eval cases, re-run the full gate chain, then commit the v7.5.0 change set with a `feat(v7.5.0):` message and push the branch
   - **Verify command**: `node scripts/sync-facts.mjs --check && bash scripts/test-sync-facts.sh && bash scripts/test-state-manager.sh` — expect exit 0 and `0 drift` / `36 passed` / `196 passed`
   - **Risk Tier**: 1 (local edits + branch push); PR merge is Tier 2 and needs explicit approval
2. Run the adversarial self-break pass: handoff missing fields, non-git dir, repo with no commits, deleted paths with spaces and Vietnamese diacritics, and byte-identical `init-workflow.js` / `enable-intake.py` re-runs against the new snippet.
3. Open the PR to `main`, report the wall-clock gate timing, and stop before merge with `gh pr merge <n> --squash --match-head-commit <sha>`.

## Blockers

`N/A`

## Prior handoff

`docs/handoff/2026-11-30-093000_handoff-v7.3.2-release.md` is the last timestamped file in the chain; the v7.4.0 handoff was written directly to `latest.md` without a timestamped copy.

## Suggested skills

- `ka-handoff` — write the timestamped copy of this handoff once the branch is committed.
- `ka-review` — review the `git diff main...HEAD` before merging (blast radius on routing descriptions).
- `ka-pr` — open the PR, read red CI, resolve conflicts.
- `git-guardian` — before the push and before the merge step.
