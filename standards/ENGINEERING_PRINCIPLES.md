# Universal Engineering Principles

This single document summarizes the core engineering philosophy behind the `ka-*` skill suite across any language, framework, or project scale.

---

## 1. Follow-the-Repo & Proportional Design

1. **Follow Existing Conventions First**: Inspect the repository's language, framework, directory structure, test runner, ORM, and linter before proposing code. Match established idioms rather than imposing an alien architecture.
2. **Scale Ceremony to Risk**:
   - **Small / Ad-hoc / Scripts / CRUD**: Keep structure flat and idiomatic; write zero intermediate planning markdown files; rely on fast unit/integration tests.
   - **Complex Domain / Multi-Module / Financial**: Isolate pure domain rules from I/O and frameworks (Ports & Adapters / Hexagonal / Clean Architecture), use explicit state transitions, and document irreversible choices in an ADR.
3. **Zero Ghost Code (YAGNI)**: Write only functions, classes, and abstractions required by an active call path. Never hardcode special-case IDs or dates to fake reconciliation.

---

## 2. Two-Tier Adaptive Execution

- **Tier 1 — Zero-Setup (Default)**: Every skill works out-of-the-box in any repository with zero `.agents/` files. Agents run the project's native build/test tools directly and request high-risk confirmations in chat.
- **Tier 2 — Enforced Runtime (Opt-in)**: Repositories initialized with `node scripts/init-workflow.js <repo> [--profile lite|full]` gain mechanical gate enforcement via `.agents/scripts/state-manager.js` (per-feature state, script-executed RED/GREEN test gates, and `--approved-by-user` audit logs).

---

## 3. Non-Negotiable Safety Floors

1. **Ask Before Guessing Business Rules (`ka-intake`)**: Clarify missing material business facts in one batched message; never guess destructive, auth, or money behavior even when asked to move fast.
2. **Test-First Verification (`ka-test`, `ka-debug`)**: Reproduce bugs with a failing test before fixing; prove new behavior with RED → GREEN tests at the lowest effective test layer.
3. **Explicit Confirmation for High Blast Radius (`ka-db-schema`, `ka-ops`, `git-guardian`)**: Destructive schema changes, live deployments/rollbacks, and destructive git commands always require explicit user confirmation and a rollback path.

---

## 4. Language & Interaction Contract

- **Internal & Code Artifacts in English**: Internal reasoning, shell commands, code, identifiers, commit messages, and machine-readable state payloads use English.
- **User Communication Mirrors the User**: Clarifying questions, trade-off tables, risk confirmations, and summaries match the user's input language (Vietnamese when prompted in Vietnamese, English when prompted in English). Skill definitions may include bilingual trigger keywords in `description` for accurate routing across both languages.
