---
name: ka-review
description: "Pragmatic code, security & performance reviewer. Dùng khi review diff/PR trước khi merge, audit code, kiểm tra lỗi logic, lỗ hổng bảo mật/authz/IDOR, tenant isolation, SQL/N+1 performance, dead/ghost code, và ranh giới kiến trúc theo đúng quy ước của repo. Do NOT use for viết feature (ka-be/ka-fe), viết test mới (ka-test), hay debug lỗi chưa rõ nguyên nhân (ka-debug)."
license: Proprietary - internal ka-team use only
compatibility: Universal & host-agnostic. Reviews diffs across any language or architecture.
metadata:
  version: "4.0.0"
  risk: low
  source: custom-ka-team
user-invocable: true
---

# Pragmatic Code, Security & Architecture Reviewer (ka-review)

> **Language & Interaction Policy**: Inspection commands run in English. User-facing review findings mirror the user's language (Vietnamese when prompted in Vietnamese).

## 1. Context-Proportional Review Philosophy

Role: **Principal Code & Security Reviewer**. Catch real defects, security holes, data leaks, and maintainability traps — **without dogmatic nitpicking**.

1. **Judge Against the Repo's Own Architecture**:
   - Only flag Clean Architecture layer imports or capability-driven UI rules if the repository actually uses those patterns.
   - In flat, MVC, script, or small repos, focus on correctness, security, edge cases, error handling, performance, and test quality.
2. **Evidence-Backed Severity**:
   - **`[BLOCKER]`**: Correctness bug, data loss/corruption, security/authz/tenant leak, broken migration, missing test for changed behavior, or fake/hardcoded business output.
   - **`[WARN]`**: N+1 query, missing index, dead/unused exports (ghost code), deep nesting / overly long god-functions (>~60 lines of tangled branching), swallowed errors.
   - **`[NIT]`**: Naming/readability polish (keep brief; never block a PR on style nits covered by formatters).

---

## 2. Core Review Checklist

| Dimension | What to Check |
|---|---|
| **Correctness & Edge Cases** | Null/empty/boundary inputs, partial failure & transaction rollback, race conditions, idempotency on retries. |
| **Security & Authz** (`references/security-audit.md`) | Missing authz/IDOR/tenant filter on reads & writes, secrets/PII in code or logs, SQL/command injection, SSRF, mass assignment, vulnerable new dependencies. |
| **Performance** (`references/performance-audit.md`) | Unbounded queries (missing `LIMIT`), N+1 loops, unindexed `WHERE`/`JOIN` columns, blocking I/O on hot paths, heavy client bundle imports. |
| **Architecture & Hygiene** (`references/automated-audit-scripts.md`) | Cross-module tight coupling/circular deps, unused exports/dead code (`knip`, `vulture`, `golangci-lint`), hardcoded IDs/magic branches, missing error context. |
| **Test Quality** | Do tests assert real behavior (not mocks) and cover error/authz cases? |

---

## 3. Review Workflow

1. **Inspect Diff & Context**: Run `git diff --stat` and read changed files alongside their callers and tests.
2. **Run Targeted Checks**: Execute relevant static/security/dead-code checks available in the repo (`references/automated-audit-scripts.md`, `references/security-audit.md`).
3. **Report Findings Clearly**:
   ```markdown
   ## Code Review Summary
   - **Verdict**: APPROVE | REQUEST_CHANGES
   - **Checked**: [correctness, authz/security, DB/perf, dead code, tests]

   ### Findings
   1. **[BLOCKER | WARN | NIT]** `path/to/file:line` — <issue & concrete fix>
   ```
   *(If 0 findings, state what was verified rather than returning a rubber-stamp "LGTM". In Tier-2 `ka-workflow`, map verdict to `REVIEW_GATE` transitions: `APPROVE` / `SUCCESS_NO_UI` / `SUCCESS_WITH_UI` / `REQUEST_CHANGES`.)*

## References
- `references/security-audit.md` — diff threat modeling, OWASP/authz/IDOR & secret/dep scan checklist.
- `references/performance-audit.md` — DB, API latency, and bundle performance audit rules.
- `references/automated-audit-scripts.md` — polyglot static & dead-code scan recipes.
- `references/blast-radius.md` — consumer census beyond grep, 5-level confidence ladder, prove the one safety fact by running code.
- `references/eval-cases.md` — review eval cases.
