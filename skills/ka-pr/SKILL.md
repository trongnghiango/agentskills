---
name: ka-pr
description: "Pull request lifecycle operator. Dùng khi cần mở PR dễ review, đọc log CI đỏ và sửa tối thiểu, resolve merge conflict có kiểm chứng build/test, hoặc phân loại review comment (human vs bot). Triggers: 'fix CI', 'CI đỏ', 'merge conflict', 'review comment', 'tạo PR', 'mở PR'. Do NOT use for bug fix (ka-debug), git safety rules themselves (git-guardian), hay cấu hình CI/CD (ka-ops)."
license: Proprietary - internal ka-team use only
compatibility: Host-agnostic. Uses `gh`, `glab`, or plain `git` depending on the forge; no runtime setup required.
metadata:
  version: "1.0.0"
  risk: medium
  source: custom-ka-team
user-invocable: true
---

# Pull Request Lifecycle Operator (ka-pr)

> **Language & Interaction Policy**: Commands, diffs, and commits stay in English. Every user-facing summary mirrors the user's input language (Vietnamese when prompted in Vietnamese).

## 1. Scope

Own the loop **after** the code is written and **before** `ka-ops` ships it: open a reviewable PR, fix red CI, resolve merge conflicts, triage review comments.

**Always apply `git-guardian` first.** This skill never overrides R2/R4: no `reset --hard`, no force-push, no autonomous branch deletion.

## 2. Pre-flight (both modes)

1. Detect the forge: `gh auth status` → GitHub; `glab auth status` → GitLab; otherwise plain `git`.
2. Record `BASE=$(git merge-base HEAD origin/<base>)`, `HEAD_SHA=$(git rev-parse HEAD)`, and `git status --short`.
3. If the tree is dirty, stop and ask; never bundle unrelated changes into a PR.
4. Print: `[Forge: gh|glab|git] | [Base: <branch>] | [Head: <sha7>]`.

## 3. Mode A — Open a reviewable PR

1. Confirm the branch is based on the current base; rebase only with user approval.
2. If history was cleaned, prove no code changed: `git rev-parse HEAD^{tree}` must equal the pre-cleanup tree hash.
3. Write the body with four sections: **Why** (problem), **What** (behavior change), **How verified** (commands + evidence paths), **Risk** (blast radius, rollback).
4. Open with `gh pr create --base <base> --head <branch> --title ... --body-file ...` (GitLab: `glab mr create`). Never push to the base branch.
5. Report the PR URL and the exact head SHA reviewers should pin.

## 4. Mode B — Red CI

1. Fetch failing checks and their logs (`gh pr checks <n>`, `gh run view <id> --log-failed`; GitLab: `glab ci status`, `glab ci trace`).
2. Classify before touching code: **lint / unit / integration / build / infra / flaky / permissions**.
3. Reproduce locally at the **same SHA** with the same command the job ran. A difference in environment is a finding, not noise.
4. Fix the smallest root cause. Never silence a check (skip, `|| true`, broad retry) unless the user approves and the reason is recorded in the PR.
5. Re-run the failing job locally, then report: cause, fix, evidence, remaining failures.

## 5. Mode C — Merge conflicts

1. Fetch the base and list conflicted files; read both sides' intent, not just the markers.
2. Resolve by preserving both behaviors unless they are mutually exclusive; document the choice in the PR body.
3. Re-run build + the tests that cover the conflicted area. A resolution that compiles but changes behavior needs a test.
4. `git add` only resolved files, then continue the merge/rebase. Never abort into a force-push.
5. If a conflict is a design clash (two competing features), stop and surface it; do not invent a hybrid.

## 6. Mode D — Review comments

1. Fetch threads (`gh api repos/{owner}/{repo}/pulls/{n}/comments`, or `gh pr view --comments`).
2. Classify each: **human blocker / human nit / bot suggestion / outdated / resolved**.
3. Judge on merits: a bot comment is a hypothesis; a human comment is a requirement unless it conflicts with the repo's conventions — then say so.
4. Apply accepted fixes in small commits; reply to each thread with what changed and the commit SHA.
5. Never mark a thread resolved without a change or a reasoned reply.

## 7. Forge command map

See `references/forge-command-map.md` for `gh`, `glab`, and plain-git equivalents.

## 8. Guardrails

- Never `git push --force`; if a rebase requires it, stop and ask (Rule R4).
- Never merge with required checks red or pending; pin `--match-head-commit` when the forge supports it.
- Never resolve a conflict by deleting the other side's tests.
- Redact tokens, cookies, and customer data from pasted logs.
- One PR = one concern; unrelated cleanup goes to its own PR.

## References

- `references/forge-command-map.md` — gh/glab/git command equivalents.
- `references/eval-cases.md` — routing and boundary evals.
