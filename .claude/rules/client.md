---
paths:
  - "apps/client/**/*"
---

# Quy tắc cho apps/client

- Client không tự quyết định luật chơi: mọi thay đổi trạng thái game đi qua `@tank/core`.
- Hiệu ứng (âm thanh, hạt, rung, thông báo) chỉ phản ứng với `GameEvent` từ core.
- Canvas vẽ theo hệ toạ độ thế giới 880×560 rồi scale; luôn nhân `devicePixelRatio` (tối đa 2).
- Mobile trước: mục tiêu chạm ≥ 44px, `touch-action: none` trên vùng điều khiển, safe-area insets.
- Tôn trọng `prefers-reduced-motion` (tắt rung màn hình).
- Văn bản UI tiếng Việt, gom vào `src/i18n/vi.ts` để sau này thêm ngôn ngữ.
- Không thêm framework UI (React/Vue) khi chưa thống nhất; UI hiện tại dùng TS + DOM thuần.
- Sau khi sửa UI: chụp ảnh bằng Playwright MCP ở 1280×800 và 390×844 để kiểm tra.
