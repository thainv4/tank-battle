---
paths:
  - "apps/server/**/*"
  - "apps/api/**/*"
  - "packages/protocol/**/*"
---

# Quy tắc cho server & API

- Server có thẩm quyền: không bao giờ tin vị trí/kết quả do client gửi; client chỉ gửi `TankInput`.
- Kiểm tra mọi message đầu vào (kiểu, phạm vi, tần suất). Từ chối im lặng message sai.
- Bí mật (JWT secret, DB URL, API key LLM) chỉ đọc từ biến môi trường; không log chúng.
- Mã hoá snapshot gọn: số làm tròn, mảng thay cho object khi gửi 20 Hz.
- API NestJS: DTO + `class-validator`, lỗi theo một định dạng chung, migration Prisma có tên rõ ràng.
- Mỗi endpoint/room handler mới có test (Jest/Vitest cho API, `@colyseus/testing` cho room).
