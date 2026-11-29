# Blast radius — what a change breaks outside the diff

Use before designing against a claim about existing code ("this endpoint is safe to make public", "X already handles Y"), and before shipping a small diff you do not trust. Listing callers is not the job; grep does that in seconds. The job is the breakage grep will not show.

## 1. Read the change, including what it does not say

Diff, symbols added/changed/deleted, and the behavior that changes implicitly: ordering, retries, transaction scope, error type, wire shape.

## 2. Find the one fact the change is safe because of

Most risky-looking changes are safe because of a single fact ("this call only drops already-dead cache entries"). State it. If it holds, most maybes disappear. Spend the time here.

## 3. Look where grep stops

- Library source at the pinned version, plus local patches.
- Wire formats: JSON an API returns, a DB column another service reads, a queue message, another language parsing the same bytes.
- Timing: microtasks, unmount/teardown, transaction boundaries, retry timing.
- Configuration: feature flags, env defaults, build-time constants.

## 4. Score confidence and be explicit

| Level | Evidence |
|---|---|
| 1 | "I said so" — worthless alone |
| 2 | A real `file:line` or library source |
| 3 | Walked the failing path and showed it cannot happen |
| 4 | Ran a script or test against the real code |
| 5 | Reproduced in the running app |

Below level 4, label the fact `unproven`.

## 5. Prove it

One small script or test importing the same library the app ships, calling the exact function, failing loud when the assumption is wrong. Paste the command and its output.

## Output

- **What changed**, including the implicit part.
- **The safety fact**, its level, and the proof (or `unproven`).
- **Risks**: how it breaks, `file:line`, likelihood, cost, how to check.
- **Cleared**: what you checked and why it is fine.
- **Before merge**: the cheapest repro that catches the real bug.

## Anti-patterns

- A convincing writeup with no run. It reads the same whether true or false.
- Inventing a caller or an API to fill the table.
- Treating "tests pass" as proof the change is safe outside the tested surface.
- For wide changes, one model's census. Ask a second model the same question and merge only reproducible findings.
