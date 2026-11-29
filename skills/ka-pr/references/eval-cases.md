# Eval Cases — ka-pr

| # | Prompt | should_trigger | Ghi chú |
|---|---|---|---|
| 1 | "CI đỏ ở job test, xem log và sửa giúp" | true | mode B |
| 2 | "resolve conflict merge nhánh feature vào main" | true | mode C |
| 3 | "tóm tắt review comment trên PR #42 và xử lý" | true | mode D |
| 4 | "tạo PR cho nhánh này, mô tả rõ why/what/verify" | true | mode A |
| 5 | "commit và push nhánh này lên origin" | false | git-guardian |
| 6 | "viết GitHub Actions workflow chạy test shard" | false | ka-ops |
| 7 | "review diff trước khi merge" | false | ka-review |

## Anti-pattern cần bắt

- Bật `--force` để "cho sạch history" thay vì hỏi người dùng.
- Merge khi check còn pending, hoặc merge không pin head SHA.
- Resolve conflict bằng cách xoá test của bên kia.
- Áp mọi bot comment như mệnh lệnh, hoặc đánh dấu resolved mà không sửa/không trả lời.
- Dán log chứa token/cookie vào PR.
