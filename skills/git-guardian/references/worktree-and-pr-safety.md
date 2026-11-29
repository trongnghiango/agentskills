# Worktrees & PR safety

## Worktrees for parallel work

Use a worktree whenever two agents or two features edit the same repository at once. One checkout per worker; never let two processes write the same working tree.

```bash
git worktree add ../repo-feature-b -b feature/b      # new branch in its own directory
git worktree list                                    # see every checkout and its branch
git worktree remove ../repo-feature-b                # after the branch is merged or abandoned
git worktree prune                                   # drop stale metadata
```

Rules:

- Never `git checkout` another branch inside a worktree that has uncommitted work; create a new worktree instead.
- A worktree shares history and refs with the main checkout. A destructive command in one affects the other's refs, not its files.
- Do not `git worktree move` while a process is running there; treat it as unsafe (see `command-classification.md`).

## Proving a history cleanup changed no code

Before and after rewriting a private branch's history, compare the tree object:

```bash
git rev-parse HEAD^{tree}     # before
# ... rebase / squash / filter ...
git rev-parse HEAD^{tree}     # must be identical
```

Identical tree hash means zero byte-level code change; only commit boundaries moved. If the hashes differ, stop and diff the trees before doing anything else.

## Keeping review valid across rebases

```bash
git patch-id --stable < <(git show <sha>)   # same patch, different commit id
```

A pure rebase keeps the patch-id. If the patch-id changed, the review coverage no longer applies to the new commit — ask for a re-review instead of assuming.

## Merging against the reviewed commit

When the platform supports it, pin the merge to the reviewed head so a late push cannot slip in:

```bash
gh pr merge <number> --match-head-commit <sha>
```

If the command is unavailable, re-read the PR head right before merging and confirm it equals the reviewed SHA.

## Never

- `git push --force` / `-f`, including `--force-with-lease`, without explicit user approval (Rule R4).
- `git reset --hard` to "clean up" a worktree with uncommitted work (Rule R2/R8).
- Deleting a worktree directory by hand without `git worktree remove`; the metadata stays behind and confuses later commands.
