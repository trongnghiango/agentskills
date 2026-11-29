# Verification skill template

Copy this into `.agents/skills/verify/SKILL.md` and replace every `<...>`. Delete a section only when the surface genuinely has none (for example a short-lived CLI has no long-running server).

```markdown
---
name: verify
description: "Launch and drive <app name> (<surface>) to prove behavior end to end. Use when a change must be verified on the real app, not only in tests."
---

# Verify <app name>

## Launch

    <exact command>

Ready when: <log line / prompt / health signal>. From an empty data dir, first run <migrations / seed>. Teardown: <command>.

## Doctor

    <read-only command>

Checks: process up, build matches HEAD, port <n> owned by this run, auth <how>.

## Drive

    <single command or short script invocation>

Harness: <existing tool>. Handles: <selectors / prompt strings / endpoints>. Do not use coordinates or tab order.

## Evidence

Write to: `<artifacts path>/<journey>/`. Capture: <screenshot|transcript|body|rows>. These files survive cleanup.

## Cleanup

    <command that stops only what Launch started>

Never kill by process name. Scratch data: <path to remove>. Evidence: keep.

## Helpers

- `scripts/<helper>` — <what it does>
```

## Filling rules

- **Launch** must reach a usable state, not just a listening port. A DB health check can pass while init scripts still run.
- **Doctor** is read-only and cheap; it answers "is this instance worth driving?".
- **Drive** uses real handles from this repo. A helper the reader must reverse-engineer is not a helper.
- **Evidence** names the path before the run, so cleanup cannot delete it by accident. Verify side effects as well as visuals.
- **Cleanup** kills PIDs this run started; `pkill <name>` is forbidden because it can kill the user's instance.

## Anti-patterns

- Copying a generic Playwright snippet that does not match this repo's routes.
- A dry-run assumed safe: check what it skips by observing files, network, git refs.
- Mocking the production boundary the verification is supposed to cross.
