# Forge command map

Use the first tool that is authenticated. Commands are examples; verify flags with `--help` on the installed version.

## Detect

| Need | GitHub (`gh`) | GitLab (`glab`) | Plain git |
|---|---|---|---|
| Auth | `gh auth status` | `glab auth status` | — |
| Current branch | `git branch --show-current` | same | same |
| Remote URL | `git remote get-url origin` | same | same |

## Open a PR/MR

| Need | GitHub | GitLab |
|---|---|---|
| Create | `gh pr create --base main --head "$(git branch --show-current)" --title "..." --body-file /tmp/pr.md` | `glab mr create --target-branch main --title "..." --description "$(cat /tmp/pr.md)"` |
| Draft | add `--draft` | add `--draft` |
| View | `gh pr view --web` | `glab mr view --web` |
| Head SHA | `gh pr view --json headRefOid -q .headRefOid` | `glab mr view --output json \| jq -r .sha` |

## Checks and logs

| Need | GitHub | GitLab |
|---|---|---|
| Status | `gh pr checks <n>` | `glab ci status` |
| Failed log | `gh run view <run-id> --log-failed` | `glab ci trace <job>` |
| Re-run | `gh run rerun <run-id> --failed` | `glab ci retry <job>` |

## Review threads

| Need | GitHub | GitLab |
|---|---|---|
| List | `gh api repos/{owner}/{repo}/pulls/{n}/comments --paginate` | `glab mr notes <n>` |
| Reply | `gh api -X POST repos/{owner}/{repo}/pulls/{n}/comments/{id}/replies -f body="..."` | `glab mr note <n> -m "..."` |
| Resolve | GraphQL `resolveReviewThread` | `glab mr note <n> --resolve <discussion-id>` |

## Merge safely

| Need | GitHub | GitLab |
|---|---|---|
| Squash merge pinned to reviewed SHA | `gh pr merge <n> --squash --match-head-commit <sha>` | `glab mr merge <n> --squash --sha <sha>` |
| Check mergeability | `gh pr view --json mergeable,mergeStateStatus` | `glab mr view --output json \| jq .merge_status` |

## Verification after history cleanup

```bash
before=$(git rev-parse HEAD^{tree})
# rebase / squash / filter
after=$(git rev-parse HEAD^{tree})
[ "$before" = "$after" ] || echo "TREE CHANGED — stop and diff"
```

## Notes

- Flags differ across `gh`/`glab` versions; treat the table as a starting point, confirm with `--help`.
- In a Claude Code cloud session, GraphQL may be blocked; fall back to REST (`gh api repos/.../pulls/<n>`).
- Never echo tokens from environment or config into logs.
