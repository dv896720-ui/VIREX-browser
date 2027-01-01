# VIREX Browser V2.0 — Hợp đồng giao diện Shell ↔ Rust (CEF)

Tài liệu này là **nguồn chân lý duy nhất** cho giao diện shell (HTML/CSS/TypeScript) và backend Rust.
Mọi tên lệnh, tên trường dữ liệu phải khớp chính xác từng ký tự.

## 1. Kiến trúc tổng thể

- Ứng dụng: `virex.exe` (Rust + CEF 158, Alloy runtime style, engine Chromium nhúng thực sự).
- Cửa sổ chính Win32 tự vẽ khung (frameless). **Nội dung web** (trang đang xem) do một CEF browser dạng cửa sổ con (native, GPU, IME tiếng Việt chuẩn) vẽ trong vùng `content`.
- **Giao diện trình duyệt (shell)**: HTML/CSS/TS do một CEF browser chế độ OSR (offscreen) vẽ vào một cửa sổ layered nổi phía trên, có kênh alpha.
  - Vùng **chrome** (tab bar, sidebar, thanh công cụ, thanh dấu trang, menu, hộp thoại, trang nội bộ) vẽ **đục** (alpha = 1) → nhận chuột.
  - Vùng **content** (khi tab hiện tại là trang web) phải **trong suốt hoàn toàn** (alpha = 0, không có phần tử nền nào che) → chuột "xuyên qua" xuống trang web bên dưới.
- Vì vậy: `html, body` phải `background: transparent`. Không đặt nền lên vùng content khi đang xem trang web.
- Khi tab hiện tại là **trang nội bộ** (`virex://...`), shell tự vẽ trang nội bộ đó **đè kín vùng content** (nền đục) → mọi click vào trang nội bộ do shell xử lý.
- Toạ độ: mọi kích thước trong CSS px = DIP. Rust tính `layout` (DIP) và định vị browser nội dung theo đó.
- Không tải tài nguyên từ Internet trong UI (không Google Fonts, không CDN, không ảnh ngoài). Dùng font hệ thống Windows, icon SVG inline. Favicon trang web là URL do Rust gửi (UI chỉ đặt vào `<img>`).
- Toàn bộ UI được bundle thành **một file `dist/index.html` duy nhất** (CSS + JS inline) để Rust nhúng vào exe bằng `include_str!`.

## 2. Cấu trúc thư mục UI

```
ui/
  index.html            # template: <style><!--STYLE--></style> ... <script><!--SCRIPT--></script>
  styles.css            # CSS nguồn (có thể chia @import nhiều file trong ui/src/styles/)
  src/
    main.ts             # điểm vào
    api.ts              # cầu nối IPC (cefQuery + sự kiện) + chế độ mock
    mock.ts             # backend giả lập khi mở bằng trình duyệt thường (không có cefQuery)
    i18n.ts             # từ điển tập trung (vi mặc định, en dự phòng)
    state.ts            # trạng thái + render
    ...                 # các module khác (tabs, sidebar, toolbar, addressbar, menus, pages/...)
  build.mjs             # esbuild: bundle TS+CSS → dist/index.html (inline toàn bộ)
  package.json          # devDependency: esbuild
  tsconfig.json
```

- `node ui/build.mjs` phải tạo ra `dist/index.html`.
- `dist/index.html` phải chạy được khi mở trực tiếp bằng trình duyệt thường (file://) nhờ **mock bridge** (khi `typeof window.cefQuery !== 'function'`): hiển thị dữ liệu mẫu, mô phỏng tab/settings/... để kiểm thử giao diện. Trong mock, vẽ một "trang web giả" phía sau vùng content (nền gradient + chữ "Trang web (chế độ mô phỏng)") để thấy vùng content.
- Khi chạy thật trong `virex.exe`, `window.cefQuery` tồn tại → dùng bridge thật.

## 3. Cầu nối IPC

### 3.1. Gọi lệnh (JS → Rust)

```ts
window.cefQuery({
  request: JSON.stringify({ cmd: string, args: object }),   // args luôn là object (có thể {})
  onSuccess: (response: string) => void,
  onFailure: (code: number, message: string) => void,
});
```

- Rust trả lời qua `onSuccess` một chuỗi JSON: `{"ok":true,"data": ...}` hoặc `{"ok":false,"error":"Thông báo lỗi tiếng Việt"}`.
- `api.call<T>(cmd, args?)` trả `Promise<T>`; nếu `ok:false` thì reject `Error(error)`.
- Có thể gọi `api.call('app.bootstrap', {})` ngay khi script chạy (DOMContentLoaded). Không có sự kiện nào được Rust gửi trước khi lệnh `app.bootstrap` được xử lý xong.

### 3.2. Sự kiện (Rust → JS)

Rust gọi `window.__virexEvent("<json>")` (một chuỗi JSON). UI phải gán `window.__virexEvent` **trước khi** gọi `app.bootstrap`.

```ts
type VirexEvent =
  | { type: 'tabs'; tabs: TabInfo[]; activeId: string; groups: TabGroup[]; closedCount: number }
  | { type: 'layout'; layout: Layout }
  | { type: 'settings'; settings: Settings }
  | { type: 'wallpaper'; wallpaper: WallpaperInfo }
  | { type: 'bookmarks'; bookmarks: Bookmark[]; folders: BookmarkFolder[] }
  | { type: 'history'; history: HistoryEntry[] }
  | { type: 'downloads'; downloads: DownloadItem[] }
  | { type: 'frequent'; frequent: FreqSite[] }
  | { type: 'jsdialog'; kind: 'alert' | 'confirm' | 'prompt'; message: string; defaultValue: string }
  | { type: 'findResult'; matches: number; activeMatch: number }
  | { type: 'toast'; level: 'info' | 'success' | 'error'; message: string }
  | { type: 'pageContextMenu'; menuId: string; x: number; y: number; items: ContextMenuItem[] }
  | { type: 'command'; command: 'focusAddress' | 'openFind' | 'openMenu' | 'openSettings'; section?: string };
```

- `pageContextMenu`: `x, y` là toạ độ DIP tính từ góc trên-trái cửa sổ (Rust đã cộng vị trí vùng content). UI hiện menu ngữ cảnh (kiểu trình duyệt) tại vị trí đó, kẹp trong cửa sổ. Khi người dùng chọn: `pageContextMenu.select { menuId, itemId }`. Khi đóng mà không chọn: `pageContextMenu.close { menuId }`.

## 4. Kiểu dữ liệu

```ts
interface Settings {
  theme: 'light' | 'dark' | 'system' | 'custom';
  accent: string;                 // "#3366CC"
  customBg: string;               // nền chính khi theme='custom'   "#f3f6fb"
  customSurface: string;          // mặt kính chính khi theme='custom' "#ffffff"
  customText: string;             // chữ chính khi theme='custom'    "#13203a"
  desktopWallpaper: boolean;      // dùng hình nền desktop Windows thật
  wallpaperColorsOnly: boolean;   // chỉ lấy màu chủ đạo từ hình nền
  wallpaperInUi: boolean;         // dùng hình nền cho tab mới + pha màu chrome
  wallpaperDim: number;           // 0..80 (% phủ tối trên tab mới) mặc định 25
  blur: 'off' | 'light' | 'medium' | 'strong' | 'custom';
  blurIntensity: number;          // 0..40 px (khi blur='custom') mặc định 14
  backdrop: 'auto' | 'mica' | 'acrylic' | 'off';   // hiệu ứng nền cửa sổ Windows 11
  sidebarVisible: boolean;        // mặc định true
  sidebarCollapsed: boolean;      // mặc định false (thu gọn = chỉ favicon, rộng 52px)
  sidebarWidth: number;           // 200..340 mặc định 236
  density: 'compact' | 'comfortable' | 'spacious';
  radius: number;                 // 0..20 mặc định 10
  shadow: number;                 // 0..100 mặc định 45
  animations: boolean;            // mặc định true
  animationSpeed: number;         // 0.5..2 (1 = bình thường)
  searchEngine: 'google' | 'bing' | 'brave' | 'duckduckgo' | 'custom';
  customSearchUrl: string;        // "" hoặc URL chứa %s
  searchSuggestions: boolean;     // mặc định true
  bookmarksBar: boolean;          // mặc định true
  restoreSession: boolean;        // mặc định true
  newtabLayout: 'center' | 'top' | 'minimal';
  newtabShowClock: boolean;
  newtabShowDate: boolean;
  newtabShowSearch: boolean;
  newtabShowFrequent: boolean;
  newtabShowBookmarks: boolean;
  newtabShowRecent: boolean;
  newtabBackground: 'default' | 'wallpaper' | 'custom' | 'accent';
  newtabBgImage: string;          // "" hoặc data URL ảnh người dùng chọn
  newtabBgFit: 'cover' | 'contain' | 'stretch' | 'center';
  newtabBrightness: number;       // 0.3..1.2 mặc định 0.8
  downloadDir: string;
  askDownloadDir: boolean;
  doNotTrack: boolean;
  reducedEffects: boolean;        // giảm hiệu ứng
  hardwareAcceleration: boolean;  // cần khởi động lại (Rust đọc lúc khởi động)
  language: 'vi' | 'en';
  onboardingDone: boolean;
}

interface Layout {
  width: number; height: number;      // kích thước client (DIP)
  sidebarW: number;                   // 0 nếu ẩn; 52 nếu thu gọn; sidebarWidth nếu mở rộng
  tabbarH: number;                    // 40
  toolbarH: number;                   // 44
  bookmarksH: number;                 // 32 nếu settings.bookmarksBar, ngược lại 0
  content: { x: number; y: number; w: number; h: number };
  maximized: boolean;
  active: boolean;                    // cửa sổ đang foreground
  dpiScale: number;                   // 1.0 tại 96 DPI
}
// Hằng số: TABBAR_H=40, TOOLBAR_H=44, BOOKMARKS_H=32, SIDEBAR_COLLAPSED_W=52
// sidebarW = !sidebarVisible ? 0 : (sidebarCollapsed ? 52 : sidebarWidth)
// content = { x: sidebarW, y: tabbarH + toolbarH + bookmarksH, w: width - sidebarW, h: height - (tabbarH+toolbarH+bookmarksH) }
```

### Tab / nhóm tab

```ts
interface TabInfo {
  id: string;
  url: string;              // trang nội bộ: "virex://newtab", "virex://settings", "virex://settings/appearance",
                            // "virex://bookmarks", "virex://history", "virex://downloads", "virex://about"
                            // trang web: URL tuyệt đối; tab mới chưa nhập gì: "virex://newtab"
  title: string;            // trang nội bộ: "" (UI tự dịch theo URL)
  favicon: string | null;   // URL favicon (trang web) hoặc null
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  pinned: boolean;
  group: string | null;     // id TabGroup hoặc null
  audio: boolean;
  zoom: number;             // 1.0 = 100%
  internal: boolean;        // true nếu url bắt đầu bằng "virex://"
  error: string | null;     // mô tả lỗi tải trang (nếu có) — UI có thể hiện toast
  createdAt: number;        // epoch ms
}
interface TabGroup { id: string; name: string; color: string; } // color: hex
interface Bookmark { id: string; title: string; url: string; folderId: string | null; createdAt: number; }
interface BookmarkFolder { id: string; name: string; createdAt: number; }
interface HistoryEntry { id: string; url: string; title: string; visitedAt: number; }
interface DownloadItem {
  id: string; fileName: string; path: string; url: string;
  received: number; total: number;         // total = -1 nếu không rõ
  state: 'progress' | 'paused' | 'done' | 'cancelled' | 'interrupted';
  startedAt: number; completedAt: number | null;
  speed: number;                           // bytes/giây; 0 nếu không có/unknown
  mime: string;                            // MIME type; '' nếu không rõ
}
// Dữ liệu JSON cũ có thể thiếu speed/mime; Rust dùng serde default (0 / '') và UI cũng chấp nhận trường optional.
interface FreqSite { url: string; title: string; count: number; favicon: string | null; }
interface WallpaperInfo {
  active: boolean;          // settings.desktopWallpaper && có ảnh
  url: string | null;       // "virex://wallpaper/current?v=<updatedAt>" hoặc null
  colors: string[];         // 2..4 màu hex chủ đạo (sáng→tối)
  isLight: boolean;         // ảnh nền sáng hay tối
  updatedAt: number;
}
interface SystemInfo {
  appVersion: string; cefVersion: string; chromiumVersion: string;
  os: string; osBuild: string; isWin11: boolean;
  dataDir: string; defaultDownloadDir: string;
  effectiveBackdrop: 'mica' | 'acrylic' | 'none';
  hardwareAccelerationActive: boolean;
}
interface ContextMenuItem {
  id: string;                    // 'back' | 'forward' | 'reload' | 'copy' | 'cut' | 'paste' | 'selectAll' | 'undo' | 'redo'
                                 // 'openLinkInNewTab' | 'copyLink' | 'openImageInNewTab' | 'copyImageAddress'
                                 // 'searchSelection' | 'print' | 'inspect' | 'devTools' | 'viewSource' (tuỳ item)
  type: 'item' | 'separator';
  labelKey?: string;             // khoá i18n (ưu tiên) — vd 'ctx.openLinkNewTab'
  label?: string;                // nhãn thô (vd 'Tìm "abc" với Google')
  shortcut?: string;
  enabled?: boolean;
  danger?: boolean;
}
```

### Bootstrap

`app.bootstrap` → `BootstrapData`:

```ts
interface BootstrapData {
  settings: Settings;
  bookmarks: Bookmark[];
  folders: BookmarkFolder[];
  history: HistoryEntry[];        // mới nhất trước, tối đa 300
  downloads: DownloadItem[];
  tabs: TabInfo[];
  activeTabId: string;
  groups: TabGroup[];
  closedCount: number;
  layout: Layout;
  wallpaper: WallpaperInfo;
  frequent: FreqSite[];
  system: SystemInfo;
  dataVersion: number;            // tăng mỗi lần dữ liệu (bookmarks/history/downloads/settings) đổi, không bắt buộc dùng
}
```

## 5. Danh sách lệnh `api.call(cmd, args)`

Quy ước: tab đang hoạt động = "tab hiện tại". Mọi lệnh điều hướng áp dụng cho tab hiện tại trừ khi ghi khác.

### Ứng dụng / cửa sổ
| cmd | args | data trả về |
|---|---|---|
| `app.bootstrap` | `{}` | `BootstrapData` |
| `window.minimize` | `{}` | `{}` |
| `window.toggleMaximize` | `{}` | `{}` |
| `window.close` | `{}` | `{}` |
| `window.dragStart` | `{ edge: 'caption' \| 'left' \| 'right' \| 'top' \| 'bottom' \| 'topleft' \| 'topright' \| 'bottomleft' \| 'bottomright' }` | `{}` — kéo di chuyển / đổi kích thước cửa sổ (Rust gọi ReleaseCapture + WM_NCLBUTTONDOWN). UI tự làm 8 dải viền 5px trong suốt? **Không** — xem §7: dải viền là phần tử trong suốt (alpha=0) nên chuột xuyên xuống main window; Rust xử lý WM_NCHITTEST. UI không cần gọi `window.dragStart` cho viền resize, chỉ gọi với `edge:'caption'` khi kéo vùng trống của thanh tab. |
| `window.openShellDevTools` | `{}` | `{}` |

### Tab
| cmd | args | data |
|---|---|---|
| `tab.new` | `{ url?: string, activate?: boolean, pinned?: boolean, group?: string \| null, background?: boolean }` | `{ id: string }` — không có `url` → tab nội bộ `virex://newtab`. Luôn phát sự kiện `tabs`. |
| `tab.close` | `{ id: string }` | `{}` |
| `tab.activate` | `{ id: string }` | `{}` |
| `tab.move` | `{ id: string, index: number }` | `{}` — index trong danh sách hiển thị (pin luôn đứng trước; Rust tự kẹp) |
| `tab.duplicate` | `{ id: string }` | `{ id: string }` |
| `tab.setPinned` | `{ id: string, pinned: boolean }` | `{}` |
| `tab.setGroup` | `{ id: string, group: string \| null }` | `{}` |
| `tab.reopen` | `{}` | `{ id: string }` |
| `group.create` | `{ name: string, color: string }` | `TabGroup` |
| `group.update` | `{ id: string, name?: string, color?: string }` | `TabGroup` |
| `group.remove` | `{ id: string }` | `{}` — các tab trong nhóm về `group=null` |

### Điều hướng (tab hiện tại)
| cmd | args | data |
|---|---|---|
| `nav.go` | `{ url: string }` | `{}` — chuỗi người dùng nhập: Rust phân tích (URL / tìm kiếm theo searchEngine / từ khoá). Nếu là `virex://...` hợp lệ → chuyển tab sang trang nội bộ. |
| `nav.back` / `nav.forward` / `nav.reload` / `nav.stop` | `{}` | `{}` (`nav.reload` nhận `{ ignoreCache?: boolean }`) |
| `nav.home` | `{}` | `{}` — tab hiện tại → `virex://newtab` |
| `nav.openInNewTab` | `{ url: string, background?: boolean, group?: string \| null }` | `{ id: string }` |
| `nav.zoom` | `{ delta?: number, reset?: boolean }` | `{}` — delta vd +0.1/-0.1, kẹp 0.25..5.0 |
| `nav.find` | `{ text: string, forward?: boolean, matchCase?: boolean }` | `{}` — kết quả qua sự kiện `findResult` |
| `nav.findStop` | `{}` | `{}` |
| `page.edit` | `{ action: 'undo' \| 'redo' \| 'cut' \| 'copy' \| 'paste' \| 'selectAll' }` | `{}` |
| `page.inspect` | `{}` | `{}` — mở DevTools cho tab hiện tại (cửa sổ riêng của CEF) |
| `page.print` | `{}` | `{}` |
| `suggest.query` | `{ query: string }` | `{ items: SuggestItem[] }` |
| `pageContextMenu.select` | `{ menuId: string, itemId: string }` | `{}` |
| `pageContextMenu.close` | `{ menuId: string }` | `{}` |

```ts
interface SuggestItem { kind: 'search' | 'url' | 'history' | 'bookmark' | 'remote'; title: string; subtitle?: string; url?: string; }
```

### Dấu trang
| cmd | args | data |
|---|---|---|
| `bookmarks.add` | `{ url: string, title: string, folderId?: string \| null }` | `Bookmark` |
| `bookmarks.update` | `{ id: string, title?: string, url?: string, folderId?: string \| null }` | `Bookmark` |
| `bookmarks.remove` | `{ id: string }` | `{}` |
| `bookmarks.folderAdd` | `{ name: string }` | `BookmarkFolder` |
| `bookmarks.folderRename` | `{ id: string, name: string }` | `BookmarkFolder` |
| `bookmarks.folderRemove` | `{ id: string }` | `{}` |
| `bookmarks.reorder` | `{ folderId: string \| null, ids: string[] }` | `{}` — thứ tự mới của các bookmark trong thư mục |
| `bookmarks.export` | `{}` | `{ path: string \| null }` — mở hộp thoại Lưu; null nếu huỷ |
| `bookmarks.import` | `{}` | `{ added: number, foldersAdded: number }` (0 nếu huỷ) |

Rust phát sự kiện `bookmarks` sau mỗi thay đổi.

### Lịch sử
| cmd | args | data |
|---|---|---|
| `history.search` | `{ query: string, limit?: number }` | `HistoryEntry[]` |
| `history.remove` | `{ id: string }` | `{}` |
| `history.clear` | `{ range: 'hour' \| 'day' \| 'week' \| 'all' }` | `{}` |

Rust phát `history` (300 mục mới nhất) sau khi xoá.

### Tải xuống
| cmd | args | data |
|---|---|---|
| `downloads.pause` | `{ id: string }` | `{}` |
| `downloads.resume` | `{ id: string }` | `{}` |
| `downloads.retry` | `{ id: string }` | `{}` — thử lại mục tạm dừng/lỗi/huỷ qua callback CEF; trả lỗi nếu không có callback |
| `downloads.cancel` | `{ id: string }` | `{}` |
| `downloads.remove` | `{ id: string }` | `{}` |
| `downloads.clear` | `{}` | `{}` — xoá các mục đã xong/huỷ/lỗi khỏi lịch sử (không xoá file) |
| `downloads.open` | `{ id: string }` | `{}` |
| `downloads.openFolder` | `{ id: string }` | `{}` |
| `downloads.revealDefaultFolder` | `{}` | `{}` — mở thư mục tải xuống mặc định |
| `downloads.chooseFolder` | `{}` | `{ path: string }` — hộp thoại chọn thư mục; cập nhật `settings.downloadDir` |

Rust phát `downloads` mỗi khi trạng thái/tiến độ đổi (gộp tối đa ~4 lần/giây).

### Cài đặt / cá nhân hoá / quyền riêng tư
| cmd | args | data |
|---|---|---|
| `settings.set` | `{ patch: Partial<Settings> }` | `{ settings: Settings, layout: Layout, wallpaper: WallpaperInfo }` |
| `settings.resetAppearance` | `{}` | `{ settings: Settings, layout: Layout, wallpaper: WallpaperInfo }` — đặt lại các trường giao diện/cá nhân hoá về mặc định |
| `wallpaper.refresh` | `{}` | `WallpaperInfo` (Rust phát thêm sự kiện `wallpaper`) |
| `app.restart` | `{}` | `{}` — khởi động lại tiến trình (dùng sau khi đổi hardwareAcceleration) |
| `privacy.clear` | `{ types: ('cache' \| 'cookies' \| 'history' \| 'downloads' \| 'storage')[] }` | `{ cleared: string[] }` |
| `permissions.list` | `{}` | `{ items: PermissionEntry[] }` |
| `permissions.revoke` | `{ origin: string }` | `{}` — xoá quyết định đã lưu cho origin (lần sau sẽ hỏi lại) |
| `permissions.revokeAll` | `{}` | `{}` |
| `jsdialog.reply` | `{ accept: boolean, text?: string }` | `{}` — trả lời sự kiện `jsdialog` gần nhất |
| `shell.setLanguage`? | — | không có: đổi ngôn ngữ qua `settings.set { language }`. |

```ts
interface PermissionEntry { origin: string; permissions: Record<string, 'allow' | 'deny'>; updatedAt: number; }
```

`settings.set` được phép với mọi trường trong `Settings`; Rust kiểm tra kiểu, kẹp khoảng, lưu xuống đĩa, áp dụng (theme/backdrop/DWM, layout), phát `settings`, `layout`, (và `wallpaper` nếu đổi desktopWallpaper/wallpaperColorsOnly). UI **không cần** chờ sự kiện mới cập nhật — nhưng phải xử lý sự kiện để đồng bộ (nguồn chân lý là Rust).

### Trang nội bộ & hành vi UI (không phải lệnh IPC)

Các URL nội bộ và nội dung:
- `virex://newtab` — Trang tab mới: logo VIREX, lời chào theo giờ, đồng hồ + ngày tháng (tiếng Việt), thanh tìm kiếm lớn (gõ → gợi ý → Enter → `nav.go`), lưới "Trang thường truy cập" (`frequent`, tối đa 8), "Dấu trang" (tối đa 8, bấm → điều hướng), "Trang vừa truy cập" (`history` tối đa 6), tuỳ biến theo `newtab*` settings. Ẩn/hiện từng khối theo settings. Không quá nhiều widget.
- `virex://settings` (và `virex://settings/<section>`) — Cài đặt gồm 12 mục, điều hướng bên trái (trong vùng nội dung): `overview` (Tổng quan), `appearance` (Giao diện), `personalization` (Cá nhân hoá), `search` (Công cụ tìm kiếm), `tabs` (Thẻ), `bookmarks` (Dấu trang → mở trang quản lý), `history` (Lịch sử → mở trang quản lý / nút xoá), `downloads` (Tải xuống), `privacy` (Quyền riêng tư và bảo mật), `performance` (Hiệu năng), `language` (Ngôn ngữ), `about` (Giới thiệu VIREX). Mọi điều khiển phải hoạt động thật (gọi lệnh IPC tương ứng), không nút giả. Có nút "Khôi phục cài đặt giao diện mặc định" (chỉ ở Giao diện/Cá nhân hoá).
- `virex://bookmarks` — Quản lý dấu trang: thêm/xoá/sửa tên & địa chỉ, thư mục (tạo, đổi tên, xoá), sắp xếp (kéo thả hoặc nút lên/xuống — cập nhật bằng `bookmarks.reorder`), nhập/xuất JSON.
- `virex://history` — Tìm kiếm, nhóm theo thời gian (Hôm nay, Hôm qua, Tuần này, Cũ hơn), xoá từng mục, xoá toàn bộ (theo khoảng thời gian), bấm để mở.
- `virex://downloads` — Danh sách tải xuống có tìm kiếm, lọc Đang tải/Đã xong/Thất bại, trạng thái/tiến độ/tốc độ/type (EXE/PDF/ZIP…), tạm dừng/tiếp tục/thử lại, mở tệp/thư mục chứa, xoá khỏi lịch sử, mở thư mục tải mặc định, đổi thư mục tải. Popover thanh công cụ hiển thị mục đang tải + 3 mục gần nhất và cho tạm dừng/tiếp tục/thử lại.
- `virex://about` — Logo, phiên bản, thông số engine (từ `system`), giấy phép (CEF/Chromium BSD, Rust MIT/Apache), lời giới thiệu tiếng Việt.
- **Onboarding** (khi `settings.onboardingDone === false`): lớp phủ toàn màn hình (che cả chrome, nền đục) chào mừng VIREX, chọn màu nhấn + Sáng/Tối/Theo hệ thống, giới thiệu tính năng; nút "Bắt đầu sử dụng" → `settings.set { onboardingDone: true, ...lựa chọn }`.
- **Thanh địa chỉ**: hiển thị URL hiện tại; khi focus → chọn toàn bộ, gõ để tìm gợi ý (`suggest.query`, debounce ~120ms) gồm: dòng "Tìm kiếm ..." / "Truy cập ..." + lịch sử + dấu trang + gợi ý từ xa; điều hướng bằng ↑/↓, chọn bằng Enter/click, Esc đóng. Hiển thị biểu tượng bảo mật (ổ khoá cho https, cảnh báo cho http, thông tin cho trang nội bộ). Nút ★ thêm/bỏ dấu trang tab hiện tại.
- **Thanh công cụ**: Quay lại, Tiến tới, Tải lại/Dừng, Trang chủ, thanh địa chỉ, ★, Tải xuống (có chấm đỏ khi đang tải), Menu (⋮) mở menu ứng dụng (Thẻ mới, Cửa sổ mới? — chỉ hiện mục hoạt động thật; Cài đặt, Dấu trang, Lịch sử, Tệp đã tải xuống, Thu gọn/mở rộng thanh bên, Hiện/ẩn thanh dấu trang, Thu phóng −/+/100%, In, DevTools, Giới thiệu VIREX, Thoát).
- **Tab ngang (cao 40px)**: favicon (hoặc icon trang nội bộ, hoặc spinner khi đang tải, hoặc chấm đỏ nếu `audio`), tiêu đề rút gọn, nút ×; tab đang chọn nổi bật; tab ghim chỉ hiện favicon; nhóm tab có vạch/viền màu + chấm màu; kéo thả để sắp xếp (`tab.move`); nhân đôi, ghim/bỏ ghim, nhóm (chọn nhóm có sẵn / tạo nhóm mới với tên + màu / bỏ khỏi nhóm), đóng, "Đóng các thẻ khác", "Đóng các thẻ bên phải"; nút "+" tạo thẻ mới; double-click vùng trống → thẻ mới. **Vùng kéo cửa sổ**: khoảng trống trên thanh tab (và vùng logo trên sidebar) kéo → `window.dragStart { edge: 'caption' }`, double-click → `window.toggleMaximize`. Ba nút điều khiển cửa sổ (− ▢ ✕) ở góc phải trên cùng thanh tab (rộng ~138px), hover đỏ cho nút đóng. Khi `layout.maximized` đổi icon ▢/❐.
- **Sidebar dọc bên trái** (toàn chiều cao): đầu sidebar có logo VIREX + nút thu gọn/mở rộng + nút ẩn sidebar? (ẩn/hiện nằm trong menu ứng dụng và Cài đặt → Thẻ). Danh sách tab dọc: favicon + tiêu đề (khi mở rộng), tab ghim (icon), nhóm tab (nhãn màu), tab đang chọn nổi bật tinh tế, nút × khi hover, kéo thả sắp xếp dùng chung `tab.move`, chuột phải → cùng menu ngữ cảnh tab. Kéo vách ngăn bên phải sidebar (khi mở rộng) để đổi `sidebarWidth` (gọi `settings.set { sidebarWidth }`, kẹp 200..340). Chuyển động mượt khi thu gọn/mở rộng. Khi `sidebarW = 0` thì không hiện.
- **Thanh dấu trang** (32px, khi `bookmarksBar=true`): các dấu trang gốc + thư mục (bấm thư mục → menu xổ xuống liệt kê dấu trang trong thư mục); bấm dấu trang → điều hướng tab hiện tại; chuột phải → sửa/xoá; nút "Thêm dấu trang hiện tại" ở cuối? (không bắt buộc). Nền đục (nằm ngoài vùng content).
- **Menu ngữ cảnh trang** (từ sự kiện `pageContextMenu`) và menu ngữ cảnh tab/dấu trang: nền mờ (blur theo settings), phím mũi tên/Esc, click ra ngoài đóng.
- **Hộp thoại JS** (sự kiện `jsdialog`): modal alert/confirm/prompt tiếng Việt; gửi `jsdialog.reply`.
- **Toast**: góc dưới-phải, tự ẩn sau ~3.5s.
- **Thanh tìm trong trang**: hiện khi sự kiện `command: 'openFind'` hoặc Ctrl+F trong UI; gọi `nav.find`/`nav.findStop`; hiện "x/y" từ `findResult`; Esc đóng.
- **DevTools của shell**? không cần trong UI.
- **Phím tắt trong UI** (khi focus ở shell, không phải trong trang web): Ctrl+T thẻ mới, Ctrl+W đóng thẻ, Ctrl+Shift+T mở lại thẻ đã đóng, Ctrl+L focus thanh địa chỉ, Ctrl+D thêm/bỏ dấu trang, Ctrl+F tìm trong trang, Ctrl+H lịch sử, Ctrl+J tải xuống, Ctrl+R/F5 tải lại, Alt+←/→ quay lại/tiến tới, Ctrl+Tab / Ctrl+Shift+Tab chuyển thẻ, Ctrl+1..8 chọn thẻ, Ctrl+9 thẻ cuối. (Rust cũng bắt các phím này khi focus nằm trong trang web và phát `command` hoặc tự xử lý.)
- **Viền đổi kích thước**: KHÔNG vẽ gì ở 5px ngoài cùng của cửa sổ khi không maximized (vùng đó phải trong suốt alpha=0 để chuột xuyên xuống main window; Rust xử lý resize). Khi `layout.maximized`, UI phủ kín tới mép (viền trong suốt không cần thiết nhưng vẫn nên chừa? — khi maximized, viền ngoài cùng sẽ bị Rust bỏ qua; UI có thể vẽ nền tới mép). Để đơn giản: UI luôn chừa dải trong suốt 4px ở 4 cạnh và 4 góc (không phần tử nào ở đó); phần chrome bắt đầu từ 4px vào trong (dùng padding/biến CSS). Rust sẽ coi 5px ngoài cùng là viền resize khi không maximized.

### 5.1. Bảng màu & thiết kế (bắt buộc tuân thủ tinh thần)

- Màu nhấn mặc định `#3366CC` (VIREX Blue). Toàn bộ màu nhấn dùng biến CSS `--accent` (và các biến phái sinh `--accent-hover`, `--accent-soft`, `--accent-contrast`…), không hardcode rải rác.
- Sáng: nền trắng / trắng ngà nhẹ / xanh xám nhạt; Tối: xám than / đen dịu / xanh đen nhẹ. Không neon, không RGB, không gradient quá đậm, không glow, không glassmorphism tràn lan, không 3D nặng.
- Phong cách: tối giản, bo góc mềm (biến `--radius`), bóng đổ mềm (biến `--shadow`), viền sáng mảnh 1px, chuyển động nhẹ (biến `--anim` = 0 khi tắt animation hoặc reducedEffects).
- Font: `"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, Roboto, sans-serif`. Cỡ chữ cơ bản 13px, mật độ theo `density` (compact/comfortable/spacious → biến `--space`).
- Biến CSS do UI tự đặt từ `settings` lên `<html>` (data-theme, data-density, style vars: `--accent`, `--radius`, `--blur`, `--shadow-alpha`, `--anim-ms`, `--sidebar-w`, font-size,…). Blur cường độ: off=0, light=6px, medium=14px, strong=24px, custom=blurIntensity. Áp dụng `backdrop-filter: blur(var(--blur))` cho menu nổi/hộp thoại/thanh địa chỉ gợi ý/thanh bên (nếu không bị reducedEffects).
- Theme `system`: theo `prefers-color-scheme` (CEF cập nhật theo Windows).
- Theme `custom`: dùng `customBg` (nền chính), `customSurface` (mặt kính), `customText` (chữ), accent; tự tính màu phụ (viền, hover) bằng color-mix()/alpha.
- Hình nền desktop: khi `wallpaperInUi` và `wallpaper.active`: tab mới dùng ảnh `wallpaper.url` làm nền (theo `newtabBackground`), chrome (tab bar/sidebar) có thể pha nhẹ màu từ `wallpaper.colors`; khi `wallpaperColorsOnly` thì chỉ dùng gradient từ `wallpaper.colors`, không hiện ảnh. Khi `system.effectiveBackdrop !== 'none'` và không bật `reducedEffects`, nền chrome nên là **bán trong suốt** (rgba alpha ~0.72–0.9 tuỳ theme) để lộ Mica/Acrylic của cửa sổ phía sau; khi `effectiveBackdrop === 'none'`, nền chrome phải đục.
- Trang tab mới: thoáng, logo VIREX ở giữa (chữ V cách điệu SVG + chữ "VIREX"), đồng hồ lớn, ngày tháng tiếng Việt ("Thứ Tư, 1 tháng 1, 2027"), thanh tìm kiếm lớn bo tròn, các thẻ lưới nhỏ gọn. Layout `center` (căn giữa), `top` (dồn lên trên), `minimal` (chỉ logo + tìm kiếm + đồng hồ nhỏ).
- Mọi chuỗi giao diện phải đi qua `t(key)` trong `i18n.ts` (không viết cứng tiếng Việt/Anh rải rác trong JSX/TS). Mặc định `vi`; có từ điển `en`; cấu trúc sẵn sàng thêm `ja`, `zh` (chỉ cần khai báo kiểu).
- Không nút giả: mọi nút phải có hành động thật hoặc bị ẩn/disable kèm giải thích. Nếu một tính năng chưa hỗ trợ (vd engine không hỗ trợ xoá cache HTTP), UI hiển thị rõ trạng thái đó thay vì giả vờ.

## 6. Kiểm thử UI độc lập (mock mode)

- Mở `dist/index.html` bằng trình duyệt (Edge/Chrome) hoặc công cụ browser: UI phải render đầy đủ với dữ liệu mẫu (3-4 tab, dấu trang, lịch sử, tải xuống, cài đặt mặc định, wallpaper gradient giả), mọi trang nội bộ truy cập được, các nút chính hoạt động (tạo/đóng/chuyển tab, đổi theme/accent, đổi trang cài đặt, onboarding, menu, toast, hộp thoại…).
- Không được có lỗi console khi tải trang ở mock mode.

## 7. Ghi chú kỹ thuật phía Rust (để UI biết)

- UI không cần tự định vị vùng content; Rust dùng `layout.content` để đặt browser nội dung. UI chỉ cần **không vẽ gì** (alpha 0) trong vùng đó khi tab hiện tại là trang web, và vẽ trang nội bộ đè lên khi tab hiện tại là `virex://...`.
- Ngoại lệ: menu, gợi ý thanh địa chỉ, hộp thoại, toast, onboarding, find bar được phép vẽ đè lên vùng content (chúng là một phần của cửa sổ shell nổi phía trên).
- Dải 4px sát mép cửa sổ: luôn để trong suốt (alpha 0) — Rust xử lý kéo giãn viền; khi maximized Rust không cần dải này nhưng UI giữ nguyên cũng không sao (Rust sẽ không nhận click ở đó vì maximized không resize; nhưng nếu để trong suốt, click ở đó xuyên xuống trang web — chấp nhận được).
- Khi người dùng bấm vào vùng chrome, cửa sổ shell được kích hoạt; khi bấm vào trang web, cửa sổ chính được kích hoạt. UI không cần làm gì thêm.
- Sự kiện `layout.active` dùng để làm mờ nhẹ thanh tiêu đề khi cửa sổ không hoạt động (tuỳ chọn).
- `command: 'focusAddress'` → focus + chọn toàn bộ thanh địa chỉ. `command: 'openFind'` → mở thanh tìm trong trang. `command: 'openMenu'` → mở menu ứng dụng. `command: 'openSettings'` (kèm `section?`) → điều hướng tab hiện tại tới `virex://settings/<section>`.
