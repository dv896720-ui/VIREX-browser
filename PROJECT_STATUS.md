# VIREX Browser 2.0 — Trạng thái dự án

**Phiên bản:** 2.0
**Phiên bản giao diện:** The Gentleman Edition
**Nền tảng:** Windows x64
**Bộ máy trình duyệt:** Chromium Embedded Framework (CEF) 158
**Backend:** Rust
**Frontend:** TypeScript, HTML, CSS
**Công cụ biên dịch giao diện:** esbuild
**Cơ chế hiển thị:** Windowed Rendering + OSR
**Giấy phép:** Apache License 2.0

## 1. Tổng quan

VIREX Browser là dự án trình duyệt độc lập dành cho Windows, được phát triển bằng Rust và Chromium Embedded Framework.

Từ phiên bản 2.0, dự án sử dụng kiến trúc Rust + CEF, không còn sử dụng Tauri làm nền tảng chạy ứng dụng.

## 2. Cấu trúc dự án

- `src/` — Mã nguồn backend Rust.
- `ui/` — Giao diện trình duyệt.
- `docs/` — Tài liệu dự án.
- `scripts/` — Các tập lệnh hỗ trợ phát triển.
- `build.bat` — Tập lệnh biên dịch.
- `package.bat` — Tập lệnh đóng gói.

## 3. Các mô-đun mã nguồn

Các tệp mã nguồn hiện có trong dự án:

- `main.rs`
- `app.rs`
- `winmain.rs`
- `browser.rs`
- `ipc.rs`
- `scheme.rs`
- `shell.rs`
- `state.rs`

Việc tồn tại các mô-đun không đồng nghĩa tất cả chức năng đã hoàn thiện.

## 4. Kiến trúc kỹ thuật

### Backend
- Rust.
- Tích hợp Chromium Embedded Framework 158.
- Quản lý vòng đời trình duyệt.
- Tích hợp cửa sổ Windows.

### Bộ máy hiển thị
- Windowed Rendering: hiển thị nội dung trang web.
- OSR: kết xuất giao diện trình duyệt thông qua bộ đệm hình ảnh.

### Giao tiếp
- JavaScript ↔ Rust thông qua IPC.
- Hỗ trợ cơ chế giao tiếp hai chiều.

### Giao thức nội bộ
- Hệ thống URL tùy chỉnh `virex://`.

### Frontend
- TypeScript.
- HTML.
- CSS.
- esbuild.

## 5. Trạng thái phát triển

**Tình trạng chung: Đang phát triển.**

Các hạng mục cần tiếp tục kiểm tra và hoàn thiện:

- Khởi tạo và giải phóng CEF.
- Quản lý vòng đời cửa sổ trình duyệt và tab.
- Độ ổn định của IPC hai chiều.
- Hoạt động của giao thức `virex://`.
- OSR và khả năng hiển thị trong suốt.
- Tỷ lệ DPI và xử lý thao tác trên Windows.
- Tăng tốc GPU và độ ổn định.
- Biên dịch bản Release hoàn chỉnh.
- Đóng gói và phân phối ứng dụng.

## 6. Biên dịch và phát hành

| Hạng mục | Trạng thái |
|---|---|
| Tập lệnh biên dịch | Đã có |
| Tập lệnh đóng gói | Đã có |
| Biên dịch Release thành công | Đã build 01/01/2027 |
| Tệp EXE hoàn chỉnh | Đã đóng gói `dist\virex.exe` kèm CEF và chạy thử GUI (newtab, Cài đặt, Dấu trang, Tải xuống, Giới thiệu) |
| Bản phát hành công khai | Chưa phát hành |

### 6.1. Tối ưu khởi động và đáp ứng UI (01/01/2027)

- Đọc/giải mã hình nền desktop chuyển sang worker thread; lúc khởi động không chờ decode ảnh trước khi tạo window/shell.
- Bỏ animation cho lần render trang đầu tiên; render được chia theo rAF và theo phạm vi (chrome/page/downloads) để không dựng lại toàn bộ UI mỗi khi download tiến trình.
- Vị trí nút `+` được tính lại sau animation thẻ mới; sửa khoảng cách lệch ở độ rộng 1024.
- Đo trên profile sạch, cold, nhiều lần: thời gian tới shell page ~0.94–1.38s (trước ~1.49–2.59s); tới UI ready ~1.34–1.70s (trước ~1.86–3.13s); new tab ~15–23ms; menu ~44–61ms. Run đầu sau package có outlier ~18–27s do first-run/AV, không lặp lại.
- Kiểm tra UI: downloads 19/19, motion 17/17, tabstrip 15/15, tabstrip-scroll 9/9, tabs2 8/8, extra 18/18, audit 82/82.
- Còn tồn tại: CEF process startup ~1s là giới hạn chính; `on_before_download` real CEF, retry/remove download, installer và startup/session restore vẫn là hạn chế đã ghi nhận.

## 7. Kế hoạch phát triển tiếp theo

1. Hoàn thiện quá trình khởi tạo và giải phóng CEF.
2. Ổn định Windowed Rendering và OSR.
3. Hoàn thiện quản lý trình duyệt và tab.
4. Kiểm tra IPC hai chiều.
5. Hoàn thiện giao thức `virex://`.
6. Kiểm thử DPI, chuột, bàn phím và bộ gõ tiếng Việt.
7. Kiểm tra tăng tốc GPU và mức sử dụng bộ nhớ.
8. Hoàn thiện biên dịch Release và đóng gói Windows x64.

---

*Cập nhật tài liệu: 01/01/2027*
