# Hướng dẫn sử dụng bộ Skill `ka-*` cho dự án mới

Bộ 15 skill `ka-*` tự chứa 100% bên trong thư mục `skills/` và hoạt động theo **2 mức độ linh hoạt** tuỳ nhu cầu dự án.

---

## Mức 1 — Dùng ngay không cần cấu hình (Khuyên dùng cho 80–90% dự án)

Nếu máy bạn đã symlink `skills/*` vào `~/.agents/skills/`:
- **Không cần tạo bất kỳ file nào trong dự án mới.**
- Mở bất kỳ repo nào (Node/TS, Python, Go, Java, Rust, Vue/React/Next, Mobile, CLI/script...) là toàn bộ 15 skill tự động nhận diện công cụ sẵn có của repo đó để chạy.
- Nếu muốn gắn thêm quy tắc luôn kiểm tra yêu cầu (`ka-intake`) vào `AGENTS.md` của dự án:
  ```bash
  python3 ~/Repos/github.com/trongnghiango/agentskills/scripts/enable-intake.py /duong/dan/du-an
  ```

---

## Mức 2 — Bật quản trị Gate cơ học bằng 1 lệnh (Cho dự án lớn / làm nhiều pha)

Khi dự án cần theo dõi trạng thái nhiều tính năng song song, bắt buộc chạy test RED/GREEN qua script và lưu nhật ký phê duyệt (`approvals.log`), chỉ cần chạy **1 lệnh duy nhất**:

```bash
# Chế độ Lite (gọn nhẹ: IN_PROGRESS -> TEST_GATE -> COMPLETION_GATE)
node ~/Repos/github.com/trongnghiango/agentskills/scripts/init-workflow.js . --profile lite

# Hoặc chế độ Full (đầy đủ: DESIGN -> ADR -> BUILD -> TEST -> REVIEW -> DEPLOY -> COMPLETION)
node ~/Repos/github.com/trongnghiango/agentskills/scripts/init-workflow.js . --profile full
```

*(Thêm cờ `--with-skills` nếu muốn chép luôn thư mục `skills/` vào `.agents/skills/` đi kèm repo cho cả nhóm cùng dùng).*

Lệnh trên tự động:
1. Chép `state-manager.js` và `workflow.json` (theo profile đã chọn) vào `.agents/`.
2. Thêm `.agents/memory/` vào `.gitignore`.
3. Chèn/cập nhật 3 khối quy tắc (Intake, Git Guardian, Gate Honesty) vào `AGENTS.md` của dự án (chạy lại nhiều lần không bị nhân đôi).
