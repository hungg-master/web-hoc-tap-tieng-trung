# ChunKai FE

Dự án Next.js, React và TypeScript. Cài đặt trong thư mục này với Node.js 24 và pnpm 11.25.0. BE mặc định ở `http://127.0.0.1:4000`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Mở [http://localhost:3000](http://localhost:3000). Dừng tiến trình phát triển trước khi chạy bản biên dịch cùng cổng.

```sh
pnpm test
pnpm build
pnpm start
```

- Khi BE ở địa chỉ khác, chép `.env.example` thành `.env.local`, đặt `API_INTERNAL_URL` không có hậu tố `/api` và không có dấu gạch chéo cuối. Biên dịch lại sau khi đổi địa chỉ.
- Mọi yêu cầu từ trình duyệt dùng đường dẫn tương đối `/api`. Next.js chuyển tiếp khi chạy cục bộ. Caddy thực hiện chuyển tiếp trên cấu hình triển khai đi kèm.
- `src/app/page.tsx` quản lý phiên, điều hướng, tìm kiếm và thông báo. `src/classes`, `src/work`, `src/exams` phụ trách từng nhóm chức năng. `src/Grades.tsx` và `src/average.ts` quản lý báo cáo, cách tính điểm và bản in.
- Giao diện dùng phông chữ cài cùng dự án. Hệ điều hành cần phông chữ hỗ trợ tiếng Trung để hiển thị và in chữ Hán.
- Bản Docker bật `BUILD_STANDALONE=true`, chạy `node server.js` trên cổng 3000. Mẫu lệnh độc lập là `docker build --build-arg API_INTERNAL_URL=http://be:4000 -t chunkai-fe .`.

Dừng bản Windows bằng trình dừng trong thư mục gốc trước khi chạy máy chủ khác trên cổng 3000.
