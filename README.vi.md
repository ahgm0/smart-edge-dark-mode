<div align="center">
  <img src="icons/icon.svg" alt="Biểu tượng Smart Edge Dark Mode" width="112">
  <h1>🌙 Smart Edge Dark Mode</h1>
  <p>Extension Edge gọn nhẹ, làm tối website sáng và tôn trọng giao diện tối có sẵn.</p>
  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-6f42c1?logo=googlechrome&logoColor=white" alt="Manifest V3">
    <img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fahgm0%2Fsmart-edge-dark-mode%2Fmain%2Fmanifest.json&query=%24.version&label=Version&color=0078D4&logo=microsoftedge&logoColor=white" alt="Phiên bản lấy từ manifest.json">
    <img src="https://img.shields.io/badge/Dependencies-None-2ea44f" alt="Không có thư viện phụ thuộc">
  </p>
  <p><a href="README.md">English</a> | <a href="README.vi.md">Tiếng Việt</a></p>
</div>

## ✨ Tính năng

- **Auto:** Theo theme hệ điều hành/Edge hoặc theo khung giờ do người dùng cấu hình.
- **Manual:** Bật/tắt dark mode theo chính xác hostname đang hiển thị trong popup.
- **Force Dark:** Bỏ qua nhận diện native dark mode cho hostname khi extension nhận diện nhầm.
- **Icon dark mode:** Hiển thị biểu tượng cửa sổ trình duyệt nền tối với trăng lưỡi liềm sáng trên thanh công cụ và trang quản lý extension.
- **Giao diện đa ngôn ngữ:** Mặc định dùng ngôn ngữ giao diện Edge (tiếng Việt hoặc tiếng Anh); dùng nút lá cờ trong popup để đổi ngôn ngữ và lưu lựa chọn.
- **Bảo vệ theme có sẵn:** Đối chiếu thuộc tính/class theme phổ biến và `color-scheme` với nền hiệu dụng của `<html>/<body>`; lấy mẫu wrapper hiển thị khi hai phần tử này trong suốt. Nền sáng rõ không bị coi là native dark mode; nhận diện class theo token để tránh nhầm slug nội dung như `how-to-test-apps-in-dark-mode`.
- **Xử lý giao diện pha trộn:** Giữ nguyên vùng có nền tối cục bộ hoặc màu bão hòa, làm tối phần sáng và tăng tương phản cho viền trung tính sáng.
- **Bảo toàn media:** Hoàn nguyên màu cho ảnh, video, SVG, canvas, iframe và ảnh nền phát hiện được trong inline style hoặc stylesheet.
- **Khởi động nhanh và hỗ trợ SPA:** Bật dark mode ngay khi có settings, sau đó quét vùng cần bảo vệ theo các lô ngắn lúc trình duyệt rảnh; theo dõi thay đổi theme/hình ảnh liên quan mà không quét lại toàn trang liên tục.
- **Đồng bộ và dự phòng:** Lưu trong `chrome.storage.sync`, chuyển sang `chrome.storage.local` nếu sync không khả dụng.
- **Kiểm tra cập nhật:** Kiểm tra GitHub Release stable khi cài/cập nhật extension, khi mở trình duyệt và mỗi ngày. Popup hiển thị trạng thái và liên kết tới bản phát hành; extension dạng unpacked vẫn cần người dùng tải và nạp lại thủ công.
- **Kiểm thử website tự động:** Mở **Kiểm thử website** từ popup để chạy toàn bộ 26 trang trong `test_web_list` cùng các trang hồi quy sẵn có (tổng cộng 32 website duy nhất). Cấu hình kiểm thử tạm theo từng tab và không được lưu lại.

## 🚀 Cài đặt trên Microsoft Edge

Tiện ích này đã có bản phát hành chính thức trên [MS Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/smart-edge-dark-mode/ebfghemllfdefgajfabhmlfkppopghne). Hãy cài đặt trực tiếp từ đó để nhận cập nhật tự động.

**`Lưu ý`**: Các bản cập nhật trên MS Edge Add-ons thường nhận cập nhật chậm hơn một chút so với GitHub Release Stable.

## Cài đặt cho các trình duyệt nhân Chromium khác

Tiện ích này được xây dựng cho Microsoft Edge, nhưng cũng có thể dùng trên các trình duyệt nhân Chromium khác như Google Chrome, Brave, Vivaldi, v.v. Quy trình cài đặt tương tự như cách làm thủ công trên Edge.

1. Tải kho mã nguồn này bằng cách chọn **Code → Download ZIP** hoặc **Release → Smart Edge Dark Mode (mới nhất) → Download "Source code (zip)"** và giải nén, hoặc clone bằng Git.

2. Mở trang tiện ích của trình duyệt:
- Edge: `edge://extensions/`
- Chrome: `chrome://extensions/`
- Brave: `brave://extensions/`
- Vivaldi: `vivaldi://extensions/`
- Opera / Opera GX: `opera://extensions/`
- Cốc Cốc: `coccoc://extensions/`

3. Bật **Developer mode**.
4. Chọn **Load unpacked**.
5. Chọn thư mục dự án `smart-edge-dark-mode` đã giải nén có chứa tệp `manifest.json` (không chọn thư mục con `tests`).
6. Ghim **Smart Edge Dark Mode** từ menu Tiện ích mở rộng.
7. Mở một trang web HTTP(S) và chọn biểu tượng tiện ích để chuyển giữa chế độ Tự động (Auto) hoặc Thủ công (Manual), đồng thời cấu hình cho tên miền hiện tại. Giao diện mặc định theo ngôn ngữ hiển thị của Edge; dùng nút lá cờ để đổi ngôn ngữ và lưu tùy chọn.

Tiện ích sẽ kiểm tra các bản phát hành ổn định từ kho GitHub này và hiển thị trạng thái cập nhật ngay trong cửa sổ bật lên (popup). Để cập nhật bản cài đặt giải nén thủ công, hãy tải và giải nén bản phát hành mới hơn, chép đè tệp vào thư mục trình duyệt đang tải, bấm **Reload** cho tiện ích tại `(trình duyệt của bạn)://extensions/`, rồi tải lại trang web. Các tiện ích cài qua Edge Add-ons sẽ được Edge tự động cập nhật.

| Nhóm | Website kiểm thử |
| --- | --- |
| Trang sáng đối chứng | [Example Domain](https://example.com/), [W3C](https://www.w3.org/) |
| Có native dark mode (cần bật theme trên website trước) | [GitHub](https://github.com/), [YouTube](https://www.youtube.com/), [Reddit](https://www.reddit.com/) |
| Giao diện pha trộn sáng/tối | [Toolesh](https://toolesh.com/scribd-document-downloader/), [BrowserStack](https://www.browserstack.com/guide/how-to-test-apps-in-dark-mode) |
| Kiểm thử ảnh nền và gradient | [CDKTDN](https://ahgm0.github.io/cdktdn-n3/), [DNTU](https://dntu.edu.vn/) |

### Kiểm tra thủ công

- Chọn Manual và bật dark mode cho `example.com`.
- Bật dark theme gốc của một website và xác nhận popup báo extension đang bỏ qua.
- Nếu một trang bị nhận diện nhầm là native dark, bật **Force Dark** cho hostname đó.
- Chuyển theme ngay khi trang đang mở để kiểm tra khả năng xử lý SPA.
- Chạy mục kiểm thử CDKTDN và DNTU để kiểm tra ảnh nền, lớp phủ tối trên ảnh và gradient màu thương hiệu.

## 🔒 Quyền riêng tư và permissions

- Việc nhận diện theme, áp dụng CSS và bảo vệ media diễn ra cục bộ trong trình duyệt. Extension không thu thập hoặc gửi nội dung trang, lịch sử duyệt web, URL hay hostname đến nhà phát triển.
- Cài đặt được lưu trong Edge sync storage nếu khả dụng, nếu không sẽ dùng local storage. Extension duy trì snapshot cục bộ để khởi động nhanh; vùng lưu trữ đã chọn vẫn là nguồn dữ liệu chính. Ngôn ngữ và trạng thái kiểm tra cập nhật được lưu cục bộ.
- Kiểm tra cập nhật truy vấn metadata công khai từ GitHub Releases API của repository này. GitHub nhận yêu cầu mạng; extension không gửi dữ liệu duyệt web và không tải/chạy mã từ xa.
- Trình kiểm thử website tùy chọn mở các trang công khai trong danh sách ở tab nền. Ghi đè kiểm thử theo tab chỉ tạm thời và không lưu vào extension storage.
- Extension cần quyền truy cập website rộng để áp dụng kiểu hiển thị trên nhiều trang. Không thể chỉnh sửa trang nội bộ của trình duyệt hoặc các trang được bảo vệ.

Xem [Chính sách quyền riêng tư đầy đủ](PRIVACY.md) để biết chi tiết dữ liệu và quyền truy cập.

## 🗂️ Cấu trúc dự án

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

## ⚠️ Giới hạn

- Ghi đè khớp chính xác hostname: `www.example.com` và `example.com` là hai mục riêng.
- Một số website yêu cầu đăng nhập hoặc lưu thiết lập theme thì mới hiển thị native dark mode.
- CSS inversion là giải pháp tổng quát, gọn nhẹ; gradient bất thường, nội dung nhúng và layout đặc thù có thể cần xử lý thêm. Gradient tối/bão hòa và lớp phủ pseudo-element tối được phát hiện trên ảnh sẽ được giữ nguyên, cùng với panel tối gọn có chữ sáng. Shell tương tác cỡ lớn và vùng ảnh nền lớn có chữ sẽ được làm tối; ảnh nền URL kích thước nhỏ có thể giữ nguyên. Chữ sáng trên nền sáng ở phần tử cha giữ màu gốc để đảm bảo tương phản.

## 🧭 Thông tin repository GitHub

Mô tả gợi ý: **Extension Edge Manifest V3 gọn nhẹ, làm tối website và tôn trọng native dark theme.**

Topics gợi ý: `microsoft-edge-extension`, `manifest-v3`, `dark-mode`, `browser-extension`.

## 📄 License

Dự án được phát hành theo GNU General Public License phiên bản 3.0. Xem nội dung đầy đủ tại [LICENSE](LICENSE).

Xem [CHANGELOG.md](CHANGELOG.md) để biết lịch sử phiên bản.
