#!/usr/bin/env bash
# Negative-fixture tests for scripts/sync-facts.mjs.
#
# The rewrite path used to splice each match using the pre-edit offset while iterating
# left-to-right. When a number changed width ("9" -> "15") and appeared more than once in
# the same file, every later offset was stale and the text after the match was corrupted:
#   'Dòng 1: Bộ 9 skill... Dòng 2: Bộ 9 skill mạnh.'
#   -> 'Dòng 1: Bộ 15 skill... Dòng 2:Bộ 15 skilll mạnh.'
# This suite pins that shut: it rewrites a fixture with >= 2 width-changing matches on one
# line and asserts the surrounding text survives byte-for-byte.
#
# Uses --root against throwaway repo copies; the real checkout is never written.
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SYNC="node $ROOT/scripts/sync-facts.mjs"
pass=0
fail=0

check() {
  local label="$1" want="$2" got="$3"
  if [ "$want" = "$got" ]; then pass=$((pass + 1)); else
    echo "FAIL: $label (want $want, got $got)"
    fail=$((fail + 1))
  fi
}

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# A usable --root must be a complete repo copy: facts() shells out to run-evals,
# check-rule-pins and test-state-manager, and the latter drives init-workflow.js and
# enable-intake.py against templates/ and runtime-templates/. Copying the whole tree
# (minus VCS/scratch dirs) keeps the fixture honest and self-maintaining.
mk_repo() {
  rm -rf "$TMP/repo"
  mkdir -p "$TMP/repo"
  ( cd "$ROOT" && tar -c --exclude=.git --exclude=.research --exclude=node_modules . ) \
    | ( cd "$TMP/repo" && tar -x )
}

real_skills() { ls -d "$ROOT"/skills/*/ | wc -l | tr -d ' '; }
REAL="$(real_skills)"

# --- (1) width-changing rewrite with TWO matches on the same line -----------------
# '9' -> the real skill count (two digits or more today). The text between and after the
# matches must be untouched: this is the exact corruption the old loop produced.
mk_repo
printf 'Dòng 1: Bộ 9 skill... Dòng 2: Bộ 9 skill mạnh.\n' > "$TMP/repo/README.md"
$SYNC --root "$TMP/repo" >/dev/null 2>&1
check "multi-match width change exits 0" 0 $?
check "first match rewritten to the real count" \
  "Dòng 1: Bộ $REAL skill... Dòng 2: Bộ $REAL skill mạnh." "$(cat "$TMP/repo/README.md")"
# Byte-level invariants: no doubled letters, no swallowed spaces, no leftover '9'.
check "no corrupted tail (no 'skilll')" 0 "$(grep -c 'skilll' "$TMP/repo/README.md")"
check "no swallowed space ('Dòng 2:Bộ')" 0 "$(grep -c 'Dòng 2:Bộ' "$TMP/repo/README.md")"
check "no stale digit left behind" 0 "$(grep -c 'Bộ 9' "$TMP/repo/README.md")"
check "rewrite happened exactly twice" 2 "$(grep -o "Bộ $REAL skill" "$TMP/repo/README.md" | wc -l | tr -d ' ')"

# --- (2) three matches, mixed widths, other words on the line --------------------
mk_repo
printf 'a Bộ 9 skill b Bộ 9 skill c Bộ 9 skill d\n' > "$TMP/repo/README.md"
$SYNC --root "$TMP/repo" >/dev/null 2>&1
check "three-match rewrite exits 0" 0 $?
check "three matches keep separators intact" \
  "a Bộ $REAL skill b Bộ $REAL skill c Bộ $REAL skill d" "$(cat "$TMP/repo/README.md")"

# --- (3) same file, two DIFFERENT rules that both change width -------------------
# README carries both `Bộ N skill` and `# Lint N skills`; both must land correctly.
mk_repo
printf 'Bộ 9 skill và # Lint 9 skills.\n' > "$TMP/repo/README.md"
$SYNC --root "$TMP/repo" >/dev/null 2>&1
check "two different rules on one line exit 0" 0 $?
check "both rules rewritten without corruption" \
  "Bộ $REAL skill và # Lint $REAL skills." "$(cat "$TMP/repo/README.md")"

# --- (4) idempotence: a second run must not change a single byte ----------------
mk_repo
printf 'Dòng 1: Bộ 9 skill... Dòng 2: Bộ 9 skill mạnh.\n' > "$TMP/repo/README.md"
$SYNC --root "$TMP/repo" >/dev/null 2>&1
cp "$TMP/repo/README.md" "$TMP/after-first.md"
$SYNC --root "$TMP/repo" >/dev/null 2>&1
cmp -s "$TMP/repo/README.md" "$TMP/after-first.md"
check "second sync is byte-identical (no churn)" 0 $?

# --- (5) --check reports drift WITHOUT writing ---------------------------------
mk_repo
printf 'Dòng 1: Bộ 9 skill... Dòng 2: Bộ 9 skill mạnh.\n' > "$TMP/repo/README.md"
cp "$TMP/repo/README.md" "$TMP/before-check.md"
$SYNC --root "$TMP/repo" --check >/dev/null 2>&1
code=$?
cmp -s "$TMP/repo/README.md" "$TMP/before-check.md"
check "--check never writes to the doc" 0 $?
check "--check exits non-zero on drift" 1 $code

# --- (6) a doc that states no required number must fail loudly ------------------
mk_repo
printf 'No numbers at all here.\n' > "$TMP/repo/docs/handoff/latest.md"
printf '15 skills | 85 eval cases | ~1454 catalog tokens | 123 runtime assertions | 21 rule pins\n' > "$TMP/repo/SKILL_THEME.md"
out=$($SYNC --root "$TMP/repo" --check 2>&1)
code=$?
check "doc missing a required fact fails" 1 $code
echo "$out" | grep -q 'ERROR\[missing-'
check "missing-fact failure names the missing fact" 0 $?

# --- (7) bogus --root fails instead of reporting a healthy repo ------------------
$SYNC --root "$TMP/definitely-not-a-repo" --check >/dev/null 2>&1
check "bogus --root exits non-zero" 1 $?
mkdir -p "$TMP/emptyroot"
$SYNC --root "$TMP/emptyroot" --check >/dev/null 2>&1
check "missing scripts root exits non-zero" 1 $?

echo "sync-facts tests: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
