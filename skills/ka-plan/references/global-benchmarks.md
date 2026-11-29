# GLOBAL TECH BENCHMARKS & ARCHITECTURAL PATTERNS
> Đúc kết các mẫu kiến trúc từ các hệ thống kỹ thuật lớn. **Áp dụng tỉ lệ theo bài toán thực tế (Proportional Application)**: chỉ bật các cơ chế hạng nặng bên dưới khi miền nghiệp vụ thực sự cần, tránh over-engineering cho CRUD thông thường.

---

## 1. TÀI CHÍNH / THANH TOÁN / ĐƠN HÀNG (STRIPE PATTERN — Chỉ áp cho miền tiền tệ & giao dịch nhạy cảm)
- **Nguyên lý Sổ cái Bất biến (Append-Only Ledger)** *(khi làm ví, kế toán, thanh toán, đối soát)*:
  - Không cập nhật (`UPDATE`) đè mất lịch sử số dư; ghi nhận qua các bút toán/sự kiện bất biến.
  - **Zero Ghost Transactions**: CSDL chỉ phản ánh chứng từ có thực, không tự sinh bút toán ảo để ép khớp số.
- **Idempotency Key Protocol** *(khi làm thanh toán, đặt hàng, webhook, tiến trình dễ bị retry trùng)*:
  - Hỗ trợ `Idempotency-Key` (hoặc `requestId` / unique constraint) cho các mutation không tự lũy đẳng (non-idempotent) để bấm đúp hoặc retry mạng không tạo 2 giao dịch. *(Không bắt buộc cho CRUD cập nhật thông tin hồ sơ thông thường vốn đã idempotent).* chập chờn, trả về ngay kết quả cũ mà không thực hiện lại logic.

---

## 2. LINEAR & FIGMA: TRẢI NGHIỆM TỨC THÌ (LOCAL-FIRST & OPTIMISTIC 60FPS)
- **Zero Spinner Latency**:
  - Khi người dùng tương tác (đổi status, check checkbox, comment), UI cập nhật ngay trong 16ms (chuẩn 60fps).
  - Đẩy mutation vào queue ngầm để sync về server.
  - Nếu server từ chối: Rollback trạng thái nhẹ nhàng và hiển thị thông báo lỗi nhân bản.
- **4 UI States Bắt buộc**:
  - Không bao giờ để component rơi vào trạng thái "trắng trơn" hoặc lỗi unhandled.
  - Mọi view đều phải có: `Loading Skeleton`, `Empty State` (gợi ý hành động), `Error State` (nút retry), `Success State`.

---

## 3. NETFLIX & UBER: KHÁNG LỖI HẠ TẦNG & CHỐNG NGHẼN WORKER NODES
- **Circuit Breaker (Ngắt mạch tự động)**:
  - 3 trạng thái: `CLOSED` (bình thường), `OPEN` (ngắt kết nối sau $N$ lần lỗi liên tiếp), `HALF-OPEN` (thử nghiệm lưu lượng nhỏ).
  - Ứng dụng: Khi gọi cổng bên thứ ba (Cổng Thuế, SMS, Payment Gateway), ngắt mạch ngay nếu phát hiện nguy cơ khóa tài khoản hoặc lỗi 502/504 kéo dài.
- **Transactional Outbox Pattern**:
  - Không bao giờ gọi HTTP hoặc bắn Message Queue bên trong DB transaction.
  - Ghi sự kiện vào bảng Outbox cục bộ (hoặc SQLite WAL cục bộ) cùng transaction.
  - Daemon riêng biệt quét và gửi bù sự kiện ra bên ngoài, đảm bảo dữ liệu không bao giờ bị mất (Zero Data Loss).

---

## 4. STEVE JOBS & APPLE: MỸ CẢM KỸ THUẬT & DIỆT RÁC AI (ANTI-GARBAGE)
- **Mặt sau của chiếc tủ (The Back of the Cabinet)**:
  - Người dùng không nhìn thấy code, nhưng kỹ sư biết chất lượng bên trong.
  - Giữ gìn sự trong sạch tuyệt đối của Domain Layer: 0% dính framework/ORM.
  - Single Screen Rule: Mọi hàm $\le 40-50$ dòng code, đọc hiểu cấu trúc trong 5 giây.
- **Dao cạo Ockham & Luật YAGNI (Diệt Ghost Code)**:
  - Cắt bỏ mọi thứ không cần thiết.
  - **CẤM** tạo các hàm "phòng hờ tương lai", factory trừu tượng cho bài toán 1 nhánh, hoặc helpers không có ai gọi trong thực tế.
  - Mọi hàm sinh ra phải có ít nhất 1 caller thực sự trong runtime call-graph.
