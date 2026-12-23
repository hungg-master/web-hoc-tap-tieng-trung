# Web học tập tiếng Trung

Kho mã nguồn của dự án web học tiếng Trung do [@hungg-master](https://github.com/hungg-master) quản lý.

## Phân chia nhánh

| Nhánh | Mục đích |
| --- | --- |
| `main` | Bản chung sau khi @hungg-master duyệt |
| `dev/hungg-master` | Nhánh làm việc của @hungg-master |
| `dev/tuysnhat` | Nhánh làm việc của @Tuysnhat |

## Bắt đầu

Sau khi chấp nhận lời mời trên GitHub, @Tuysnhat chạy các lệnh sau để tải dự án và mở đúng nhánh.

```sh
git clone --branch dev/tuysnhat https://github.com/hungg-master/web-hoc-tap-tieng-trung.git
cd web-hoc-tap-tieng-trung
```

Nếu đã có bản sao trên máy, chạy `git fetch origin` rồi dùng `git switch` với tên nhánh của mình.

## Gửi thay đổi để duyệt

1. Kiểm tra nhánh hiện tại bằng `git status`. Khi bắt đầu công việc mới, cập nhật nhánh cá nhân bằng `git fetch origin` rồi `git merge origin/main`.
2. Chọn các tệp cần gửi bằng `git add <đường-dẫn-tệp>`, kiểm tra bằng `git diff --cached`, sau đó chạy `git commit -m "Mô tả thay đổi"` và `git push`.
3. Mở [Pull requests](https://github.com/hungg-master/web-hoc-tap-tieng-trung/pulls), chọn **New pull request**. Chọn `main` ở **base** và nhánh của mình ở **compare**. Mô tả thay đổi và cách kiểm tra.
4. Chờ @hungg-master xem xét trước khi gộp. Nếu cần sửa, tiếp tục đẩy lên cùng nhánh để cập nhật yêu cầu đang mở.

Giữ lại hai nhánh cá nhân sau khi gộp. Không đẩy trực tiếp lên `main` hoặc đưa mật khẩu, khóa API và tệp `.env` vào kho.
