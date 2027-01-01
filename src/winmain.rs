// Cửa sổ chính Win32 (frameless): viền resize 5px, DWM Mica/Acrylic/Dark mode,
// DPI scaling, đồng bộ cửa sổ shell layered + browser con, timer poll hình nền & lưu phiên.
use crate::browser;
use crate::shell;
use crate::state::{st, with_state};
use crate::store::WindowState;
use crate::wallpaper;
use crate::winutil;
use std::sync::atomic::Ordering;
use cef::{ImplBrowser, ImplBrowserHost};
use windows_sys::Win32::Foundation::{POINT, RECT};
use windows_sys::Win32::Graphics::Dwm::*;
use windows_sys::Win32::Graphics::Gdi::{ClientToScreen, GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::HiDpi::GetDpiForWindow;
use windows_sys::Win32::UI::WindowsAndMessaging::*;

type WinHwnd = *mut core::ffi::c_void;

const MAIN_CLASS: &str = "VirexMainWindow";
const TIMER_POLL_ID: usize = 1001;
const RESIZE_BORDER: i32 = 5;

const DWMWA_USE_IMMERSIVE_DARK_MODE: u32 = 20;
const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
const DWMWA_SYSTEMBACKDROP_TYPE: u32 = 38;
const DWMWCP_ROUND: i32 = 2;
const DWMSBT_NONE: i32 = 1;
const DWMSBT_MAINWINDOW: i32 = 2; // Mica
const DWMSBT_TRANSIENTWINDOW: i32 = 3; // Acrylic

pub fn update_active_state() {
    let active = winutil::foreground_is_ours();
    with_state(|s| {
        if s.win.active != active {
            s.win.active = active;
            s.recompute_layout();
            s.emit_layout();
        }
    });
}

pub fn apply_dwm_from_state() {
    let hwnd = winutil::MAIN_HWND.load(Ordering::Relaxed) as WinHwnd;
    if hwnd.is_null() {
        return;
    }
    let (theme, backdrop, reduced) = {
        let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
        (g.data.settings.theme.clone(), g.data.settings.backdrop.clone(), g.data.settings.reduced_effects)
    };
    let dark: i32 = match theme.as_str() {
        "dark" => 1,
        "system" => if wallpaper::system_dark_mode() { 1 } else { 0 },
        _ => 0,
    };
    let is_win11 = crate::state::os_build_number() >= 22000;
    let effective = if !is_win11 || reduced || backdrop == "off" {
        "none"
    } else if backdrop == "acrylic" {
        "acrylic"
    } else {
        "mica"
    };
    let sbt: i32 = match effective {
        "mica" => DWMSBT_MAINWINDOW,
        "acrylic" => DWMSBT_TRANSIENTWINDOW,
        _ => DWMSBT_NONE,
    };
    unsafe {
        let _ = DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, &dark as *const i32 as *const _, 4);
        let corner = DWMWCP_ROUND;
        let _ = DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, &corner as *const i32 as *const _, 4);
        if is_win11 {
            let _ = DwmSetWindowAttribute(hwnd, DWMWA_SYSTEMBACKDROP_TYPE, &sbt as *const i32 as *const _, 4);
        }
    }
    with_state(|s| {
        s.effective_backdrop = effective.into();
    });
}

fn update_metrics(hwnd: WinHwnd) {
    unsafe {
        let mut r = std::mem::zeroed::<RECT>();
        GetClientRect(hwnd, &mut r);
        let w_px = (r.right - r.left).max(1);
        let h_px = (r.bottom - r.top).max(1);
        let mut org = POINT { x: 0, y: 0 };
        ClientToScreen(hwnd, &mut org);
        let dpi = GetDpiForWindow(hwnd);
        let scale = if dpi > 0 { dpi as f64 / 96.0 } else { 1.0 };
        let w_dip = (w_px as f64 / scale).round() as i32;
        let h_dip = (h_px as f64 / scale).round() as i32;
        let max = IsZoomed(hwnd) != 0;

        with_state(|s| {
            s.win.width_px = w_px;
            s.win.height_px = h_px;
            s.win.width_dip = w_dip;
            s.win.height_dip = h_dip;
            s.win.dpi_scale = scale;
            s.win.maximized = max;
            s.win.client_origin_px = (org.x, org.y);
            s.recompute_layout();
            s.emit_layout();
        });
        shell::set_view(w_dip, h_dip, scale);
        shell::present();
        browser::sync_tab_visibility();
    }
}

fn save_window_bounds(hwnd: WinHwnd) {
    unsafe {
        let max = IsZoomed(hwnd) != 0;
        let mut r = std::mem::zeroed::<RECT>();
        if GetWindowRect(hwnd, &mut r) == 0 {
            return;
        }
        with_state(|s| {
            if !max && IsIconic(hwnd) == 0 {
                s.data.window = Some(WindowState {
                    x: r.left,
                    y: r.top,
                    w: (r.right - r.left).max(800),
                    h: (r.bottom - r.top).max(540),
                    maximized: false,
                });
            } else if let Some(ws) = s.data.window.as_mut() {
                ws.maximized = max;
            }
            s.save_session_now();
        });
    }
}

unsafe extern "system" fn main_wnd_proc(hwnd: WinHwnd, msg: u32, wp: usize, lp: isize) -> isize {
    match msg {
        shell::WM_APP_SHELL_PRESENT => {
            shell::present();
            0
        }
        WM_NCCALCSIZE => {
            // Cửa sổ frameless: loại bỏ viền non-client mặc định
            if wp != 0 { 0 } else { DefWindowProcW(hwnd, msg, wp, lp) }
        }
        WM_GETMINMAXINFO => {
            // Khi maximize, chỉ chiếm khu vực làm việc của màn hình (không trượt xuống dưới taskbar).
            let mmi = lp as *mut MINMAXINFO;
            if !mmi.is_null() {
                let mon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
                let mut mi: MONITORINFO = std::mem::zeroed();
                mi.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
                if GetMonitorInfoW(mon, &mut mi) != 0 {
                    let w = mi.rcWork.right - mi.rcWork.left;
                    let h = mi.rcWork.bottom - mi.rcWork.top;
                    (*mmi).ptMaxPosition = POINT { x: mi.rcWork.left, y: mi.rcWork.top };
                    (*mmi).ptMaxSize = POINT { x: w, y: h };
                    (*mmi).ptMaxTrackSize = POINT { x: w, y: h };
                }
            }
            0
        }
        WM_NCHITTEST => {
            if IsZoomed(hwnd) != 0 {
                return HTCLIENT as isize;
            }
            let x = (lp & 0xffff) as i16 as i32;
            let y = ((lp >> 16) & 0xffff) as i16 as i32;
            let mut r = std::mem::zeroed::<RECT>();
            GetWindowRect(hwnd, &mut r);
            let b = RESIZE_BORDER;
            let left = x < r.left + b;
            let right = x >= r.right - b;
            let top = y < r.top + b;
            let bottom = y >= r.bottom - b;
            match (left, right, top, bottom) {
                (true, _, true, _) => HTTOPLEFT as isize,
                (_, true, true, _) => HTTOPRIGHT as isize,
                (true, _, _, true) => HTBOTTOMLEFT as isize,
                (_, true, _, true) => HTBOTTOMRIGHT as isize,
                (true, _, _, _) => HTLEFT as isize,
                (_, true, _, _) => HTRIGHT as isize,
                (_, _, true, _) => HTTOP as isize,
                (_, _, _, true) => HTBOTTOM as isize,
                _ => HTCLIENT as isize,
            }
        }
        WM_SIZE | WM_MOVE | WM_DPICHANGED => {
            update_metrics(hwnd);
            0
        }
        WM_ACTIVATE => {
            update_active_state();
            0
        }
        WM_TIMER => {
            if wp == TIMER_POLL_ID {
                with_state(|s| {
                    wallpaper::poll_wallpaper(s);
                    if s.session_dirty && crate::model::now_ms() - s.last_session_save_ms >= 5000 {
                        s.save_session_now();
                    }
                });
            }
            0
        }
        WM_CLOSE => {
            let begin = with_state(|s| {
                if s.exiting {
                    return false;
                }
                s.exiting = true;
                true
            });
            if !begin {
                return 0;
            }
            save_window_bounds(hwnd);

            let (shell_b, tab_bs) = {
                let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
                let sb = g.shell.browser.clone();
                let tbs: Vec<cef::Browser> = g.tabs.iter().filter_map(|t| t.browser.clone()).collect();
                (sb, tbs)
            };
            let had_any = shell_b.is_some() || !tab_bs.is_empty();
            for b in tab_bs {
                if let Some(h) = b.host() { h.close_browser(1); }
            }
            if let Some(sb) = shell_b {
                if let Some(h) = sb.host() { h.close_browser(1); }
            }
            if !had_any {
                DestroyWindow(hwnd);
                cef::quit_message_loop();
            }
            0
        }
        WM_DESTROY => {
            KillTimer(hwnd, TIMER_POLL_ID);
            0
        }
        WM_ERASEBKGND => 1,
        _ => DefWindowProcW(hwnd, msg, wp, lp),
    }
}

pub fn create_main_window() -> WinHwnd {
    unsafe {
        let hinst = GetModuleHandleW(std::ptr::null());
        let class = winutil::wide(MAIN_CLASS);
        let wc = WNDCLASSEXW {
            cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
            style: CS_HREDRAW | CS_VREDRAW,
            lpfnWndProc: Some(main_wnd_proc),
            cbClsExtra: 0,
            cbWndExtra: 0,
            hInstance: hinst,
            // IDI_APPLICATION (1) trỏ tới icon VIREX nhúng qua build.rs
            hIcon: LoadIconW(hinst, IDI_APPLICATION),
            hCursor: LoadCursorW(std::ptr::null_mut(), IDC_ARROW),
            hbrBackground: std::ptr::null_mut(),
            lpszMenuName: std::ptr::null(),
            lpszClassName: class.as_ptr(),
            hIconSm: LoadIconW(hinst, IDI_APPLICATION),
        };
        RegisterClassExW(&wc);

        let saved = {
            let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
            g.data.window.clone()
        };
        let (x, y, w, h, max) = match saved {
            Some(ws) if ws.w >= 800 && ws.h >= 540 => (ws.x, ws.y, ws.w, ws.h, ws.maximized),
            _ => (CW_USEDEFAULT, CW_USEDEFAULT, 1280, 800, false),
        };

        let title = winutil::wide("VIREX Browser");
        let hwnd = CreateWindowExW(
            WS_EX_APPWINDOW,
            class.as_ptr(),
            title.as_ptr(),
            WS_POPUP | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU | WS_CLIPCHILDREN,
            x,
            y,
            w,
            h,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            hinst,
            std::ptr::null(),
        );
        if hwnd.is_null() {
            return std::ptr::null_mut();
        }
        winutil::MAIN_HWND.store(hwnd as isize, Ordering::Relaxed);
        with_state(|s| { s.win.hwnd = hwnd as isize; });

        apply_dwm_from_state();
        ShowWindow(hwnd, if max { SW_MAXIMIZE } else { SW_SHOW });
        update_metrics(hwnd);
        SetTimer(hwnd, TIMER_POLL_ID, 2500, None);
        hwnd
    }
}
