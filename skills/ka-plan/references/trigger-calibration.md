# Trigger Calibration

`ka-plan`'s `description` carries the trigger keywords directly (per the agentskills.io spec: descriptions should include specific keywords that help agents identify relevant tasks). No separate keyword list field is used — matching happens on the semantic content of `description`.

Several of those keywords are extremely common in everyday Vietnamese ("nên", "hay là") and can false-trigger on casual, non-technical questions. Use the "goal is NOT obvious" test below rather than keyword presence alone.

## Worked examples: is the goal obvious?

- **Obvious (do NOT trigger ka-plan)**: "sửa lỗi validate email bị sai regex" — concrete bug, concrete fix target.
- **Not obvious (trigger ka-plan)**: "nên xử lý validate email kiểu gì cho chuẩn" — no fixed target, comparing approaches.
- **Obvious**: "thêm field `phone` vào bảng User" — single, well-scoped schema change.
- **Not obvious**: "user schema nên tách ra sao cho tương lai dễ mở rộng" — open-ended structural decision.

## Eval set

Canonical trigger / anti-trigger eval cases live in `references/eval-cases.md` (single source of truth). Run `node scripts/run-evals.mjs` (or `--mode heuristic` / `--mode llm`) whenever `SKILL.md`'s `description` changes to catch regressions before shipping.
