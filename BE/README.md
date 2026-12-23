# ChunKai BE

NestJS và Prisma 6 dùng PostgreSQL 17. Thực hiện các lệnh trong thư mục BE với Node.js 24 và pnpm 11.25.0.

## Bản thử Windows x64

```sh
pnpm install --frozen-lockfile
pnpm db:local
pnpm db:generate
pnpm db:deploy
pnpm seed
pnpm dev
```

`db:local` khởi tạo PostgreSQL ở `127.0.0.1:55438` và tạo `.env` nếu chưa có. `db:deploy` áp dụng migration. `seed` chỉ thêm dữ liệu khi chưa có tài khoản và đang dùng demo cục bộ. Dừng API bằng Ctrl+C rồi chạy `pnpm db:stop`. Trên Windows, dừng các tiến trình API trước khi chạy lại `db:generate` để tránh khóa tệp Prisma.

## PostgreSQL riêng

Chép `.env.example` thành `.env`. Điền `DATABASE_URL`, đặt `WEB_ORIGIN` đúng địa chỉ người dùng mở trong trình duyệt và giữ `LOCAL_DEMO=false`. Chạy `pnpm install --frozen-lockfile`, `pnpm db:generate`, `pnpm db:deploy`, `pnpm build`. Khởi tạo một giáo viên bằng `pnpm owner` với biến môi trường tạm thời `OWNER_NAME`, `OWNER_USERNAME`, `OWNER_PASSWORD` từ 12 ký tự. Chỉ cung cấp `OWNER_EMAIL` nếu đã xác thực địa chỉ đó. Gỡ biến mật khẩu rồi dùng `pnpm start`.

Khi triển khai công khai dùng `NODE_ENV=production` và HTTPS. Máy chủ lắng nghe `127.0.0.1:4000` mặc định. Chỉ đặt `HOST=0.0.0.0` trong mạng riêng được kiểm soát. Đặt số bước reverse proxy đáng tin cậy ở `TRUST_PROXY_HOPS` khi có proxy cố định.

- [Tình trạng API](http://127.0.0.1:4000/api/health) kiểm tra kết nối PostgreSQL.
- [Danh sách tuyến API](http://127.0.0.1:4000/api/docs) do Swagger tạo khi ngoài production. Các ràng buộc dữ liệu nằm trong mã kiểm tra Zod và [tài liệu kết nối](../docs/interfaces.md).
- Tệp tối đa 25 MiB mỗi tệp. Danh sách nhập học sinh dạng XLSX tối đa 2 MiB và 500 dòng. `UPLOAD_DIR` mặc định là `local/uploads`. Cấu hình `S3_BUCKET` nếu dùng kho tệp tương thích S3.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` phục vụ mã xác minh và quên mật khẩu. Giáo viên có thể cấp tài khoản khi chưa dùng email.
- Sau khi sửa Prisma, tạo migration bằng môi trường phát triển riêng và kiểm tra SQL trước khi áp dụng trên máy chủ. Không dùng lệnh reset trên dữ liệu dạy học.

## Kiểm thử

```powershell
$env:CHUNKAI_TEST_EXAMS='1'
pnpm test
pnpm test:http
```

Kiểm thử tích hợp cần PostgreSQL demo đang chạy. Nếu bỏ biến trên, bộ test cơ bản bỏ qua bài kiểm tra vòng đời đề trên PostgreSQL. `test:http` tự biên dịch BE, dùng schema tạm riêng, cổng 4011 và kho tệp tạm. Lệnh này tạo 40 phiên học sinh, truyền khoảng 1 GiB qua loopback rồi dọn dữ liệu kiểm thử. Chỉ dùng với môi trường demo trên máy cá nhân. Không chạy đồng thời hai lần.
