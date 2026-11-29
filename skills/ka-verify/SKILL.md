---
name: ka-verify
description: "Verification skill generator. Dùng khi cần sinh hoặc cập nhật skill kiểm chứng cục bộ cho repo: phỏng vấn repo (Surface/Run/Drive/Observe/Isolate), viết Launch/Doctor/Drive/Evidence/Cleanup, tạo feature map, rồi tự chạy một journey thật trước khi bàn giao. Triggers: 'tạo skill verify', 'kiểm chứng app thật', 'chạy app để chứng minh', 'feature map'. Do NOT use for unit/integration test authoring (ka-test) hay review diff (ka-review)."
license: Proprietary - internal ka-team use only
compatibility: Universal & host-agnostic. Works in any repo with a runnable surface; zero setup (Tier 1) or `.agents/` runtime (Tier 2).
metadata:
  version: "1.0.0"
  risk: low
  source: custom-ka-team
user-invocable: true
---

# Verification Skill Generator (ka-verify)

> **Language & Interaction Policy**: The generated skill and its commands stay in English. Every user-facing question, plan, and report mirrors the user's input language (Vietnamese when prompted in Vietnamese).

## 1. Role & Boundary

Turn "prove it by running the real app" into a reusable project artifact. `ka-test` owns unit, integration, and component tests; `ka-verify` owns the **launch → drive → observe** loop against the real surface (web UI, CLI/TUI, API, desktop, worker).

**Never** install a test framework or a second harness. Reuse what the repo already runs.

## 2. Modes

| Mode | Trigger | Output |
|---|---|---|
| **Generate** *(default)* | Repo has no scripted way to drive the app | `.agents/skills/verify/SKILL.md` + feature map, proven once |
| **Maintain** (`--maintain`) | App or routes changed, verification drifted | Updated Launch/Drive/Evidence + feature map diff |

## 3. Pre-flight (before writing anything)

1. Read `README`, manifests (`package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`), task runner, and existing E2E/PTY/HTTP harnesses.
2. Try the documented start command once. If the checkout does not build or start, **fix that or report it precisely**; a skill written against a broken base teaches wrong steps.
3. If a missing asset blocks startup (a static dir the API never serves), the generated skill may create it, clearly marked verification scaffolding, and remove it in cleanup.
4. Print: `[Surface: web|cli|api|desktop|worker] | [Harness: <existing tool>] | [Isolation: yes|no]`.

## 4. Interview the repo, not the user

Answer from code; ask only what cannot be observed.

| Axis | Question | Where to look |
|---|---|---|
| **Surface** | What does a user actually touch? Pick the primary one. | routes, commands, menus, README |
| **Run** | Exact local start command, ports, env, seed/auth. | scripts, Makefile, compose, `.env.example` |
| **Drive** | How can an agent interact programmatically? | Playwright/Cypress specs, expect/PTY helpers, curl-able endpoints, debug port |
| **Observe** | What proves it worked? | screenshots, terminal transcript, response body, logs, exit code, DB rows |
| **Isolate** | Can two instances run side by side? | ports, data dirs, profiles; if not, say so |

## 5. Generate `.agents/skills/verify/SKILL.md`

Write it for an agent that reads it cold, mid-task. Required sections, all grounded in the interview (no placeholders):

- **Launch** — exact command, readiness signal (a log line or prompt, not just a 200), migrations/seed from an empty data dir, teardown.
- **Doctor** — one read-only check: process up, right build, port owned by us, auth valid.
- **Drive** — the harness recipe with real selectors/commands from this repo; prefer ARIA roles, data attributes, prompt strings, route paths over coordinates.
- **Evidence** — what to capture and where; proof artifacts must survive cleanup.
- **Cleanup** — kill only what this run started (PID), never `pkill` by name; remove scratch state, keep evidence.
- **Helpers** — any shipped script is executable and its invocation is shown.

Template: `references/verification-skill-template.md`.

## 6. Seed the feature map

Create `.agents/skills/verify/features/README.md` (index) and one file per user-facing feature, starting with the 3–5 most important. Each file has exactly four H2s: `Sub-features`, `How to get to it (user POV)`, `Driving it with <harness>`, `Gotchas`. Shape: `references/feature-map-example.md`.

A journey that lacks a precondition reports a failure with the reason in `Gotchas`; never weaken the journey to make it pass.

## 7. Prove the generated skill before handing over

Run its own instructions once: launch → doctor → drive **one** mapped feature → capture evidence → cleanup → confirm the evidence still exists after cleanup. Fix what fails and run cleanup after every failed attempt. A generated skill that was never executed is a draft, not a deliverable.

If you proved it in a stand-in (container, local stack), list every setup step the stand-in did that the real target will not; those stay unverified.

## 8. Report

- Surface, harness, isolation decision.
- Paths written.
- The journey you ran, its command, its evidence path.
- What remains unverified.
- `--maintain` recommendation if routes or startup changed.

## Guardrails

- No secrets in the generated skill; reference env var names only.
- Do not double-drive a shared instance the user is using; prefer an isolated data dir and say when you cannot.
- Evidence is proof, not decoration: capture the action and the resulting state, not only the final screen.
- Verify side effects (file written, row inserted, message sent), not just pixels.

## References

- `references/verification-skill-template.md` — skeleton with the six required sections.
- `references/feature-map-example.md` — feature-file shape and index.
- `references/eval-cases.md` — routing and boundary evals.
