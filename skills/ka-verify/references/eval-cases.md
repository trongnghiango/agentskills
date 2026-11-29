# Eval Cases — ka-verify

| # | Prompt | should_trigger | Ghi chú |
|---|---|---|---|
| 1 | "tạo skill verify cho repo này để chạy app thật" | true | sinh mới, phỏng vấn repo |
| 2 | "viết unit test cho hàm tính phí" | false | ka-test |
| 3 | "app chạy được rồi, chụp màn hình luồng đăng ký để chứng minh" | true | drive + evidence |
| 4 | "cập nhật feature map sau khi thêm trang hoá đơn" | true | maintain mode |
| 5 | "review diff này giúp" | false | ka-review |
| 6 | "API trả 500 khi tạo đơn, tìm nguyên nhân" | false | ka-debug |

## Anti-pattern cần bắt

- Sinh skill verify bằng framework mới thay vì dùng harness sẵn có của repo.
- Viết journey chỉ chạm một entry point trong khi feature map còn đường khác.
- Cleanup bằng `pkill` theo tên, giết luôn instance người dùng đang chạy.
- Báo "đã verify" mà không để lại evidence sống sót sau cleanup.
