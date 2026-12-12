# Smart Edge Dark Mode

[English](README.md) | [Tiếng Việt](README.vi.md)

Extension Microsoft Edge gọn nhẹ, sử dụng Manifest V3. Extension làm tối các website sáng, đồng thời cố gắng giữ nguyên dark mode có sẵn, màu nhấn, media và độ rõ của đường viền.

**Phiên bản hiện tại:** `1.0.3`  
**Thư viện phụ thuộc:** Không có

## Tính năng

- **Auto:** Theo theme hệ điều hành/Edge hoặc theo khung giờ do người dùng cấu hình.
- **Manual:** Bật/tắt dark mode theo chính xác hostname đang hiển thị trong popup.
- **Force Dark:** Bỏ qua nhận diện native dark mode cho hostname khi extension nhận diện nhầm.
- **Bảo vệ theme có sẵn:** Kiểm tra thuộc tính/class theme phổ biến, `color-scheme` và độ sáng nền thực tế của `<html>/<body>`. Nhận diện class theo token để tránh nhầm slug nội dung như `how-to-test-apps-in-dark-mode`.
- **Xử lý giao diện pha trộn:** Giữ nguyên vùng có nền tối cục bộ hoặc màu bão hòa, làm tối phần sáng và tăng tương phản cho viền trung tính sáng.
- **Bảo toàn media:** Hoàn nguyên màu cho ảnh, video, SVG, canvas, iframe và phần tử có ảnh nền inline.
- **Hỗ trợ SPA:** Theo dõi thay đổi DOM liên quan theme và gỡ hiệu ứng extension khi website chuyển sang dark mode riêng.
- **Đồng bộ và dự phòng:** Lưu trong `chrome.storage.sync`, chuyển sang `chrome.storage.local` nếu sync không khả dụng.
- **Kiểm thử website tự động:** Mở **Kiểm thử website** từ popup để kiểm tra trang sáng, trang có native dark mode và trang giao diện pha trộn. Cấu hình kiểm thử tạm thời theo từng tab, không được lưu lại.

## Cài đặt vào Microsoft Edge

1. Tải repository bằng **Code → Download ZIP** rồi giải nén, hoặc clone bằng Git.
2. Mở `edge://extensions/`.
3. Bật **Developer mode**.
4. Chọn **Load unpacked**.
5. Chọn thư mục dự án `smart-edge-dark-mode` đã giải nén, nơi chứa `manifest.json` (không chọn thư mục con `tests`).
6. Pin **Smart Edge Dark Mode** từ menu Extensions.
7. Mở website HTTP(S), chọn popup extension, rồi cấu hình Auto hoặc Manual cho hostname hiện tại.

Sau khi cập nhật mã nguồn, quay lại `edge://extensions/`, bấm **Reload** ở extension và tải lại website.

## Kiểm thử extension

### Kiểm thử website tự động

1. Nạp extension unpacked theo hướng dẫn trên.
2. Trước khi kiểm tra GitHub, YouTube và Reddit, hãy bật dark theme trong chính website đó.
3. Mở popup extension và chọn **Kiểm thử website**.
4. Chọn **Chạy kiểm thử**. Runner mở từng website trong tab nền, đọc trạng thái nhận diện/áp dụng của extension rồi đóng các tab kiểm thử.

Kết quả native dark phụ thuộc theme hiện tại, cookie và trạng thái đăng nhập. Nếu website vẫn đang ở theme sáng, runner sẽ báo cần thiết lập theme thay vì kết luận bộ nhận diện bị lỗi.

| Nhóm | Website kiểm thử |
| --- | --- |
| Trang sáng đối chứng | [Example Domain](https://example.com/), [NeverSSL](http://neverssl.com/) |
| Có native dark mode (cần bật theme trên website trước) | [GitHub](https://github.com/), [YouTube](https://www.youtube.com/), [Reddit](https://www.reddit.com/) |
| Giao diện pha trộn sáng/tối | [Toolesh](https://toolesh.com/scribd-document-downloader/), [BrowserStack](https://www.browserstack.com/guide/how-to-test-apps-in-dark-mode) |

### Kiểm tra thủ công

- Chọn Manual và bật dark mode cho `example.com`.
- Bật dark theme gốc của một website và xác nhận popup báo extension đang bỏ qua.
- Nếu một trang bị nhận diện nhầm là native dark, bật **Force Dark** cho hostname đó.
- Chuyển theme ngay khi trang đang mở để kiểm tra khả năng xử lý SPA.

## Quyền riêng tư và permissions

- Extension không dùng analytics hoặc máy chủ riêng. Extension đọc dấu hiệu theme trong trang và điều chỉnh giao diện cục bộ.
- Cài đặt (chế độ, lịch và ghi đè hostname) được lưu bằng extension storage của Edge/Chrome: ưu tiên sync storage, dùng local storage nếu sync không khả dụng.
- Runner tự động mở các website công khai trong danh sách ở tab nền. Cấu hình kiểm thử tạm thời theo tab không được ghi vào extension storage.
- Extension cần quyền truy cập mọi URL website để content script hoạt động trên nhiều trang. Các trang nội bộ của trình duyệt và trang được bảo vệ không thể bị sửa đổi.

## Cấu trúc dự án

```text
smart-edge-dark-mode/
├── manifest.json
├── background.js
├── content.js
├── dark.css
├── popup.html
├── popup.css
├── popup.js
├── README.md
├── README.vi.md
├── CHANGELOG.md
└── tests/
    ├── runner.html
    ├── runner.css
    ├── runner.js
    └── sites.json
```

## Giới hạn

- Ghi đè khớp chính xác hostname: `www.example.com` và `example.com` là hai mục riêng.
- Một số website yêu cầu đăng nhập hoặc lưu thiết lập theme thì mới hiển thị native dark mode.
- CSS inversion là giải pháp tổng quát, gọn nhẹ; gradient, nội dung nhúng và layout đặc thù có thể cần ghi đè riêng theo site.

## Thông tin repository GitHub

Mô tả gợi ý: **Extension Edge Manifest V3 gọn nhẹ, làm tối website và tôn trọng native dark theme.**

Topics gợi ý: `microsoft-edge-extension`, `manifest-v3`, `dark-mode`, `browser-extension`.

## Đẩy dự án lên GitHub

Thư mục dự án hiện chưa được kết nối với Git repository. Để đăng dự án:

1. Tạo một repository trống trên GitHub. Không khởi tạo thêm README, license hoặc `.gitignore` ở GitHub.
2. Mở PowerShell tại thư mục dự án và thay URL remote bên dưới bằng URL repository của bạn:

```powershell
git init
git add .
git commit -m "Release Smart Edge Dark Mode 1.0.3"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/<REPOSITORY_NAME>.git
git push -u origin main
```

GitHub sẽ yêu cầu xác thực qua quy trình đăng nhập đã cấu hình. Không đặt access token trực tiếp trong remote URL hoặc commit token vào dự án.

## License

Hiện dự án chưa chọn license. Hãy thêm license trước khi cho phép người khác tái sử dụng hoặc phân phối lại dự án.

Xem [CHANGELOG.md](CHANGELOG.md) để biết lịch sử phiên bản.
