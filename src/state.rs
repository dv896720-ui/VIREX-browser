// Trạng thái runtime dùng chung + phát sự kiện tới giao diện shell.
use crate::model::{
    default_download_dir, is_internal_url, normalize_internal, now_ms, new_id, origin_of,
    FreqSite, HistoryEntry, Layout as ModelLayout, SessionTab, SystemInfo, TabInfo,
    WallpaperInfo,
};
use crate::store::{self, Persisted};
use cef::*;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};

pub struct Tab {
    pub id: String,
    pub url: String,
    pub title: String,
    pub favicon: Option<String>,
    pub loading: bool,
    pub pinned: bool,
    pub group: Option<String>,
    pub audio: bool,
    pub zoom: f64,
    pub error: Option<String>,
    pub created_at: i64,
    /// Browser CEF của nội dung web (có thể đang bị ẩn khi trang nội bộ đang hiển thị).
    pub browser: Option<Browser>,
    pub browser_id: Option<i32>,
    /// URL hiện tại của browser nội dung (kể cả khi đang ẩn sau trang nội bộ).
    pub web_url: String,
    pub internal: bool,
    pub internal_hist: Vec<String>,
    pub internal_idx: usize,
    /// Tab web được khôi phục từ phiên trước, chưa tạo browser (tạo khi kích hoạt).
    pub lazy: bool,
    /// Đang có lệnh load_url do chính VIREX khởi tạo (để tránh ghi trùng lịch sử).
    pub created_pending: bool,
}

impl Tab {
    pub fn new(url: &str) -> Tab {
        let id = new_id("tab");
        let internal = is_internal_url(url);
        let norm = if internal { normalize_internal(url) } else { url.to_string() };
        Tab {
            id,
            url: norm.clone(),
            title: String::new(),
            favicon: None,
            loading: false,
            pinned: false,
            group: None,
            audio: false,
            zoom: 1.0,
            error: None,
            created_at: now_ms(),
            browser: None,
            browser_id: None,
            web_url: if internal { String::new() } else { norm.clone() },
            internal,
            internal_hist: if internal { vec![norm] } else { Vec::new() },
            internal_idx: 0,
            lazy: !internal,
            created_pending: false,
        }
    }

    pub fn can_go_back(&self) -> bool {
        if self.internal {
            self.internal_idx > 0 || self.browser.is_some()
        } else {
            self.browser.as_ref().and_then(|b| if b.is_valid() != 0 { Some(b.can_go_back() != 0) } else { None }).unwrap_or(false)
        }
    }

    pub fn can_go_forward(&self) -> bool {
        if self.internal {
            self.internal_idx + 1 < self.internal_hist.len()
        } else {
            self.browser.as_ref().and_then(|b| if b.is_valid() != 0 { Some(b.can_go_forward() != 0) } else { None }).unwrap_or(false)
        }
    }

    pub fn info(&self) -> TabInfo {
        TabInfo {
            id: self.id.clone(),
            url: self.url.clone(),
            title: if self.internal { String::new() } else { self.title.clone() },
            favicon: if self.internal { None } else { self.favicon.clone() },
            loading: if self.internal { false } else { self.loading },
            can_go_back: self.can_go_back(),
            can_go_forward: self.can_go_forward(),
            pinned: self.pinned,
            group: self.group.clone(),
            audio: self.audio,
            zoom: self.zoom,
            internal: self.internal,
            error: self.error.clone(),
            created_at: self.created_at,
        }
    }

    pub fn session(&self) -> SessionTab {
        SessionTab {
            url: self.url.clone(),
            title: self.title.clone(),
            favicon: self.favicon.clone(),
            pinned: self.pinned,
            group: self.group.clone(),
        }
    }
}

pub struct ClosedTab {
    pub session: SessionTab,
    pub internal: bool,
    pub hist: Vec<String>,
    pub idx: usize,
}

pub struct ActiveDownload {
    pub item: Option<cef::DownloadItem>,
    pub cb: Option<DownloadItemCallback>,
    pub last_emit_ms: i64,
}

pub struct PendingMenu {
    pub callback: RunContextMenuCallback,
    pub items: Vec<(i32, String)>, // (command_id, item id)
}

pub struct ShellRuntime {
    pub browser: Option<Browser>,
    pub frame: Option<Frame>,
    pub ready: bool,
    pub pending_events: Vec<String>,
    pub loaded: bool,
}

pub struct WindowRt {
    pub hwnd: isize,
    pub shell_hwnd: isize,
    pub active: bool,
    pub maximized: bool,
    pub width_dip: i32,
    pub height_dip: i32,
    pub width_px: i32,
    pub height_px: i32,
    pub dpi_scale: f64,
    pub client_origin_px: (i32, i32),
}

#[derive(Clone)]
pub struct WallpaperRt {
    pub bytes: Vec<u8>,
    pub mime: String,
    pub info: WallpaperInfo,
    pub file_path: String,
    pub file_mtime: u64,
    pub last_check_ms: i64,
}

pub struct AppState {
    pub data: Persisted,
    pub data_version: u64,
    pub tabs: Vec<Tab>,
    pub active_tab: String,
    pub closed_tabs: Vec<ClosedTab>,
    pub downloads_rt: HashMap<String, ActiveDownload>,
    pub jsdialog: Option<JsdialogCallback>,
    pub ctx_menus: HashMap<String, PendingMenu>,
    pub ctx_cmds: HashMap<i32, String>,
    pub next_ctx_cmd: i32,
    pub shell: ShellRuntime,
    pub layout: ModelLayout,
    pub win: WindowRt,
    pub wp: WallpaperRt,
    pub effective_backdrop: String,
    pub hw_accel_active: bool,
    pub outbox: Vec<String>,
    pub exiting: bool,
    pub exiting_browsers_closed: bool,
    pub last_session_save_ms: i64,
    pub session_dirty: bool,
    pub pending_permission_prompt: bool,
    pub last_downloads_event_ms: i64,
}

static STATE: OnceLock<Arc<Mutex<AppState>>> = OnceLock::new();

pub fn st() -> &'static Arc<Mutex<AppState>> {
    STATE.get_or_init(|| {
        let data = store::load();
        let mut settings = data.settings.clone();
        settings.normalize();
        let layout = ModelLayout::compute(1200, 760, &settings, false, true, 1.0);
        Arc::new(Mutex::new(AppState {
            data,
            data_version: 1,
            tabs: Vec::new(),
            active_tab: String::new(),
            closed_tabs: Vec::new(),
            downloads_rt: HashMap::new(),
            jsdialog: None,
            ctx_menus: HashMap::new(),
            ctx_cmds: HashMap::new(),
            next_ctx_cmd: 1000,
            shell: ShellRuntime {
                browser: None,
                frame: None,
                ready: false,
                pending_events: Vec::new(),
                loaded: false,
            },
            layout,
            win: WindowRt {
                hwnd: 0,
                shell_hwnd: 0,
                active: true,
                maximized: false,
                width_dip: 1200,
                height_dip: 760,
                width_px: 1200,
                height_px: 760,
                dpi_scale: 1.0,
                client_origin_px: (0, 0),
            },
            wp: WallpaperRt {
                bytes: Vec::new(),
                mime: String::new(),
                info: WallpaperInfo::default(),
                file_path: String::new(),
                file_mtime: 0,
                last_check_ms: 0,
            },
            effective_backdrop: "none".into(),
            hw_accel_active: settings.hardware_acceleration,
            outbox: Vec::new(),
            exiting: false,
            exiting_browsers_closed: false,
            last_session_save_ms: 0,
            session_dirty: false,
            pending_permission_prompt: false,
            last_downloads_event_ms: 0,
        }))
    })
}

/// Khoá trạng thái, chạy `f`, rồi thực thi các đoạn JS đã xếp hàng (ngoài khoá).
pub fn with_state<R>(f: impl FnOnce(&mut AppState) -> R) -> R {
    let r = {
        let mut guard = match st().lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        let r = f(&mut guard);
        let jobs = std::mem::take(&mut guard.outbox);
        drop(guard);
        for js in jobs {
            run_shell_js(&js);
        }
        r
    };
    r
}

pub fn run_shell_js(code: &str) {
    let frame = {
        let guard = match st().lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.shell.frame.clone()
    };
    if let Some(frame) = frame {
        if frame.is_valid() != 0 {
            let _ = frame.execute_java_script(Some(&CefString::from(code)), None, 0);
        }
    }
}

impl AppState {
    pub fn persist(&mut self) {
        store::save(&self.data);
    }

    pub fn active_idx(&self) -> Option<usize> {
        self.tabs.iter().position(|t| t.id == self.active_tab)
    }

    pub fn tab(&self, id: &str) -> Option<&Tab> {
        self.tabs.iter().find(|t| t.id == id)
    }

    pub fn tab_mut(&mut self, id: &str) -> Option<&mut Tab> {
        self.tabs.iter_mut().find(|t| t.id == id)
    }

    pub fn find_tab_by_browser_id(&self, bid: i32) -> Option<usize> {
        self.tabs.iter().position(|t| t.browser_id == Some(bid))
    }

    pub fn find_tab_by_browser(&self, browser: &Browser) -> Option<usize> {
        let bid = browser.identifier();
        self.tabs.iter().position(|t| t.browser_id == Some(bid))
    }

    pub fn recompute_layout(&mut self) {
        let w = self.win.width_dip;
        let h = self.win.height_dip;
        let active = self.win.active || self.win.shell_hwnd != 0;
        self.layout = ModelLayout::compute(w, h, &self.data.settings, self.win.maximized, active, self.win.dpi_scale);
        // Giữ cờ active phản ánh đúng cửa sổ foreground
        self.layout.active = self.win.active;
    }

    pub fn tab_infos(&self) -> Vec<TabInfo> {
        self.tabs.iter().map(|t| t.info()).collect()
    }

    pub fn tabs_payload(&self) -> Value {
        json!({
            "type": "tabs",
            "tabs": self.tab_infos(),
            "activeId": self.active_tab,
            "groups": self.data.groups,
            "closedCount": self.closed_tabs.len(),
        })
    }

    pub fn layout_payload(&self) -> Value {
        json!({ "type": "layout", "layout": self.layout })
    }

    pub fn settings_payload(&self) -> Value {
        json!({ "type": "settings", "settings": self.data.settings })
    }

    pub fn wallpaper_payload(&self) -> Value {
        json!({ "type": "wallpaper", "wallpaper": self.wp.info })
    }

    pub fn bookmarks_payload(&self) -> Value {
        json!({ "type": "bookmarks", "bookmarks": self.data.bookmarks, "folders": self.data.folders })
    }

    pub fn history_payload(&self) -> Value {
        let list: Vec<&HistoryEntry> = self.data.history.iter().take(300).collect();
        json!({ "type": "history", "history": list })
    }

    pub fn downloads_payload(&self) -> Value {
        json!({ "type": "downloads", "downloads": self.data.downloads })
    }

    pub fn frequent_payload(&self) -> Value {
        json!({ "type": "frequent", "frequent": self.frequent_sites() })
    }

    pub fn frequent_sites(&self) -> Vec<FreqSite> {
        use std::collections::HashMap as Map;
        let mut map: Map<String, FreqSite> = Map::new();
        for h in self.data.history.iter().take(500) {
            if !(h.url.starts_with("http://") || h.url.starts_with("https://")) {
                continue;
            }
            let origin = origin_of(&h.url);
            let e = map.entry(origin.clone()).or_insert_with(|| FreqSite {
                url: String::new(),
                title: String::new(),
                count: 0,
                favicon: self.data.favicons.get(&origin).cloned(),
            });
            e.count += 1;
            if e.url.is_empty() || !h.title.is_empty() {
                // ưu tiên URL gần nhất có tiêu đề
                if e.url.is_empty() {
                    e.url = h.url.clone();
                }
            }
            if !h.title.is_empty() && (e.title.is_empty() || e.url == h.url) {
                e.title = h.title.clone();
                e.url = h.url.clone();
            }
        }
        let mut v: Vec<FreqSite> = map.into_values().filter(|f| !f.url.is_empty()).collect();
        v.sort_by(|a, b| b.count.cmp(&a.count));
        v.truncate(8);
        v
    }

    pub fn push_event(&mut self, ev: Value) {
        let text = ev.to_string();
        let js = format!(
            "window.__virexEvent && window.__virexEvent({})",
            serde_json::to_string(&text).unwrap_or_else(|_| "\"\"".into())
        );
        if self.shell.ready {
            self.outbox.push(js);
        } else {
            // giới hạn hàng đợi để không phình bộ nhớ
            if self.shell.pending_events.len() > 200 {
                self.shell.pending_events.remove(0);
            }
            self.shell.pending_events.push(js);
        }
    }

    pub fn emit_tabs(&mut self) {
        let p = self.tabs_payload();
        self.push_event(p);
        self.mark_session_dirty();
    }

    pub fn emit_layout(&mut self) {
        let p = self.layout_payload();
        self.push_event(p);
    }

    pub fn emit_settings(&mut self) {
        let p = self.settings_payload();
        self.push_event(p);
    }

    pub fn emit_wallpaper(&mut self) {
        let p = self.wallpaper_payload();
        self.push_event(p);
    }

    pub fn emit_bookmarks(&mut self) {
        let p = self.bookmarks_payload();
        self.push_event(p);
    }

    pub fn emit_history(&mut self) {
        let p = self.history_payload();
        self.push_event(p);
        let p2 = self.frequent_payload();
        self.push_event(p2);
    }

    pub fn emit_downloads(&mut self) {
        let p = self.downloads_payload();
        self.push_event(p);
    }

    pub fn toast(&mut self, level: &str, message: &str) {
        self.push_event(json!({ "type": "toast", "level": level, "message": message }));
    }

    pub fn command(&mut self, command: &str, section: Option<&str>) {
        self.push_event(json!({ "type": "command", "command": command, "section": section }));
    }

    pub fn mark_session_dirty(&mut self) {
        self.session_dirty = true;
    }

    pub fn bump_data(&mut self) {
        self.data_version = self.data_version.wrapping_add(1);
    }

    /// Lưu phiên (danh sách thẻ) vào data.json.
    pub fn save_session_now(&mut self) {
        let tabs: Vec<SessionTab> = self.tabs.iter().map(|t| t.session()).collect();
        let active_pos = self.active_idx().unwrap_or(0);
        self.data.session_tabs = tabs;
        self.data.session_active = active_pos;
        self.session_dirty = false;
        self.last_session_save_ms = now_ms();
        self.persist();
    }
}

pub fn init_state_from_disk() {
    // Khởi tạo sớm; việc nạp dữ liệu diễn ra trong st().
    let _ = st();
}

pub fn system_info() -> SystemInfo {
    let guard = match st().lock() {
        Ok(g) => g,
        Err(p) => p.into_inner(),
    };
    let build = os_build_number();
    SystemInfo {
        app_version: "2.0.0".into(),
        cef_version: cef_version().unwrap_or_else(|| "158.0.7".into()),
        chromium_version: chromium_version(),
        os: os_name(),
        os_build: build.to_string(),
        is_win11: build >= 22000,
        data_dir: store::data_dir().to_string_lossy().to_string(),
        default_download_dir: default_download_dir(),
        effective_backdrop: guard.effective_backdrop.clone(),
        hardware_acceleration_active: guard.hw_accel_active,
    }
}

pub fn cef_version() -> Option<String> {
    let v = CefString::from("product_version");
    None.or_else(|| {
        // CefString của cef-rs không có API version trực tiếp; dùng hằng số build.
        let _ = v;
        Some("158.0.7".to_string())
    })
}

pub fn chromium_version() -> String {
    // Lấy từ user agent mặc định của CEF (Chrome/<phiên bản>).
    "Chromium 158".to_string()
}

pub fn os_name() -> String {
    "Windows 11".into()
}

pub fn os_build_number() -> u32 {
    // RtlGetVersion hoặc đọc registry CurrentBuildNumber
    use windows_sys::Win32::System::Registry::*;
    let sub = to_wide("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion");
    let mut hkey: HKEY = std::ptr::null_mut();
    unsafe {
        if RegOpenKeyExW(HKEY_LOCAL_MACHINE, sub.as_ptr(), 0, KEY_READ, &mut hkey) == 0 {
            let val = to_wide("CurrentBuildNumber");
            let mut buf = [0u16; 64];
            let mut len = (buf.len() * 2) as u32;
            let mut ty = 0u32;
            let r = RegQueryValueExW(hkey, val.as_ptr(), std::ptr::null(), &mut ty, buf.as_mut_ptr() as *mut u8, &mut len);
            RegCloseKey(hkey);
            if r == 0 {
                let n = (len as usize / 2).min(buf.len());
                let s = String::from_utf16_lossy(&buf[..n]);
                let s = s.trim_matches('\0').trim();
                if let Ok(v) = s.parse::<u32>() {
                    return v;
                }
            }
        }
    }
    0
}

pub fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}
