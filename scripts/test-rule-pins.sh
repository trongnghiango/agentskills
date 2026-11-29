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

echo "rule-pin tests: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
