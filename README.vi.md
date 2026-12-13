# Smart Edge Dark Mode

[English](README.md) | [Tiếng Việt](README.vi.md)

Extension Microsoft Edge gọn nhẹ, sử dụng Manifest V3. Extension làm tối các website sáng, đồng thời cố gắng giữ nguyên dark mode có sẵn, màu nhấn, media và độ rõ của đường viền.

**Phiên bản hiện tại:** `1.4.2`

**Thư viện phụ thuộc:** Không có

## Tính năng

- **Auto:** Theo theme hệ điều hành/Edge hoặc theo khung giờ do người dùng cấu hình.
- **Manual:** Bật/tắt dark mode theo chính xác hostname đang hiển thị trong popup.
- **Force Dark:** Bỏ qua nhận diện native dark mode cho hostname khi extension nhận diện nhầm.
- **Icon dark mode:** Hiển thị biểu tượng cửa sổ trình duyệt nền tối với trăng lưỡi liềm sáng trên thanh công cụ và trang quản lý extension.
- **Giao diện đa ngôn ngữ:** Mặc định dùng ngôn ngữ giao diện Edge (tiếng Việt hoặc tiếng Anh); dùng nút lá cờ trong popup để đổi ngôn ngữ và lưu lựa chọn.
- **Bảo vệ theme có sẵn:** Kiểm tra thuộc tính/class theme phổ biến, `color-scheme` và độ sáng nền thực tế của `<html>/<body>`. Nhận diện class theo token để tránh nhầm slug nội dung như `how-to-test-apps-in-dark-mode`.
- **Xử lý giao diện pha trộn:** Giữ nguyên vùng có nền tối cục bộ hoặc màu bão hòa, làm tối phần sáng và tăng tương phản cho viền trung tính sáng.
- **Bảo toàn media:** Hoàn nguyên màu cho ảnh, video, SVG, canvas, iframe và ảnh nền phát hiện được trong inline style hoặc stylesheet.
- **Khởi động nhanh và hỗ trợ SPA:** Bật dark mode ngay khi có settings, sau đó quét vùng cần bảo vệ theo các lô ngắn lúc trình duyệt rảnh; theo dõi thay đổi theme/hình ảnh liên quan mà không quét lại toàn trang liên tục.
- **Đồng bộ và dự phòng:** Lưu trong `chrome.storage.sync`, chuyển sang `chrome.storage.local` nếu sync không khả dụng.
- **Kiểm tra cập nhật:** Kiểm tra GitHub Release stable khi cài/cập nhật extension, khi mở trình duyệt và mỗi ngày. Popup hiển thị trạng thái và liên kết tới bản phát hành; extension dạng unpacked vẫn cần người dùng tải và nạp lại thủ công.
- **Kiểm thử website tự động:** Mở **Kiểm thử website** từ popup để kiểm tra trang sáng, trang có native dark mode và trang giao diện pha trộn. Cấu hình kiểm thử tạm thời theo từng tab, không được lưu lại.

## Cài đặt vào Microsoft Edge

1. Tải repository bằng **Code → Download ZIP** rồi giải nén, hoặc clone bằng Git.
2. Mở `edge://extensions/`.
3. Bật **Developer mode**.
4. Chọn **Load unpacked**.
5. Chọn thư mục dự án `smart-edge-dark-mode` đã giải nén, nơi chứa `manifest.json` (không chọn thư mục con `tests`).
6. Pin **Smart Edge Dark Mode** từ menu Extensions.
7. Mở website HTTP(S), chọn popup extension, rồi cấu hình Auto hoặc Manual cho hostname hiện tại. Giao diện mặc định theo ngôn ngữ Edge; dùng nút lá cờ để chuyển đổi và lưu lựa chọn.

Extension kiểm tra GitHub Releases stable của repository này và hiển thị trạng thái trong popup. Để cập nhật bản unpacked, tải và giải nén bản phát hành mới, chép các tệp vào thư mục đang được Edge nạp, bấm **Reload** ở extension tại `edge://extensions/` rồi tải lại website. Bản cài qua Edge Add-ons sẽ được Edge tự cập nhật.

## Kiểm thử extension

### Kiểm thử website tự động

1. Nạp extension unpacked theo hướng dẫn trên.
2. Trước khi kiểm tra GitHub, YouTube và Reddit, hãy bật dark theme trong chính website đó.
3. Mở popup extension và chọn **Kiểm thử website**.
4. Chọn **Chạy kiểm thử**. Runner mở từng website trong tab nền, đọc trạng thái nhận diện/áp dụng của extension rồi đóng các tab kiểm thử.

Kết quả native dark phụ thuộc theme hiện tại, cookie và trạng thái đăng nhập. Nếu website vẫn đang ở theme sáng, runner sẽ báo cần thiết lập theme thay vì kết luận bộ nhận diện bị lỗi.

| Nhóm | Website kiểm thử |
| --- | --- |
| Trang sáng đối chứng | [Example Domain](https://example.com/), [W3C](https://www.w3.org/) |
| Có native dark mode (cần bật theme trên website trước) | [GitHub](https://github.com/), [YouTube](https://www.youtube.com/), [Reddit](https://www.reddit.com/) |
| Giao diện pha trộn sáng/tối | [Toolesh](https://toolesh.com/scribd-document-downloader/), [BrowserStack](https://www.browserstack.com/guide/how-to-test-apps-in-dark-mode) |
| Kiểm thử ảnh nền | [CDKTDN](https://ahgm0.github.io/cdktdn-n3/) |

### Kiểm tra thủ công

- Chọn Manual và bật dark mode cho `example.com`.
- Bật dark theme gốc của một website và xác nhận popup báo extension đang bỏ qua.
- Nếu một trang bị nhận diện nhầm là native dark, bật **Force Dark** cho hostname đó.
- Chuyển theme ngay khi trang đang mở để kiểm tra khả năng xử lý SPA.
- Chạy mục kiểm thử CDKTDN để kiểm tra phát hiện ảnh nền được khai báo trong stylesheet.

## Quyền riêng tư và permissions

- Extension không dùng analytics hoặc máy chủ riêng. Extension đọc dấu hiệu theme trong trang và điều chỉnh giao diện cục bộ.
- Kiểm tra cập nhật chỉ kết nối tới GitHub Releases API công khai của repository này. Extension không gửi URL đã truy cập, hostname, cài đặt hay dữ liệu duyệt web khác; extension không tự tải hoặc cài mã cập nhật.
- Ngôn ngữ giao diện mặc định theo locale Edge; lựa chọn chuyển đổi được lưu cục bộ và không được gửi đi.
- Cài đặt (chế độ, lịch và ghi đè hostname) ưu tiên sync storage, dùng local storage nếu sync không khả dụng. Extension duy trì thêm một bản snapshot cục bộ để khởi tạo trang nhanh hơn; vùng lưu trữ được chọn vẫn là nguồn dữ liệu chính.
- Runner tự động mở các website công khai trong danh sách ở tab nền. Cấu hình kiểm thử tạm thời theo tab không được ghi vào extension storage.
- Extension cần quyền truy cập mọi URL website để content script hoạt động trên nhiều trang. Các trang nội bộ của trình duyệt và trang được bảo vệ không thể bị sửa đổi.

## Cấu trúc dự án

```text
smart-edge-dark-mode/
├── manifest.json
├── localization.js
├── _locales/
│   ├── en/messages.json
│   └── vi/messages.json
├── icons/
│   ├── icon.svg
│   ├── icon16.png
│   ├── icon32.png
│   ├── icon48.png
│   └── icon128.png
├── background.js
├── shared.js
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
    ├── sites.json
    ├── shared.test.js
    └── update-check.test.js
```

Chạy các unit test bằng lệnh `node --test tests/*.test.js`.

## Giới hạn

- Ghi đè khớp chính xác hostname: `www.example.com` và `example.com` là hai mục riêng.
- Một số website yêu cầu đăng nhập hoặc lưu thiết lập theme thì mới hiển thị native dark mode.
- CSS inversion là giải pháp tổng quát, gọn nhẹ; ảnh nền pseudo-element, gradient, nội dung nhúng và layout đặc thù có thể cần ghi đè riêng theo site. Vùng có ảnh nền được phát hiện sẽ được bảo toàn cả khối, gồm nội dung chữ phủ lên ảnh.

## Thông tin repository GitHub

Mô tả gợi ý: **Extension Edge Manifest V3 gọn nhẹ, làm tối website và tôn trọng native dark theme.**

Topics gợi ý: `microsoft-edge-extension`, `manifest-v3`, `dark-mode`, `browser-extension`.

## License

Hiện dự án chưa chọn license. Hãy thêm license trước khi cho phép người khác tái sử dụng hoặc phân phối lại dự án.

Xem [CHANGELOG.md](CHANGELOG.md) để biết lịch sử phiên bản.
