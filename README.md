# Ka Skills — Bộ Skill Đa Năng & Tự Thích Nghi Cho Dự Án CNTT

Bộ 15 skill chuẩn [agentskills.io](https://agentskills.io) dành cho AI coding agents (DeepSeek Harness, Claude Code, Codex, Antigravity...). Thiết kế theo nguyên tắc **Đơn giản mặc định — Chặt chẽ khi cần — Đi theo stack của dự án (Follow-the-Repo)**.

---

## 1. Kiến trúc Tự thích nghi 2 tầng (Adaptive 2-Tier)

| Tầng vận hành | Khi nào kích hoạt | Cách hoạt động |
|---|---|---|
| **Tầng 1 — Zero-Setup *(Mặc định)*** | Bất kỳ dự án CNTT nào (chưa có `.agents/`) | **Chạy ngay 0 cần cài đặt.** Các skill tự đọc cấu trúc repo (`package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `pom.xml`...), dùng test runner gốc của dự án và dừng hỏi xác nhận trực tiếp trong chat với thao tác rủi ro cao. |
| **Tầng 2 — Enforced Runtime *(Opt-in)*** | Dự án lớn đã chạy lệnh `init-workflow.js` | Bật máy trạng thái cơ học `.agents/scripts/state-manager.js`: cô lập theo `--feature <slug>`, ép script tự chạy RED/GREEN tại `TEST_GATE`, và lưu nhật ký người duyệt vào `.agents/memory/approvals.log`. |

---

## 2. Danh mục 15 Skills (Gọn, không trùng lặp, gọi lẻ hoặc phối hợp đều được)

### Nhóm Điều phối & Tư duy
| Skill | Vai trò |
|---|---|
| `ka-intake` | Kiểm tra độ đầy đủ yêu cầu nghiệp vụ trước khi code (hỏi gom 1 lượt; giữ sàn an toàn không đoán mò thao tác xoá dữ liệu/tiền/quyền). |
| `ka-plan` | Phản biện giả định & so sánh trade-off thiết kế (**Explore / Quick / Design / Architecture**), phù hợp thực tế dự án. Không viết code thực thi. |
| `ka-workflow` | Điều phối tính năng nhiều bước & kiểm soát bậc rủi ro (Tier 1–4) trước khi giao cho các skill chuyên môn. |
| `ka-handoff` | Đóng gói ngắn gọn trạng thái repo, kết quả test và bước tiếp theo vào `docs/handoff/` khi chuyển phiên. |

### Nhóm Triển khai Đa Ngôn Ngữ / Đa Framework (Follow-the-Repo)
| Skill | Vai trò |
|---|---|
| `ka-be` | Backend engineer (TS/Node, Python, Go, Java, Rust...): đi theo cấu trúc sẵn có của repo (MVC, modular, serverless) hoặc tách Ports & Adapters khi nghiệp vụ phức tạp. |
| `ka-fe` | Frontend & UI engineer (React, Next.js, Vue, Svelte, Angular, Desktop/Mobile): tự khớp router/state/UI kit của repo, đảm bảo đủ Loading/Empty/Error + a11y + test. |
| `ka-db-schema` | Kiến trúc CSDL & migration an toàn (PostgreSQL, MySQL, SQLite; Prisma, Drizzle, SQLAlchemy, Alembic, Flyway, raw SQL); tự dừng xin xác nhận trước thay đổi phá huỷ. |
| `ka-contract` | Thiết kế & kiểm chứng hợp đồng API (OpenAPI, Zod, Pydantic, GraphQL, gRPC/Protobuf), sinh typed client và bắt breaking change. |
| `ka-ops` | DevOps & SRE (Docker, Compose, K8s/Helm, Terraform, GitHub Actions/GitLab CI, release/rollback, observability); tự dừng yêu cầu xác nhận môi trường + kế hoạch rollback trước khi chạm live. |

### Nhóm Chất lượng, Kiểm chứng, Chẩn đoán & An toàn
| Skill | Vai trò |
|---|---|
| `ka-test` | TDD coach & QA architect: bắt buộc chứng kiến test fail đúng lý do trước khi viết code pass (`RED → GREEN`), ưu tiên tầng test nhanh nhất. |
| `ka-debug` | Debugger có kỷ luật 5 pha: tái hiện lỗi → thu hẹp → kiểm chứng giả thuyết → sửa tận gốc + để lại regression test (+ mẫu Postmortem cho sự cố lớn). |
| `ka-review` | Review diff/PR thực dụng theo đúng kiến trúc của repo: bắt lỗi logic, bảo mật/IDOR, N+1/hiệu năng, dead code — không bắt bẻ giáo điều. |
| `ka-verify` | Sinh skill kiểm chứng cục bộ: phỏng vấn repo, viết Launch/Doctor/Drive/Evidence/Cleanup + feature map, rồi tự chạy một journey thật trước khi bàn giao. |
| `ka-pr` | Vòng đời PR: mở PR dễ review, đọc log CI đỏ và sửa tối thiểu, resolve merge conflict có kiểm chứng, phân loại & xử lý review comment; luôn tuân `git-guardian`. |
| `git-guardian` | Lớp an toàn Git: bảo vệ công việc chưa commit, phân loại rủi ro lệnh, linh hoạt cho cả repo làm nhánh PR lẫn repo trunk-based nhỏ gọn. |

---

## 3. Cấu trúc thư mục repo

```text
agentskills/
├── skills/                     # 15 skill độc lập, tự chứa 100% (symlink đi đâu cũng chạy)
│   ├── git-guardian/
│   ├── ka-be/
│   ├── ka-contract/
│   ├── ka-db-schema/
│   ├── ka-debug/
│   ├── ka-fe/
│   ├── ka-handoff/
│   ├── ka-intake/
│   ├── ka-ops/
│   ├── ka-plan/
│   ├── ka-pr/
│   ├── ka-review/
│   ├── ka-test/
│   ├── ka-verify/
│   └── ka-workflow/
├── runtime-templates/          # Runtime Tầng 2 (opt-in): state-manager.js + workflow.lite.json / workflow.json
├── scripts/                    # Công cụ cài đặt & kiểm định CI
│   ├── init-workflow.js        # Khởi tạo Tầng 2 cho 1 dự án bằng 1 lệnh duy nhất
│   ├── enable-intake.py        # Upsert byte-preserving quy tắc Intake vào AGENTS.md (--snippet)
│   ├── lint-skills.py          # Kiểm tra cấu trúc, giới hạn dòng, đường dẫn tự chứa & chống rò rỉ
│   ├── check-rule-pins.py      # 29 rule pins: câu an toàn Tier 3–4 phải còn nguyên văn
│   ├── run-evals.mjs           # Kiểm tra eval tĩnh, lexical heuristic & LLM routing
│   ├── sync-facts.mjs          # Đồng bộ + canh lệch số liệu tài liệu (write mode / --check)
│   ├── test-lint-skills.sh     # 29 negative fixtures: mỗi luật lint phải fail thật khi bị gieo lỗi
│   ├── test-rule-pins.sh       # 24 fixtures: mỗi kiểu phá pin phải bị bắt
│   ├── test-run-evals.mjs      # 24 checks: parser anti-trigger & sàn --min-pct
│   ├── test-sync-facts.sh      # 36 fixtures (fast, ~1.2s): rewrite số liệu không phá text xung quanh
│   └── test-state-manager.sh   # 206 bài test cho state-manager (lite + full)
├── standards/
│   └── ENGINEERING_PRINCIPLES.md
└── templates/
    └── AGENTS.md.snippet
```

---

## 4. Hướng dẫn sử dụng nhanh

### Cách 1 — Dùng ngay cho mọi dự án (Tầng 1: Zero-Setup)
Chỉ cần symlink `skills/*` vào `~/.agents/skills/` (hoặc chép vào `.agents/skills/` của dự án). Mở bất kỳ repo nào lên và làm việc bình thường — không cần cấu hình gì thêm.

### Cách 2 — Bật quản trị Gate cơ học cho dự án lớn (Tầng 2: Opt-in 1 lệnh)
```bash
# Chế độ Lite (gọn nhẹ: IN_PROGRESS -> TEST_GATE -> COMPLETION_GATE)
node scripts/init-workflow.js /duong/dan/du-an --profile lite

# Hoặc chế độ Full (đầy đủ: DESIGN -> ADR -> BUILD -> TEST -> REVIEW -> DEPLOY -> COMPLETION)
node scripts/init-workflow.js /duong/dan/du-an --profile full
```
Chi tiết xem tại [NEW_PROJECT_SETUP.md](file:///home/ka/Repos/github.com/trongnghiango/agentskills/NEW_PROJECT_SETUP.md).

---

## 5. Kiểm tra chất lượng bộ skill (Local & CI)

```bash
python3 scripts/lint-skills.py                # Lint 15 skills + kiểm tra đường dẫn & rò rỉ
bash scripts/test-lint-skills.sh              # 29 negative fixtures: mỗi luật lint phải fail thật
python3 scripts/check-rule-pins.py            # 29 rule pins + kiểm tra câu an toàn Tier 3–4
bash scripts/test-rule-pins.sh                # 24 fixtures: mỗi kiểu phá pin phải bị bắt
node scripts/run-evals.mjs                    # 15 skills | 90 eval cases | ~1462 catalog tokens
node scripts/test-run-evals.mjs               # 24 checks: parser anti-trigger & sàn --min-pct
node scripts/run-evals.mjs --mode heuristic   # 77/79 (97.5%) — sàn CI 95%
bash scripts/test-state-manager.sh            # 206 runtime assertions cho state-manager
node scripts/sync-facts.mjs --check           # fail khi số liệu trong tài liệu lệch repo
bash scripts/test-sync-facts.sh               # 36 fixtures (fast, ~1.2s): rewrite không phá chữ khi số đổi độ dài
```
