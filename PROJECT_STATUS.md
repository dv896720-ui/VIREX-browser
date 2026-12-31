# PROJECT_STATUS — VIREX Browser V2.0

*Cập nhật lần cuối: 2027-01-01 (Giai đoạn kiểm tra ban đầu)*

## 1. Kiến trúc thực tế

Dự án được xây dựng theo kiến trúc lai **Rust + CEF 158 + TypeScript/HTML/CSS** (đã định nghĩa chi tiết trong [docs/CONTRACT.md](file:///C:/Users/Dung/Documents/VIREX-Browser/docs/CONTRACT.md)):

- **Backend:** Rust (`edition = 2021`), crate `cef = "158.1.1"` (`cef-dll-sys 158.1.1+158.0.7`), `windows-sys = "0.61"`, `serde`/`serde_json`, `image`, `base64`.
- **Browser Engine:** CEF 158 (`158.0.7+g8900448+chromium-158.0.8127.108_windows64_minimal`).
  - **Nội dung trang web:** CEF **Windowed Rendering** (child HWND native, GPU, hỗ trợ IME tiếng Việt chuẩn Telex/VNI).
  - **Giao diện trình duyệt (shell):** CEF **OSR** (cửa sổ layered có kênh alpha phía trên cửa sổ chính). Vùng chrome và trang nội bộ (`virex://*`) vẽ đục, vùng content khi xem trang web trong suốt (alpha = 0) để chuột/phím xuyên xuống CEF native bên dưới.
- **Frontend:** TypeScript + HTML + CSS bundle thành **một file duy nhất** `ui/dist/index.html` bằng `esbuild`, nhúng vào `virex.exe` qua `include_str!`.
- **Cầu nối IPC:** `cef::wrapper::message_router` (`window.cefQuery`) cho JS → Rust và `window.__virexEvent(json)` cho Rust → JS.
- **Ngôn ngữ mặc định:** Tiếng Việt (`vi`), sẵn sàng mở rộng `en` (đã có từ điển), `ja`, `zh`.
- **Không dùng:** WebView2, iframe giả lập, Electron, Tauri, trình duyệt ngoài.

## 2. Môi trường build & CEF SDK

| Thành phần | Trạng thái | Chi tiết |
|---|---|---|
| Rust / Cargo | Sẵn sàng | `rustc 1.100.1`, `cargo 1.100.1` |
| Node.js / npm | Sẵn sàng | `v26.15.1`, `npm 11.21.3` |
| Git | Sẵn sàng | `git 2.56.1` (chưa khởi tạo repo `.git` trong thư mục dự án) |
| MSVC (`cl.exe`) | Sẵn sàng (qua `scripts/env.ps1`) | VS 2022 BuildTools — MSVC 14.44.35207 |
| CMake & Ninja | Sẵn sàng (qua `scripts/env.ps1`) | Kèm theo VS 2022 BuildTools |
| CEF 158 SDK | Đã tải & giải nén | `C:\Users\Dung\.local\share\cef\158.0.7\cef_windows_x86_64` (`libcef.dll`, `libcef.lib`, `chrome_elf.dll`, `resources.pak`, `chrome_100/200_percent.pak`, `icudtl.dat`, `v8_context_snapshot.bin`, `locales/`, `vk_swiftshader*`, `vulkan-1.dll`, `d3dcompiler_47.dll`, `dxcompiler.dll`) |

## 3. Những phần đã hoàn thành (có sẵn trong mã nguồn)

### Backend (`src/`)
- `src/model.rs` — Mô hình dữ liệu đầy đủ (`Settings`, `Layout`, `TabInfo`, `TabGroup`, `Bookmark`, `BookmarkFolder`, `HistoryEntry`, `DownloadItem`, `FreqSite`, `WallpaperInfo`, `SystemInfo`, `PermissionEntry`, `SuggestItem`, `ContextMenuItem`, phân tích URL & tìm kiếm Google/Bing/Brave/DuckDuckGo/Custom).
- `src/store.rs` — Lưu trữ bền vững `%LOCALAPPDATA%\VIREX\Browser\data.json` (tải/lưu nguyên tử, sao lưu file lỗi, dọn web storage khi khởi động).
- `src/state.rs` — `AppState` dùng chung, `Tab`, `ClosedTab`, `ActiveDownload`, `PendingMenu`, hàng đợi sự kiện `outbox`, `system_info()`.
- `src/wallpaper.rs` — Đọc hình nền desktop Windows thật (`SPI_GETDESKWALLPAPER` + fallback `TranscodedWallpaper`), đọc chế độ tối Windows (`AppsUseLightTheme`), trích 2–4 màu chủ đạo, poll thay đổi.
- `src/winutil.rs` — Clipboard, hộp thoại mở/lưu tệp, chọn thư mục, `ShellExecuteW` mở tệp/thư mục, `MessageBoxW`.
- `src/shell.rs` — Cửa sổ layered DIB + `UpdateLayeredWindow`, chuyển chuột/bàn phím/wheel sang CEF OSR, `ShellClient` (`RenderHandler`, `LifeSpanHandler`, `LoadHandler`, `DisplayHandler`, `DialogHandler`).

### Frontend (`ui/src/`)
- Cấu hình build: `package.json`, `build.mjs`, `tsconfig.json`, `index.html`, `node_modules` đã cài sẵn.
- Core: `types.ts`, `api.ts`, `defaults.ts`, `dom.ts`, `icons.ts`, `state.ts`, `theme.ts`, `titles.ts`, `util.ts`, `actions.ts`.
- Đa ngôn ngữ: `i18n/index.ts`, `i18n/vi_core.ts`, `i18n/vi_pages.ts`, `i18n/en_core.ts`, `i18n/en_pages.ts`.
- Overlays: `overlays/menu.ts`, `overlays/dialogs.ts`, `overlays/entityDialogs.ts`, `overlays/findbar.ts`, `overlays/pageContext.ts`, `overlays/toast.ts`.
- Mock mode: `mock.ts`, `mock/seed.ts`.

## 4. Những phần chưa hoàn thành / lỗi hiện tại

### Backend Rust (thiếu module — hiện chưa build được app hoàn chỉnh)
- `src/main.rs` vẫn là bản bootstrap giai đoạn 1 (`BootApp` mở `https://example.com/`).
- Thiếu `src/ipc.rs` (MessageRouter browser-side + toàn bộ lệnh theo `CONTRACT.md`).
- Thiếu `src/browser.rs` (client cho tab web: điều hướng, favicon, tiêu đề, lỗi tải, download, context menu, JS dialog, find, zoom, permission, DNT, phím tắt).
- Thiếu `src/scheme.rs` (custom scheme `virexui://` trả `ui/dist/index.html` và `virex://wallpaper/current`).
- Thiếu `src/app.rs` (CEF `App`, `BrowserProcessHandler`, `RenderProcessHandler` + `RendererSideRouter`, đăng ký scheme).
- Thiếu `src/winmain.rs` (cửa sổ Win32 frameless, `WM_NCHITTEST` resize, Mica/Acrylic/DWM, DPI, timer, khôi phục kích thước cửa sổ, vòng đời tắt app sạch).
- Cần rà soát lại API `cef = "158.1.1"` trong `src/shell.rs` và `src/state.rs`.

### Frontend UI (chưa hoàn chỉnh — chưa có `dist/index.html`)
- Thiếu `ui/src/main.ts`.
- Thiếu các component chrome: thanh tab ngang, thanh bên dọc (sidebar), thanh công cụ + thanh địa chỉ + gợi ý tìm kiếm, thanh dấu trang, menu tab, menu ứng dụng, onboarding, nền giả lập mock mode.
- Thiếu các trang nội bộ: `virex://newtab`, `virex://settings` (12 mục), `virex://bookmarks`, `virex://history`, `virex://downloads`, `virex://about`.
- Thiếu toàn bộ hệ thống CSS (`tokens`, `base`, `chrome`, `overlays`, `pages`, `settings`).
- Chưa có hệ thống **Chủ đề màu (Color Themes)** với 10 bộ chủ đề gợi ý (VIREX Blue, Ocean, Emerald, Forest, Purple, Rose, Sunset, Amber, Monochrome, Slate) + lưu/đổi tên/sửa/xóa chủ đề cá nhân + tùy chỉnh màu nền/thanh tab/sidebar/nút.
- Lỗi nhỏ phát hiện trong `ui/src/overlays/dialogs.ts`: gọi `clear(jsQueue)` trên mảng JS (hàm `clear` của `dom.ts` chỉ dành cho DOM Element) → cần sửa thành `jsQueue.length = 0`.

### Build & Đóng gói
- `build.log` dừng giữa chừng ở `Compiling cef-dll-sys v158.1.1+158.0.7` (chưa hoàn tất biên dịch).
- Chưa có `build.bat`, `package.bat`, thư mục phát hành `dist/`.
- Chưa có bản Release `.exe` chạy được.

## 5. Kết quả build gần nhất

- Lần build trước (`build.log`): Tải xong các crate và CEF 158.0.7 SDK, dừng tại bước `Compiling cef-dll-sys v158.1.1+158.0.7`. Chưa có binary hoàn chỉnh vì các module Rust (`ipc`, `browser`, `scheme`, `app`, `winmain`) và `ui/dist/index.html` còn thiếu.

## 6. Công việc tiếp theo (theo mức độ ưu tiên)

1. **Hoàn thiện Frontend UI:** Sửa bug `dialogs.ts`, thêm hệ thống Color Themes (10 preset + custom CRUD + CSS tokens), hoàn thiện chrome, trang nội bộ, onboarding, CSS; chạy `tsc --noEmit` & `node build.mjs` để tạo `ui/dist/index.html`.
2. **Hoàn thiện Backend Rust:** Viết `scheme.rs`, `ipc.rs`, `browser.rs`, `app.rs`, `winmain.rs`, cập nhật `main.rs`, mở rộng hỗ trợ lưu chủ đề màu tuỳ chỉnh (tương thích ngược `data.json`), kiểm tra API `cef 158.1.1` trong `shell.rs` và `state.rs`.
3. **Build & sửa lỗi:** Biên dịch `cargo build --release` qua `scripts/env.ps1`, sửa triệt để mọi lỗi/cảnh báo.
4. **Đóng gói phát hành:** Tạo `build.bat`, `package.bat`, xuất `dist/` đầy đủ `virex.exe` + CEF DLL + resources + locales + `README.md` hướng dẫn.
5. **Kiểm thử:** Kiểm tra giao diện mock mode, chạy thử `dist/virex.exe` thực tế, cập nhật lại file `PROJECT_STATUS.md` với kết quả cuối cùng.
