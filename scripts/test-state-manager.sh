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

# ---------- pickup: cold-start resume verdicts + disaster recovery ----------
# A fresh session must learn mechanically whether it may write (CLEAN_MATCH),
# must catch up first (FORWARD_DRIFT), or must stop and repair (DIVERGED).
# Every fixture here is a throwaway git repo under $TMP: the real repo is never
# touched, recovery always goes through `git restore --source=<handoff_head>`,
# and `git reset --hard` is never used (git-guardian R2/R8).
if ! command -v git >/dev/null 2>&1; then
  echo "WARN: git not found — skipping pickup verdict tests"
else
  GR="$TMP/pickup-proj"
  gsetup() {
    rm -rf "$GR"
    mkdir -p "$GR/.agents/scripts" "$GR/.agents/memory/features" "$GR/docs/handoff" \
             "$GR/src/a" "$GR/src/b" "$GR/src/c" "$GR/src/d"
    cd "$GR" || exit 1
    git init -q .
    git config user.email "state-manager-test@example.com"
    git config user.name "state-manager test"
    git config commit.gpgsign false
    cp "$ROOT/runtime-templates/state-manager.js" .agents/scripts/state-manager.js
    for m in a:one b:two c:three d:four; do
      printf "module.exports = '%s';\n" "${m#*:}" > "src/${m%%:*}/${m#*:}.js"
    done
    cat > verify.sh <<'EOS'
#!/usr/bin/env bash
set -u
fail=0
while IFS= read -r -d '' f; do node --check "$f" || fail=1; done < <(find src -type f -name '*.js' -print0 2>/dev/null)
for expected in src/a/one.js src/b/two.js src/c/three.js src/d/four.js; do
  [ -f "$expected" ] || { echo "missing module: $expected"; fail=1; }
done
[ "$fail" -eq 0 ] || exit 1
echo "verify: every src/**/*.js parses and all four modules are present"
EOS
    chmod +x verify.sh
    printf '{"feature":"auth","current_state":"TEST_GATE","history":[]}\n' > .agents/memory/features/auth.json
    printf '{"feature":"billing","current_state":"EXECUTE_BE","history":[]}\n' > .agents/memory/features/billing.json
    printf 'ts\tfeature\tstate\tdecision\n2026-01-01T00:00:00Z\tauth\tTEST_GATE\tkeep modules independent\n' > .agents/memory/decisions.tsv
    git add -A >/dev/null 2>&1
    git commit -qm "feat: four src modules with green verification" >/dev/null 2>&1
  }
  # v2.0-shaped handoff: machine-readable HEAD + Tree SHA anchors plus the
  # human sections a cold session reads (Focus / Verification / Next steps).
  write_handoff() { # <head> <tree>
    cat > docs/handoff/latest.md <<EOS
# Context Handoff — pickup fixture

## Focus
Ship the four-module feature without losing work between sessions.

## Handoff reason
\`phase-complete\`

## Repo state
- **Branch**: fixture
- **HEAD**: $1 feat: four src modules with green verification
- **Tree SHA**: $2
- **Dirty**: clean

## State
Four modules present, verification green.

## Contract & Invariants
Each module is independent so half the tree can be restored without the other half.

## Verification
\`\`\`bash
bash verify.sh   # verify: all four modules present
bash verify.sh   # second gate must actually RUN, not be commented out
\`\`\`

## Decisions
- **Keep modules independent**: a lost module can be restored on its own.

## Dead ends (Do NOT retry)
- N/A

## Next steps
1. **Ready-to-Execute**
   - **Target files**: \`src/d/four.js\` (+ \`src/d/four.test.js\`)
   - **Action**: add the failing test for four.js, then make it pass
   - **Verify command**: \`bash verify.sh\` — expect exit 0
   - **Risk Tier**: 1
2. Tag the release

## Blockers
N/A
EOS
  }
  pk()      { node .agents/scripts/state-manager.js pickup "$@"; }
  pkabs()   { node "$ROOT/runtime-templates/state-manager.js" pickup "$@"; }
  pkq()     { node .agents/scripts/state-manager.js pickup "$@" >/dev/null 2>&1; echo $?; }
  pkv()     { node .agents/scripts/state-manager.js pickup --json "$@" | node -e '
    let r="";process.stdin.on("data",(d)=>{r+=d});process.stdin.on("end",()=>{
      process.stdout.write(JSON.parse(r).verdict);
    });'; }
  pkfield() { # <dotted.path> [flags...]
    local expr="$1"; shift
    node .agents/scripts/state-manager.js pickup --json "$@" | node -e '
      let r="";process.stdin.on("data",(d)=>{r+=d});process.stdin.on("end",()=>{
        let cur=JSON.parse(r);
        for (const p of process.argv[1].split(".")) { if (cur==null) break; cur=cur[p]; }
        process.stdout.write(cur===undefined?"<undefined>":(cur!==null&&typeof cur==="object"?JSON.stringify(cur):String(cur)));
      });' "$expr"
  }
  pkdrift() { # "<STATUS> <path>" per drift entry
    node .agents/scripts/state-manager.js pickup --json "$@" | node -e '
      let r="";process.stdin.on("data",(d)=>{r+=d});process.stdin.on("end",()=>{
        process.stdout.write(JSON.parse(r).drift.map((d)=>d.status+" "+d.path).join("\n"));
      });'
  }
  memory_fingerprint() { # content + path hash of the whole .agents/memory tree
    ( cd .agents/memory 2>/dev/null || exit 1
      find . -type f -print0 | LC_ALL=C sort -z | while IFS= read -r -d '' f; do
        printf '%s  %s\n' "$(sha256sum "$f" | cut -d' ' -f1)" "$f"
      done ) | sha256sum | cut -d' ' -f1
  }
  memory_files() { ( cd .agents/memory 2>/dev/null && find . -type f | LC_ALL=C sort ) ; }

  # (a) a handoff whose HEAD + Tree SHA match the disk -> CLEAN_MATCH
  # The handoff itself is written after its commit, so it is untracked bookkeeping;
  # that must not be mistaken for lost source.
  gsetup
  BASE_H="$(git rev-parse HEAD)"
  BASE_T="$(git rev-parse HEAD^{tree})"
  write_handoff "$BASE_H" "$BASE_T"
  # Snapshot before the FIRST pickup invocation: a side effect that happens only
  # on the first run would otherwise be baked into the baseline below.
  MEM_FIRST="$(memory_fingerprint)"
  MEM_FILES_FIRST="$(memory_files)"
  pk >/dev/null 2>&1
  check "first-ever pickup leaves .agents/memory byte-identical" "$MEM_FIRST" "$(memory_fingerprint)"
  check "first-ever pickup creates no file in .agents/memory" "$MEM_FILES_FIRST" "$(memory_files)"
  check "pickup creates no scratch file outside memory either" "absent" \
    "$([ -e .agents/pickup-last.json ] && echo present || echo absent)"
  check "pickup verdict is CLEAN_MATCH when HEAD + Tree SHA match" "CLEAN_MATCH" "$(pkv)"
  check "CLEAN_MATCH exits 0 (safe to write)" "0" "$(pkq)"
  check "CLEAN_MATCH reports head_match" "true" "$(pkfield head_match)"
  check "CLEAN_MATCH reports tree_match" "true" "$(pkfield tree_match)"
  check "CLEAN_MATCH reports the source tree as clean" "true" "$(pkfield source_clean)"
  check "pickup extracts Focus from the handoff" \
    "Ship the four-module feature without losing work between sessions." "$(pkfield focus)"
  # BUG 2 regression: each fence line ends with a `# comment`. The extracted commands
  # must have the comment stripped, otherwise joining them with `&&` lets the first `#`
  # comment out every later command — the session "verifies" by running one gate and
  # silently skipping the rest.
  check "pickup extracts both Verification commands, comments stripped" \
    '["bash verify.sh","bash verify.sh"]' "$(pkfield verification)"
  check "no extracted Verification command still carries a '#'" "0" \
    "$(pkfield verification | grep -o '#' | wc -l | tr -d ' ')"
  # Prove command #2 really executes. Drive the REAL parser through `pickup --json`:
  # write a trap handoff whose 2nd fenced command fails, join exactly as printPickup does,
  # and require the failure to surface. A commented-out 2nd command would exit 0.
  cp docs/handoff/latest.md "$TMP/handoff-backup.md"
  cat > docs/handoff/latest.md <<EOS
# Trap handoff

## Repo state
- **HEAD**: $(git rev-parse HEAD)
- **Tree SHA**: $(git rev-parse 'HEAD^{tree}')

## Verification
\`\`\`bash
true   # this one passes
false  # this one must FAIL and be observed
\`\`\`
EOS
  joined="$(node .agents/scripts/state-manager.js pickup --json \
    | node -e 'let r="";process.stdin.on("data",d=>r+=d).on("end",()=>{const v=JSON.parse(r).verification;process.stdout.write(v.join(" && "))})')"
  check "comment-stripped commands join without a stray '#'" "absent" \
    "$(printf '%s' "$joined" | grep -q '#' && echo present || echo absent)"
  check "joined command carries both fence lines" "2" \
    "$(printf '%s' "$joined" | grep -o '&&' | wc -l | tr -d ' ' | awk '{print $1+1}')"
  ( eval "$joined" ) >/dev/null 2>&1
  check "2nd joined command actually runs (failing gate surfaces)" "1" "$?"
  # Assert the trap is real: the OLD comment-preserving join silently passed.
  ( eval 'true   # x  &&  false  # y' ) >/dev/null 2>&1
  check "old commented-join silently passes (trap is real)" "0" "$?"
  cp "$TMP/handoff-backup.md" docs/handoff/latest.md

  # BUG 1 regression: the 4 Ready-to-Execute sub-bullets belong to step #1 and must survive.
  N1="$(pkfield next_step_1)"
  for field in "Target files" "Action" "Verify command" "Risk Tier"; do
    check "next_step_1 keeps the '$field' sub-bullet" "yes" \
      "$(printf '%s' "$N1" | grep -q "$field" && echo yes || echo no)"
  done
  check "next_step_1 keeps the actual target path" "yes" \
    "$(printf '%s' "$N1" | grep -q 'src/d/four.js' && echo yes || echo no)"
  check "next_step_1 stops before step #2" "absent" \
    "$(printf '%s' "$N1" | grep -q 'Tag the release' && echo present || echo absent)"
  check "pickup lists both feature states" "2" "$(pkfield features.length)"
  check "pickup lists each feature slug + current_state" "auth=TEST_GATE,billing=EXECUTE_BE" \
    "$(pkfield features | node -e 'let r="";process.stdin.on("data",(d)=>{r+=d});process.stdin.on("end",()=>{process.stdout.write(JSON.parse(r).map((f)=>f.slug+"="+f.current_state).join(","))});')"
  check "untracked handoff is bookkeeping, not source drift" "docs/handoff/latest.md" \
    "$(pkfield bookkeeping_dirty.0.path)"
  pk > "$TMP/pk-human.out" 2>&1
  grep -q "pickup: CLEAN_MATCH" "$TMP/pk-human.out"
  check "human output names the verdict on the first line" 0 $?
  check "--feature narrows the feature list to one slug" "1" "$(pkfield features.length --feature auth)"
  check "--feature keeps the verdict" "CLEAN_MATCH" "$(pkv --feature auth)"
  check "--feature with an unknown slug lists nothing but still reports the verdict" "0|CLEAN_MATCH" \
    "$(pkfield features.length --feature nope)|$(pkv --feature nope)"

  # (f) pickup is strictly read-only: no write, no mkdir, no log append in memory
  MEM_BEFORE="$(memory_fingerprint)"
  MEM_FILES_BEFORE="$(memory_files)"
  pk >/dev/null 2>&1; pk --json >/dev/null 2>&1; pk --feature auth >/dev/null 2>&1
  check "pickup leaves every .agents/memory byte unchanged (content hash)" "$MEM_BEFORE" "$(memory_fingerprint)"
  check "pickup creates no file in .agents/memory" "$MEM_FILES_BEFORE" "$(memory_files)"
  [ ! -e .agents/memory/features/gamma.json ]
  check "pickup does not materialise state for an untouched feature" "missing" \
    "$([ -e .agents/memory/features/gamma.json ] && echo present || echo missing)"

  # (g) --json is machine-readable
  pk --json > "$TMP/pk.json" 2>/dev/null
  node -e 'const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.exit(o.verdict===process.argv[2]?0:1)' "$TMP/pk.json" CLEAN_MATCH
  check "--json output parses and carries the verdict" 0 $?
  node -e 'const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const need=["verdict","drift","features","verification","next_step_1","handoff_head","handoff_tree_sha","commits_ahead"];process.exit(need.every((k)=>k in o)?0:1)' "$TMP/pk.json"
  check "--json carries every collected field" 0 $?
  check "--json drift list is empty on a clean match" "[]" "$(pkfield drift)"

  # (b) one valid commit after the handoff -> FORWARD_DRIFT, exactly 1 ahead
  printf 'session notes\n' > notes.txt
  git add notes.txt && git commit -qm "docs: record session notes" >/dev/null
  check "pickup verdict is FORWARD_DRIFT after one new commit" "FORWARD_DRIFT" "$(pkv)"
  check "FORWARD_DRIFT exits 0 (catch up, then proceed)" "0" "$(pkq)"
  check "FORWARD_DRIFT reports exactly one commit ahead" "1" "$(pkfield commits_ahead)"
  check "FORWARD_DRIFT lists the ahead commit subject" "docs: record session notes" "$(pkfield ahead_subjects.0)"
  check "FORWARD_DRIFT reports head_match false" "false" "$(pkfield head_match)"
  pk > "$TMP/pk-forward.out" 2>&1
  grep -q "docs: record session notes" "$TMP/pk-forward.out"
  check "human output lists the commits to read" 0 $?

  # (c) delete half of src/ WITHOUT committing -> DIVERGED, exact paths listed
  # Re-anchor the handoff on the current HEAD first: that is what a session does
  # when it writes a fresh handoff, and it keeps "restore -> CLEAN_MATCH" exact.
  BASE_H="$(git rev-parse HEAD)"; BASE_T="$(git rev-parse HEAD^{tree})"
  write_handoff "$BASE_H" "$BASE_T"
  check "re-baselined handoff over the forward drift is CLEAN_MATCH" "CLEAN_MATCH" "$(pkv)"
  rm -rf src/c src/d
  check "uncommitted deletion of half of src/ is DIVERGED" "DIVERGED" "$(pkv)"
  check "DIVERGED exits 5 (stop and repair)" "5" "$(pkq)"
  check "DIVERGED reports the source tree dirty" "false" "$(pkfield source_clean)"
  check "DIVERGED drift lists the deleted module src/c/three.js" "yes" \
    "$(pkdrift | grep -qx 'D src/c/three.js' && echo yes || echo no)"
  check "DIVERGED drift lists the deleted module src/d/four.js" "yes" \
    "$(pkdrift | grep -qx 'D src/d/four.js' && echo yes || echo no)"
  check "DIVERGED drift marks exactly two paths as deleted" "2" \
    "$(pkdrift | grep -c '^D ')"
  check "DIVERGED recovery advice uses git restore --source" "yes" \
    "$(pkfield recovery | grep -q 'git restore --source=' && echo yes || echo no)"
  check "DIVERGED recovery recipe is git restore --source only" "0" \
    "$(pkfield recovery | grep -c 'reset --hard')"
  check "DIVERGED recovery note warns against git reset --hard" "1" \
    "$(pkfield recovery_note | grep -c 'never git reset --hard')"
  bash verify.sh >/dev/null 2>&1
  check "verification fails while half of src/ is missing" 1 $?
  # Safe recovery (git-guardian R2/R8): restore from the recorded commit, never reset --hard.
  git restore --source="$BASE_H" -- src/
  check "git restore --source=<handoff_head> -- src/ exits 0" 0 $?
  bash verify.sh >/dev/null 2>&1
  check "verification goes green again after restore" 0 $?
  check "pickup returns to CLEAN_MATCH after the restore" "CLEAN_MATCH" "$(pkv)"

  # (d) commit the deletion: HEAD moves, verification FAILS -> DIVERGED; salvage with restore
  BASE_H="$(git rev-parse HEAD)"; BASE_T="$(git rev-parse HEAD^{tree})"
  write_handoff "$BASE_H" "$BASE_T"
  check "re-baselined handoff re-verifies as CLEAN_MATCH" "CLEAN_MATCH" "$(pkv)"
  rm -rf src/c src/d
  git add -A && git commit -qm "chore: drop half of src" >/dev/null
  check "committed deletion of half of src/ is DIVERGED" "DIVERGED" "$(pkv)"
  check "committed deletion reports one commit ahead" "1" "$(pkfield commits_ahead)"
  check "committed deletion drift lists the deleted path" "yes" \
    "$(pkdrift | grep -qx 'D src/d/four.js' && echo yes || echo no)"
  bash verify.sh >/dev/null 2>&1
  check "verification fails after committing the deletion" 1 $?
  git restore --source="$BASE_H" -- src/
  git add -A && git commit -qm "revert: restore modules c and d from the handoff" >/dev/null 2>&1
  check "salvage commit after git restore --source exits 0" 0 $?
  bash verify.sh >/dev/null 2>&1
  check "verification green after salvaging from the handoff" 0 $?
  check "salvage leaves no drift against the handoff tree" "0" "$(pkfield drift.length)"
  check "salvage reads as FORWARD_DRIFT (content restored, history moved)" "FORWARD_DRIFT" "$(pkv)"

  # (e) no handoff -> NO_HANDOFF, never a false CLEAN_MATCH
  mv docs/handoff/latest.md "$TMP/handoff-saved.md"
  check "missing docs/handoff/latest.md yields NO_HANDOFF" "NO_HANDOFF" "$(pkv)"
  check "NO_HANDOFF exits 6" "6" "$(pkq)"
  check "NO_HANDOFF is never CLEAN_MATCH" "0" "$(pk | grep -c 'CLEAN_MATCH')"
  printf '# Handoff\n\n## Focus\nNo machine anchors here.\n' > docs/handoff/latest.md
  check "handoff without HEAD/Tree SHA anchors yields NO_HANDOFF" "NO_HANDOFF" "$(pkv)"
  check "anchor-less handoff is never CLEAN_MATCH" "0" "$(pk | grep -c 'CLEAN_MATCH')"
  write_handoff "$(git rev-parse HEAD)" "$(git rev-parse HEAD^{tree})"

  # (h) parser edge case: a deleted path with a SPACE and Vietnamese diacritics
  mkdir -p 'src/mô-đun'
  printf "module.exports = 'unicode';\n" > 'src/mô-đun/ghi chú.js'
  git add -A && git commit -qm "feat: add unicode module" >/dev/null
  UNI_H="$(git rev-parse HEAD)"; UNI_T="$(git rev-parse HEAD^{tree})"
  write_handoff "$UNI_H" "$UNI_T"
  check "unicode fixture verifies as CLEAN_MATCH before the deletion" "CLEAN_MATCH" "$(pkv)"
  rm -rf 'src/mô-đun'
  check "deleting a unicode + space path is DIVERGED" "DIVERGED" "$(pkv)"
  check "DIVERGED reports 'D src/mô-đun/ghi chú.js' verbatim" "D src/mô-đun/ghi chú.js" "$(pkdrift | head -n 1)"
  check "unicode drift path is neither quoted nor octal-escaped" "0" \
    "$(pkdrift | grep -c '\\\\' )"
  check "unicode drift path is the only drift entry" "1" "$(pkfield drift.length)"
  git restore --source="$UNI_H" -- src/
  check "unicode path restored, verdict CLEAN_MATCH" "CLEAN_MATCH" "$(pkv)"
  bash verify.sh >/dev/null 2>&1
  check "verification green again with the unicode module restored" 0 $?

  # rewritten history: the handoff commit is no longer an ancestor -> DIVERGED.
  # The branch switch below happens inside this throwaway fixture under $TMP,
  # never in the repository under test.
  ORPHAN="$(git commit-tree "$(git rev-parse HEAD^{tree})" -m "orphan: rewritten history")"
  git switch -q --detach "$ORPHAN"
  check "rewritten history (handoff commit not an ancestor) is DIVERGED" "DIVERGED" "$(pkv)"
  check "rewritten history names the ancestry problem" "yes" \
    "$(node .agents/scripts/state-manager.js pickup --json | node -e '
      let r="";process.stdin.on("data",(d)=>{r+=d});process.stdin.on("end",()=>{
        const o=JSON.parse(r);
        process.stdout.write(/not a descendant|does not exist/.test(o.reason)?"yes":"no");
      });')"
  git switch -q -

  # (i) a directory that is NOT a git repo must never crash or claim CLEAN_MATCH
  NG="$TMP/pickup-notgit"
  rm -rf "$NG"; mkdir -p "$NG/docs/handoff" "$NG/.agents/memory"
  cp "$TMP/handoff-saved.md" "$NG/docs/handoff/latest.md"
  cd "$NG" || exit 1
  check "non-git dir with a handoff is DIVERGED (cannot verify)" "DIVERGED" "$(pkabs --json | node -e 'let r="";process.stdin.on("data",(d)=>{r+=d});process.stdin.on("end",()=>process.stdout.write(JSON.parse(r).verdict));')"
  pkabs >/dev/null 2>&1
  check "non-git dir exits non-zero" 5 $?
  check "non-git dir never prints CLEAN_MATCH" "0" "$(pkabs 2>/dev/null | grep -c 'CLEAN_MATCH')"
  check "non-git dir does not print a stack trace" "0" "$(pkabs 2>&1 >/dev/null | grep -c 'TypeError\|Uncaught\|    at ')"
  rm -rf "$NG/docs"
  check "non-git dir without a handoff is NO_HANDOFF" "NO_HANDOFF" "$(pkabs --json | node -e 'let r="";process.stdin.on("data",(d)=>{r+=d});process.stdin.on("end",()=>process.stdout.write(JSON.parse(r).verdict));')"
  pkabs >/dev/null 2>&1
  check "non-git dir without a handoff exits 6" 6 $?
  cd "$TMP" || exit 1
fi

echo "state-manager tests: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
