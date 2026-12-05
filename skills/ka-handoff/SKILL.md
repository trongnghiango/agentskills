---
name: ka-handoff
description: "Handoff document writer. Dùng khi cần tóm tắt, đóng gói context bàn giao, chốt phiên, viết handoff, hoặc khi kết thúc một feature. Ghi docs/handoff/ với mốc HEAD, Tree SHA, quyết định và việc còn lại. Do NOT use cho resume hay điều phối bước kế (ka-workflow), hoặc thiết kế mới (ka-plan)."
license: Proprietary - internal ka-team use only
compatibility: Host-agnostic. Writes a handoff markdown file into docs/handoff/ anchored to a machine-verifiable repo state.
metadata:
  version: "2.0.0"
  risk: low
  source: custom-ka-team
user-invocable: true
argument-hint: "What will the next session be used for?"
---

# Context Handoff (ka-handoff)

> **Language & Interaction Policy**: Internal analysis and git commands run in English. If the user initiates handoff in Vietnamese, the conversational summary stays Vietnamese; every field inside the handoff file is English.

## 1. Anti-Pollution Law — Locked Current Truth only

The handoff file records only Locked Current Truth: real on-disk state, decisions currently in force, immutable contracts, and work not yet done.

- FORBIDDEN in every main section: narrating the history of the debate, earlier drafts, or abandoned directions. The next session must act on the file without ever learning what was tried and rejected.
- One exception, and only one — the `Dead ends (Do NOT retry)` section: max one line per abandoned direction, exact shape `- <abandoned approach> — <one-sentence empirical reason it was rejected>`. Never paste the old code, never re-argue it, write `N/A` when empty.
- Write present tense, "X is Y" — never "we tried A, then B, and settled on X". A rejected option that was never empirically killed is not a dead end; delete it.

## 2. Repo & Integrity Anchors

Run the commands. Never reconstruct `Repo state` from memory or from the conversation. Record these 4 machine-readable fields verbatim:

- **`Branch`** — `git rev-parse --abbrev-ref HEAD` + `git rev-list --left-right --count @{u}...HEAD`; value `<branch> — ahead N, behind M` (`no upstream` when local-only).
- **`HEAD`** — `git log -1 --format='%H %s'`; value `<full 40-char SHA> — <one-line subject>`.
- **`Tree SHA`** — `git rev-parse HEAD^{tree}`; value `<full 40-char tree hash>`.
- **`Dirty`** — `git status --porcelain`; value the raw output, or `clean`. Anything but `clean` → list every path and warn the user explicitly that switching branches or deleting files can lose this work.

`Tree SHA` (`git rev-parse HEAD^{tree}`) fingerprints the entire source tree. The next session recomputes it and compares: equal = the tree is provably intact; different = `DIVERGED`, files were lost, added, or corrupted — stop and reconcile before touching anything.

**Anchor choice — branch handoff vs PR-closing handoff.** A `--squash` merge creates a *new* commit on the base branch whose parent is the merge-base, so every SHA from the PR branch disappears from the remote. Anchor accordingly:

- **Parking mid-branch** (work continues on this branch next session): anchor `HEAD` to the current branch `HEAD` — it will still exist.
- **Closing a PR about to be squashed into a base branch**: anchor `HEAD` **and** `Tree SHA` to the merge-base, `git merge-base HEAD origin/<base>` (e.g. `ffbbb71`), not to a branch commit. A branch commit is orphaned by `gh pr merge --squash --delete-branch`, and a fresh clone of the base branch then reads `DIVERGED: handoff HEAD does not exist` — the anchor looks like data loss when nothing was lost.

## 3. Contract & Invariants (disaster rebuild)

State the architecture invariants and core behaviours this tree must keep, as short checkable lines naming each behaviour and what breaks if it is violated. Acceptance test: a fresh session holding only `Decisions` + `Contract & Invariants` + `Verification` must be able to restore or rebuild a deleted or damaged part exactly, without guessing. Anything it cannot rebuild that way is missing from this section.

## 4. Next steps — #1 must be Ready-to-Execute

Step 1 is the only step the next session executes without re-deriving intent. It has exactly 4 fields: `Target files` · `Action` · `Verify command` · `Risk Tier`. A step 1 reading "continue implementing" is a defect — rewrite it until an agent can run it without asking a question. Steps 2+ stay one line each.

## 5. Output location

| Item | Rule |
|---|---|
| Directory | `docs/handoff/` (create if missing) |
| Filename | `{yyyy-MM-dd-HHmmss}_handoff[-{slug}].md` |
| Slug | argument text if given, else the inferred focus; lowercase, spaces → `-`, keep only `[a-z0-9-]`, max 60 chars |
| Collisions | seconds granularity — never overwrite; on a collision append `-2`, `-3`, ... |
| Latest pointer | copy the same bytes to `docs/handoff/latest.md` every time — a full copy, never a symlink (cross-platform safe) |

## 6. Rules

- Read the existing `docs/handoff/latest.md` first and put its path in `Prior handoff` — before it is overwritten.
- Redact secrets/PII (keys, tokens, passwords, personal data) as `[REDACTED]`; never drop the surrounding context silently.
- Reference artifacts by path or URL; do not duplicate the PRD/ADR/diff content.
- Empty section → `N/A`, header kept — never delete a header.
- Treat the argument as the next session's focus and tailor `Focus` + `Next steps` to it.
- After writing both files, confirm each exists and is non-empty, then report the timestamped path and the updated `latest.md` path.

## References

- `references/handoff-template.md` — canonical skeleton: exact section order, per-field guidance, anchor placeholders.
- `references/eval-cases.md` — routing eval cases for this skill.
