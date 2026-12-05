#!/usr/bin/env bash
# Tests for runtime-templates/state-manager.js (full + lite profiles). Uses a temp dir only.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

pass=0; fail=0
check() { # name expected_code actual_code
  if [ "$2" = "$3" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL: $1 (expected $2, got $3)"; fi
}
state_is() { # name feature expected_state
  local file=".agents/memory/features/$2.json"
  [ "$2" = "default" ] && file=".agents/memory/state.json"
  node -e 'const s=require(process.argv[1]);process.exit(s.current_state===process.argv[2]?0:1)' "$PWD/$file" "$3"
  check "$1" 0 $?
}
setup() { # profile-file
  rm -rf "$TMP/proj"; mkdir -p "$TMP/proj/.agents/config" "$TMP/proj/.agents/scripts"
  cd "$TMP/proj" || exit 1
  cp "$ROOT/runtime-templates/$1" .agents/config/workflow.json
  cp "$ROOT/runtime-templates/state-manager.js" .agents/scripts/state-manager.js
}
sm() { node .agents/scripts/state-manager.js "$@" >/dev/null 2>&1; }

# ---------- full profile ----------
setup workflow.json
F="--feature auth"

sm update --proposal INIT $F;                         check "INIT creates feature state" 0 $?
sm update --proposal EXECUTE_BE $F;                   check "invalid proposal from DESIGN_NEEDED" 1 $?
sm update --proposal PLAN_COMPLEX $F;                 check "plan complex" 0 $?
sm update --proposal APPROVE $F;                      check "human gate without quote is refused" 4 $?
state_is "state unchanged after refused approval" auth ADR_GATE
sm update --proposal APPROVE $F --approved-by-user "ok, duyệt ADR"; check "human gate with quote passes" 0 $?
grep -q '"user_reply":"ok, duyệt ADR"' .agents/memory/approvals.log; check "approval appended to audit log" 0 $?

sm update --proposal EXECUTE_BE $F;                   check "execute backend" 0 $?
state_is "backend goes to TEST_GATE (no bypass)" auth TEST_GATE
sm update --proposal PASS $F;                         check "PASS without runs refused" 2 $?
sm update --proposal PASS $F --evidence x.json;       check "--evidence rejected" 2 $?
sm test --phase red --cmd "true" $F;                  check "RED that passes is refused" 3 $?
sm test --phase red --cmd "exit 1" $F;                check "RED without expect refused in full" 2 $?
sm test --phase red --cmd "echo 'boom'; exit 1" $F --expect "1 failed"; check "RED expect mismatch refused" 3 $?
sm test --phase red --cmd "exit 127" $F --expect x;   check "RED infrastructure exit refused" 3 $?
sm test --phase red --cmd "echo '1 failed'; exit 1" $F --expect "1 failed"; check "RED that fails with expect is recorded" 0 $?
sm update --proposal PASS $F;                         check "PASS with RED only refused" 2 $?
sm test --phase green --cmd "false" $F;               check "GREEN that fails is refused" 3 $?
sm test --phase green --cmd "echo '12 passed'" $F;    check "GREEN recorded" 0 $?
sm update --proposal PASS $F --dry-run;               check "dry-run PASS ok" 0 $?
state_is "dry-run did not write" auth TEST_GATE
sm note --decision "chose lite profile" --why "small repo" --evidence "file.js:12" --result logged $F; check "note appends decision trail" 0 $?
grep -q "chose lite profile" .agents/memory/decisions.tsv; check "decision trail has row" 0 $?
sm note --decision "=SUM(A1)" $F; check "note accepts formula-looking text" 0 $?
grep -q "'=SUM(A1)" .agents/memory/decisions.tsv; check "formula prefix neutralized" 0 $?
sm update --proposal PASS $F --cases "isolation; happy path"; check "PASS with script-run RED+GREEN" 0 $?
node -e 's=require("./.agents/memory/features/auth.json");process.exit(s.last_evidence.red.exit_code===1&&s.last_evidence.cases.length===2&&Object.keys(s.test_runs).length===0?0:1)'
check "evidence stored, runs consumed" 0 $?
node -e 's=require("./.agents/memory/features/auth.json");process.exit(Array.isArray(s.evidence_history)&&s.evidence_history.length===1?0:1)'
check "evidence history keeps past stages" 0 $?
ls .agents/memory/test-runs/auth-green-*.log >/dev/null 2>&1; check "raw test log written" 0 $?

sm update --proposal SUCCESS_WITH_UI $F;              check "review gate needs approval" 4 $?
sm update --proposal SUCCESS_WITH_UI $F --approved-by-user "LGTM"; check "review approved" 0 $?
sm update --proposal APPROVE $F --approved-by-user "làm FE đi"; check "BE->FE approved" 0 $?
state_is "FE work returns to LOCKED_DECISION" auth LOCKED_DECISION
sm update --proposal EXECUTE_FE $F;                   check "execute FE" 0 $?
sm test --phase green --cmd "true" $F;                check "GREEN without RED" 0 $?
sm update --proposal PASS $F --skip-red "pure styling";        check "skip-red without approval refused" 4 $?
sm update --proposal PASS $F --skip-red "pure styling" --approved-by-user "ok bỏ RED"; check "skip-red with approval" 0 $?
sm update --proposal APPROVE $F --approved-by-user "ok"; check "review FE" 0 $?
sm update --proposal PROPOSE_DEPLOY $F;               check "propose deploy" 0 $?
sm update --proposal APPROVE $F;                      check "deploy gate refused without quote" 4 $?

# feature isolation + ops path cannot skip DEPLOYMENT_GATE
sm update --proposal PLAN_PATCH --feature billing;    check "second feature independent" 0 $?
sm update --proposal EXECUTE_OPS --feature billing;   check "ops from locked decision" 0 $?
state_is "ops lands on DEPLOYMENT_GATE" billing DEPLOYMENT_GATE
state_is "auth untouched by billing" auth DEPLOYMENT_GATE
sm list;                                              check "list works" 0 $?
sm update --proposal INIT --feature "../evil";        check "path traversal slug refused" 1 $?

# retries -> BLOCKED -> resume needs approval
sm update --proposal INIT --feature retry
sm update --proposal PLAN_PATCH --feature retry
for _ in 1 2 3; do sm update --proposal FAILURE --feature retry; done
state_is "3 failures -> BLOCKED" retry BLOCKED
sm update --proposal RESUME_PATCH --feature retry --reset-retries; check "resume needs approval" 4 $?
sm update --proposal RESUME_PATCH --feature retry --reset-retries --approved-by-user "thử lại"; check "resume with approval" 0 $?

# legacy default (no --feature) still works
sm update --proposal INIT;                            check "legacy default state" 0 $?
state_is "legacy state.json used" default DESIGN_NEEDED

# ---------- lite profile ----------
setup workflow.lite.json
sm update --proposal INIT;                            check "lite init" 0 $?
state_is "lite starts IN_PROGRESS" default IN_PROGRESS
sm update --proposal READY_FOR_TEST;                  check "lite to test gate" 0 $?
sm test --phase red --cmd "exit 1"; sm test --phase green --cmd "true"
sm update --proposal PASS;                            check "lite PASS" 0 $?
sm update --proposal APPROVE --approved-by-user "xong"; check "lite completion" 0 $?
state_is "lite archived" default READY_TO_ARCHIVE

# ---------- init-workflow.js bootstrapper ----------
rm -rf "$TMP/initproj" && mkdir -p "$TMP/initproj"
node "$ROOT/scripts/init-workflow.js" "$TMP/initproj" --profile lite >/dev/null 2>&1
check "init-workflow lite exits 0" 0 $?
node "$ROOT/scripts/init-workflow.js" "$TMP/initproj" --profile full >/dev/null 2>&1
check "init-workflow idempotent re-run exits 0" 0 $?
cnt="$(grep -c 'ka:intake-rule:start' "$TMP/initproj/AGENTS.md")"
check "AGENTS.md intake block not duplicated" 1 "$cnt"
cnt="$(grep -c 'ka:git-rule:start' "$TMP/initproj/AGENTS.md")"
check "AGENTS.md git rule block not duplicated" 1 "$cnt"
cnt="$(grep -c 'ka:gate-rule:start' "$TMP/initproj/AGENTS.md")"
check "AGENTS.md gate rule block not duplicated" 1 "$cnt"
grep -q 'state-manager.js' "$TMP/initproj/AGENTS.md"
check "AGENTS.md gate rule activates state-manager" 0 $?

# ---------- enable-intake.py upsert ----------
# Mọi thứ chỉ ghi trong $TMP; không bao giờ chạm vào repo.
# ENABLE_INTAKE_COPY trỏ tới một bản khác của script khi cần chứng minh test không vacuous.
EI_CMD="${ENABLE_INTAKE_COPY:-$ROOT/scripts/enable-intake.py}"
EI_START='<!-- ka:intake-rule:start -->'
EI_END='<!-- ka:intake-rule:end -->'
EI_TMP="$TMP/eitest"
mkdir -p "$EI_TMP"
ei() { python3 "$EI_CMD" "$@"; }
size_of() { stat -c%s "$1" 2>/dev/null || echo 0; }
marker_line() { grep -n -F -m1 "$1" "$2" | cut -d: -f1; }
# Cắt đúng phần [0, marker_start) và (marker_end, EOF] để so byte.
ei_prefix() { head -n "$(( $(marker_line "$EI_START" "$1") - 1 ))" "$1"; }
ei_suffix() { tail -n "+$(( $(marker_line "$EI_END" "$1") + 1 ))" "$1"; }
ei_block() { sed -n "/ka:intake-rule:start/,/ka:intake-rule:end/p" "$1"; }

# (a) user content trên/dưới marker sống sót qua 3 lần chạy, byte-for-byte
P="$EI_TMP/preserve"; mkdir -p "$P/.agents"
cat > "$P/AGENTS.md" <<'EOF'
# Dự án mẫu — ghi chú tiếng Việt

Quy ước: giữ nguyên dấu tiếng Việt (ổn định, đúng đắn) và khoảng trắng cuối dòng.   
Đừng chạm vào phần này.

```bash
echo "khối code có dấu  —  giữ nguyên"   
<!-- ka:other-rule:start -->
```

<!-- ka:other-rule:end -->
Dòng cuối trước marker.   
EOF
cp "$P/AGENTS.md" "$EI_TMP/p-original.md"
sz_original=$(size_of "$EI_TMP/p-original.md")
ei "$P" >/dev/null 2>&1
check "enable-intake append exits 0" 0 $?
r1=$(ei "$P" >/dev/null 2>&1; echo $?)
r2=$(ei "$P" >/dev/null 2>&1; echo $?)
r3=$(ei "$P" >/dev/null 2>&1; echo $?)
ei "$P" > "$EI_TMP/run-1.out" 2>&1
check "rerun 1 exits 0" 0 "$r1"
check "rerun 2 exits 0" 0 "$r2"
check "rerun 3 exits 0" 0 "$r3"
ei_prefix "$P/AGENTS.md" > "$EI_TMP/first-prefix.txt"
# Block được ngăn cách bằng đúng MỘT dòng trống: bỏ dòng trống đó phải ra đúng byte gốc.
sed '$d' "$EI_TMP/first-prefix.txt" | cmp -s - "$EI_TMP/p-original.md"
check "first append keeps every original byte (one blank separator line)" 0 $?
check "user content byte size still matches after append" "$sz_original" "$(size_of "$EI_TMP/p-original.md")"
ei_prefix "$P/AGENTS.md" > "$EI_TMP/now-prefix.txt"
cmp -s "$EI_TMP/first-prefix.txt" "$EI_TMP/now-prefix.txt"
check "prefix above START identical byte-for-byte after 3 reruns" 0 $?
check "prefix byte size stable after 3 reruns" "$(size_of "$EI_TMP/first-prefix.txt")" "$(size_of "$EI_TMP/now-prefix.txt")"
check "unicode prefix still contains Vietnamese" "yes" "$(grep -q 'dấu tiếng Việt' "$EI_TMP/now-prefix.txt" && echo yes || echo no)"
check "trailing spaces in prefix survive" "yes" "$(grep -q 'cuối dòng\.   $' "$EI_TMP/now-prefix.txt" && echo yes || echo no)"
ei_suffix "$P/AGENTS.md" > "$EI_TMP/now-suffix.txt"
check "append adds nothing below the END marker" 0 "$(size_of "$EI_TMP/now-suffix.txt")"
cp "$P/AGENTS.md" "$EI_TMP/after-3-reruns.md"
ei "$P" >/dev/null 2>&1
cmp -s "$P/AGENTS.md" "$EI_TMP/after-3-reruns.md"
check "a 4th rerun does not change one byte" 0 $?

# (b) init-workflow rồi enable-intake (và ngược lại) -> cùng một block
B1="$EI_TMP/order-init-first"; B2="$EI_TMP/order-enable-first"
mkdir -p "$B1" "$B2"
node "$ROOT/scripts/init-workflow.js" "$B1" --profile lite >/dev/null 2>&1
check "init-workflow on fresh target exits 0" 0 $?
ei "$B1" >/dev/null 2>&1
check "enable-intake after init-workflow exits 0" 0 $?
node "$ROOT/scripts/init-workflow.js" "$B2" --profile lite >/dev/null 2>&1
ei "$B2" >/dev/null 2>&1
ei "$B2" >/dev/null 2>&1
check "enable-intake twice on init target exits 0" 0 $?
ei_block "$B1/AGENTS.md" > "$EI_TMP/block-init-first.txt"
ei_block "$B2/AGENTS.md" > "$EI_TMP/block-enable-first.txt"
cmp -s "$EI_TMP/block-init-first.txt" "$EI_TMP/block-enable-first.txt"
check "intake block byte-identical regardless of run order" 0 $?
check "init-first has exactly one START marker" 1 "$(grep -c 'ka:intake-rule:start' "$B1/AGENTS.md")"
check "enable-first has exactly one END marker" 1 "$(grep -c 'ka:intake-rule:end' "$B2/AGENTS.md")"
grep -q 'already up to date:' "$EI_TMP/run-1.out"
check "rerun reports already up to date (not already enabled)" 0 $?
grep -q 'already enabled' "$EI_TMP/run-1.out" && el=yes || el=no
check "rerun never says the old 'already enabled' wording" no "$el"

# (c) snippet drift: snippet cập nhật thì block cũ được thay, user content giữ nguyên
D="$EI_TMP/drift"; mkdir -p "$D/.agents"
cp "$ROOT/templates/AGENTS.md.snippet" "$EI_TMP/snippet-updated.md"
printf 'Đầu file — giữ nguyên.  \n\n<!-- ka:intake-rule:start -->\n## Intake Rule (always active)\n\n- bullet CŨ cần bị thay  \n<!-- ka:intake-rule:end -->\n\nCuối file — cũng giữ nguyên.  \n' > "$D/AGENTS.md"
ei_prefix "$D/AGENTS.md" > "$EI_TMP/drift-prefix.txt"
ei_suffix "$D/AGENTS.md" > "$EI_TMP/drift-suffix.txt"
cp "$D/AGENTS.md" "$EI_TMP/drift-before.md"
# thêm bullet mới vào snippet copy, ngay trước END marker
python3 - "$EI_TMP/snippet-updated.md" <<'PY'
import sys
p = sys.argv[1]
t = open(p, encoding="utf-8").read()
t = t.replace("<!-- ka:intake-rule:end -->", "- bullet MỚI từ snippet  \n<!-- ka:intake-rule:end -->", 1)
open(p, "w", encoding="utf-8", newline="").write(t)
PY
ei "$D" --snippet "$EI_TMP/snippet-updated.md" --dry-run > "$EI_TMP/drift-dry.out" 2>&1
check "dry-run on stale block exits 0" 0 $?
cmp -s "$D/AGENTS.md" "$EI_TMP/drift-before.md"
check "dry-run on stale block writes nothing" 0 $?
grep -q 'would update .* lines between markers in ' "$EI_TMP/drift-dry.out"
check "dry-run says it would update lines between markers" 0 $?
ei "$D" --snippet "$EI_TMP/snippet-updated.md" > "$EI_TMP/drift.out" 2>&1
check "stale block update exits 0" 0 $?
grep -q "^updated: " "$EI_TMP/drift.out"
check "stale block reports updated: <path>" 0 $?
check "stale bullet removed" 0 "$(grep -c 'bullet CŨ cần bị thay' "$D/AGENTS.md")"
check "new snippet bullet inserted" 1 "$(grep -c 'bullet MỚI từ snippet' "$D/AGENTS.md")"
ei_prefix "$D/AGENTS.md" > "$EI_TMP/drift-now-prefix.txt"
ei_suffix "$D/AGENTS.md" > "$EI_TMP/drift-now-suffix.txt"
cmp -s "$EI_TMP/drift-prefix.txt" "$EI_TMP/drift-now-prefix.txt"
check "drift update keeps prefix above marker byte-for-byte" 0 $?
cmp -s "$EI_TMP/drift-suffix.txt" "$EI_TMP/drift-now-suffix.txt"
check "drift update keeps suffix below marker byte-for-byte" 0 $?
ei "$D" --snippet "$EI_TMP/snippet-updated.md" > "$EI_TMP/drift-rerun.out" 2>&1
check "second drift run exits 0" 0 $?
grep -q 'already up to date:' "$EI_TMP/drift-rerun.out"
check "second drift run reports already up to date" 0 $?

# (d) already up to date: chạy 2 lần, lần 2 không đổi byte nào
U="$EI_TMP/uptodate"; mkdir -p "$U"
ei "$U" >/dev/null 2>&1
check "fresh project enabled exits 0" 0 $?
cp "$U/AGENTS.md" "$EI_TMP/u-before.md"
sz_before=$(size_of "$U/AGENTS.md")
ei "$U" > "$EI_TMP/u-second.out" 2>&1
check "second run exits 0" 0 $?
grep -q "^already up to date: " "$EI_TMP/u-second.out"
check "second run prints exactly the already-up-to-date reason" 0 $?
cmp -s "$U/AGENTS.md" "$EI_TMP/u-before.md"
check "second run leaves AGENTS.md byte-identical" 0 $?
check "second run does not grow the file" "$sz_before" "$(size_of "$U/AGENTS.md")"
ei "$U" --dry-run > "$EI_TMP/u-dry.out" 2>&1
check "dry-run on current block exits 0" 0 $?
grep -q "^would leave unchanged: " "$EI_TMP/u-dry.out"
check "dry-run on current block says would leave unchanged" 0 $?
cmp -s "$U/AGENTS.md" "$EI_TMP/u-before.md"
check "dry-run after uptodate writes nothing" 0 $?
grep -q 'warning: .*/\.agents missing' "$EI_TMP/u-second.out"
check "missing .agents warning still printed" 0 $?
# append case: dry-run không ghi, file mới chỉ được tạo khi thật sự chạy
A="$EI_TMP/append"; mkdir -p "$A"
ei "$A" --dry-run > "$EI_TMP/a-dry.out" 2>&1
check "dry-run append on empty target exits 0" 0 $?
[ -f "$A/AGENTS.md" ]
check "dry-run append creates no file" 1 $?
grep -q "^would append [0-9][0-9]* lines to " "$EI_TMP/a-dry.out"
check "dry-run append says would append N lines" 0 $?
ei "$A" >/dev/null 2>&1
check "append on empty target exits 0" 0 $?
head -c 13 "$A/AGENTS.md" > "$EI_TMP/a-head.txt"
check "empty target gets AGENTS.md title first" "# AGENTS.md" "$(cat "$EI_TMP/a-head.txt")"
grep -q '^# AGENTS.md$' "$A/AGENTS.md"
check "appended file starts with the heading line" 0 $?
# non-directory target vẫn là exit 2 + không tạo file
ei "$EI_TMP/does-not-exist" >/dev/null 2>&1
check "non-directory target exits 2" 2 $?

# (e) marker hỏng -> exit 3, file không đổi byte nào
for bad in "start-only" "end-only" "end-before-start"; do
  BD="$EI_TMP/broken-$bad"; mkdir -p "$BD"
  case "$bad" in
    start-only)      printf 'nội dung người dùng  \n\n<!-- ka:intake-rule:start -->\n## Intake Rule\n' > "$BD/AGENTS.md" ;;
    end-only)        printf 'nội dung người dùng  \n\n<!-- ka:intake-rule:end -->\n' > "$BD/AGENTS.md" ;;
    end-before-start) printf '<!-- ka:intake-rule:end -->\nuser\n<!-- ka:intake-rule:start -->\n' > "$BD/AGENTS.md" ;;
  esac
  cp "$BD/AGENTS.md" "$EI_TMP/broken-$bad.before"
  ei "$BD" > /dev/null 2> "$EI_TMP/broken-$bad.err"
  check "broken markers ($bad) exit 3" 3 $?
  cmp -s "$BD/AGENTS.md" "$EI_TMP/broken-$bad.before"
  check "broken markers ($bad) leave file untouched" 0 $?
  grep -q 'broken markers' "$EI_TMP/broken-$bad.err"
  check "broken markers ($bad) explain the reason on stderr" 0 $?
done
# snippet thiếu marker -> exit 3, không đụng file
SB="$EI_TMP/bad-snippet"; printf '# no markers here\n' > "$SB.md"
SD="$EI_TMP/snippet-broken"; mkdir -p "$SD"
cp "$EI_TMP/u-before.md" "$SD/AGENTS.md"
cp "$SD/AGENTS.md" "$EI_TMP/snippet-broken.before"
ei "$SD" --snippet "$SB.md" > /dev/null 2> "$EI_TMP/snippet-broken.err"
check "snippet without markers exits 3" 3 $?
cmp -s "$SD/AGENTS.md" "$EI_TMP/snippet-broken.before"
check "snippet without markers leaves target untouched" 0 $?
grep -q 'missing the intake section markers' "$EI_TMP/snippet-broken.err"
check "snippet without markers explains the reason on stderr" 0 $?

# (f) --snippet mặc định trùng templates/AGENTS.md.snippet (không cần cờ)
NA="$EI_TMP/default-snippet"; mkdir -p "$NA"
ei "$NA" >/dev/null 2>&1
ei_block "$NA/AGENTS.md" > "$EI_TMP/block-default-snippet.txt"
ei_block "$ROOT/templates/AGENTS.md.snippet" > "$EI_TMP/block-repo-snippet.txt"
cmp -s "$EI_TMP/block-default-snippet.txt" "$EI_TMP/block-repo-snippet.txt"
check "default --snippet copies the repo template block verbatim" 0 $?

echo "state-manager tests: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
