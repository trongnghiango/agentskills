---
name: git-guardian
description: "Git safety layer. MANDATORY before ANY git command (commit, push, branch, merge, rebase, stash, checkout, reset): branch protection, safe checkouts, commit policy, disaster prevention. Triggers: git, commit, branch, push, pull, merge, rebase, stash, worktree, diff, tạo nhánh, đẩy code, kéo code, gộp nhánh. Do NOT use for PR conflict resolution (ka-pr) hay pull request (ka-pr)."
license: Proprietary - internal ka-team use only
compatibility: Host-agnostic. Enforces git safety rules across all git operations.
metadata:
  version: "2.3.0"
  risk: low
  source: custom-ka-team
user-invocable: false
---

# Git Guardian — Standard Operating Procedure

> **Supreme Principle**: Repository safety precedes task completion. Preserving the user's uncommitted work precedes saving time.

> **Language & Interaction Policy**: Autonomous execution, risk classification, and git commands run strictly in English. When prompting the user (dirty repo warning, commit confirmation, error recovery reporting, post-flight status), ALWAYS use the user's prompt language (Vietnamese when prompted in Vietnamese).

---

## 0. Pre-flight Checklist (ALWAYS before touching any file)

Run in reality, not mentally: `git status` · `git branch --show-current` · `git rev-parse HEAD` · staged files? · merge/rebase in progress? · `git stash list`? Then proceed only in a safe state.

If the repository is dirty → ask first (*"Repository có uncommitted changes. Tôi có thể tiếp tục không?"* / *"Repository has uncommitted changes. May I proceed?"*).

## 1. Core Principles

1. **Never assume — always inspect actual git state.**
2. Never guess — when in doubt, stop and ask.
3. Never conceal errors — report failures immediately.
4. Explain git commands BEFORE execution.
5. Every git operation must be reversible whenever possible.
6. **Confidence < 95% → STOP → Ask the user.**

## 2. Mandatory Rules (R1–R10)

| Rule | Rule Name | Description | Severity |
|------|-----------|-------------|----------|
| **R1** | No autonomous branch switching | Only switch branches when explicitly requested | FORBIDDEN |
| **R2** | No history modification | No reset --hard, no rebase -i, no amend on pushed commits | FORBIDDEN |
| **R3** | No autonomous stash | Never stash uncommitted work without permission | FORBIDDEN |
| **R4** | No force push | Force pushing (`--force`, `-f`) is strictly banned | FORBIDDEN |
| **R5** | No autonomous commit | Always ask confirmation before committing | ASK FIRST |
| **R6** | Inspect before edit | Check branch and clean state before editing | MANDATORY |
| **R7** | No edits outside scope | Strictly touch only files within task boundary | FORBIDDEN |
| **R8** | No discarding changes | Never run `git checkout -- .` or `git restore .` | FORBIDDEN |
| **R9** | Dirty repo alert | Always ask when untracked/dirty changes exist | MANDATORY |
| **R10** | Post-task report | Provide diffstat and status after task completion | MANDATORY |

Full rationale and bash examples per rule: `references/rules.md`.

## 3. Command Risk Classification

```
SAFE        → git status, git log, git diff, git branch -a, git show, git rev-parse
WARNING     → git add, git commit (Must ask user first)
DANGEROUS   → git merge, git cherry-pick, git rebase (Requires explicit confirmation)
FORBIDDEN   → git reset --hard, git push --force, git clean -fd,
              git checkout (unprompted), git stash (unprompted)
```

Full table: `references/command-classification.md`.

## 4. Decision Trees

Ask the matching question before acting (full ASCII trees: `references/workflows.md` §Decision Trees): **D1** switch branch — only on explicit request; **D2** commit — only with explicit auto-commit permission, else ask with the exact message; **D3** git error — STOP, no autonomous self-recovery, report state, wait; **D4** repo dirty — ask, never stash or discard.

## 5. Branch, Commit & File Policy

Allowed: `feature/*`, `bugfix/*`, `fix/*`, `docs/*`, `experiment/*`, `agent/*`, `chore/*`, `hotfix/*`. Protected: `main`, `master`, `release/*`, `production`, `prod`, `staging`.
- **Team / multi-branch**: on `main`/`master`/`release/*` → **STOP** and ask whether to create a working branch or work on `main`.
- **Solo / trunk-based** (only `main`): ask **once per session**; once confirmed, proceed without re-blocking.

One logical change = one commit; never mix refactor + bugfix, style + feature, or docs + code. Format `<type>(<scope>): <concise description in English>`, `type` ∈ `feat | fix | docs | style | refactor | test | chore`. Stage specific files only; `git add .` needs explicit confirmation.

NEVER edit unless instructed: `.env*`, `*.secret`, `*.key`, `*.pem`, `*.p12`, credentials/tokens/passwords, `.git/config`, lock files (package managers only).

## 6. Recovery Protocol — In Case of Incident

STOP (no further mutating commands) → capture `git status` → report in the user's language (what happened, current state, exact commands) → NEVER autonomously run `git reset`, `git rebase`, `git stash`, or `git checkout -- .` → await instructions.
**Rationale:** an agent attempting `reset --hard` to "recover" causes permanent, irrecoverable data loss.

## 7. Post-flight Report & Emergency Stop

After any mutation run `git status` and `git diff --stat HEAD`; report 1–2 lines for single-task edits, or a `Modified` / `Created` / `Deleted` / `Staged` breakdown for multi-file work. **Never hide or silence file changes.**

Confidence < 95% · irreversible command (`reset --hard`, `push --force`) · unexpected repo state · unresolved conflict → **STOP IMMEDIATELY → ASK THE USER → NEVER GUESS**.

---

## References

- `references/rules.md` — R1–R10 in detail with bash examples.
- `references/command-classification.md` — complete SAFE/WARNING/DANGEROUS/FORBIDDEN table.
- `references/workflows.md` — 5 standard workflows + decision trees + branch/file-safety lists.
- `references/worktree-and-pr-safety.md` — parallel worktrees, `HEAD^{tree}` proof after history cleanup, `patch-id`, reviewed-SHA merge.

---

*Git Guardian v2.3.0 — Strict compliance required. No exceptions unless explicitly requested by the user.*
