---
name: sim-balance
description: Chạy mô phỏng headless hàng trăm ván xe tăng để đo cân bằng (tỉ lệ thắng từng bot, thời lượng ván, số mạng hạ, vật phẩm được nhặt) và so sánh trước/sau một thay đổi gameplay. Dùng sau mọi thay đổi luật chơi, thông số, vật phẩm hoặc bot.
---

# Đo cân bằng bằng mô phỏng

1. Trước khi sửa: `git stash` (hoặc dùng commit trước) và chạy
   `pnpm sim -- --rounds 500 --mode spin --map mixed --json > /tmp/before.json`.
2. Áp dụng thay đổi, chạy lại vào `/tmp/after.json` với cùng tham số và cùng `--seed`.
3. So sánh và trình bày bảng: bot | tỉ lệ thắng trước → sau | mạng hạ TB | thời lượng ván TB.
4. Cờ đỏ cần báo người dùng:
   - Một bot thắng > 30% (6 bot) hoặc < 5%.
   - Ván trung bình < 8 giây (quá nhanh) hoặc > 40 giây, hoặc > 10% ván hết giờ.
   - Tỉ lệ “tự hạ mình” > 25% số lần nổ.
5. Lặp lại cho `--map maze` và `--map open` nếu thay đổi liên quan đến tầm bắn hoặc tốc độ.
