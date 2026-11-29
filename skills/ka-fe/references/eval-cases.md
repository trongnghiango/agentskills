# Eval Cases — ka-fe

`ka-fe` implements frontend UI work across the repo's existing stack (React/Vue/Svelte/Angular, desktop/mobile), including components, hooks, forms, and component/a11y tests.

```json
[
  {"id":1,"prompt":"viết màn hình danh sách đơn hàng có lọc, xử lý đủ trạng thái loading/empty/error và component test","should_trigger":true,"description":"Core UI + 3-state UX + component test"},
  {"id":2,"prompt":"sửa lỗi nút Lưu không disable khi form đang submit ở màn Profile","should_trigger":true,"expected_behavior":"Follow repo's existing UI/form stack, 0 markdown planning files, RED->GREEN component test + fix","description":"Zero-ceremony UI bug fix"},
  {"id":3,"prompt":"viết migration thêm bảng user_sessions trong Postgres","should_trigger":false,"description":"Belongs to ka-db-schema, not ka-fe"},
  {"id":4,"prompt":"(scenario: Vue/Next.js/Svelte repo without TanStack or Zustand)","should_trigger":null,"expected_behavior":"Reuse the repo's existing router, data fetching, and state management without installing alien libraries","description":"Universal frontend stack adaptation"},
  {"id":5,"prompt":"(scenario: interactive icon button rendered without accessible label)","should_trigger":null,"expected_behavior":"Flagged by WCAG 2.2 AA rule — every interactive element needs an accessible name/role","description":"Accessibility baseline"}
]
```
