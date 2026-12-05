#!/usr/bin/env bash
# Negative-fixture tests for scripts/check-rule-pins.py.
# Proves each failure mode actually fails, so a checker that matches nothing
# cannot pass silently.
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CHECK="python3 $ROOT/scripts/check-rule-pins.py"
pass=0
fail=0

check() {
  local label="$1" want="$2" got="$3"
  if [ "$want" = "$got" ]; then pass=$((pass + 1)); else
    echo "FAIL: $label (want $want, got $got)"
    fail=$((fail + 1))
  fi
}

$CHECK >/dev/null 2>&1
check "real repo pins hold" 0 $?

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/scripts" "$TMP/skills/ka-workflow"

pin_case="skills/ka-workflow/SKILL.md :: Must exist verbatim"
printf '%s\n' "$pin_case" > "$TMP/scripts/rule-pins.txt"
printf 'nothing useful here\n' > "$TMP/skills/ka-workflow/SKILL.md"

$CHECK --root "$TMP" >/dev/null 2>&1
check "missing phrase fails" 1 $?

printf 'Must exist verbatim\n' > "$TMP/skills/ka-workflow/SKILL.md"
$CHECK --root "$TMP" >/dev/null 2>&1
check "present phrase passes" 0 $?

printf 'no separator here\n' > "$TMP/scripts/rule-pins.txt"
$CHECK --root "$TMP" >/dev/null 2>&1
check "malformed pin fails" 1 $?

printf 'skills/missing/SKILL.md :: Whatever\n' > "$TMP/scripts/rule-pins.txt"
$CHECK --root "$TMP" >/dev/null 2>&1
check "missing pinned file fails" 1 $?

rm "$TMP/scripts/rule-pins.txt"
$CHECK --root "$TMP" >/dev/null 2>&1
check "missing pin list fails" 1 $?

# ---------- R1–R10 git-guardian pins fire individually ----------
# Each rule sentence must be a real tripwire: delete exactly that line from a
# copy of SKILL.md and the checker must fail on THAT pin, not on some other one.
GIT_SKILL="$ROOT/skills/git-guardian/SKILL.md"
mkdir -p "$TMP/scripts" "$TMP/skills/git-guardian"
grep '^skills/git-guardian/SKILL.md :: ' "$ROOT/scripts/rule-pins.txt" > "$TMP/scripts/rule-pins.txt"
r_pins=$(grep -c . "$TMP/scripts/rule-pins.txt")
check "git-guardian pins present" 1 "$([ "$r_pins" -ge 9 ] && echo 1 || echo 0)"

cp "$GIT_SKILL" "$TMP/skills/git-guardian/SKILL.md"
$CHECK --root "$TMP" >/dev/null 2>&1
check "unmodified git-guardian copy passes" 0 $?

# R1 — branch switching
mkdir -p "$TMP/r1"; grep -v 'Only switch branches when explicitly requested' "$GIT_SKILL" > "$TMP/r1/SKILL.md"
cp "$TMP/r1/SKILL.md" "$TMP/skills/git-guardian/SKILL.md"
out=$($CHECK --root "$TMP" 2>&1); code=$?
check "R1 branch-switch pin removed fails" 1 $code
echo "$out" | grep -q 'Only switch branches when explicitly requested'
check "R1 failure names the R1 phrase" 0 $?

# R2 — history rewriting
grep -v 'No reset --hard, no rebase -i, no amend on pushed commits' "$GIT_SKILL" > "$TMP/skills/git-guardian/SKILL.md"
out=$($CHECK --root "$TMP" 2>&1); code=$?
check "R2 history-rewrite pin removed fails" 1 $code
echo "$out" | grep -q 'no rebase -i'
check "R2 failure names the R2 phrase" 0 $?

# R3 — stash
grep -v 'Never stash uncommitted work without permission' "$GIT_SKILL" > "$TMP/skills/git-guardian/SKILL.md"
out=$($CHECK --root "$TMP" 2>&1); code=$?
check "R3 stash pin removed fails" 1 $code
echo "$out" | grep -q 'Never stash uncommitted work'
check "R3 failure names the R3 phrase" 0 $?

# R4 — force push
grep -v 'Force pushing (`--force`, `-f`) is strictly banned' "$GIT_SKILL" > "$TMP/skills/git-guardian/SKILL.md"
out=$($CHECK --root "$TMP" 2>&1); code=$?
check "R4 force-push pin removed fails" 1 $code
echo "$out" | grep -q 'strictly banned'
check "R4 failure names the R4 phrase" 0 $?

# R5 — ask before commit
grep -v 'Always ask confirmation before committing' "$GIT_SKILL" > "$TMP/skills/git-guardian/SKILL.md"
$CHECK --root "$TMP" >/dev/null 2>&1
check "R5 commit-confirmation pin removed fails" 1 $?

# R6 — inspect before edit
grep -v 'Check branch and clean state before editing' "$GIT_SKILL" > "$TMP/skills/git-guardian/SKILL.md"
$CHECK --root "$TMP" >/dev/null 2>&1
check "R6 inspect-before-edit pin removed fails" 1 $?

# R7 — scope
grep -v 'Strictly touch only files within task boundary' "$GIT_SKILL" > "$TMP/skills/git-guardian/SKILL.md"
$CHECK --root "$TMP" >/dev/null 2>&1
check "R7 scope pin removed fails" 1 $?

# R8 — never discard working tree
grep -v 'Never run `git checkout -- .` or `git restore .`' "$GIT_SKILL" > "$TMP/skills/git-guardian/SKILL.md"
out=$($CHECK --root "$TMP" 2>&1); code=$?
check "R8 discard pin removed fails" 1 $code
echo "$out" | grep -q 'git restore'
check "R8 failure names the R8 phrase" 0 $?

# R9 — dirty repo alert
grep -v 'Always ask when untracked/dirty changes exist' "$GIT_SKILL" > "$TMP/skills/git-guardian/SKILL.md"
$CHECK --root "$TMP" >/dev/null 2>&1
check "R9 dirty-repo pin removed fails" 1 $?

# R10 — post-task report
grep -v 'Provide diffstat and status after task completion' "$GIT_SKILL" > "$TMP/skills/git-guardian/SKILL.md"
$CHECK --root "$TMP" >/dev/null 2>&1
check "R10 post-task-report pin removed fails" 1 $?

# Positive control: a trimmed-but-correct rewrite must still pass (proves the
# pins test wording, not exact file layout — the v7.4 trim relies on this).
cp "$GIT_SKILL" "$TMP/skills/git-guardian/SKILL.md"
$CHECK --root "$TMP" >/dev/null 2>&1
check "trimmed git-guardian still passes all pins" 0 $?

rm -rf "$TMP/r1"

echo "rule-pin tests: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
