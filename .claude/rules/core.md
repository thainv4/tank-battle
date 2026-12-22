---
paths:
  - "packages/core/**/*.ts"
---

# Quy tắc cho packages/core

- Không dùng `Math.random`, `Date`, `performance`, `setTimeout`, `window`, `document`, `process`.
  Ngẫu nhiên: `nextRandom(state)` từ `rng.ts`. Thời gian: `state.time` tăng theo bước cố định.
- `step()` chỉ biến đổi `state` truyền vào và trả `GameEvent[]`; không gọi hàm âm thanh/vẽ.
- Thứ tự duyệt mảng phải ổn định (không duyệt `Set`/`Map` theo thứ tự chèn phụ thuộc ngẫu nhiên
  rồi dùng kết quả để quyết định gameplay mà không sắp xếp lại).
- Không so sánh số thực bằng `===` cho va chạm; dùng ngưỡng (epsilon) có tên.
- Thông số gameplay lấy từ `src/data/*`; không hard-code trong hàm.
- Mọi hàm public có JSDoc ngắn và test trong `*.test.ts` cùng thư mục.
- Hiệu năng: không cấp phát object mới trong vòng lặp nóng của va chạm (tái sử dụng biến tạm).
