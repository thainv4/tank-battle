# Kế hoạch triển khai Tank Battle

Mỗi task có **Xong khi** (Definition of Done). Làm theo thứ tự; đánh dấu `[x]` khi xong.
Nguồn luật chơi khi port: `docs/legacy/prototype.html`.

---

## Phase 0 — Khung dự án (≈ 0,5 ngày)

- [x] **0.1 Monorepo.** pnpm workspaces (`apps/*`, `packages/*`), Node LTS, `tsconfig.base.json`
  (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), project references.
  Package names: `@tank/core`, `@tank/client`.
  *Xong khi:* `pnpm install && pnpm typecheck` chạy được trên repo rỗng.
- [x] **0.2 Chất lượng code.** ESLint flat config (typescript-eslint, `import/no-cycle`,
  rule cấm `Math.random`/`Date.now`/`performance` trong `packages/core`), Prettier, Vitest
  workspace, `.editorconfig`, `.gitignore`, `.nvmrc`.
  *Xong khi:* `pnpm lint` và `pnpm test` chạy (0 test vẫn pass).
- [x] **0.3 Client rỗng.** `apps/client` Vite + TS, trang hiện canvas trắng, import được `@tank/core`.
  *Xong khi:* `pnpm dev` mở được trang; `pnpm build` ra `apps/client/dist`.
- [ ] **0.4 CI.** GitHub Actions: install (cache pnpm) → typecheck → lint → test → build, cho PR và `main`.
  Đã viết `.github/workflows/ci.yml` (kèm CD: build image lên `ghcr.io`, SSH deploy lên VPS — xem
  `docs/DEPLOY.md`); chưa thấy chạy xanh lần nào.
  *Xong khi:* workflow xanh trên commit đầu.

## Phase 1 — Tách logic vào `packages/core` (≈ 2 ngày)

Port từ prototype, giữ nguyên thông số (CELL 80, lưới 11×7, TR 13, TSPD 95, SPIN 2.7, BSPD 300,
đạn chạm tường là biến mất (không nảy), sống tối đa 9 giây, mìn kích hoạt sau 1 giây, bán kính nổ 54…).

- [x] **1.1 Kiểu dữ liệu & RNG.** `types.ts`: `GameConfig`, `GameState`, `Tank`, `Bullet`,
  `Mine`, `Missile`, `Pickup`, `TankInput`, `GameEvent` (union có `type`). `rng.ts`:
  mulberry32, state là số nguyên lưu trong `GameState`.
  *Xong khi:* test: cùng seed sinh cùng dãy 1000 số.
- [x] **1.2 Bản đồ.** `maze.ts`: DFS backtracker + đục tường theo `mapStyle` (maze/mixed/open),
  xuất `hw`, `vw`, `walls[]`; BFS `nextStep`; `lineOfSight`.
  *Xong khi:* test: mọi ô đều tới được nhau (1000 seed); tường biên luôn kín.
- [x] **1.3 Vật lý.** `physics.ts`: đẩy xe ra khỏi tường (circle vs AABB), xe đẩy xe, đạn chạm
  tường thì bị huỷ (không nảy, 2 sub-step), đạn chạm đạn triệt tiêu.
  *Xong khi:* test: đạn bắn vào tường bị huỷ ngay, vận tốc không bao giờ đổi hướng; đạn không xuyên tường ở 60 Hz;
  xe không bao giờ nằm trong tường sau 10k bước ngẫu nhiên.
- [x] **1.4 Mô phỏng.** `simulate.ts`: `createGame(config, seed)`,
  `step(state, inputs: Record<tankId, TankInput>): GameEvent[]` — bước cố định 1/60.
  Gồm: điều khiển `spin` / `spinrev` / `free`, bắn + hồi chiêu + giới hạn đạn, khiên,
  bắn nhanh, tăng tốc, mìn (nổ dây chuyền), tên lửa tự dẫn, hộp vật phẩm, kết thúc ván
  (≤1 xe sống hoặc hết 90 giây, trễ 1,2 giây).
  *Xong khi:* test tất định: chạy 2 lần cùng seed + cùng input ⇒ `hashState()` giống hệt.
- [x] **1.5 Dữ liệu.** `data/powerups.ts`, `data/bots.ts` (6 tính cách: err, keep, dodge, mine,
  cd, spd, tag), `data/tank.ts`. Không còn số “ma thuật” trong `simulate.ts`.
  *Xong khi:* đổi một số trong data đổi hành vi mà không sửa code khác.
- [x] **1.6 Bot.** `bot.ts`: `botInput(state, tankId, difficulty): TankInput` — chỉ đọc state,
  dùng RNG của state; né mìn/đạn/tên lửa, ngắm, đi nhặt vật phẩm, BFS tìm đường, chống kẹt.
  Kiểu `spin`: bot cũng chỉ được `move`/`fire`, phải chờ xoay đúng hướng.
  *Xong khi:* test: 6 bot tự đấu 200 ván không lỗi, ≥ 90% ván kết thúc trước giờ giới hạn.
- [x] **1.7 CLI mô phỏng.** `pnpm sim -- --rounds N --mode spin --map mixed` in tỉ lệ thắng từng bot,
  thời lượng ván trung bình, số mạng hạ trung bình.
  *Xong khi:* chạy 500 ván < 30 giây; dùng để cân bằng (skill `sim-balance`).

## Phase 2 — Client offline bằng parity với prototype (≈ 2–3 ngày)

- [x] **2.1 Vòng lặp.** Accumulator bước cố định 60 Hz, vẽ theo `requestAnimationFrame`
  (nội suy vị trí giữa 2 bước), tạm dừng khi tab ẩn, tua ×1/×2/×3.
- [x] **2.2 Renderer.** `render/` tách: sàn caro, lớp decal (vệt xích, vết cháy) trên canvas phụ,
  tường có bóng, xe (bóng, xích chuyển động, giật nòng, chớp lửa), khiên, đạn có vệt, mìn nhấp nháy,
  tên lửa, hộp vật phẩm nhấp nhô, hạt nổ, rung màn hình, đếm ngược 3-2-1. Hỗ trợ devicePixelRatio.
  *Xong khi:* ảnh chụp Playwright giống prototype về bố cục và màu.
- [x] **2.3 Input.** Bàn phím (1P, 2P cùng máy), cảm ứng: nút ĐI + BẮN + vật phẩm (kiểu spin),
  cần điều khiển (kiểu free). Map phím cấu hình được trong một file.
- [x] **2.4 Âm thanh.** WebAudio tổng hợp (không file), phát từ `GameEvent`, nút tắt tiếng, mở
  AudioContext ở lần chạm đầu.
- [x] **2.5 UI.** Menu cài đặt (kiểu điều khiển, chế độ, bản đồ, số bot, độ khó, vật phẩm, thắng trước N),
  HUD (tên vòng, đồng hồ, chip người chơi có ★ thắng · ✕ hạ · hiệu ứng), bảng tin “A 🎯 B”,
  màn tạm dừng, màn kết thúc ván/trận. Lưu cài đặt vào localStorage.
- [x] **2.6 E2E.** Playwright test: mở menu → bắt đầu → chờ một ván kết thúc (chế độ “Xem AI đấu” đã bỏ);
  test “Tự lái” nhấn giữ W 1 giây thì xe đổi vị trí.
- [ ] **2.7 Deploy tĩnh.** Cloudflare Pages (hoặc IIS nội bộ: `web.config` cho SPA + cache header).
  Đã có `public/_headers` (Cloudflare) và `public/web.config` (IIS); còn thiếu bước đẩy lên và lấy link.
  *Xong khi:* link công khai chạy được trên Chrome desktop và Safari iOS.
- [ ] **2.8 Giao diện điện thoại và máy tính bảng.** Đã có: bố cục theo kích thước màn hình trong `style.css`
  (điện thoại dọc, điện thoại xoay ngang, máy tính bảng cảm ứng, màn hẹp < 375px), vùng an toàn tai thỏ
  (`safe-area-inset`), vùng chạm ≥ 44px, E2E trên desktop, Pixel 7 (390×844), iPad dọc (820×1180) và iPad ngang
  (1180×820). Ưu tiên cầm ngang: ba cột, sân ở giữa, hai ngón cái ở hai góc dưới; cầm dọc thì sân sát hai mép,
  nút ghim đáy và có gợi ý xoay máy (tắt được). E2E thêm phần màn hình Safari chừa lại trên iPhone (390×664,
  750×342): nút không đè lên sân, trang không cuộn. Còn làm: thử tay trên máy thật (E2E chạy bằng Chromium, chưa phải Safari).
  *Xong khi:* ở 390px, iPad dọc và iPad ngang: chơi được hết một ván bằng cảm ứng; nút điều khiển ≥ 44px và
  không bị HUD hay bàn cờ che; menu và màn kết thúc không phải cuộn ngang; E2E xanh trên mọi cấu hình;
  thử tay trên một máy iOS và một máy Android thật.
- [x] **2.9 Âm thanh đầy đủ.** Vẫn tổng hợp bằng WebAudio, không file, không thư viện. `audio/cues.ts`: bảng tiếng
  động nhiều lớp, tiếng riêng cho xe mình, cho từng vật phẩm, thắng/thua, bấm nút; to nhỏ và trái phải theo vị trí.
  `audio/music.ts`: nhạc menu và nhạc trận viết bằng dữ liệu, dày dần khi sân thu hẹp, còn hai phe, hoặc ở các đợt
  sau của Sinh tồn. `audio/engine.ts`: tiếng máy xe. Menu có “Tiếng động” và “Nhạc nền” (Không/Nhỏ/To).
  *Xong khi:* E2E đo tín hiệu ra loa: có tiếng ở menu và trong trận, tắt thì im. Còn làm: nghe thử trên máy thật.

- [x] **2.10 Nhận ra xe mình.** Đầu ván sân tối đi, chỉ sáng quanh xe mình, có mũi tên và chữ “BẠN” (2 người chơi:
  P1, P2) rồi mờ dần (`render/spotlight.ts`). Vào trận thì bỏ các vòng tròn đánh dấu này, vì dễ nhầm với vật phẩm
  đang dùng; cả ván chỉ còn bảng tên có mũi nhọn.
- [x] **2.11 Phiên bản.** Menu và màn tạm dừng hiện `version` của `apps/client/package.json`.
- [x] **2.12 Xuất phát xa nhau.** Luật `arcade`: các xe cách nhau ít nhất `startGap` và ưu tiên ô khuất tầm nhìn của
  nhau (`startCells` trong `spawn.ts`); `classic` giữ như prototype. Trên bản đồ “Cân bằng” với 7 xe, số xe nổ trong
  3 giây đầu giảm từ khoảng 2 xuống 0,55 mỗi ván. `RULES_VERSION` 11.

**Mốc 1: bản offline hoàn chỉnh trên web.**

## Phase 3 — Chơi online (≈ 4–6 ngày)

Thiết kế: server có thẩm quyền chạy `core` 60 Hz; client gửi input khi thay đổi (kèm `seq`);
server gửi snapshot nén 20 Hz bằng message riêng (không dùng `@colyseus/schema` cho state game,
để `core` không phụ thuộc Colyseus); client nội suy trễ ~100 ms; xe của mình dự đoán nhẹ.

- [x] **3.0 Chuẩn bị cho server.** (a) Luồng trận đấu vào core: `createMatch(config, target, seed)`,
  `stepMatch(match, inputs)` (đếm ngược theo tick, ghi thắng, vô địch), `nextRound(match)`; seed
  từng ván lấy từ RNG của trận. Client `Session` chỉ còn accumulator, tạm dừng, tua, nội suy.
  (b) `step` không tự gọi bot: thiếu input ⇒ đứng yên với mọi xe; `withBots(state, inputs)` gán AI
  cho bot chưa có input; input có thể là `Controller` được gọi đúng lượt xe (giữ parity prototype).
  *Xong khi:* cùng seed + input ⇒ cả trận giống hệt; legacy parity vẫn xanh.
- [x] **3.1** `apps/server` Colyseus + `@tank/core`; room `battle` với options (map, bots, items, target).
- [x] **3.2** Giao thức `packages/protocol`: kiểu message, mã hoá snapshot gọn (mảng số, làm tròn).
- [x] **3.3** Phòng bằng mã mời 4 ký tự, phòng công khai ghép nhanh, bot lấp chỗ trống,
  chủ phòng bấm bắt đầu, xử lý rời/vào lại (`allowReconnection`).
- [x] **3.4** Client: màn sảnh (tạo/vào phòng), nội suy, hiển thị ping.
  *Xong khi:* sảnh và ô nhập mã mời dùng được trên điện thoại 390px và iPad (như 2.8).
- [x] **3.5** Chống lạm dụng: giới hạn tốc độ message, kiểm tra input hợp lệ, giới hạn số phòng.
- [x] **3.6** Test bằng `@colyseus/testing`: 2 client vào phòng, chơi hết một ván, kết quả khớp.
- [x] **3.6b Ghi trận để tìm lỗi.** Core xuất/nhận bản ghi trận: `{ version, config, seed, inputs }`,
  input chỉ lưu khi thay đổi (kèm số tick); input của bot không lưu (tính lại từ state).
  Server lưu bản ghi mỗi trận; `pnpm sim -- --replay file.json` chạy lại headless và báo tick đầu tiên lệch.
  *Xong khi:* test: ghi một trận rồi chạy lại ⇒ `hashState()` khớp ở mọi tick; đổi một input ⇒ báo đúng tick lệch.
- [ ] **3.7** Docker Compose (server + Caddy HTTPS/WSS), deploy VPS; health check.
  - [x] Docker Compose đủ bộ (web, game, api, postgres), health check, hướng dẫn `docs/DEPLOY.md`;
    `deploy/smoke.sh` dựng thử và kiểm từng dịch vụ (chạy cả trong CI).
  - [ ] Đưa lên VPS thật với tên miền.

**Mốc 2: chơi online với bạn bè bằng mã phòng.**

## Phase 4 — Tài khoản & xếp hạng (≈ 3–4 ngày)

- [x] **4.1** `apps/api` NestJS + Prisma + PostgreSQL: `User`, `Match`, `MatchPlayer`, `Rating`.
- [x] **4.2** Đăng nhập khách (tên ngẫu nhiên) + Google OAuth; JWT ngắn hạn.
- [x] **4.3** Game server gửi kết quả trận qua endpoint nội bộ (token dịch vụ); tính Elo.
- [x] **4.4** Trang bảng xếp hạng, hồ sơ, lịch sử trận ở client.
  *Xong khi:* các trang dùng được trên điện thoại 390px và iPad (như 2.8).
- [x] **4.5** Trang chính sách quyền riêng tư (`privacy.html`), có link ở menu và hồ sơ; Google cần nó để mở đăng nhập cho mọi người.
- [x] **4.6** Đăng ký và đăng nhập bằng tên đăng nhập + mật khẩu (scrypt). Đăng ký là nâng cấp tài khoản khách trên máy nên giữ
  điểm và lịch sử. Google chỉ là liên kết, không bắt buộc và không tự mở tài khoản mới; ai trước đây chỉ có Google vẫn
  đăng nhập được và đặt thêm được mật khẩu.
  *Xong khi:* E2E đăng ký, đăng xuất, đăng nhập lại ở desktop và 390px; tên trùng và mật khẩu sai được báo rõ.
- [x] **4.7** Đổi mật khẩu trong Hồ sơ (phải nhập mật khẩu hiện tại) và quên mật khẩu (xác nhận bằng Google đã liên kết, vì game
  không giữ email). Cả hai đều đăng xuất các máy khác.
  *Xong khi:* mật khẩu cũ và phiên cũ hết dùng được; E2E cả hai luồng ở desktop và 390px.

## Phase 5 — Mở rộng tuỳ chọn

- PWA (cài lên màn hình chính), Capacitor cho iOS/Android.
- Xem lại trận trong client (dùng bản ghi từ 3.6b, cần 7.1): thanh tua, tạm dừng, tốc độ, mở từ lịch sử trận;
  gắn `version` luật chơi, bản ghi khác phiên bản thì báo không xem được.
- Bản đồ thiết kế sẵn + trình tạo bản đồ. (Cướp cờ: xem 7.6.)
- “Chỉ huy LLM”: service server gọi LLM mỗi 1–2 giây chọn mục tiêu cấp cao cho bot; bot vẫn tự canh bắn.
- Giám sát: Sentry (client + server), log có cấu trúc, số liệu phòng/người chơi.

## Phase 6 — Ván đấu vui hơn (đề xuất 1–5)

Từ dùng trong ba phase này:

- **Bộ luật (ruleset):** một bảng thông số chọn khi tạo ván. `classic` giữ đúng prototype, `arcade` là luật mới.
- **Tất định (deterministic):** cùng số khởi đầu và cùng thao tác thì ván diễn ra y hệt.
- **Snapshot:** ảnh chụp trạng thái ván mà server gửi cho client 20 lần mỗi giây.
- **Buff:** hiệu ứng có thời hạn trên xe, ví dụ khiên 8 giây.

Số đo trước khi làm (6 bot, kiểu `spin`, 500 ván mỗi bản đồ, seed 1):

| Bản đồ | Hộp nhặt/ván | GPT thắng | Gemini thắng | Ván trung bình |
| --- | --- | --- | --- | --- |
| maze | 0,56 | 29% | 6% | 25,7 giây |
| mixed | 0,28 | 36% | 6% | 18,8 giây |
| open | 0,14 | 34% | 6% | 13,2 giây |

- [x] **6.1 Bộ luật.** (nhỏ, làm đầu tiên) `data/rules.ts` có `classic` và `arcade`; thêm `rules` vào
  `GameConfig` và `RoundInit`. Test `legacy-parity` chạy bằng `classic`; client, server và `pnpm sim` mặc định
  `arcade`, `pnpm sim` thêm cờ `--rules`. Lúc này hai bộ còn giống nhau. Tăng `PROTOCOL_VERSION`; từ đây mỗi
  thay đổi luật tăng `RULES_VERSION`.
  *Xong khi:* parity vẫn giống từng bit; số đo của `arcade` trùng bảng trên.
- [x] **6.2 Vật phẩm vào giữa trận.** (nhỏ, cần 6.1) Trong `arcade`: 4 hộp ngay đầu ván, hộp mới sau mỗi
  1,5–3 giây, tối đa 6 hộp, 70% rơi vào vùng giữa 5×3 ô, không rơi vào ô đang có hộp. Bot thích nhặt đồ
  (`seeker`) rẽ sang hộp trong tầm nhìn và cách dưới 120 px, kể cả khi đang thấy địch.
  Thử nháp với các số này: nhặt 2,4–3,3 hộp/ván, GPT 27–31%, Gemini 8–9%, ván 18–29 giây.
  *Xong khi:* mỗi bản đồ ≥ 2 hộp/ván; không bot nào > 31%; ván trung bình ≤ 30 giây.
- [x] **6.3 Điểm nhấn pha bắn.** (nhỏ, độc lập) `apps/client/src/game/highlights.ts`: từ event và state suy ra
  “Hạ đôi” (2 xe trong 3 giây), “Bắn xa”, “Suýt trúng”, “Trả thù”; mỗi loại có chữ và âm thanh. Phát bắn quyết
  định: chơi offline quay chậm 0,5 giây; online chỉ phóng to nhẹ để hình không trễ so với server.
  Tắt quay chậm và phóng to khi máy bật `prefers-reduced-motion`.
  *Xong khi:* có test cho từng loại; core không đổi; đã xem ảnh chụp desktop và 390px.
- [x] **6.4 Buff tổng quát.** (nhỏ, cần 6.1) Snapshot mã hoá buff theo bảng `POWERUPS`, thay cho ba cột cố định
  shield/rapid/speed. Vật phẩm khai báo được: kiểu điều khiển nào dùng được, thuộc bộ luật nào, tác động lên
  mình hay đối thủ.
  *Xong khi:* thêm một buff thử trong test mà không phải sửa `snapshot.ts`.
- [x] **6.5 Bốn vật phẩm mới.** (vừa, cần 6.4) Dùng skill `add-powerup`:
  - [x] **Đạn chùm** (buff 6 giây): 3 viên hình quạt; giới hạn đạn tính theo loạt. Mọi kiểu điều khiển.
  - [x] **Đảo chiều** (tác động lên đối thủ, 5 giây): xe xoay ngược. Chỉ `spin` và `spinrev`.
  - [x] **Con quay** (buff 6 giây): xoay nhanh gấp đôi. Chỉ `spin` và `spinrev`.
  - [x] **Khoá nòng** (bấm nút để dùng): ngừng xoay 2 giây để ngắm. Chỉ `spin` và `spinrev`.

  *Xong khi:* bot biết dùng; xe của mình khi chơi online không giật lúc buff bắt đầu và kết thúc
  (`predictTank`); không bot nào > 30%.
- [x] **6.6 Vòng bo.** (vừa, cần 6.1) Vành ô ngoài cùng sập ở giây 25, vành kế ở 35 và 45, nhấp nháy cảnh báo
  4 giây trước; cuối cùng còn 5×1 ô. Xe ở ô đã sập thì nổ, khiên không cứu, không ai được tính mạng
  (`KillCause` thêm `zone`). Vành nào sập được tính từ `state.time`, không thêm gì vào snapshot. Lúc tạo bản đồ
  đục thêm tường để mỗi vùng còn lại luôn liền nhau. Hộp không rơi vào ô sập; bot chạy khỏi ô sắp sập.
  *Xong khi:* test 1000 seed: mọi vùng còn lại đều liền nhau; ván hết giờ < 0,5%; bot chết vì bo < 10% số xe nổ.
- [x] **6.7 Hồn ma.** (vừa, cần 6.2 và 6.6) Người đã bị hạ lái hồn ma bằng chính `TankInput`: xoay, đi xuyên
  tường, nút vật phẩm thả một hộp ngẫu nhiên, hồi 12 giây. Hộp hiện sau 1,5 giây, cách mọi xe ít nhất 1,5 ô.
  Hồn ma không bắn, không chặn đạn. Bật ở phòng mã mời và “2 người”; tắt ở ghép nhanh vì trận đó tính Elo.
  “Tự lái” giữ cách tua nhanh hiện tại.
  *Xong khi:* bản ghi trận có hồn ma chạy lại khớp; server từ chối thả hộp sai luật; chơi được ở 390px.
- [x] **6.8 Ba mạng.** (vừa, cần 6.4) Trong `arcade`, mỗi xe có 3 mạng mỗi ván (`Ruleset.lives`); `classic` vẫn một phát là
  nổ. Đạn, mìn, tên lửa trừ 1 mạng, sau đó xe bất tử 1 giây (buff `safe`); rơi khỏi sân hoặc rời trận thì nổ ngay.
  Chỉ phát kết liễu tính là hạ xe. Hộp “Thêm mạng” (`heart`) cộng 1, tối đa 3; xe đủ mạng không nhặt được. Sinh tồn
  giữ một phát là nổ, hộp tim cộng mạng của lượt chơi và chỉ người chơi nhặt được. Đại Bàng đứng xa quá thì thắng
  36%, nên `arcade` cho nó lại gần hơn (`botKeepOf`). `RULES_VERSION` 12, `PROTOCOL_VERSION` 5.
  Số đo (6 bot, `spin`, 500 ván, seed 1), trước → sau: ván trung bình maze 20,7 → 29,7 giây, mixed 17,9 → 26,8,
  open 14,7 → 23,2; bot thắng nhiều nhất 26,4% → 27,2%; không ván nào hết giờ.
- [x] **6.9 Tường phá được.** (vừa, cần 6.1) Trong `arcade`, khoảng 60% tường trong là gạch (`Ruleset.bricks`), vỡ sau 2
  phát đạn hoặc tên lửa; còn lại là thép. Viền sân luôn là thép; `classic` không có gạch. Bot bắn xuyên gạch khi địch
  ở gần và chỉ bị gạch che (`breachDist`). Snapshot gửi mọi tường đã trúng đạn, nên mất event vẫn không lệch bản đồ.
  Số đo (6 bot, `spin`, 300 ván, seed 1): vỡ 3,2 tường/ván ở maze, 2,0 ở mixed, 0,9 ở open; ván trung bình
  26,9 / 25,1 / 23,1 giây; bot thắng nhiều nhất 26%.

**Mốc 3: ván đấu mới. Mời vài người chơi thử trước khi sang Phase 7.**

## Phase 7 — Chế độ mới (đề xuất 6)

- [x] **7.1 Phép tính giống nhau trên mọi trình duyệt.** (vừa) JavaScript không bảo đảm `Math.sin`, `cos`,
  `atan2`, `hypot` cho kết quả giống từng bit giữa Chrome, Safari và Node; lệch một chút là chạy lại trận ra kết
  quả khác. Viết bản riêng trong `core/math.ts` chỉ dùng + − × ÷ và `Math.sqrt`; ESLint cấm bản gốc trong core;
  test parity đưa cùng các hàm này vào prototype. Cần cho 7.5.
  Đã khớp trên Node, Chromium và WebKit (`e2e/determinism.spec.ts`). Firefox chỉ chạy trong CI vì bản của
  Playwright không mở được trên macOS 27, mà CI thì chưa chạy lần nào (0.4).
  *Xong khi:* cùng một bản ghi ra `hashState()` giống nhau trên Node, Chromium, WebKit và Firefox (Playwright);
  500 ván mô phỏng vẫn < 30 giây.
- [x] **7.2 Phe.** (vừa) `Tank.side`: đấu tự do thì mỗi xe một phe. Ván kết thúc khi còn ≤ 1 phe; `winner`,
  `wins`, `champion` tính theo phe.
  *Xong khi:* đấu tự do cho kết quả y như trước; test 2v2 thắng, hoà, và một người rời trận.
- [x] **7.3 Đồng đội 2v2.** (lớn, cần 7.2) Đạn xuyên qua đồng đội; mìn và tên lửa bỏ qua đồng đội; bot biết phe.
  Phòng mã mời chọn phe ở sảnh, bot lấp chỗ trống; có cả bản offline. Phe hiện bằng viền và ký hiệu, không chỉ
  bằng màu. Chưa tính Elo.
  *Xong khi:* E2E 2 client cùng phe chơi hết trận với 2 bot; sảnh dùng được ở 390px và iPad.
- [x] **7.4 Sinh tồn.** (lớn, cần 7.2) Một người, 3 mạng, chống từng đợt bot; các đợt nằm trong `data/waves.ts`.
  Bot vào giữa ván ở ô xa người chơi và có báo trước; một loại bot xuất hiện nhiều lần nên cần id riêng. Tắt
  vòng bo. Kỷ lục lưu trên máy. Chỉ offline, vì snapshot online cần danh sách xe cố định trong ván.
  *Xong khi:* mô phỏng 200 lượt không lỗi, đợt sau khó hơn đợt trước; kỷ lục còn sau khi tải lại trang.
- [x] ~~**7.5 Thử thách hằng ngày.**~~ (đã gỡ bỏ hoàn toàn ngày 25/12/2026, cả client, API và bảng điểm) (lớn, cần 7.1) API phát cấu hình và seed theo ngày (giờ Việt Nam): 5 ván với
  5 bot, điểm = ván thắng × 3 + số xe hạ, bằng điểm thì ai xong nhanh hơn xếp trên. Client nộp bản ghi; API tự
  chạy lại bằng cấu hình của mình rồi tính điểm, giới hạn độ dài bản ghi và số lần nộp. Mỗi người giữ điểm cao nhất.
  *Xong khi:* bản ghi bị sửa hoặc sai ngày bị từ chối; bảng xếp hạng ngày dùng được ở 390px.

- [x] **7.6 Cướp cờ 2v2.** (lớn, cần 7.3) Luật trong `core/ctf.ts`, thông số trong `data/ctf.ts`: 3 điểm hoặc
  hơn điểm sau 3 phút, cờ rơi tự về sau 10 giây, xe nổ quay lại sau 4 giây. Mê cung đối xứng trái phải. Người
  rời trận thì bot lái tiếp xe đó ngay. Bot chia việc trong `core/errand.ts`. Có cả offline và phòng mã mời; chưa
  tính Elo. Tăng `RULES_VERSION` lên 13, `PROTOCOL_VERSION` lên 6. Đo bằng `pnpm sim -- --format ctf`.
  *Xong khi:* mỗi phe thắng 45–55% khi toàn bot; ít nhất 2 lần ghi điểm mỗi ván; E2E 2 client cùng phe chơi hết trận.

**Mốc 4: có bốn cách chơi mới.**

## Phase 8 — Lý do quay lại (đề xuất 7)

- [x] **8.4 Thành tích.** (vừa) Danh sách trong `packages/protocol`, tính ở API từ trận online đã lưu, ví dụ
  “Hạ 50 xe”, “Thắng 10 trận”, “Chơi 7 ngày”. Khách cũng nhận; đăng nhập Google để giữ khi đổi máy.
  *Xong khi:* một trận báo hai lần chỉ tính một lần; người chơi cũ được tính từ lịch sử có sẵn.
- [x] **8.5 Ngoại hình.** (vừa, cần 8.4) Mở khoá hoa văn thân xe, vệt xích, kiểu nổ. Màu thân vẫn theo chỗ ngồi
  để phân biệt các xe. API kiểm tra quyền dùng; không món nào đổi sức mạnh hay kích thước xe.
  *Xong khi:* người khác trong phòng thấy đúng ngoại hình; món chưa mở khoá bị từ chối; 6 xe vẫn dễ phân biệt ở 390px.

- [x] **8.6 Mẫu xe.** (vừa, cần 8.5) Năm mẫu: Xe Thép (trước đây: Thép vàng), Cua Nhỏ, Mèo Con, Khủng Long, Voi Chiến; vẽ trong `render/tanks.ts`,
  chọn ở menu trước trận, mở sẵn cho mọi người. Chỉ khác hình vẽ; hoa văn đã mở khoá vẫn hiện trên mọi mẫu.
  Máy nhớ lựa chọn và gửi lên tài khoản khi vào phòng online. Tăng `PROTOCOL_VERSION` lên 7.
  *Xong khi:* người khác trong phòng thấy đúng mẫu; đổi mẫu không đổi luật chơi; chọn được ở 390px.

**Mốc 5: chơi xong có thứ để giữ và quay lại.**

## Phase 9 — Giao diện dễ dùng hơn

Chỉ sửa client: luật chơi và tin nhắn mạng giữ nguyên. Không làm màn tập lái (đã cân nhắc và bỏ).

- [x] **9.1 Màn Cài đặt riêng.** Âm lượng, rung, chuyển động, cỡ và bên của nút bấm nằm trong một hộp thoại, mở từ menu,
  màn tạm dừng, và trong trận online. `settings.ts` tách `MATCH_OPTIONS` (luật chơi) và `DEVICE_OPTIONS` (thiết bị).
  `motion.ts` là nơi duy nhất quyết định có giảm chuyển động hay không.
- [x] **9.2 Menu gọn.** Xe lớn đổi mẫu bằng ‹ ›, bốn thẻ thể thức, phần còn lại trong “Tuỳ chỉnh”, “Cách chơi” mở bằng nút.
  *Xong khi:* nút “Bắt đầu” thấy ngay, không cần cuộn, trên mọi cấu hình E2E.
- [x] **9.3 Dễ đọc trong trận.** Bảng tên tự tránh nhau; tim và hiệu ứng của mình hiện lớn, có vòng đếm ngược.
- [x] **9.4 Phản hồi khi trúng đạn.** Viền sân chớp đỏ, điện thoại rung.
- [x] **9.5 Giải thích vật phẩm** ở lần gặp đầu tiên.
- [x] **9.6 Bỏ qua** phần còn lại của ván khi đã bị hạ (chơi offline).
- [x] **9.7 Màn kết thúc ván.** Bảng xếp hạng ván, danh hiệu, tiến độ thành tích sau trận online.

## Phase 10 — Giao diện mới và năm map

Chỉ sửa client: luật chơi và tin nhắn mạng giữ nguyên. Mẫu để làm theo là bản demo đã duyệt ngày 25/12/2026:
<https://claude.ai/artifact/SWfTzpPsqim3QLvATb5BTZ>. Map chỉ là hình ảnh, chọn trên từng máy, không gửi qua mạng.

- [x] **10.1 Khung vẽ map.** (lớn) Mỗi map là một mục trong `render/maps/`: màu nền, tường thép, tường gạch, cột, cảnh
  xung quanh. Nền vẽ một lần mỗi ván, lớp tường vẽ lại khi gạch nứt hoặc vỡ; cảnh phủ hết màn hình. Làm trước map Đền cổ rừng sâu.
  *Xong khi:* tường gạch và tường thép phân biệt được ở 390px; xe nép sau tường vẫn thấy; 60 khung hình/giây trên máy tính.
- [x] **10.2 Bốn map còn lại.** (vừa, cần 10.1) Đảo san hô, Làng tuyết, Hẻm núi đỏ, Phố cổ đêm hội; phần sân sụp theo từng map.
  *Xong khi:* thêm một map chỉ là thêm một mục dữ liệu; đủ bốn thể thức đọc được trên cả năm map.
- [x] **10.3 Màu và chữ theo map.** (nhỏ, cần 10.2) `theme.ts` có bộ màu cho từng map, phông Paytone One và Nunito.
  *Xong khi:* `theme.test.ts` kiểm tra cả năm bộ màu; chữ đủ tương phản trên mọi map.
- [x] **10.4 Menu mới.** (vừa, cần 10.3) Chọn map bằng ảnh, xe máy đấu nhau phía sau, thể thức, xe và nút “Bắt đầu”.
  Hộp “Tuỳ chỉnh trận” giữ đủ: kiểu điều khiển, số người chơi, mật độ tường (tên mới của “Bản đồ”), số xe AI, độ khó AI, vật phẩm, thắng trước.
  *Xong khi:* nút “Bắt đầu” thấy ngay không cần cuộn trên mọi cấu hình E2E; lựa chọn cũ của người chơi không mất.
- [x] **10.5 Màn trong trận.** (vừa, cần 10.3) Thanh trên, nút chạm, tạm dừng, kết quả ván; giữ bảng tin hạ xe, tim và vòng đếm
  ngược hiệu ứng, lời giải thích vật phẩm và viền đỏ khi trúng đạn.
- [x] **10.6 Sân xoay dọc trên điện thoại.** (vừa, cần 10.1) Cầm dọc thì sân quay 90°; `free` trừ đi góc quay khi đọc hướng.
  *Xong khi:* đẩy cần hướng nào xe đi hướng đó, ở cả hai chiều cầm máy.
- [x] **10.7 Các màn còn lại.** (vừa, cần 10.3) Online, phòng chờ, bảng xếp hạng, hồ sơ (kèm nút Hồ sơ ở menu). Cài đặt và cách chơi đã đổi ở 10.4.
  *Xong khi:* không màn nào còn kiểu cũ; không cuộn ngang ở 390px.

## Phase 11 — Cách bắn mới

- [x] **11.1 Giữ để ngắm, thả để bắn.** (vừa) Giữ nút Bắn thì xe xoay chậm còn một nửa và chưa có đạn; thả tay mới bắn.
  Thông số `aimTurn` trong `data/rules.ts`: `arcade` là 0,5; `classic` là `null`, vẫn giống prototype. Bot theo cùng luật,
  chúng bấm rồi thả ngay. Áp dụng cho cả ba kiểu điều khiển. Tăng `RULES_VERSION` lên 15.
  *Xong khi:* giữ nút không có đạn, thả ra đúng một phát; chơi online xe mình không giật khi ngắm; cân bằng bot không lệch.

## Phase 12 — Đồ hoạ mới

Chỉ sửa client: luật chơi và tin nhắn mạng giữ nguyên. Mẫu để làm theo là bản demo đã duyệt ngày 26/12/2026:
<https://claude.ai/artifact/58EKisPzBQp93NjY8CAPXT>.

- [x] **12.1 Nổ, khói và đạn.** (vừa) `render/particles.ts`: cầu lửa thành khói, mảnh vỡ văng ra và nằm lại, chớp nòng súng;
  đuôi đạn mang màu xe bắn; xe còn một mạng thì bốc khói. Kiểu nổ (pháo giấy, tim, sao) vẫn giữ.
  *Xong khi:* khói bay lên phía trên màn hình ở cả hai chiều cầm máy; số hạt có giới hạn.
- [x] **12.2 Xe có khối.** (lớn) Cả năm mẫu xe đứng nổi trên sân, bóng đổ cùng hướng với tường, cháy sém theo số mạng đã mất.
  Mẫu thép dựng từ các khối (`render/steel.ts`), mẫu thú xếp lớp từ chính hình phẳng (`render/solid.ts`); ảnh ở menu vẫn là hình phẳng.
  *Xong khi:* đủ hoa văn, huy hiệu trên cả năm mẫu, nhìn từ mọi góc.
- [x] **12.3 Ánh sáng.** (lớn, cần 12.1 và 12.2) `render/lights.ts`: nắng xiên, đèn pha, đạn, vật phẩm và vụ nổ hắt sáng, tường chắn
  sáng tạo bóng. Cài đặt “Đồ hoạ”: Theo máy, Đẹp, Nhẹ; “Theo máy” tự bỏ ánh sáng rồi tới thời tiết khi máy chậm (`render/pace.ts`).
  *Xong khi:* vùng sắp sập, mìn và vật phẩm vẫn dễ thấy trong bóng tối.
- [x] **12.4 Thời tiết.** (nhỏ) Mưa, gió biển, tuyết dày, bão bụi, pháo hoa: mỗi map một mục `weather`; tắt được trong Cài đặt,
  và tự tắt khi chọn ít chuyển động.
- [x] **12.6 Buổi trong ngày.** (nhỏ, cần 12.3) Mỗi ván ngẫu nhiên sáng, trưa, chiều hoặc đêm, không trùng ván trước
  (`render/daytime.ts`). Phố cổ luôn là đêm hội; mức “Nhẹ” không có ánh sáng nên luôn là ban ngày.
- [x] **12.7 Hết giật trong trận.** (vừa, cần 12.3) Đo trên máy tính dùng GPU tích hợp. Hình xe được lưu theo từng góc
  (`render/tank-tiles.ts`, vẽ sẵn lúc đếm ngược), bảng tên và tim cũng vậy (`render/stamps.ts`); đèn chỉ tính phần nó chiếu tới;
  mưa và tuyết không còn là một nét vẽ phủ cả màn hình; ảnh trên HUD chuẩn bị trước, không nén PNG giữa lúc giao tranh.
  “Theo máy” giảm đồ hoạ khi một phần tư số khung bị chậm.
  *Xong khi:* hạ xe, gạch vỡ và nhặt vật phẩm không làm khựng; hình vẽ không đổi.
- [x] **12.8 Hết giật trên đảo san hô.** (nhỏ, cần 12.7) Vết cháy của xe mất mạng là ảnh riêng, dùng chung cho mọi màu, nên
  trúng đạn không phải vẽ lại xe ở mọi góc; bọt sóng chia thành nét ngắn; mọi đèn vẽ chung một tấm rồi mới ghép.
  “Theo máy” chỉ đánh giá tốc độ khi đang chơi, không tính lúc đếm ngược.
  *Xong khi:* đủ 7 xe trên đảo, mức “Đẹp”, dưới 1% số khung dài hơn 25 ms; hình vẽ không đổi.
- [x] **12.9 Hết khựng khi xe mình trúng đạn.** (nhỏ, cần 12.8) Trái tim vừa mất phóng to làm trang dài thêm 1 px: thanh cuộn
  hiện ra rồi biến mất, mỗi lần như vậy cả bản đồ bị vẽ lại, mất khoảng 120 ms. Phần tràn ra ngoài trang nay bị cắt
  (`.wrap` trong `style.css`). Vết cháy vẽ sẵn không còn bị xoá trong ván dài, xe hình thú cũng có sẵn hình bị cháy.
  Màn hình lắc êm thay vì giật ngẫu nhiên, và chỉ khi xe mình trúng đạn hoặc có xe nổ.
  *Xong khi:* 0,6 giây sau khi trúng đạn có dưới 1% số khung dài hơn 25 ms (trước: 15%, sau: dưới 0,3%).
- [x] **12.10 Hết khựng khi chuyển màn.** (vừa, cần 12.7) Mỗi lần đổi màn, cả bản đồ bị vẽ lại ngay lúc bấm nút, trang đứng
  100–300 ms, máy bận thì tới 0,9 giây. Nay bản đồ do một worker vẽ (`render/maps/workshop.ts`): màn mới hiện ngay, sân mờ dần
  vào khi vẽ xong, đếm ngược chờ sân. Online, hồ sơ, xếp hạng dùng lại nền của menu nên không vẽ gì. Hình xe vẽ sẵn lúc đếm
  ngược chuyển sang CPU. Trình duyệt không có `OffscreenCanvas` thì vẽ ngay trên trang như trước.
  *Xong khi:* qua lại giữa menu và các trang khác không có khung nào dài hơn 50 ms.
- [ ] **12.5 Đo trên điện thoại thật.** (nhỏ, cần 12.3) Xem “Theo máy” có chọn đúng mức trên máy yếu và máy vừa.

## Phase 13 — Màu xe

- [x] **13.1 Chọn màu xe.** (vừa) 12 màu trong `data/players.ts`, chọn ở menu (cả hai người chung máy) và ở phòng chờ online.
  Xe máy bị người chơi lấy màu thì đổi sang màu còn trống (`botColors`). Online: ai chọn trước được trước, server quyết định.
  Sinh tồn: xe máy cùng loại vẫn cùng màu nhau. Tăng `PROTOCOL_VERSION` lên 8; luật chơi không đổi.
  *Xong khi:* không có hai xe trùng màu trong trận; vào phòng mà màu của mình đã có người giữ thì được báo và chọn lại.

---

## Cách giao việc cho Claude Code

1. Mở phiên mới, bật Plan mode (Shift+Tab), gõ: *“Làm task 1.3 trong docs/PLAN.md”*.
2. Duyệt kế hoạch Claude đưa ra, cho chạy. Claude phải chạy typecheck/lint/test trước khi báo xong.
3. Phase 1, 3, 6 và 7 dùng subagent `netcode-reviewer` để soát tính tất định trước khi commit.
4. Một task = một commit (hoặc một PR nếu dùng GitHub).
