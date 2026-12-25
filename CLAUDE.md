# Tank Battle — hướng dẫn cho Claude Code

Game xe tăng 2D nhìn từ trên xuống, mê cung lưới, đạn chạm tường là biến mất (không nảy); tường gạch vỡ sau 2 phát,
tường thép thì không. Mỗi xe có 3 mạng mỗi ván,
trúng một phát mất 1 mạng (luật `classic` và bản mẫu: một phát là nổ).
Kiểu điều khiển chính: xe **luôn tự xoay tròn**, giữ nút Đi để chạy thẳng, canh lúc để bắn.
Giữ nút Bắn là ngắm (xoay chậm còn một nửa), thả tay đạn mới bay ra (luật `classic`: bấm là bắn ngay).
Bản mẫu chạy được (một file HTML): `docs/legacy/prototype.html` — đây là nguồn sự thật về
luật chơi và cảm giác chơi khi port. Kế hoạch triển khai: `docs/PLAN.md`.

## Kiến trúc (pnpm monorepo, TypeScript strict)

```
packages/core     Logic game thuần: không DOM, không Node API, không Math.random, không Date.
apps/client       Vite + TS + Canvas 2D: vẽ, input, âm thanh, UI. Chạy core khi chơi offline.
packages/protocol Kiểu dữ liệu và mã hoá tin nhắn giữa client, server và api.
apps/server       Colyseus: phòng chơi online, chạy core có thẩm quyền.
apps/api          NestJS + Prisma + PostgreSQL: tài khoản, lịch sử, xếp hạng.
deploy            Docker Compose + Caddy; hướng dẫn: `docs/DEPLOY.md`.
```

Hướng phụ thuộc chỉ một chiều: `client`, `server`, `api` → `protocol` → `core`.
`core` không import gì từ app hay `protocol`.

## Lệnh

- `pnpm install` — cài đặt
- `pnpm dev` — chạy client (Vite)
- `pnpm dev:all` — client + server + api (cơ sở dữ liệu nằm trong bộ nhớ, tắt là mất; đặt `DATABASE_URL` trong `dev.local.env` — không commit — để api dùng Postgres thật)
- `pnpm test` — Vitest toàn repo; `pnpm --filter @tank/core test` cho riêng core
- `pnpm e2e` — Playwright trên bản build (lần đầu: `pnpm --filter @tank/client exec playwright install chromium webkit`); màn hình `desktop` và `mobile`
- `pnpm typecheck` · `pnpm lint` · `pnpm build`
- `pnpm sim -- --rounds 200` — mô phỏng headless nhiều ván, in thống kê
- Đổi `apps/api/prisma/schema.prisma` ⇒ `pnpm --filter @tank/api exec prisma generate` và thêm migration
- `./deploy/smoke.sh` — dựng cả hệ thống bằng Docker rồi thử từng dịch vụ

Trong lúc đang code: chỉ chạy test liên quan tới file vừa sửa, `pnpm exec vitest related --run <file>`, và e2e theo
từng file, `pnpm e2e <tên spec>`.
Trước khi báo xong một task: chạy `pnpm typecheck && pnpm lint && pnpm test` một lần, tất cả phải xanh; chỉ chạy lại
phần bị lỗi sau khi sửa. `pnpm lint` có cache; nghi cache cũ thì xoá `node_modules/.cache/eslint`. CI luôn lint từ đầu.

## Quy tắc bất biến

1. **Tất định (deterministic):** core chạy bước cố định `1/60` giây; mọi ngẫu nhiên đi qua
   RNG có seed trong state (`state.rng`). Cùng seed + cùng chuỗi input ⇒ cùng kết quả.
2. **Input là cổng duy nhất:** người chơi, bot, người chơi online, LLM đều tạo
   `TankInput = { move, fire, item }` (kiểu `spin`) hoặc thêm `angle` (kiểu `free`).
3. **Core không gây hiệu ứng phụ:** âm thanh, rung màn hình, hạt nổ, thông báo… được core
   phát ra dưới dạng `GameEvent[]`; client tự quyết vẽ/phát.
4. **Dữ liệu hơn là nhánh code:** vật phẩm, tính cách bot, thông số xe nằm trong
   `packages/core/src/data/*.ts`. Thêm nội dung = thêm một mục, không thêm `if/else` rải rác.
5. Không thêm thư viện mới khi chưa nêu lý do trong mô tả commit/PR.
6. Văn bản hiển thị cho người chơi bằng tiếng Việt; code, tên biến, commit bằng tiếng Anh.

## Cách làm việc

- Mỗi phiên làm **một task** trong `docs/PLAN.md`. Đọc task, lên kế hoạch ngắn, làm, test,
  rồi đánh dấu `[x]` trong PLAN.md và commit (`feat(core): ...`, Conventional Commits).
- Sửa logic trong core ⇒ thêm/sửa test Vitest tương ứng. Lỗi đã sửa ⇒ thêm test tái hiện.
- Mỗi lần phát hành: tăng `version` trong `apps/client/package.json` — số này hiện ở menu và màn tạm dừng,
  độc lập với `RULES_VERSION` (luật chơi) và `PROTOCOL_VERSION` (tin nhắn mạng).
  Hook `.githooks/pre-push` so với `origin/main`: tự tăng và commit số này theo loại commit (`feat`/`fix`), rồi dừng để
  push lại. Sửa core/protocol mà chưa tăng hai số kia thì push bị chặn; nếu không cần tăng, ghi
  `Rules-Version: unchanged` hoặc `Protocol-Version: unchanged` ở cuối commit message.
- Khi luật chơi chưa rõ: làm giống `prototype.html`; nếu prototype mâu thuẫn với PLAN, hỏi.
- Thay đổi UI ⇒ mở trang bằng Playwright MCP, chụp ảnh màn hình desktop + mobile (390px) để tự kiểm.