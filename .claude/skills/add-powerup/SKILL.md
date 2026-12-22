---
name: add-powerup
description: Thêm một vật phẩm (power-up) mới vào game xe tăng — dữ liệu, hiệu ứng trong core, cách bot dùng, hình vẽ, âm thanh và test. Dùng khi người dùng muốn thêm vật phẩm, vũ khí hoặc buff mới.
---

# Thêm vật phẩm mới

Làm đủ các bước, theo thứ tự:

1. **Dữ liệu** — thêm mục vào `packages/core/src/data/powerups.ts`:
   `id`, `color`, `label` (tiếng Việt), `kind` (`buff` có thời lượng | `item` dùng bằng nút),
   `duration` hoặc `count`, `spawnWeight`.
2. **Luật** — cài hiệu ứng trong core:
   - `buff`: trường thời gian trên `Tank`, giảm dần trong `step()`.
   - `item`: nhánh trong `useItem()`; nếu sinh vật thể mới (như mìn, tên lửa) thì thêm mảng trong
     `GameState`, cập nhật trong `step()`, và phát `GameEvent` cho mỗi việc đáng kể.
   Giữ tất định: chỉ dùng RNG của state.
3. **Bot** — trong `bot.ts`, thêm điều kiện bot dùng/nhặt vật phẩm, tham số hoá qua `data/bots.ts` nếu cần.
4. **Client** — biểu tượng trong `SYMBOLS` (`apps/client/src/render/art.ts`), hình vẽ vật thể (nếu có) trong `render/renderer.ts`, âm thanh khi nhặt trong bảng `PICKUPS` và tiếng của event mới trong `EFFECTS` (`apps/client/src/audio/cues.ts`),
   chip HUD hiển thị icon khi đang có.
5. **Test** — `*.test.ts`: nhặt vật phẩm thì có hiệu ứng; hết thời lượng thì mất; dùng item giảm `count`;
   test tất định vẫn pass.
6. **Cân bằng** — chạy skill `sim-balance` (500 ván) trước/sau, báo thay đổi tỉ lệ thắng và thời lượng ván.
7. Cập nhật phần hướng dẫn vật phẩm trong menu (`src/i18n/vi.ts`).
