#!/usr/bin/env bash
# Negative-fixture tests for scripts/lint-skills.py.
# Each case builds a tiny skills tree and proves the lint fails for the right reason,
# so a regex that silently matches nothing cannot look like a pass.
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LINT="python3 $ROOT/scripts/lint-skills.py"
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

mk_fixture() {
  rm -rf "$TMP/repo"
  mkdir -p "$TMP/repo/scripts" "$TMP/repo/skills/good"
  printf 'secretproj\n' > "$TMP/repo/scripts/private-leak-terms.txt"
  cat > "$TMP/repo/skills/good/SKILL.md" <<'EOF'
---
name: good
description: "Use when testing the linter. Do NOT use for production."
metadata:
  version: "1.0.0"
---

# Good skill

Body text.
EOF
}

mk_fixture
$LINT --root "$TMP/repo" >/dev/null 2>&1
check "clean fixture passes" 0 $?

printf '\nsecretproj appears here.\n' >> "$TMP/repo/skills/good/SKILL.md"
$LINT --root "$TMP/repo" >/dev/null 2>&1
check "leaked term fails" 1 $?

mk_fixture
printf '\n[broken](./missing.md)\n' >> "$TMP/repo/skills/good/SKILL.md"
$LINT --root "$TMP/repo" >/dev/null 2>&1
check "broken relative link fails" 1 $?

mk_fixture
printf '\n[ok](./notes.md)\n' >> "$TMP/repo/skills/good/SKILL.md"
printf '# notes\n' > "$TMP/repo/skills/good/notes.md"
$LINT --root "$TMP/repo" >/dev/null 2>&1
check "existing relative link passes" 0 $?

mk_fixture
sed -i '0,/^name: good$/s//name: good\nname: good/' "$TMP/repo/skills/good/SKILL.md"
$LINT --root "$TMP/repo" >/dev/null 2>&1
check "duplicate YAML key fails" 1 $?

mk_fixture
rm "$TMP/repo/scripts/private-leak-terms.txt"
$LINT --root "$TMP/repo" >/dev/null 2>&1
check "missing leak-term list fails" 1 $?

echo "lint fixture tests: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
