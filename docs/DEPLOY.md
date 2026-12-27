# Đưa game lên máy chủ

Cả game chạy trên **một máy chủ thuê (VPS)** bằng Docker Compose, công cụ bật nhiều chương trình
cùng lúc theo một file cấu hình ([deploy/compose.yaml](../deploy/compose.yaml)):

| Tên        | Việc                                                                                   |
| ---------- | -------------------------------------------------------------------------------------- |
| `web`      | Caddy: cửa ra vào duy nhất. Phát trang game, tự xin chứng chỉ HTTPS, chuyển tiếp phần còn lại |
| `game`     | Máy chủ trận đấu (`https://<tên miền>/ws`)                                              |
| `api`      | Tài khoản, lịch sử, xếp hạng (`https://<tên miền>/api`)                                 |
| `migrate`  | Cập nhật cấu trúc cơ sở dữ liệu rồi tự tắt                                              |
| `postgres` | Cơ sở dữ liệu, không mở ra ngoài                                                        |

## Cần có

- Một VPS Linux đã cài [Docker](https://docs.docker.com/engine/install/).
- Một tên miền trỏ (bản ghi `A`) về địa chỉ IP của VPS.
- Tường lửa mở cổng 80 và 443.

## Lần đầu

```sh
git clone <địa chỉ repo> tank-battle && cd tank-battle
cp deploy/env.example deploy/.env
nano deploy/.env          # điền tên miền và ba bí mật; tạo bí mật: openssl rand -hex 32
docker compose -f deploy/compose.yaml up -d --wait
```

Lệnh này tải các image (gói chương trình dựng sẵn) mà GitHub Actions đã build từ nhánh `main` về
từ GitHub Container Registry (`ghcr.io`), nên VPS không phải tự build. `--wait` chỉ báo xong khi mọi
dịch vụ đều "khoẻ" (health check). Mở `https://<tên miền>` để chơi.

Muốn build ngay trên VPS (ví dụ thử một nhánh chưa lên `main`): thêm `--build` vào lệnh.

## Cập nhật bản mới

Khi đã bật [tự động cập nhật](#tự-động-cập-nhật-cicd), mỗi lần đẩy code vào `main` là đủ. Làm tay:

```sh
git pull && docker compose -f deploy/compose.yaml pull && docker compose -f deploy/compose.yaml up -d --wait
```

Người đang trong trận sẽ bị ngắt khi máy chủ trận đấu khởi động lại; kết quả các ván đã xong vẫn
được lưu. Nên cập nhật lúc vắng.

## Tự động cập nhật (CI/CD)

[.github/workflows/ci.yml](../.github/workflows/ci.yml) chạy trên GitHub Actions:

| Job      | Khi nào                          | Việc                                                                 |
| -------- | -------------------------------- | -------------------------------------------------------------------- |
| `check`  | mọi pull request và push `main`  | typecheck, lint, test, build, e2e                                    |
| `smoke`  | như trên                         | `deploy/smoke.sh`: dựng cả hệ thống bằng Docker, hỏi thử từng dịch vụ |
| `images` | push `main`, hai job trên xanh   | build 4 image (`web`, `game`, `api`, `migrate`), đẩy lên `ghcr.io`   |
| `deploy` | sau `images`, nếu đã cấu hình VPS | SSH vào VPS, kéo đúng image của commit đó, khởi động lại, hỏi thử   |

Chưa cấu hình VPS thì `deploy` tự bỏ qua, các job khác vẫn chạy. Cài đặt một lần:

1. **Trên VPS:** làm xong mục [Lần đầu](#lần-đầu). Người dùng SSH phải chạy được `docker` không
   cần `sudo` (`sudo usermod -aG docker <tên>`, rồi đăng nhập lại).
2. **Tạo khoá SSH riêng cho GitHub** (trên máy mình):

   ```sh
   ssh-keygen -t ed25519 -N '' -C github-deploy -f deploy_key
   ssh-copy-id -i deploy_key.pub <tên>@<IP VPS>     # cho phép khoá này vào VPS
   ssh-keyscan <IP VPS>                              # "dấu vân tay" của VPS, dùng ở bước 3
   ```

3. **Trên GitHub:** repo → *Settings* → *Secrets and variables* → *Actions*.
   - Tab **Secrets** (giữ kín):
     - `DEPLOY_SSH_KEY`: toàn bộ nội dung file `deploy_key` (khoá bí mật).
     - `DEPLOY_KNOWN_HOSTS`: kết quả lệnh `ssh-keyscan` ở trên. Nhờ nó GitHub chỉ nói chuyện với đúng VPS của bạn.
   - Tab **Variables** (không bí mật):
     - `DEPLOY_HOST`: IP hoặc tên miền của VPS. Có biến này thì `deploy` mới chạy.
     - `DEPLOY_USER`: tên người dùng SSH.
     - `DOMAIN`: tên miền của game, để kiểm tra sau khi cập nhật.
     - Tuỳ chọn: `DEPLOY_PORT` (mặc định `22`), `DEPLOY_DIR` (thư mục repo trên VPS, tính từ thư
       mục nhà; mặc định `tank-battle`), `GOOGLE_CLIENT_ID` (xem bên dưới).

   Xong thì xoá `deploy_key` trên máy mình. Muốn bấm duyệt trước mỗi lần lên mạng: *Settings* →
   *Environments* → `production` → *Required reviewers*.

Cập nhật lại bằng tay: tab *Actions* → *CI/CD* → *Run workflow*. Quay về bản cũ: chạy lại job
`deploy` của lần chạy cũ (*Re-run jobs*), vì mỗi lần chạy giữ image của đúng commit đó.

File `deploy/.env` trên VPS vẫn là chỗ giữ bí mật của máy chủ; GitHub không bao giờ thấy nó.

## Đổi tên miền

1. Trỏ bản ghi `A` của tên miền mới về VPS, chờ `nslookup <tên miền mới>` hiện đúng IP.
2. Trong `deploy/.env`, ghi tên miền mới vào `DOMAIN` và tên miền cũ vào `OLD_DOMAIN`, rồi chạy lại
   lệnh cập nhật. Link cũ tự chuyển sang tên miền mới, miễn là tên miền cũ vẫn trỏ về VPS.

Trình duyệt lưu đăng nhập riêng cho từng tên miền, nên người chơi phải đăng nhập lại.

## Đăng nhập Google (tuỳ chọn)

Người chơi đăng ký bằng tên đăng nhập và mật khẩu, không cần cấu hình gì. Google chỉ là cách đăng nhập thêm, liên kết
vào tài khoản đã đăng ký, và là cách duy nhất để lấy lại mật khẩu đã quên.

1. Vào [Google Cloud Console](https://console.cloud.google.com/apis/credentials), tạo
   **OAuth client ID** loại *Web application*.
2. Thêm `https://<tên miền>` vào **Authorized JavaScript origins**.
3. Ghi client ID vào `GOOGLE_CLIENT_ID` ở hai chỗ: `deploy/.env` trên VPS (máy chủ tài khoản kiểm
   tra đăng nhập bằng nó) và biến `GOOGLE_CLIENT_ID` trên GitHub (mã này được đóng vào trang game
   lúc build). Rồi chạy lại workflow (*Run workflow*).

4. Để mọi người đăng nhập được: *Google Auth Platform* → *Branding*, điền trang chủ `https://<tên miền>` và
   chính sách quyền riêng tư `https://<tên miền>/privacy.html`; rồi *Audience* → **Publish app**.

Đổi những gì game lưu về người chơi thì sửa cả `apps/client/public/privacy.html`.

Để trống thì game không hiện nút Google.

## Trông coi

```sh
docker compose -f deploy/compose.yaml ps              # dịch vụ nào đang khoẻ
docker compose -f deploy/compose.yaml logs -f game    # nhật ký, đổi `game` thành tên khác
curl https://<tên miền>/ws/health                     # {"ok":true}
curl https://<tên miền>/api/health
```

Sao lưu cơ sở dữ liệu (nên đặt lịch chạy hằng ngày và chép file sang máy khác):

```sh
docker compose -f deploy/compose.yaml exec -T postgres pg_dump -U tank tank | gzip > tank-$(date +%F).sql.gz
```

Ổ đĩa đầy (`no space left on device`): mỗi lần `deploy` đã tự xoá image cũ của game trước khi tải bản mới.
Nếu vẫn đầy, xem cái gì chiếm chỗ:

```sh
df -h /
docker system df
docker image prune -a      # xoá image không container nào dùng, của mọi dự án trên máy
```

Không dùng `docker volume prune` hay `docker system prune --volumes`: chúng có thể xoá dữ liệu người chơi.

`docker compose down` giữ nguyên dữ liệu; `docker compose down -v` **xoá sạch** dữ liệu.

## Thử trên máy mình

`./deploy/smoke.sh` dựng toàn bộ ở `https://localhost:8443` với dữ liệu tạm, hỏi thử từng dịch vụ
rồi dọn sạch.
