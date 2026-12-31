// Lớp giao diện shell (CEF OSR) vẽ vào cửa sổ layered có kênh alpha, nổi trên cửa sổ chính.
// Vùng chrome đục nhận chuột; vùng content trong suốt (alpha=0) cho chuột xuyên xuống trang web bên dưới.
use crate::ipc;
use crate::state::{st, with_state};
use crate::winutil;
use cef::wrapper::message_router::MessageRouterBrowserSideHandlerCallbacks;
use cef::*;
use std::sync::atomic::{AtomicI32, AtomicIsize, AtomicU32, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use windows_sys::Win32::Foundation::{POINT, RECT, SIZE};
use windows_sys::Win32::Graphics::Gdi::*;
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::*;
use windows_sys::Win32::UI::WindowsAndMessaging::*;

type WinHwnd = *mut core::ffi::c_void;

pub const WM_APP_SHELL_PRESENT: u32 = WM_APP + 1;
const WM_MOUSELEAVE: u32 = 0x02A3;
const SHELL_URL: &str = "virexui://shell/index.html";
const SHELL_CLASS: &str = "VirexShellLayer";

pub struct FrameBuf {
    pub w: i32,
    pub h: i32,
    pub data: Vec<u8>,
    pub seq: u64,
}

pub struct ShellShared {
    pub view_w: AtomicI32,
    pub view_h: AtomicI32,
    pub scale_bits: AtomicU32,
    pub cursor: AtomicIsize,
    pub frame: Mutex<FrameBuf>,
    pub main_hwnd: AtomicIsize,
}

impl ShellShared {
    fn scale(&self) -> f32 {
        f32::from_bits(self.scale_bits.load(Ordering::Relaxed))
    }
}

static SHARED: OnceLock<Arc<ShellShared>> = OnceLock::new();

fn shared() -> &'static Arc<ShellShared> {
    SHARED.get_or_init(|| {
        Arc::new(ShellShared {
            view_w: AtomicI32::new(1200),
            view_h: AtomicI32::new(760),
            scale_bits: AtomicU32::new(1.0f32.to_bits()),
            cursor: AtomicIsize::new(0),
            frame: Mutex::new(FrameBuf { w: 0, h: 0, data: Vec::new(), seq: 0 }),
            main_hwnd: AtomicIsize::new(0),
        })
    })
}

/// Cập nhật kích thước view (DIP) và tỉ lệ DPI cho shell OSR (không cần khoá AppState).
pub fn set_view(w_dip: i32, h_dip: i32, scale: f64) {
    let s = shared();
    let prev_w = s.view_w.swap(w_dip.max(1), Ordering::Relaxed);
    let prev_h = s.view_h.swap(h_dip.max(1), Ordering::Relaxed);
    let prev_scale = s.scale();
    s.scale_bits.store((scale as f32).to_bits(), Ordering::Relaxed);
    if prev_w != w_dip || prev_h != h_dip || (prev_scale - scale as f32).abs() > 0.001 {
        let host = {
            let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
            g.shell.browser.as_ref().and_then(|b| if b.is_valid() != 0 { b.host() } else { None })
        };
        if let Some(host) = host {
            // Gọi ngoài khoá AppState — an toàn (view_rect/screen_info không khoá AppState)
            host.was_resized();
            host.notify_screen_info_changed();
        }
    }
}

// ---------------------------------------------------------------------------
// Vùng đệm DIB + cửa sổ layered
// ---------------------------------------------------------------------------

struct Dib {
    hdc: HDC,
    hbmp: HBITMAP,
    old: HGDIOBJ,
    bits: *mut u8,
    w: i32,
    h: i32,
}
unsafe impl Send for Dib {}

impl Dib {
    fn new(w: i32, h: i32) -> Option<Dib> {
        if w <= 0 || h <= 0 || w > 16000 || h > 16000 {
            return None;
        }
        unsafe {
            let screen_dc = GetDC(std::ptr::null_mut());
            let hdc = CreateCompatibleDC(screen_dc);
            ReleaseDC(std::ptr::null_mut(), screen_dc);
            if hdc.is_null() {
                return None;
            }
            let mut bmi: BITMAPINFO = std::mem::zeroed();
            bmi.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
            bmi.bmiHeader.biWidth = w;
            bmi.bmiHeader.biHeight = -h; // top-down
            bmi.bmiHeader.biPlanes = 1;
            bmi.bmiHeader.biBitCount = 32;
            bmi.bmiHeader.biCompression = BI_RGB;
            let mut bits: *mut core::ffi::c_void = std::ptr::null_mut();
            let hbmp = CreateDIBSection(hdc, &bmi, DIB_RGB_COLORS, &mut bits, std::ptr::null_mut(), 0);
            if hbmp.is_null() || bits.is_null() {
                DeleteDC(hdc);
                return None;
            }
            let old = SelectObject(hdc, hbmp);
            Some(Dib { hdc, hbmp, old, bits: bits as *mut u8, w, h })
        }
    }
}

impl Drop for Dib {
    fn drop(&mut self) {
        unsafe {
            SelectObject(self.hdc, self.old);
            DeleteObject(self.hbmp);
            DeleteDC(self.hdc);
        }
    }
}

struct Presenter {
    popup: WinHwnd,
    dib: Option<Dib>,
    shown: bool,
    origin: (i32, i32),
}
unsafe impl Send for Presenter {}

static PRESENTER: OnceLock<Mutex<Option<Presenter>>> = OnceLock::new();

fn presenter() -> &'static Mutex<Option<Presenter>> {
    PRESENTER.get_or_init(|| Mutex::new(None))
}

/// Trình bày khung hình mới nhất của shell lên cửa sổ layered, đồng bộ vị trí với client area cửa sổ chính.
pub fn present() {
    let main_isize = winutil::MAIN_HWND.load(Ordering::Relaxed);
    if main_isize == 0 {
        return;
    }
    let main_hwnd = main_isize as WinHwnd;
    unsafe {
        let mut win_rect = std::mem::zeroed::<RECT>();
        GetClientRect(main_hwnd, &mut win_rect);
        let w = win_rect.right - win_rect.left;
        let h = win_rect.bottom - win_rect.top;
        if w <= 0 || h <= 0 {
            return;
        }
        let mut org = POINT { x: 0, y: 0 };
        ClientToScreen(main_hwnd, &mut org);

        let s = shared();
        let guard = match s.frame.lock() { Ok(g) => g, Err(p) => p.into_inner() };
        if guard.w <= 0 || guard.h <= 0 {
            return;
        }
        let fw = guard.w;
        let fh = guard.h;
        // Chỉ trình bày khi khung hình khớp kích thước client hiện tại (tránh giãn lệch khi đang đổi kích thước)
        if fw != w || fh != h {
            return;
        }
        let mut pguard = match presenter().lock() { Ok(g) => g, Err(p) => p.into_inner() };
        let Some(p) = pguard.as_mut() else {
            return;
        };
        let need_new = match &p.dib {
            Some(d) => d.w != fw || d.h != fh,
            None => true,
        };
        if need_new {
            p.dib = Dib::new(fw, fh);
        }
        let Some(dib) = p.dib.as_ref() else {
            return;
        };
        // Sao chép khung hình BGRA (premultiplied) từ CEF vào DIB.
        std::ptr::copy_nonoverlapping(guard.data.as_ptr(), dib.bits, (fw as usize) * (fh as usize) * 4);
        drop(guard);

        let dst = POINT { x: org.x, y: org.y };
        let size = SIZE { cx: fw, cy: fh };
        let src = POINT { x: 0, y: 0 };
        let blend = BLENDFUNCTION {
            BlendOp: AC_SRC_OVER as u8,
            BlendFlags: 0,
            SourceConstantAlpha: 255,
            AlphaFormat: AC_SRC_ALPHA as u8,
        };
        let ok = UpdateLayeredWindow(p.popup, std::ptr::null_mut(), &dst, &size, dib.hdc, &src, 0, &blend, ULW_ALPHA);
        if ok != 0 && !p.shown {
            ShowWindow(p.popup, SW_SHOWNA);
            p.shown = true;
        }
        // Ghi nhớ vị trí để xử lý chuột
        p.origin = (org.x, org.y);
    }
}

// ---------------------------------------------------------------------------
// WndProc cửa sổ shell: chuyển chuột/bàn phím vào CEF OSR
// ---------------------------------------------------------------------------

fn shell_host() -> Option<BrowserHost> {
    let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
    g.shell.browser.as_ref().and_then(|b| if b.is_valid() != 0 { b.host() } else { None })
}

fn current_modifiers() -> u32 {
    unsafe {
        let mut f: u32 = 0;
        if GetKeyState(VK_CAPITAL as i32) & 1 != 0 { f |= 1 << 0; }
        if GetKeyState(VK_SHIFT as i32) < 0 { f |= 1 << 1; }
        if GetKeyState(VK_CONTROL as i32) < 0 { f |= 1 << 2; }
        if GetKeyState(VK_MENU as i32) < 0 { f |= 1 << 3; }
        if GetKeyState(VK_LWIN as i32) < 0 || GetKeyState(VK_RWIN as i32) < 0 { f |= 1 << 7; }
        f
    }
}

fn dip_xy(lp: isize) -> (f32, f32) {
    let x = (lp & 0xffff) as i16 as f32;
    let y = ((lp >> 16) & 0xffff) as i16 as f32;
    let scale = shared().scale() as f64;
    let sc = if scale <= 0.0 { 1.0 } else { scale };
    ((x as f64 / sc) as f32, (y as f64 / sc) as f32)
}

fn send_mouse(host: &BrowserHost, kind: MouseInputEventType, x: f32, y: f32, button: MouseButtonType, click_count: i32) {
    let mut ev = MouseInputEvent::default();
    ev.type_ = kind;
    ev.modifiers = current_modifiers();
    ev.timestamp = crate::model::now_ms();
    ev.x = x;
    ev.y = y;
    let (ox, oy) = {
        let g = st().lock().ok();
        g.map(|g| (g.win.client_origin_px.0, g.win.client_origin_px.1)).unwrap_or((0, 0))
    };
    let sc = shared().scale() as f64;
    ev.screen_x = ox as f32 + x * sc as f32;
    ev.screen_y = oy as f32 + y * sc as f32;
    ev.button = button;
    ev.click_count = click_count;
    ev.pointer_type = PointerType::MOUSE;
    host.send_mouse_event(Some(&ev));
}

struct ClickTracker {
    time: u32,
    x: i32,
    y: i32,
    button: i32,
    count: i32,
}
static CLICK: Mutex<ClickTracker> = Mutex::new(ClickTracker { time: 0, x: 0, y: 0, button: 0, count: 0 });

fn click_count_for(x: i32, y: i32, button: i32) -> i32 {
    unsafe {
        let now = GetMessageTime() as u32;
        let dbl = GetDoubleClickTime();
        let mut c = match CLICK.lock() { Ok(g) => g, Err(p) => p.into_inner() };
        if c.button == button && now.wrapping_sub(c.time) <= dbl && (c.x - x).abs() <= 4 && (c.y - y).abs() <= 4 {
            c.count += 1;
        } else {
            c.count = 1;
        }
        c.time = now;
        c.x = x;
        c.y = y;
        c.button = button;
        c.count.clamp(1, 3)
    }
}

fn send_key(host: &BrowserHost, kind: KeyEventType, wp: usize, lp: isize, character: u16) {
    let mut ev = KeyEvent::default();
    ev.type_ = kind;
    ev.modifiers = current_modifiers();
    ev.windows_key_code = wp as i32;
    ev.native_key_code = ((lp >> 16) & 0xff) as i32;
    ev.is_system_key = if kind == KeyEventType::RAWKEYDOWN || kind == KeyEventType::KEYUP {
        // WM_SYSKEYDOWN = 0x0104; phân biệt qua cờ ngữ cảnh bên dưới
        0
    } else {
        0
    };
    ev.character = character;
    ev.unmodified_character = character;
    ev.focus_on_editable_field = 1;
    host.send_key_event(Some(&ev));
}

unsafe extern "system" fn shell_wnd_proc(hwnd: WinHwnd, msg: u32, wp: usize, lp: isize) -> isize {
    match msg {
        WM_MOUSEACTIVATE => {
            // Kích hoạt cửa sổ shell khi bấm vào phần chrome
            MA_ACTIVATE as isize
        }
        WM_ACTIVATE => {
            // 0 = WA_INACTIVE; cập nhật trạng thái active của ứng dụng (main hoặc shell đều tính là active)
            crate::winmain::update_active_state();
            0
        }
        WM_SETFOCUS => {
            if let Some(host) = shell_host() {
                host.set_focus(1);
            }
            crate::winmain::update_active_state();
            0
        }
        WM_KILLFOCUS => {
            if let Some(host) = shell_host() {
                host.set_focus(0);
            }
            0
        }
        WM_MOUSEMOVE => {
            if let Some(host) = shell_host() {
                let (x, y) = dip_xy(lp);
                send_mouse(&host, MouseInputEventType::MOVE, x, y, MouseButtonType::NONE, 0);
                let mut tme: TRACKMOUSEEVENT = std::mem::zeroed();
                tme.cbSize = std::mem::size_of::<TRACKMOUSEEVENT>() as u32;
                tme.dwFlags = TME_LEAVE;
                tme.hwndTrack = hwnd;
                TrackMouseEvent(&mut tme);
            }
            0
        }
        WM_MOUSELEAVE => {
            if let Some(host) = shell_host() {
                let mut ev = MouseInputEvent::default();
                ev.type_ = MouseInputEventType::LEAVE;
                ev.modifiers = current_modifiers();
                ev.timestamp = crate::model::now_ms();
                host.send_mouse_event(Some(&ev));
            }
            0
        }
        WM_LBUTTONDOWN | WM_RBUTTONDOWN | WM_MBUTTONDOWN => {
            // Đảm bảo cửa sổ shell có focus bàn phím
            SetFocus(hwnd);
            let (x, y) = dip_xy(lp);
            let (button, code) = match msg {
                WM_LBUTTONDOWN => (MouseButtonType::LEFT, 1),
                WM_RBUTTONDOWN => (MouseButtonType::RIGHT, 2),
                _ => (MouseButtonType::MIDDLE, 3),
            };
            let cc = click_count_for((lp & 0xffff) as i16 as i32, ((lp >> 16) & 0xffff) as i16 as i32, code);
            if let Some(host) = shell_host() {
                SetCapture(hwnd);
                send_mouse(&host, MouseInputEventType::DOWN, x, y, button, cc);
            }
            0
        }
        WM_LBUTTONUP | WM_RBUTTONUP | WM_MBUTTONUP => {
            let (x, y) = dip_xy(lp);
            let button = match msg {
                WM_LBUTTONUP => MouseButtonType::LEFT,
                WM_RBUTTONUP => MouseButtonType::RIGHT,
                _ => MouseButtonType::MIDDLE,
            };
            if let Some(host) = shell_host() {
                send_mouse(&host, MouseInputEventType::UP, x, y, button, 1);
            }
            if GetCapture() == hwnd {
                ReleaseCapture();
            }
            0
        }
        WM_MOUSEWHEEL => {
            if let Some(host) = shell_host() {
                let mut pt = POINT { x: (lp & 0xffff) as i16 as i32, y: ((lp >> 16) & 0xffff) as i16 as i32 };
                ScreenToClient(hwnd, &mut pt);
                let sc = shared().scale() as f64;
                let sc = if sc <= 0.0 { 1.0 } else { sc };
                let delta = (((wp >> 16) & 0xffff) as i16) as f32;
                let mut ev = WheelInputEvent::default();
                ev.modifiers = current_modifiers();
                ev.timestamp = crate::model::now_ms();
                ev.x = (pt.x as f64 / sc) as f32;
                ev.y = (pt.y as f64 / sc) as f32;
                ev.delta_x = 0.0;
                ev.delta_y = delta;
                ev.wheel_ticks_x = 0.0;
                ev.wheel_ticks_y = delta / 120.0;
                ev.delta_units = GestureScrollUnits::PRECISE_PIXEL;
                ev.phase = WheelEventPhase::NONE;
                ev.momentum_phase = WheelEventPhase::NONE;
                host.send_wheel_event(Some(&ev));
            }
            0
        }
        WM_KEYDOWN | WM_SYSKEYDOWN => {
            if let Some(host) = shell_host() {
                send_key(&host, KeyEventType::RAWKEYDOWN, wp, lp, 0);
            }
            0
        }
        WM_KEYUP | WM_SYSKEYUP => {
            if let Some(host) = shell_host() {
                send_key(&host, KeyEventType::KEYUP, wp, lp, 0);
            }
            0
        }
        WM_CHAR => {
            if let Some(host) = shell_host() {
                send_key(&host, KeyEventType::CHAR, wp, lp, wp as u16);
            }
            0
        }
        WM_SETCURSOR => {
            let cur = shared().cursor.load(Ordering::Relaxed);
            let h = if cur != 0 { cur as HCURSOR } else { LoadCursorW(std::ptr::null_mut(), IDC_ARROW) };
            SetCursor(h);
            1
        }
        WM_ERASEBKGND => 1,
        WM_CLOSE => {
            // Alt+F4 khi shell đang focus → đóng cửa sổ chính thay vì chỉ đóng lớp shell
            let main = winutil::MAIN_HWND.load(Ordering::Relaxed);
            if main != 0 {
                PostMessageW(main as WinHwnd, WM_CLOSE, 0, 0);
            }
            0
        }
        WM_SYSCOMMAND => {
            let cmd = wp & 0xFFF0;
            if cmd == SC_CLOSE as usize {
                let main = winutil::MAIN_HWND.load(Ordering::Relaxed);
                if main != 0 {
                    PostMessageW(main as WinHwnd, WM_CLOSE, 0, 0);
                }
                return 0;
            }
            DefWindowProcW(hwnd, msg, wp, lp)
        }
        _ => DefWindowProcW(hwnd, msg, wp, lp),
    }
}

/// Tạo cửa sổ layered cho shell (chưa hiện cho tới khi có khung hình đầu tiên).
pub fn create_layer_window(main_hwnd: WinHwnd) -> WinHwnd {
    unsafe {
        let hinst = GetModuleHandleW(std::ptr::null());
        let class = winutil::wide(SHELL_CLASS);
        let wc = WNDCLASSEXW {
            cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
            style: 0,
            lpfnWndProc: Some(shell_wnd_proc),
            cbClsExtra: 0,
            cbWndExtra: 0,
            hInstance: hinst,
            hIcon: std::ptr::null_mut(),
            hCursor: LoadCursorW(std::ptr::null_mut(), IDC_ARROW),
            hbrBackground: std::ptr::null_mut(),
            lpszMenuName: std::ptr::null(),
            lpszClassName: class.as_ptr(),
            hIconSm: std::ptr::null_mut(),
        };
        RegisterClassExW(&wc);
        let title = winutil::wide("VIREX Shell");
        let popup = CreateWindowExW(
            WS_EX_TOOLWINDOW | WS_EX_LAYERED,
            class.as_ptr(),
            title.as_ptr(),
            WS_POPUP | WS_CLIPSIBLINGS,
            0,
            0,
            100,
            100,
            main_hwnd,
            std::ptr::null_mut(),
            hinst,
            std::ptr::null(),
        );
        if popup.is_null() {
            eprintln!("[virex] không tạo được cửa sổ shell");
            return std::ptr::null_mut();
        }
        let s = shared();
        s.main_hwnd.store(main_hwnd as isize, Ordering::Relaxed);
        winutil::SHELL_HWND.store(popup as isize, Ordering::Relaxed);
        if let Ok(mut p) = presenter().lock() {
            *p = Some(Presenter { popup, dib: None, shown: false, origin: (0, 0) });
        }
        popup
    }
}

// ---------------------------------------------------------------------------
// Client CEF cho shell
// ---------------------------------------------------------------------------

wrap_render_handler! {
    struct ShellRender {
        shared: Arc<ShellShared>,
    }
    impl RenderHandler {
        fn view_rect(&self, _browser: Option<&mut Browser>, rect: Option<&mut Rect>) {
            if let Some(r) = rect {
                *r = Rect {
                    x: 0,
                    y: 0,
                    width: self.shared.view_w.load(Ordering::Relaxed).max(1),
                    height: self.shared.view_h.load(Ordering::Relaxed).max(1),
                };
            }
        }
        fn screen_info(&self, _browser: Option<&mut Browser>, info: Option<&mut ScreenInfo>) -> i32 {
            if let Some(i) = info {
                let w = self.shared.view_w.load(Ordering::Relaxed).max(1);
                let h = self.shared.view_h.load(Ordering::Relaxed).max(1);
                let r = Rect { x: 0, y: 0, width: w, height: h };
                i.device_scale_factor = self.shared.scale();
                i.depth = 32;
                i.depth_per_component = 8;
                i.is_monochrome = 0;
                i.rect = r.clone();
                i.available_rect = r;
                return 1;
            }
            0
        }
        fn screen_point(&self, _browser: Option<&mut Browser>, view_x: i32, view_y: i32, screen_x: Option<&mut i32>, screen_y: Option<&mut i32>) -> i32 {
            if let Some(x) = screen_x { *x = view_x; }
            if let Some(y) = screen_y { *y = view_y; }
            1
        }
        fn on_paint(&self, _browser: Option<&mut Browser>, type_: PaintElementType, _dirty: Option<&[Rect]>, buffer: *const u8, width: i32, height: i32) {
            if type_ != PaintElementType::VIEW || buffer.is_null() || width <= 0 || height <= 0 {
                return;
            }
            let len = (width as usize).saturating_mul(height as usize).saturating_mul(4);
            if len == 0 || len > 64 * 1024 * 1024 {
                return;
            }
            if let Ok(mut f) = self.shared.frame.lock() {
                if f.w != width || f.h != height {
                    f.w = width;
                    f.h = height;
                }
                f.data.resize(len, 0);
                unsafe { std::ptr::copy_nonoverlapping(buffer, f.data.as_mut_ptr(), len); }
                f.seq = f.seq.wrapping_add(1);
            }
            let main = self.shared.main_hwnd.load(Ordering::Relaxed);
            if main != 0 {
                unsafe { PostMessageW(main as WinHwnd, WM_APP_SHELL_PRESENT, 0, 0); }
            }
        }
    }
}

wrap_life_span_handler! {
    struct ShellLifeSpan;
    impl LifeSpanHandler {
        fn on_after_created(&self, browser: Option<&mut Browser>) {
            let Some(b) = browser.cloned() else { return };
            let bid = b.identifier();
            let host = b.host();
            if let Some(h) = &host {
                h.set_windowless_frame_rate(60);
            }
            with_state(|s| {
                s.shell.browser = Some(b.clone());
                s.shell.frame = b.main_frame();
                s.shell.loaded = false;
                let _ = bid;
            });
        }
        fn on_before_close(&self, browser: Option<&mut Browser>) {
            let b = browser.cloned();
            if let Some(b) = &b {
                ipc::router().on_before_close(Some(b.clone()));
            }
            with_state(|s| {
                s.shell.browser = None;
                s.shell.frame = None;
                s.shell.ready = false;
            });
            crate::app::maybe_quit_after_close();
        }
    }
}

wrap_load_handler! {
    struct ShellLoad;
    impl LoadHandler {
        fn on_load_end(&self, _browser: Option<&mut Browser>, frame: Option<&mut Frame>, http_status_code: i32) {
            if let Some(f) = frame {
                if f.is_main() != 0 {
                    with_state(|s| {
                        s.shell.loaded = true;
                        if s.shell.frame.is_none() {
                            s.shell.frame = _browser.cloned().and_then(|b| b.main_frame());
                        }
                    });
                    let _ = http_status_code;
                }
            }
        }
        fn on_load_error(&self, _browser: Option<&mut Browser>, frame: Option<&mut Frame>, error_code: Errorcode, error_text: Option<&CefString>, failed_url: Option<&CefString>) {
            if frame.map(|f| f.is_main() != 0).unwrap_or(false) {
                eprintln!("[virex] shell load error {:?} {} {}", error_code, error_text.map(|s| s.to_string()).unwrap_or_default(), failed_url.map(|s| s.to_string()).unwrap_or_default());
            }
        }
    }
}

wrap_display_handler! {
    struct ShellDisplay {
        shared: Arc<ShellShared>,
    }
    impl DisplayHandler {
        fn on_cursor_change(&self, _browser: Option<&mut Browser>, _cursor: cef::sys::HCURSOR, type_: CursorType, _custom: Option<&CursorInfo>) -> i32 {
            unsafe {
                let cur = if type_ == CursorType::IBEAM {
                    LoadCursorW(std::ptr::null_mut(), IDC_IBEAM)
                } else if type_ == CursorType::HAND {
                    LoadCursorW(std::ptr::null_mut(), IDC_HAND)
                } else if type_ == CursorType::EASTRESIZE || type_ == CursorType::WESTRESIZE || type_ == CursorType::EASTWESTRESIZE || type_ == CursorType::COLUMNRESIZE {
                    LoadCursorW(std::ptr::null_mut(), IDC_SIZEWE)
                } else if type_ == CursorType::NORTHRESIZE || type_ == CursorType::SOUTHRESIZE || type_ == CursorType::NORTHSOUTHRESIZE || type_ == CursorType::ROWRESIZE {
                    LoadCursorW(std::ptr::null_mut(), IDC_SIZENS)
                } else {
                    LoadCursorW(std::ptr::null_mut(), IDC_ARROW)
                };
                self.shared.cursor.store(cur as isize, Ordering::Relaxed);
            }
            0
        }
    }
}

wrap_dialog_handler! {
    struct ShellDialog;
    impl DialogHandler {
        fn on_file_dialog(
            &self,
            _browser: Option<&mut Browser>,
            mode: FileDialogMode,
            title: Option<&CefString>,
            _default_file_path: Option<&CefString>,
            _accept_filters: Option<&mut CefStringList>,
            _accept_extensions: Option<&mut CefStringList>,
            _accept_descriptions: Option<&mut CefStringList>,
            callback: Option<&mut FileDialogCallback>,
        ) -> i32 {
            let Some(cb) = callback else { return 0 };
            let title_s = title.map(|t| t.to_string()).unwrap_or_else(|| "Chọn tệp".into());
            let owner = winutil::MAIN_HWND.load(Ordering::Relaxed) as WinHwnd;
            let save = mode == FileDialogMode::SAVE;
            let picked = winutil::file_dialog(
                owner,
                &title_s,
                &[("Tệp ảnh", "*.png;*.jpg;*.jpeg;*.webp;*.bmp"), ("Tất cả tệp", "*.*")],
                save,
                "",
                "",
            );
            match picked {
                Some(p) => {
                    let mut list = CefStringList::new();
                    list.append(&p.to_string_lossy());
                    cb.cont(Some(&mut list));
                }
                None => cb.cancel(),
            }
            1
        }
    }
}

wrap_client! {
    struct ShellClient {
        shared: Arc<ShellShared>,
    }
    impl Client {
        fn render_handler(&self) -> Option<RenderHandler> {
            Some(ShellRender::new(self.shared.clone()))
        }
        fn life_span_handler(&self) -> Option<LifeSpanHandler> {
            Some(ShellLifeSpan::new())
        }
        fn load_handler(&self) -> Option<LoadHandler> {
            Some(ShellLoad::new())
        }
        fn display_handler(&self) -> Option<DisplayHandler> {
            Some(ShellDisplay::new(self.shared.clone()))
        }
        fn dialog_handler(&self) -> Option<DialogHandler> {
            Some(ShellDialog::new())
        }
        fn on_process_message_received(
            &self,
            browser: Option<&mut Browser>,
            frame: Option<&mut Frame>,
            source_process: ProcessId,
            message: Option<&mut ProcessMessage>,
        ) -> i32 {
            let handled = ipc::router().on_process_message_received(
                browser.cloned(),
                frame.cloned(),
                source_process,
                message.cloned(),
            );
            if handled { 1 } else { 0 }
        }
    }
}

/// Tạo browser shell OSR và trỏ tới trang UI nhúng.
pub fn create_shell_browser(main_hwnd: WinHwnd) {
    let s = shared();
    s.main_hwnd.store(main_hwnd as isize, Ordering::Relaxed);
    let (w, h, scale) = with_state(|st| {
        (st.win.width_dip.max(1), st.win.height_dip.max(1), st.win.dpi_scale.max(0.5))
    });
    s.view_w.store(w, Ordering::Relaxed);
    s.view_h.store(h, Ordering::Relaxed);
    s.scale_bits.store((scale as f32).to_bits(), Ordering::Relaxed);

    let window_info = WindowInfo::default().set_as_windowless(crate::app::cef_hwnd(main_hwnd as isize));
    let mut settings = BrowserSettings::default();
    settings.background_color = 0; // nền trong suốt (alpha 0) cho vùng content
    settings.windowless_frame_rate = 60;
    let url = CefString::from(SHELL_URL);
    let mut client = ShellClient::new(s.clone());
    let ok = browser_host_create_browser(Some(&window_info), Some(&mut client), Some(&url), Some(&settings), None, None);
    if ok == 0 {
        eprintln!("[virex] không tạo được browser shell");
    }
}
