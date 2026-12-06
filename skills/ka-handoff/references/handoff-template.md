# Context Handoff — <title: the next session's job in one line>

<!--
Canonical skeleton for ka-handoff v2.0. Copy this file, fill it, delete all guidance
comments. Section order is fixed — do not reorder, do not drop a header (write `N/A`).
Rule above every field: Locked Current Truth only. Describe what IS on disk now; never
narrate what was tried, debated, drafted, or abandoned. Abandoned directions live only in
"Dead ends (Do NOT retry)", at most one line each.
-->

## Focus

<!-- One paragraph. The argument text if the user gave one, else the inferred focus. -->
<what the next session is for>

## Handoff reason

<!-- Exactly one of: context-limit | phase-complete | blocked | user-initiated -->
`<context-limit | phase-complete | blocked | user-initiated>`

## Repo state

<!-- MUST come from commands run in this session, never from memory. Four fields, verbatim values. -->

- **Branch**: `<branch-name>` — ahead `<N>`, behind `<M>` vs upstream (`no upstream` when local-only)
  <!-- git rev-parse --abbrev-ref HEAD ; git rev-list --left-right --count @{u}...HEAD -->
- **HEAD**: `<full 40-char SHA>` — `<one-line commit subject>`
  <!-- git log -1 --format='%H %s' -->
- **Tree SHA**: `<full 40-char tree hash>`
  <!-- git rev-parse HEAD^{tree} — fingerprint of the whole source tree; the next session
       recomputes it. Equal = tree provably intact. Different = DIVERGED: files were lost,
       added, or corrupted. Stop and reconcile before touching anything. -->
- **Dirty**: `<git status --porcelain output, or: clean>`
  <!-- If anything else: list every path, then warn the user explicitly that switching
       branches or deleting files can lose this work. -->

## State

<!-- One paragraph max. Where the work actually stands right now. -->
<current status>

## Contract & Invariants

<!-- The architecture invariants and core behaviours this tree must keep — one checkable
     line each: the rule, plus what breaks if it is violated. Acceptance test: a fresh
     session with only Decisions + this section + Verification can restore or rebuild a
     deleted or damaged part exactly, without guessing. -->
- <invariant> — breaks: <what fails if violated>

## Verification

- **Last known result**: `<PASS | FAIL>` — <which suite was run>
- **Re-verify command**: `<exact command(s), copy-pasteable>`
- **Not run this session**: `<what was skipped and why>` or `N/A`

## Constraints

<!-- Do-not-touch areas, non-negotiables, explicit out-of-scope. One per bullet. -->
- <constraint>

## Risk context

- **Current operation**: `<Tier 1–4 per the repo's risk ladder>`
- **Next risky operation**: `<operation + what must be reviewed first>` or `N/A`

## Artifacts

<!-- Reference only: paths, PR/issue URLs, commit SHAs. Never duplicate their content. -->
- <path or URL> — <one-line purpose>

## Decisions

<!-- Decisions currently IN FORCE, each with the reason it holds. No superseded options,
     no "we first chose A then switched to B". -->
- **<decision>**: <why it is in force / what it protects>

## Dead ends (Do NOT retry)

<!-- Mandatory. ONE line per abandoned direction, exact shape:
     - <abandoned approach> — <one-sentence empirical reason it was rejected>
     Never paste the old code. Never re-argue. No empirical kill reason → not a dead end
     → delete the line. Nothing to list → the single word N/A below. -->
N/A

## Next steps

<!-- Steps 2+ are one line each. -->

1. **Ready-to-Execute** <!-- the only step the next session runs without re-deriving intent -->
   - **Target files**: `<path>` (+ `<path>`)
   - **Action**: <one concrete imperative sentence>
   - **Verify command**: `<exact command; expected output/failure mode>`
   - **Risk Tier**: `<Tier 1–4>`
2. <next step, one line>

## Blockers

<!-- Open questions / unresolved risks that stop progress. -->
`N/A`

## Prior handoff

<!-- Path to the previous file in this chain, captured BEFORE latest.md was overwritten. -->
`<previous timestamped handoff path>` or `N/A` (first handoff)

## Suggested skills

<!-- Skill name + one-line reason it matches a Next step. -->
- `<skill-name>` — <reason>
