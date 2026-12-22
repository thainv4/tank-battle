---
name: add-bot
description: Thêm hoặc chỉnh tính cách một xe tăng AI (bot) — thông số ngắm, khoảng cách, né đạn, gài mìn, tốc độ — rồi kiểm tra cân bằng bằng mô phỏng. Dùng khi người dùng muốn bot mới, bot mạnh/yếu hơn, hoặc đổi tên/màu bot.
---

# Thêm / chỉnh tính cách bot

1. Mở `packages/core/src/data/bots.ts`. Mỗi bot: `name`, `color`, `tag` (mô tả tiếng Việt ngắn) và
   `personality`: `err` (độ lệch ngắm, rad), `keep` (khoảng cách muốn giữ, px), `dodge` (tầm né đạn, px),
   `mine` (xác suất gài mìn khi địch gần), `cd` (hệ số hồi chiêu bắn), `spd` (hệ số tốc độ).
2. Ưu tiên tạo khác biệt bằng thông số. Chỉ thêm hành vi mới vào `bot.ts` khi thông số không đủ;
   khi đó thêm trường mới vào `personality` với giá trị mặc định cho mọi bot cũ.
3. Màu phải phân biệt rõ với các bot khác và với màu người chơi (#ffc815, #ff8fd0). Nếu màu sáng, thêm vào `LIGHT_COLORS` trong
   `apps/client/src/render/renderer.ts` để tên xe dùng chữ tối.
4. Chạy `pnpm sim -- --rounds 500` cho cả `--mode spin` và `--mode free`. Mục tiêu: không bot nào
   thắng > 30% khi đấu 6 bot; ván trung bình 10–35 giây. Nếu lệch, chỉnh thông số và chạy lại.
5. Báo bảng tỉ lệ thắng trước/sau cho người dùng.
