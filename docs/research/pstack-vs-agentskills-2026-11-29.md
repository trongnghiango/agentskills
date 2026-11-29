# Đối chiếu pstack-claude ↔ agentskills (ka-* v7.0)

- Ngày: 2026-11-29
- Đối tượng A: `https://github.com/michael-denyer/pstack-claude` @ `8ac3143` (v0.9.160), clone tại `.research/pstack-claude` (13 MB, 822 file, 68 skill)
- Đối tượng B: repo này, branch `feature/skills-feasibility-hardening` @ `a2c75a6` (13 skill, 106 file, 72 eval case)
- Trạng thái kiểm chứng repo B (chạy lại trong phiên): lint `13 skill | 0 error | 0 warn`; evals `72 cases | catalog ~1027 tokens | 0 error`; runtime `52 passed, 0 failed`.

---

## 1. Kết luận ngắn

Hai repo giải hai bài toán khác nhau:

| | pstack-claude | agentskills (ka-*) |
|---|---|---|
| Triết lý | **Bề rộng + đóng gói + điều phối đa agent** | **Gọn + cưỡng chế cơ học + an toàn theo bậc rủi ro** |
| Đơn vị | 1 router (`poteto-mode`) + 22 playbook + 68 skill | 13 skill độc lập, gọi lẻ hoặc qua `ka-workflow` |
| Cưỡng chế | Prompt + subagent review; không có state machine | `state-manager.js` ép gate, RED/GREEN do script tự chạy, audit log chữ ký duyệt |
| Phân phối | Installer đa harness, plugin manifest, hook routing | Symlink `skills/`, zero-setup, không cần Node ở Tier 1 |
| Ngôn ngữ | Claude-native + 11 file mapping runtime | Việt/Anh song ngữ, host-agnostic |

**Không nên port pstack.** Nên hấp thụ 6–8 cơ chế thực dụng dưới đây vào ka-* và giữ nguyên 2 lợi thế độc nhất: gate cơ học Tier 2 và bộ eval định tuyến.

---

## 2. pstack có gì đáng học (kèm bằng chứng)

### 2.1 Sinh skill kiểm chứng theo từng repo — giá trị cao nhất
`plugins/pstack/skills/create-verification-skill/SKILL.md` + `maintain-verification-skill/`.
Quy trình: phỏng vấn repo (surface / run / drive / observe / isolate) → sinh `.claude/skills/verify/SKILL.md` gồm Launch, Doctor, Drive, Evidence, Cleanup, Helpers → sinh **feature map** (`features/*.md`, 4 H2 cố định) → **tự chạy thử skill vừa sinh** trước khi bàn giao.
Điểm mạnh: biến "verify bằng cách chạy app thật" thành artifact tái sử dụng, không phải lời khuyên.

### 2.2 Blast radius — phân tích ảnh hưởng ngoài diff
`skills/blast-radius/SKILL.md`. Không liệt kê caller (grep làm được), mà tìm **một sự thật an toàn** và chứng minh bằng cách chạy code thật; thang độ tin cậy 5 bậc (nói suông → chỉ dòng → chứng minh phản ví dụ không tới → chạy script → repro trên app).

### 2.3 Decision trail cho phiên dài / tự hành
`skills/show-me-your-work/SKILL.md`: TSV append-only, cột `ts | phase | decision | why | evidence | result`, evidence là con trỏ (`file:line`, SHA, ảnh), helper `scripts/log.sh`. Kèm quy ước `.audit/<slug>.tsv` khi nhiều phiên chạy song song.

### 2.4 Vòng tự cải thiện
- `correct/SKILL.md`: gom lỗi lặp của agent → sửa ở **cấp cao nhất khả thi** (kiến trúc → type → lint báo lỗi kèm cách sửa → test → docs cuối), chứng minh check mới fail trên lỗi cũ.
- `reflect/SKILL.md`: đọc transcript, chỉ giữ bài học còn đúng sau 6 tháng, đề xuất sửa skill cụ thể; cái gì lint/script ép được thì đẩy sang backlog chứ không viết prose.
- `automate-me/SKILL.md`: biến thói quen người dùng thành skill `-mode` riêng.

### 2.5 Điều phối đa agent có hợp đồng
- `arena`: N ứng viên cùng prompt + rubric 3–6 tiêu chí, cross-judge khác họ model, chọn base rồi **graft** phần mạnh của các bản thua.
- `swarm`: fan-out theo slice/race, mỗi worker worktree riêng, báo cáo `PASS|ISSUES|BLOCKED` kèm bằng chứng, cấm paste dump.
- `interrogate`: adversary phải **chứng minh bằng lần chạy**; finding không repro được thì bỏ.
- `architect`: phác type/signature/boundary trước khi code, cập nhật sketch khi có deviation được duyệt.

### 2.6 Vòng đời PR
`babysit`, `fix-ci`, `fix-merge-conflicts`, `get-pr-comments`, `make-pr-easy-to-review`, playbook `shipping.md`, `opening-a-pr.md`. ka-* dừng ở `ka-review`.

### 2.7 Kỷ luật đo lường
`benchmark-checklist` + principle `explain-the-number`: trước khi tin một con số (speedup/regression/latency/eval) phải xác định cái gì giới hạn nó và loại trừ khả năng đo sai thứ khác.

### 2.8 Kỹ thuật "test chính bộ skill" (đáng copy nguyên lý, không copy code)
- `tools/generate.mjs` stamp fact từ một nguồn (VERSION, models.json, skill list) vào mọi bản copy; CI chạy `--check`, lệch là fail (`docs/reference.md:239-255`).
- `tests/readme-facts.test.mjs`: chặn README lệch số skill/upstream pin.
- `tests/invariants.test.mjs`: mỗi invariant có fixture **phải** làm nó fail — chống "check khớp rỗng".
- `tests/skill-rules.test.mjs`: ghim từng câu luật port-local bằng đúng câu chữ + issue nguồn.

### 2.9 Cơ chế mở rộng theo repo, không fork skill
`.agents/playbooks/*.md` với frontmatter `extends` + `when`, change phải trích dẫn nguyên văn câu trong playbook gốc (`**After/Before/Replace/In** "..."`), và `scripts/check-playbooks.mjs` fail khi bản nâng cấp đổi câu neo → không áp nhầm chỗ.

### 2.10 Viết & giao tiếp
`unslop` (cắt dấu hiệu AI), `technical-writing` (Diátaxis + Google style + STE), `bro`/`in-your-own-words`/`ketchup` (nói lại bằng ngôn ngữ người), `teach`.

---

## 3. pstack có gì KHÔNG nên copy

| Vấn đề | Bằng chứng | Hệ quả |
|---|---|---|
| Phình catalog | 68 skill / 822 file; Muse cap 32 KB phải nén description (`docs/reference.md:184`); Copilot chỉ hiện một phần skill (`docs/reference.md:174`) | Tốn token mỗi phiên, nhiễu định tuyến |
| Claude-native + 11 mapping | `poteto-mode/SKILL.md:12`; nhiều runtime ghi "unverified" (`docs/reference.md:69-77`) | Drift cao, khó bảo trì |
| Phụ thuộc toolchain nặng | Bun, Node 20+, `gh`, mise + Java/TLC cho `statechart` | Không còn zero-setup |
| Cưỡng chế bằng lời | Tự thừa nhận "review gate stays closed when no independent reviewer can run" (`poteto-mode/SKILL.md:105`) | Gate có thể bị lách khi thiếu subagent |
| Model slug cứng | `models.json` (opus/fable/sonnet/haiku) | Lệch thực tế từng nhà cung cấp |
| Chi phí ngữ cảnh mỗi phiên | Hook SessionStart bơm instruction mọi lần start/resume/compact (`hooks/session-start-context.md`) | +token thường trực |
| Thiên TS/Claude | Chỉ có `typescript-best-practices`; không có tầng DB/contract/a11y | Không phù hợp team đa ngôn ngữ |

Ngoài ra: repo này khai `license: Proprietary - internal ka-team use only` trong khi pstack là MIT. Nếu chép/viết lại nội dung, phải giữ NOTICE MIT (Michael Denyer + Lauren Tan, cursor-team-kit, thermos) — an toàn nhất là **viết lại bằng lời của mình từ ý tưởng**, không copy file.

---

## 4. agentskills đang hơn pstack ở đâu (giữ vững)

1. **Gate cơ học thật**: `runtime-templates/state-manager.js` chỉ nhận transition khai báo, `TEST_GATE` chỉ qua khi script **tự chạy** RED rồi GREEN, `--approved-by-user` ghi `approvals.log`, state theo `--feature`, cap 3 retry / 3 reset (`skills/ka-workflow/references/gates.md:1-32`).
2. **Bậc rủi ro 1–4** với fast-track chỉ auto-confirm Tier 1–2 (`skills/ka-workflow/SKILL.md:47-56`).
3. **Zero-dependency Tier 1**: không cần Node/Bun/`.agents/` để dùng skill.
4. **Chống rò rỉ + tự chứa**: `scripts/lint-skills.py:26,31-47,98-106`.
5. **Eval định tuyến**: 72 case song ngữ, chế độ static/heuristic/LLM, đo cả token catalog (`scripts/run-evals.mjs`).
6. **Intake đầy đủ yêu cầu** + fast-track template (`skills/ka-intake/SKILL.md`).
7. **Handoff có schema + lệnh verify lại** (`skills/ka-handoff/SKILL.md`).
8. **Độ sâu đa ngôn ngữ/domain**: Go/Java/Python/NestJS/Hono, polyglot schema/contract/test blueprint, a11y WCAG 2.2, CI sharding, rollback.

---

## 5. Lỗ hổng thực sự của agentskills

| # | Lỗ hổng | Bằng chứng | Mức |
|---|---|---|---|
| G1 | Không có điều phối song song/đa agent; mọi việc chạy tuần tự | grep `subagent` trong `skills/` chỉ ra câu văn không liên quan | Cao |
| G2 | Không có quy trình "verify bằng cách chạy app thật"; chỉ có test | không có skill sinh driver/feature map | Cao |
| G3 | Không có vòng đời PR (babysit, fix CI, merge conflict, review comments) | inventory 13 skill | Cao |
| G4 | Tài liệu dễ lệch số liệu; không có generator/fact test | `README.md:69` và `:101` ghi **49 tests**, thực tế **52** | Trung bình (đã xảy ra) |
| G5 | Luật an toàn quan trọng không được ghim; sửa văn bản có thể xoá âm thầm | không có test nào khẳng định câu "never fabricate `--approved-by-user`" còn tồn tại | Trung bình |
| G6 | Không có audit trail lý do/bằng chứng trong phiên dài | `state-manager.js` lưu state, không lưu `why/evidence` | Trung bình |
| G7 | Sửa lỗi lặp không được encode thành lint/type/test | lint chỉ kiểm cấu trúc skill, không kiểm code repo đích | Trung bình |
| G8 | Không có cơ chế overlay playbook theo repo | Tier 2 copy `workflow.json` nguyên bản | Thấp–TB |
| G9 | Không có chuẩn viết (docs/PR/commit) hay cắt "AI tell" | `ka-handoff` chỉ định dạng file | Thấp–TB |
| G10 | Không có tuyên bố xử lý dữ liệu/telemetry | không có SECURITY/Data handling | Thấp |

---

## 6. Đề xuất bổ sung (ưu tiên theo giá trị/công sức)

### P0 — làm ngay, rủi ro thấp, đúng triết lý repo

**P0.1 `ka-verify` (skill mới, 13 → 14)**
Sinh skill kiểm chứng cục bộ cho repo đích: phỏng vấn repo → `Launch/Doctor/Drive/Evidence/Cleanup` → feature map → tự chạy 1 journey rồi dọn dẹp. Tùy chọn `--maintain` để re-sync. Đây là mảnh ghép còn thiếu giữa `ka-test` (unit/integration) và "app thật".
- Sửa: `skills/ka-verify/SKILL.md` + `references/verification-skill-template.md` + `references/feature-map-example/`; thêm `references/eval-cases.md`.
- Cập nhật: `README.md`, `SKILL_THEME.md`, `AGENTS.md` (bảng skill), `scripts/run-evals.mjs` tự nhận.

**P0.2 Decision trail (mở rộng Tier 2, không thêm skill)**
Thêm `node .agents/scripts/state-manager.js note --feature <slug> --decision "..." --why "..." --evidence "file:line|SHA" --result "..."` ghi `.agents/memory/decisions.tsv` (TSV, append-only). Tier 1: quy ước `decisions.tsv` không commit. Cập nhật `gates.md` + test runtime.
- Giá trị: review phiên tự hành không cần đọc lại toàn bộ chat; khớp `ka-handoff`.

**P0.3 Chống lệch tài liệu + ghim luật**
- `scripts/sync-facts.mjs`: một nguồn `facts.json` (số skill, số eval case, số test, version) → stamp vào README/NEW_PROJECT_SETUP/SKILL_THEME; CI `--check` (như `generate.mjs --check`).
- `scripts/check-rule-pins.py` (hoặc mở rộng lint): danh sách câu luật bắt buộc còn nguyên (ví dụ: "never fabricate", "Tier 3–4 always stop", "Never run `git reset --hard`"), fail nếu mất.
- Sửa ngay `49 → 52` ở README (2 chỗ) và thêm bước CI.

**P0.4 `ka-review` + blast radius (reference trước, skill sau)**
Thêm `skills/ka-review/references/blast-radius.md` (consumer census, 5 bậc tin cậy, "một sự thật an toàn", chứng minh bằng script chạy thật). Thêm 1 dòng vào `ka-plan` pre-flight: brief khẳng định về code sẵn có → chạy blast radius trước khi thiết kế.
- Nếu sau 1–2 tháng thấy dùng thường xuyên, tách thành skill `ka-blast-radius`.

### P1 — giá trị cao, cần thiết kế thêm

**P1.1 `ka-orchestrate` (1 skill, 3 mode: arena | swarm | interrogate; 14 → 15)**
Hợp đồng delegation trung lập host: mỗi nhánh có worktree/output riêng, brief tự chứa, báo cáo `PASS|ISSUES|BLOCKED` + bằng chứng, cấm paste dump; phát hiện host không có subagent → chạy tuần tự có nhãn. Arena cần rubric + cross-judge; interrogate bắt buộc repro bằng lệnh chạy.
- Rủi ro: phụ thuộc host; phải viết theo năng lực trừu tượng, không hardcode tool.

**P1.2 `ka-pr` (15 → 16)**
`gh`/`glab`/`git`: đọc failing checks + log, sửa tối thiểu, resolve merge conflict không tương tác (validate build/test trước khi finalize), tóm tắt review comment, dọn lịch sử trước review. Giữ nguyên tắc `git-guardian` (không force-push, không reset --hard).

**P1.3 `ka-correct` (16 → 17)**
Gom lỗi lặp từ commit/review comment → sửa ở cấp cao nhất (kiến trúc → type → lint → test → docs), chứng minh check mới fail trên lỗi cũ; duy trì bảng "luật ↔ thứ ép nó" trong AGENTS.md. Nối trực tiếp vào `lint-skills.py` của repo này như ví dụ chuẩn.

**P1.4 Chuẩn viết (reference, không thêm skill)**
`skills/ka-review/references/writing-standard.md`: câu ngắn, chủ động, không colon nối mệnh đề, bỏ "AI tell" (từ đệm, ba gạch đầu dòng rỗng), quy ước commit/PR/docs. Dùng trong `ka-handoff`, `ka-plan` (ADR), `ka-review`.

### P2 — tùy nhu cầu

- **Project playbook overlay**: `.agents/playbooks/*.md` + `extends` + script kiểm anchor (chỉ đáng làm khi Tier 2 được dùng rộng).
- **Benchmark vetting**: `ka-test/references/measurement-validity.md` (limiter, tuning, sai số, lặp lại, relevance) — rẻ, hữu ích khi có perf claim.
- **Installer đa harness + hook routing**: chỉ khi muốn phân phối ngoài symlink; hiện tại symlink là đủ và ít lỗi.
- **Formal verification (TLA+/Lean)**: quá nặng cho mục tiêu phổ quát; giữ như tài liệu tham khảo.

---

## 7. Lộ trình gợi ý

| Phase | Nội dung | Kết quả |
|---|---|---|
| 1 (1–2 ngày) | P0.3 fact-sync + rule pins + sửa 49→52; P0.2 `note` + test; P0.4 blast-radius reference | Hết lệch tài liệu, có audit trail, review sâu hơn |
| 2 (3–5 ngày) | P0.1 `ka-verify`; P1.2 `ka-pr` | 15 skill; phủ "chạy app thật" + vòng đời PR |
| 3 (3–5 ngày) | P1.1 `ka-orchestrate`; P1.3 `ka-correct`; P1.4 writing standard | 17 skill; có song song hóa và tự cải thiện |
| 4 (tùy chọn) | P2 overlay/measurement/installer | Mở rộng khi có nhu cầu thật |

Sau mỗi phase: `python3 scripts/lint-skills.py && node scripts/run-evals.mjs && bash scripts/test-state-manager.sh`; thêm eval case (≥3) và anti-trigger cho skill mới; cập nhật `AGENTS.md`/`README.md`/`SKILL_THEME.md` trong cùng commit.

---

## 8. Bảng đối chiếu nhanh

| Năng lực | pstack | agentskills | Khuyến nghị |
|---|---|---|---|
| Router 1 cửa | ✅ poteto-mode | ⚠️ ka-workflow (không auto) | Giữ; cân nhắc 1 dòng trigger trong AGENTS.md |
| Gate cơ học | ❌ | ✅ state-manager | Giữ, mở rộng `note` |
| Bậc rủi ro typed-confirm | ⚠️ autonomy chung | ✅ Tier 1–4 | Giữ |
| Đa agent (arena/swarm) | ✅ | ❌ | Thêm `ka-orchestrate` |
| Verify app thật | ✅ generator | ❌ | Thêm `ka-verify` |
| Blast radius | ✅ | ❌ | Thêm reference (P0) |
| Decision trail | ✅ TSV | ❌ | Thêm `note` |
| PR lifecycle | ✅ 6 skill | ❌ | Thêm `ka-pr` |
| Tự cải thiện | ✅ correct/reflect | ❌ | Thêm `ka-correct` |
| Đa harness/installer | ✅ | ❌ (symlink) | Chỉ khi cần |
| Eval định tuyến | ❌ | ✅ 72 case | Giữ, mở rộng |
| Chống rò rỉ/tự chứa | ⚠️ denylist sync | ✅ lint | Giữ |
| Đa ngôn ngữ domain | ⚠️ TS-centric | ✅ polyglot | Giữ |
| Kích thước catalog | ❌ 68 skill | ✅ 13 (~1k token) | Giữ ≤ 18 skill |
| Zero-setup | ❌ cần Node/Bun | ✅ Tier 1 | Giữ |

---

## 9. Ghi chú license

- pstack-claude: MIT, © 2026 Michael Denyer; upstream pstack © 2026 Lauren Tan; cursor-team-kit & thermos © 2026 Cursor (`README.md:315-317`, `NOTICE.md`, `LICENSE-cursor-team-kit`, `LICENSE-thermos`).
- agentskills: frontmatter khai "Proprietary - internal ka-team use only".
- Nếu tái sử dụng ý tưởng: viết lại độc lập. Nếu copy câu chữ/code: bắt buộc giữ MIT notice và ghi nguồn trong `NOTICE`.
