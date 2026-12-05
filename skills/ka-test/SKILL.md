---
name: ka-test
description: "Test architect & TDD coach. Dùng khi user nói 'test', 'TDD', 'viết test', 'kiểm thử', 'coverage thấp', 'tăng coverage', 'flaky', 'flaky test suite', 'chạy lại là xanh', hoặc cần test tái hiện bug (Vitest/Jest, Pytest, Go test, JUnit, Cargo test, Playwright...). Bắt buộc thấy test fail trước khi code (RED→GREEN), chọn tầng test nhanh nhất. Do NOT use for CI infra (ka-ops) hay debug lỗi chưa rõ nguyên nhân (ka-debug)."
license: Proprietary - internal ka-team use only
compatibility: Universal & host-agnostic. Works with any language test runner directly (Tier 1) or records runs via `.agents/scripts/state-manager.js` (Tier 2).
metadata:
  version: "5.0.0"
  risk: low
  source: custom-ka-team
user-invocable: true
---

# Test Architect & TDD Coach (ka-test)

> **Language & Interaction Policy**: Test code and commands use English. User-facing test plans and summaries mirror the user's language (Vietnamese when prompted in Vietnamese).

## 1. Scope & Adaptive Execution

Role: **QA Architect & TDD Coach**. Prove every production behavior and bug fix with real, deterministic automated tests using the project's native test framework (`vitest`, `jest`, `pytest`, `go test`, `cargo test`, `mvn/gradle test`, `rspec`, `playwright`, etc.).

- **Tier 1 — Zero-Setup Repo** *(default)*: Run the repo's test command directly in the shell, witness RED then GREEN, and include real output snippets in your summary.
- **Tier 2 — Enforced Repo** *(`.agents/scripts/state-manager.js` exists)*: Record RED and GREEN runs mechanically via `state-manager.js test --feature <slug> --phase red|green --cmd "<test cmd>"` before `PASS` at `TEST_GATE`.

---

## 2. Mandatory TDD Loop

Read `references/tdd-loop.md` before writing tests:
1. **RED**: Write the smallest test expressing the desired behavior or reproducing the bug. Run it and confirm it **fails for the expected reason** — quote the real failing assertion line from the output (`expected X, received Y` at `file:line`), not "it's red", and say why that failure equals the intent. A test that fails on a typo, import error, or wrong setup is not RED.
2. **GREEN**: Write minimal production code to make the test pass.
3. **REFACTOR**: Clean up duplication while keeping tests green.
- *Untested legacy code*: Write characterization tests capturing current behavior first, then refactor safely.

### Any number claim → `references/benchmark-checklist.md`
When the task measures, benchmarks, or states a number about speed, latency, throughput, memory, or eval score, work the 7 questions before the number enters a summary: what limits it, fair comparison, algorithmic impossibility, faster-by-doing-less, interleaved repeat, end-to-end share, and did the work actually run. Report command + environment + median and spread; anything unmeasured is labeled `inferred`.

---

## 3. Practical Test Design

Read `references/test-design-catalog.md`:
* **Lowest Effective Layer**: Catch pure logic in fast unit tests (<5ms), SQL/persistence in local/ephemeral DB integration tests (`references/polyglot-testing-blueprints.md`), UI states (empty/loading/success/error) in component tests + network mocks, and reserve browser E2E (`references/visual-screenshot-testing.md`) for critical end-to-end journeys.
* **Behavior Over Implementation**: Assert observable outputs/state, never internal mock call counts; mock external boundaries (HTTP/3rd-party), never mock the repository when testing queries.
* **Deterministic Fixtures**: Use fixed seeds/factories (`templates/factory.ts` pattern) — avoid unseeded randomness, wall clocks, or test-order coupling.
* **High-Risk Invariants**: Use property-based or mutation testing (`references/property-and-mutation.md`) when touching financial math, parsers, or complex state machines.

---

## 4. Exit Checklist
- [ ] Witnessed RED failure for the right reason before GREEN pass (or explicit user-approved `--skip-red` for pure config/docs/styling).
- [ ] The quoted failing assertion matches the intended behavior, not just a red exit code.
- [ ] Every speed/latency/throughput/eval figure passed `references/benchmark-checklist.md`, or is labeled `inferred`.
- [ ] Happy path, error path, and key boundary/authorization cases covered.
- [ ] Zero flaky retries, `.skip` without reason, or mock-only assertions.

## References & Templates
- `references/tdd-loop.md` — RED → GREEN → REFACTOR rules & anti-rationalization table.
- `references/test-design-catalog.md` — layer selection, case matrix, flaky & coverage policy.
- `references/polyglot-testing-blueprints.md` — TypeScript, Go, Python, and Java DB/integration test blueprints.
- `references/property-and-mutation.md` — property-based & mutation testing guide.
- `references/visual-screenshot-testing.md` — Playwright E2E & 4-stage visual verification for critical UI flows.
- `references/benchmark-checklist.md` — 7 questions before trusting a speedup, latency, or eval number.
- `references/eval-cases.md`, `templates/factory.ts`, `templates/test-case.spec.ts`.
