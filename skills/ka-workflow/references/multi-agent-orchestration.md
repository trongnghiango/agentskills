# Multi-agent orchestration (optional)

Use when the host runtime can spawn independent subagents and the task genuinely splits: independent slices, competing designs, adversarial review, or a wide audit. If the host cannot spawn subagents, run the same steps sequentially and say so in the report; never fake parallel results.

This is a contract, not a required workflow. `ka-workflow` still owns routing and risk tiers.

## 1. Pick the shape before spawning

| Shape | When | Selection rule (declare up front) |
|---|---|---|
| **Fan-out** | Work splits into disjoint slices (modules, services, test suites) | Coverage: every required slice needs a result |
| **Race** | Same brief, several attempts (perf, flaky repro) | `first pass`, `rank all`, or `best-of N` |
| **Arena** | A design or non-trivial artifact where one attempt locks in the wrong shape | Rubric 3–6 criteria, cross-judge, graft winners' parts |
| **Adversarial** | A change or plan must survive attack | Keep only findings proven by a run |

Cap the fan-out at 3–5 workers unless the task is a literal audit. More workers add merge cost faster than they add coverage.

## 2. Isolation

- One working tree per worker: `git worktree add ../wt-<slug> -b <branch>`; never let two workers write the same checkout.
- Read-only workers may share the parent checkout only if they write nothing.
- No destructive or live-ops command inside a worker; those stay with the parent and the normal Tier 3–4 gate.
- A worker that needs a branch starts from the SHA named in its brief, not from whatever is checked out.

## 3. Brief contract

Every brief is self-contained and includes:

1. **Goal** — one sentence, plus the done predicate.
2. **Scope** — exact files/slices, and what is out of scope.
3. **How to verify** — the command(s) and the expected evidence.
4. **Report format** — `PASS` / `ISSUES` / `BLOCKED`, then: what changed, evidence (command + trimmed output), open questions.
5. **Rules** — do not touch other slices, do not push, no destructive git.

A worker that cannot verify reports `BLOCKED`; it must not guess.

## 4. Aggregate

- Drop a result that omits its evidence or the SHA it worked from; ask once, then record a gap. **A gap is not a pass.**
- Do not paste raw worker dumps; synthesize one report with a result table, one-line issues, gaps, and the selection rule used.
- The parent reads the final diff and owns the summary. Passing tests from a worker are evidence, not the verdict.

## 5. Arena specifics

- Give every candidate the same prompt and the same grounding; keep the rubric away from candidates.
- Judge on the rubric criterion by criterion, not on overall feel; prefer a judge from a different model family when available.
- Pick the base a future maintainer can extend, then graft at most one or two ideas per losing candidate by hand.
- Converging candidates mean strong agreement: ship the consensus, no graft.

## 6. Adversarial specifics

- The brief is "break this change; prove each finding with a run".
- Re-run each claimed command in the parent worktree; keep only failures that reproduce and break the stated intent.
- Merge findings that share a root cause; report dropped counts.

## 7. Cost and stop rules

- Stop when coverage is complete or the selection rule is satisfied; do not keep spawning for reassurance.
- Two consecutive rounds without a new verified finding: stop and report.
- If workers disagree on facts (not judgment), the parent reproduces the fact; do not average.
