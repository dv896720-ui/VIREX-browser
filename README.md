# VIREX Browser 2.0

### THE GENTLEMAN EDITION

**Sự hồi sinh của VIREX Browser.Và một trải nghiệm duyệt web hoàn toàn mới**

Hồi sinh dự án sau 3 tháng pause the project.

VIREX Browser 2.0 là trình duyệt desktop dành cho Windows, được phát triển với định hướng hiệu năng, tính ổn định và trải nghiệm giao diện được chăm chút.

Phiên bản 2.0 đánh dấu bước chuyển đổi kiến trúc lớn: từ nền tảng Tauri sang hệ thống native sử dụng Rust và Chromium Embedded Framework (CEF) 158.

---

## Tổng quan dự án

| Hạng mục | Thông tin |
|---|---|
| Tên dự án | VIREX Browser |
| Phiên bản | 2.0 |
| Phiên bản thiết kế | The Gentleman Edition |
| Nền tảng | Windows x64 |
| Ngôn ngữ mặc định | Tiếng Việt |
| Backend | Rust |
| Browser Engine | CEF 158 |
| Frontend | TypeScript, HTML, CSS |
| Giấy phép | Apache License 2.0 |

## Kiến trúc hệ thống

VIREX Browser 2.0 được xây dựng trên kiến trúc native Rust + CEF, với sự phân chia rõ ràng giữa giao diện trình duyệt và nội dung website.

- **Rust Backend:** Xử lý logic ứng dụng, quản lý trạng thái và tích hợp Windows.
- **CEF 158:** Nền tảng Chromium đảm nhiệm việc hiển thị và vận hành nội dung web.
- **Windowed Rendering:** Phương thức hiển thị nội dung website.
- **Off-Screen Rendering (OSR):** Phương thức kết xuất giao diện trình duyệt.
- **JavaScript ↔ Rust IPC:** Cơ chế giao tiếp giữa giao diện và backend.
- **esbuild:** Đóng gói mã nguồn giao diện thành sản phẩm frontend.

V2.0 không sử dụng Tauri, Electron hoặc WebView2 làm nền tảng runtime.

## Triết lý thiết kế

### The Gentleman Edition

Một giao diện được xây dựng theo tinh thần tối giản, thanh lịch và có chủ đích.

- Bố cục gọn gàng, dễ sử dụng.
- Kiểu chữ và khoảng cách được chăm chút.
- Hiệu ứng làm mờ và trong suốt được sử dụng có tiết chế.
- Màu nhấn thương hiệu: `#3366CC`.
- Tiếng Việt là ngôn ngữ mặc định.
- Kiến trúc sẵn sàng mở rộng đa ngôn ngữ.

**Không phô trương. Không rườm rà. Tập trung vào trải nghiệm.**

## Cấu trúc dự án

```text
VIREX-browser/
├── assets/
│   └── branding/
│       └── icons/
├── docs/
├── scripts/
├── src/
│   ├── app.rs
│   ├── browser.rs
│   ├── ipc.rs
│   ├── main.rs
│   ├── model.rs
│   ├── scheme.rs
│   ├── shell.rs
│   ├── state.rs
│   ├── store.rs
│   ├── wallpaper.rs
│   ├── winmain.rs
│   └── winutil.rs
├── ui/
│   ├── src/
│   ├── dist/
│   ├── build.mjs
│   └── package.json
├── Cargo.toml
├── Cargo.lock
├── build.bat
├── package.bat
├── PROJECT_STATUS.md
└── LICENSE
```

## Yêu cầu phát triển

- Windows 10/11 x64.
- Rust Toolchain và Cargo.
- Node.js và npm.
- Visual Studio 2022 Build Tools (MSVC).
- CMake và Ninja.
- CEF 158 SDK dành cho Windows x64.

## Biên dịch và đóng gói

Biên dịch ứng dụng:

```bat
build.bat
```

Đóng gói bản phân phối:

```bat
package.bat
```

Lưu ý: CEF SDK cần được cài đặt và cấu hình phù hợp trước khi biên dịch.

Tham khảo thư mục `docs/` để biết thêm thông tin kỹ thuật.

## Lịch sử phiên bản

| Phiên bản | Thay đổi | Trạng thái |
|---|---|---|
| V1.1.0 | Kiến trúc tiền nhiệm sử dụng Tauri | Legacy |
| V2.0 | Tái cấu trúc sang Rust + CEF 158 | Đang phát triển |

VIREX Browser 2.0 không đơn thuần là một bản cập nhật giao diện. Đây là bước chuyển đổi kiến trúc của toàn bộ dự án.

## Giấy phép

VIREX Browser được phát hành theo giấy phép **Apache License 2.0**.

Xem tệp `LICENSE` để biết đầy đủ điều khoản sử dụng.

Các thành phần bên thứ ba, bao gồm CEF, vẫn tuân theo giấy phép riêng tương ứng.

---

**VIREX Browser — The Gentleman Edition**

*Được thiết kế với sự tinh giản. Được xây dựng bằng mục đích.*
