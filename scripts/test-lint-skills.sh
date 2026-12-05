#!/usr/bin/env bash
# Negative-fixture tests for scripts/lint-skills.py.
# Each case builds a tiny skills tree and proves the lint fails for the right reason,
# so a regex that silently matches nothing cannot look like a pass.
# expect_msg() asserts exit code AND the expected message substring; an exit-code-only
# assertion is treated as a silent pass.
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

# expect_msg <label> <want-exit-code> <needle-in-output>
# Runs the lint on $TMP/repo, then asserts the exit code and that <needle> appears in
# the combined stdout+stderr. Empty needle = exit code only (used for POS cases).
expect_msg() {
  local label="$1" want="$2" needle="${3:-}" ok=1
  OUT="$($LINT --root "$TMP/repo" 2>&1)"
  CODE=$?
  [ "$CODE" = "$want" ] || ok=0
  if [ -n "$needle" ]; then
    case "$OUT" in
      *"$needle"*) ;;
      *) ok=0 ;;
    esac
  fi
  if [ "$ok" = 1 ]; then
    pass=$((pass + 1))
  else
    echo "FAIL: $label (want exit $want${needle:+, output containing '$needle'}, got exit $CODE)"
    printf '%s\n' "$OUT" | sed 's/^/    /'
    fail=$((fail + 1))
  fi
}

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mk_fixture() {
  rm -rf "$TMP/repo"
  mkdir -p "$TMP/repo/scripts" "$TMP/repo/skills/good"
  printf 'secretproj\n@secret-org\n' > "$TMP/repo/scripts/private-leak-terms.txt"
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

mk_refs() {
  mkdir -p "$TMP/repo/skills/good/references"
}

# Fill skills/good/SKILL.md up to exactly <n> lines.
fill_skill_to() {
  local target="$1" cur
  cur="$(wc -l < "$TMP/repo/skills/good/SKILL.md")"
  while [ "$cur" -lt "$target" ]; do
    printf 'Body line.\n' >> "$TMP/repo/skills/good/SKILL.md"
    cur=$((cur + 1))
  done
}

# --- baseline ----------------------------------------------------------------
mk_fixture
expect_msg "clean fixture passes" 0

mk_fixture
printf '\nsecretproj appears here.\n' >> "$TMP/repo/skills/good/SKILL.md"
expect_msg "leaked term fails" 1 "phát hiện tên dự án riêng tư bị rò rỉ vào bộ skill chung"

mk_fixture
printf '\n[broken](./missing.md)\n' >> "$TMP/repo/skills/good/SKILL.md"
expect_msg "broken relative link fails" 1 "link './missing.md' không tồn tại trong skills/"

mk_fixture
printf '\n[ok](./notes.md)\n' >> "$TMP/repo/skills/good/SKILL.md"
printf '# notes\n' > "$TMP/repo/skills/good/notes.md"
expect_msg "existing relative link passes" 0

mk_fixture
sed -i '0,/^name: good$/s//name: good\nname: good/' "$TMP/repo/skills/good/SKILL.md"
expect_msg "duplicate YAML key fails" 1 "trùng lặp YAML key 'name' trong frontmatter"

mk_fixture
rm "$TMP/repo/scripts/private-leak-terms.txt"
expect_msg "missing leak-term list fails" 1 "thiếu file danh sách từ khoá cấm"

# --- (a) standards/ refs are banned in EVERY skills/**/*.md, not just SKILL.md ---
mk_fixture
mk_refs
printf 'Xem `standards/ENGINEERING_PRINCIPLES.md` để biết chuẩn.\n' > "$TMP/repo/skills/good/references/note.md"
expect_msg "(a) standards/ ref inside references/note.md fails" 1 \
  "skills/good/references/note.md: tham chiếu 'standards/ENGINEERING_PRINCIPLES.md' nằm ngoài skills/"

mk_fixture
mk_refs
printf 'Đọc `references/note.md` trước.\n' >> "$TMP/repo/skills/good/SKILL.md"
printf '# note\n' > "$TMP/repo/skills/good/references/note.md"
expect_msg "(a) legitimate references/note.md ref passes" 0

# --- (b) local refs inside nested files: skill-root-relative then file-relative ---
mk_fixture
mk_refs
printf 'Xem `references/missing.md` để biết thêm.\n' > "$TMP/repo/skills/good/references/note.md"
expect_msg "(b) missing references/ ref inside references/note.md fails" 1 \
  "skills/good/references/note.md: đường dẫn nội bộ không tồn tại trong skills/: 'references/missing.md'"

mk_fixture
mk_refs
printf '# note\n' > "$TMP/repo/skills/good/references/note.md"
printf 'Đọc `references/note.md` (skill-root) trước.\n' > "$TMP/repo/skills/good/references/other.md"
expect_msg "(b) skill-root-relative ref from nested file passes" 0

mk_fixture
mk_refs
printf '# note\n' > "$TMP/repo/skills/good/references/note.md"
printf 'Đọc `./note.md` (file-relative) trước.\n' > "$TMP/repo/skills/good/references/other.md"
expect_msg "(b) ./file-relative ref from nested file passes" 0

# --- (c) escapes out of skills/ fail, sibling-skill ../ refs pass -------------
mk_fixture
mk_refs
printf '# note\n' > "$TMP/repo/skills/good/references/note.md"
printf 'Đọc `../../scripts/private-leak-terms.txt` để hack.\n' > "$TMP/repo/skills/good/references/evil.md"
expect_msg "(c) escaping ../../scripts ref fails" 1 \
  "đường dẫn nội bộ trỏ ra ngoài skills/: '../../scripts/private-leak-terms.txt'"

mk_fixture
mk_refs
mkdir -p "$TMP/repo/skills/good2/references"
printf '# x\n' > "$TMP/repo/skills/good2/references/x.md"
printf 'Xem `../good2/references/x.md`.\n' > "$TMP/repo/skills/good/references/note.md"
expect_msg "(c) sibling-skill ../good2/references/x.md passes" 0

mk_fixture
mk_refs
printf 'outside\n' > "$TMP/outside-target.md"
ln -s "$TMP/outside-target.md" "$TMP/repo/skills/good/references/evil.md"
printf 'Xem `references/evil.md`.\n' >> "$TMP/repo/skills/good/SKILL.md"
expect_msg "(c) symlink pointing outside skills/ fails" 1 \
  "đường dẫn nội bộ trỏ ra ngoài skills/: 'references/evil.md'"

# --- (d) leak terms starting with a special character stay boundary-aware -----
mk_fixture
printf '\nimport "@secret-org/pkg"\n' >> "$TMP/repo/skills/good/SKILL.md"
expect_msg "(d) '@secret-org' leak term is detected" 1 \
  "skills/good/SKILL.md: phát hiện tên dự án riêng tư bị rò rỉ"

mk_fixture
printf '\nAllowed: x@secret-org and @secret-orgx are different tokens.\n' >> "$TMP/repo/skills/good/SKILL.md"
expect_msg "(d) x@secret-org / @secret-orgx do not match" 0

# --- (e) soft 150-line threshold warns without changing the exit code --------
mk_fixture
fill_skill_to 151
expect_msg "(e) 151-line SKILL.md warns but passes" 0 \
  "warn: skills/good/SKILL.md: 151 dòng > 150 (cân nhắc tách sang references/)"

mk_fixture
fill_skill_to 100
$LINT --root "$TMP/repo" > "$TMP/out.txt" 2>&1
check "(e) 100-line SKILL.md emits no warn" 0 "$(grep -c '^warn:' "$TMP/out.txt")"

# --- (f) hard 300-line ceiling stays an error --------------------------------
mk_fixture
fill_skill_to 301
expect_msg "(f) 301-line SKILL.md fails" 1 "> 300 (tách bớt sang references/)"

# --- (g) non-ASCII path segments are scanned, not silently skipped -----------
# An ASCII-only path regex would never match `references/ghi-chú.md`, so a ref to a
# nonexistent Unicode file would pass. That is a silent pass; these cases pin it shut.
mk_fixture
mkdir -p "$TMP/repo/skills/good/references"
printf 'Xem `references/ghi-chú.md`.\n' > "$TMP/repo/skills/good/references/note.md"
expect_msg "(g) missing unicode-named ref fails" 1 \
  "đường dẫn nội bộ không tồn tại trong skills/: 'references/ghi-chú.md'"

mk_fixture
mkdir -p "$TMP/repo/skills/good/references"
printf '# ghi chú\n' > "$TMP/repo/skills/good/references/ghi-chú.md"
printf 'Xem `references/ghi-chú.md`.\n' > "$TMP/repo/skills/good/references/note.md"
expect_msg "(g) existing unicode-named ref passes" 0

mk_fixture
mkdir -p "$TMP/repo/skills/good/references"
printf 'Xem `standards/Nguyên-tắc.md`.\n' > "$TMP/repo/skills/good/references/note.md"
expect_msg "(g) unicode standards/ ref is still banned" 1 \
  "tham chiếu 'standards/Nguyên-tắc.md' nằm ngoài skills/"

# A ref containing a space cannot resolve, but the scanner must still see the path
# shape and report it rather than skipping the line entirely.
mk_fixture
mkdir -p "$TMP/repo/skills/good/references"
printf 'Xem `references/my-note.md`.\n' > "$TMP/repo/skills/good/references/note.md"
printf '# ok\n' > "$TMP/repo/skills/good/references/my-note.md"
expect_msg "(g) ASCII hyphenated ref with existing target passes" 0

# --- (h) `./` and `../` refs resolve from the FILE's directory, not the skill root -----
# `../../beta/references/target.md` inside skills/alpha/references/from.md is a valid
# sibling-skill reference. Joining it to the owning root (skills/alpha) instead produced
# skills/alpha/../../beta/..., which escapes skills/ and raised a false `dot-escape`.
mk_two_skill_fixture() {
  rm -rf "$TMP/repo"
  mkdir -p "$TMP/repo/scripts" \
           "$TMP/repo/skills/alpha/references" \
           "$TMP/repo/skills/beta/references"
  printf 'secretproj\n' > "$TMP/repo/scripts/private-leak-terms.txt"
  for s in alpha beta; do
    cat > "$TMP/repo/skills/$s/SKILL.md" <<EOF
---
name: $s
description: "Use when testing $s. Do NOT use for production."
metadata:
  version: "1.0.0"
---

# $s
EOF
  done
  printf '# target\n' > "$TMP/repo/skills/beta/references/target.md"
}

mk_two_skill_fixture
printf 'Xem `../../beta/references/target.md`.\n' > "$TMP/repo/skills/alpha/references/from.md"
expect_msg "(h) valid ../../ sibling-skill ref passes" 0

mk_two_skill_fixture
printf '# repo readme\n' > "$TMP/repo/README.md"
printf 'Xem `../../../README.md`.\n' > "$TMP/repo/skills/alpha/references/from.md"
expect_msg "(h) ../../../ that escapes skills/ still fails even when the target exists" 1 \
  "đường dẫn nội bộ trỏ ra ngoài skills/: '../../../README.md'"

mk_two_skill_fixture
printf 'Xem `../../beta/references/missing.md`.\n' > "$TMP/repo/skills/alpha/references/from.md"
expect_msg "(h) ../../ to a nonexistent file still fails" 1 \
  "đường dẫn nội bộ không tồn tại trong skills/: '../../beta/references/missing.md'"

mk_two_skill_fixture
printf '# note\n' > "$TMP/repo/skills/alpha/references/note.md"
printf 'Xem `./note.md`.\n' > "$TMP/repo/skills/alpha/references/from.md"
expect_msg "(h) ./ ref relative to the file directory passes" 0

mk_two_skill_fixture
printf 'Xem `./missing.md`.\n' > "$TMP/repo/skills/alpha/references/from.md"
expect_msg "(h) ./ to a nonexistent file fails" 1 \
  "đường dẫn nội bộ không tồn tại trong skills/: './missing.md'"

# A symlink still wins over the relaxed resolution: the path exists but leaves skills/.
mk_two_skill_fixture
mkdir -p "$TMP/repo/outside"
printf 'secret\n' > "$TMP/repo/outside/secret.md"
ln -s "$TMP/repo/outside/secret.md" "$TMP/repo/skills/alpha/references/link.md"
printf 'Xem `./link.md`.\n' > "$TMP/repo/skills/alpha/references/from.md"
expect_msg "(h) ./ symlink escaping skills/ fails" 1 \
  "đường dẫn nội bộ trỏ ra ngoài skills/: './link.md'"

echo "lint fixture tests: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
