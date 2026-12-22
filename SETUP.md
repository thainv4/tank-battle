# Cài đặt Claude Code cho dự án Tank Battle

Bộ khởi đầu này gồm:

| File | Vai trò |
|---|---|
| `CLAUDE.md` | Hướng dẫn chung, luôn được nạp: kiến trúc, lệnh, quy tắc bất biến |
| `docs/PLAN.md` | Kế hoạch theo phase/task, có tiêu chí “Xong khi” |
| `docs/legacy/prototype.html` | Bản game hiện tại — nguồn luật chơi khi port |
| `.claude/rules/*.md` | Quy tắc theo thư mục (core / client / server), chỉ nạp khi Claude đụng file khớp |
| `.claude/skills/*` | Quy trình lặp lại: thêm vật phẩm, thêm bot, đo cân bằng |
| `.claude/agents/netcode-reviewer.md` | Subagent soát tính tất định & an toàn mạng |
| `.claude/settings.json` | Quyền lệnh được phép, chặn đọc `.env`, hook tự format bằng Prettier |
| `.mcp.json` | MCP dùng chung cho dự án: Playwright, Context7, Figma |

## 1. Chuẩn bị

```bash
# Node LTS + pnpm
corepack enable
# Ngôn ngữ server cho plugin typescript-lsp
npm i -g typescript typescript-language-server
```

Giải nén bộ này thành thư mục gốc repo mới, `git init`, rồi mở Claude Code tại đó (`claude`).
Lần đầu Claude Code sẽ hỏi có tin MCP trong `.mcp.json` không — chọn đồng ý.

## 2. Plugin nên cài (marketplace chính thức)

Chạy trong Claude Code:

```
/plugin install typescript-lsp@claude-plugins-official
/plugin install frontend-design@claude-plugins-official
/plugin install commit-commands@claude-plugins-official
/plugin install code-review@claude-plugins-official
/plugin install feature-dev@claude-plugins-official
```

| Plugin | Dùng để | Mức |
|---|---|---|
| `typescript-lsp` | Báo lỗi kiểu ngay sau mỗi lần sửa, nhảy định nghĩa, tìm tham chiếu | Bắt buộc |
| `frontend-design` | Giữ giao diện menu/HUD có chủ đích, không “mẫu AI” | Nên có (Phase 2) |
| `commit-commands` | Lệnh commit / push / tạo PR nhanh | Nên có |
| `code-review` | Review PR tự động, lọc báo động giả | Nên có khi dùng GitHub PR |
| `feature-dev` | Quy trình làm tính năng nhiều bước (khám phá → thiết kế → làm → review) | Tuỳ chọn, cho Phase 3–4 |
| `github` | Làm việc với issue/PR trên GitHub | Tuỳ chọn |

Muốn cả nhóm dùng chung: thêm `--scope project` khi cài từ shell
(`claude plugin install <tên>@claude-plugins-official --scope project`).

## 3. MCP

| MCP | Có sẵn trong `.mcp.json` | Dùng để |
|---|---|---|
| Playwright (`@playwright/mcp`) | ✔ | Mở trang game, chụp ảnh desktop/mobile, bấm thử, chạy E2E |
| Context7 (`@upstash/context7-mcp`) | ✔ | Tra tài liệu đúng phiên bản của Vite, Vitest, Colyseus, NestJS, Prisma |
| Figma (`https://mcp.figma.com/mcp`) | ✔ (đăng nhập qua `/mcp`) | Đọc và vẽ thiết kế màn hình trên Figma |
| Chrome DevTools (`chrome-devtools-mcp`) | thêm khi cần | Đo FPS, profile hiệu năng canvas, xem lỗi console |
| PostgreSQL MCP | Phase 4 | Xem schema/dữ liệu khi làm bảng xếp hạng (chỉ dùng DB dev) |

Thêm Chrome DevTools khi cần đo hiệu năng:

```bash
claude mcp add chrome-devtools --scope project -- npx chrome-devtools-mcp@latest
```

## 4. Skill & rule đi kèm

- `/add-powerup` — thêm vật phẩm mới đủ 7 bước (data → luật → bot → vẽ → âm thanh → test → cân bằng).
- `/add-bot` — thêm/chỉnh tính cách bot, kiểm bằng mô phỏng 500 ván.
- `/sim-balance` — đo cân bằng trước/sau mọi thay đổi gameplay.
- Rule `core.md` cấm `Math.random`/`Date` trong core, giữ tính tất định — nền tảng cho chơi online và phát lại.

## 5. Bắt đầu

```
claude
> Đọc CLAUDE.md và docs/PLAN.md, rồi làm task 0.1.
```

Mỗi phiên một task; bật Plan mode (Shift+Tab) với task lớn; cuối Phase 1 và mỗi task Phase 3
gọi subagent: *“dùng netcode-reviewer soát thay đổi”*.
