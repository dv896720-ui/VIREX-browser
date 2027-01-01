// Mô hình dữ liệu dùng chung (khớp chính xác docs/CONTRACT.md — camelCase khi tuần tự hoá JSON).
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const TABBAR_H: i32 = 40;
pub const TOOLBAR_H: i32 = 44;
pub const BOOKMARKS_H: i32 = 32;
pub const SIDEBAR_COLLAPSED_W: i32 = 52;
pub const SIDEBAR_MIN_W: i32 = 200;
pub const SIDEBAR_MAX_W: i32 = 340;

pub const DEFAULT_ACCENT: &str = "#3366CC";
pub const INTERNAL_NEWTAB: &str = "virex://newtab";

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub theme: String,
    pub accent: String,
    pub custom_bg: String,
    pub custom_surface: String,
    pub custom_text: String,
    pub desktop_wallpaper: bool,
    pub wallpaper_colors_only: bool,
    pub wallpaper_in_ui: bool,
    pub wallpaper_dim: i32,
    pub blur: String,
    pub blur_intensity: i32,
    pub backdrop: String,
    pub sidebar_visible: bool,
    pub sidebar_collapsed: bool,
    pub sidebar_width: i32,
    pub density: String,
    pub radius: i32,
    pub shadow: i32,
    pub animations: bool,
    pub animation_speed: f64,
    pub search_engine: String,
    pub custom_search_url: String,
    pub search_suggestions: bool,
    pub bookmarks_bar: bool,
    pub restore_session: bool,
    pub newtab_layout: String,
    pub newtab_show_clock: bool,
    pub newtab_show_date: bool,
    pub newtab_show_search: bool,
    pub newtab_show_frequent: bool,
    pub newtab_show_bookmarks: bool,
    pub newtab_show_recent: bool,
    pub newtab_background: String,
    pub newtab_bg_image: String,
    pub newtab_bg_fit: String,
    pub newtab_brightness: f64,
    pub download_dir: String,
    pub ask_download_dir: bool,
    pub do_not_track: bool,
    pub reduced_effects: bool,
    pub hardware_acceleration: bool,
    pub language: String,
    pub onboarding_done: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: "light".into(),
            accent: DEFAULT_ACCENT.into(),
            custom_bg: "#f3f6fb".into(),
            custom_surface: "#ffffff".into(),
            custom_text: "#13203a".into(),
            desktop_wallpaper: true,
            wallpaper_colors_only: false,
            wallpaper_in_ui: true,
            wallpaper_dim: 25,
            blur: "medium".into(),
            blur_intensity: 14,
            backdrop: "auto".into(),
            sidebar_visible: true,
            sidebar_collapsed: false,
            sidebar_width: 236,
            density: "comfortable".into(),
            radius: 10,
            shadow: 45,
            animations: true,
            animation_speed: 1.0,
            search_engine: "google".into(),
            custom_search_url: String::new(),
            search_suggestions: true,
            bookmarks_bar: true,
            restore_session: true,
            newtab_layout: "center".into(),
            newtab_show_clock: true,
            newtab_show_date: true,
            newtab_show_search: true,
            newtab_show_frequent: true,
            newtab_show_bookmarks: true,
            newtab_show_recent: true,
            newtab_background: "wallpaper".into(),
            newtab_bg_image: String::new(),
            newtab_bg_fit: "cover".into(),
            newtab_brightness: 0.8,
            download_dir: String::new(),
            ask_download_dir: false,
            do_not_track: true,
            reduced_effects: false,
            hardware_acceleration: true,
            language: "vi".into(),
            onboarding_done: false,
        }
    }
}

fn one_of(v: &str, allowed: &[&str], fallback: &str) -> String {
    if allowed.contains(&v) {
        v.to_string()
    } else {
        fallback.to_string()
    }
}

pub fn is_hex_color(s: &str) -> bool {
    let b = s.as_bytes();
    (b.len() == 7 || b.len() == 4) && b[0] == b'#' && b[1..].iter().all(|c| c.is_ascii_hexdigit())
}

fn norm_hex(v: &str, fallback: &str) -> String {
    let t = v.trim();
    if is_hex_color(t) {
        t.to_ascii_uppercase()
    } else {
        fallback.to_string()
    }
}

impl Settings {
    /// Kẹp giá trị và chuẩn hoá các trường sau khi người dùng/đĩa cũ cung cấp.
    pub fn normalize(&mut self) {
        let d = Settings::default();
        self.theme = one_of(&self.theme, &["light", "dark", "system", "custom"], &d.theme);
        self.accent = norm_hex(&self.accent, DEFAULT_ACCENT);
        self.custom_bg = norm_hex(&self.custom_bg, &d.custom_bg);
        self.custom_surface = norm_hex(&self.custom_surface, &d.custom_surface);
        self.custom_text = norm_hex(&self.custom_text, &d.custom_text);
        self.wallpaper_dim = self.wallpaper_dim.clamp(0, 80);
        self.blur = one_of(&self.blur, &["off", "light", "medium", "strong", "custom"], &d.blur);
        self.blur_intensity = self.blur_intensity.clamp(0, 40);
        self.backdrop = one_of(&self.backdrop, &["auto", "mica", "acrylic", "off"], &d.backdrop);
        self.sidebar_width = self.sidebar_width.clamp(SIDEBAR_MIN_W, SIDEBAR_MAX_W);
        self.density = one_of(&self.density, &["compact", "comfortable", "spacious"], &d.density);
        self.radius = self.radius.clamp(0, 20);
        self.shadow = self.shadow.clamp(0, 100);
        if !self.animation_speed.is_finite() {
            self.animation_speed = 1.0;
        }
        self.animation_speed = (self.animation_speed.clamp(0.5, 2.0) * 100.0).round() / 100.0;
        self.search_engine = one_of(
            &self.search_engine,
            &["google", "bing", "brave", "duckduckgo", "custom"],
            &d.search_engine,
        );
        if self.search_engine != "custom" {
            // giữ customSearchUrl để người dùng không mất dữ liệu đã nhập
        }
        self.newtab_layout = one_of(&self.newtab_layout, &["center", "top", "minimal"], &d.newtab_layout);
        self.newtab_background = one_of(
            &self.newtab_background,
            &["default", "wallpaper", "custom", "accent"],
            &d.newtab_background,
        );
        self.newtab_bg_fit = one_of(&self.newtab_bg_fit, &["cover", "contain", "stretch", "center"], &d.newtab_bg_fit);
        if !self.newtab_brightness.is_finite() {
            self.newtab_brightness = 0.8;
        }
        self.newtab_brightness = (self.newtab_brightness.clamp(0.3, 1.2) * 100.0).round() / 100.0;
        if !self.newtab_bg_image.starts_with("data:image/") {
            self.newtab_bg_image = String::new();
        }
        if self.newtab_bg_image.len() > 14 * 1024 * 1024 {
            self.newtab_bg_image = String::new();
        }
        self.language = one_of(&self.language, &["vi", "en"], "vi");
        if self.download_dir.trim().is_empty() {
            self.download_dir = default_download_dir();
        }
    }
}

pub fn default_download_dir() -> String {
    let profile = std::env::var("USERPROFILE").unwrap_or_else(|_| "C:\\".into());
    let dl = std::path::Path::new(&profile).join("Downloads");
    if dl.is_dir() {
        dl.to_string_lossy().to_string()
    } else {
        profile
    }
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ContentRect {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Layout {
    pub width: i32,
    pub height: i32,
    pub sidebar_w: i32,
    pub tabbar_h: i32,
    pub toolbar_h: i32,
    pub bookmarks_h: i32,
    pub content: ContentRect,
    pub maximized: bool,
    pub active: bool,
    pub dpi_scale: f64,
}

impl Layout {
    pub fn compute(width: i32, height: i32, s: &Settings, maximized: bool, active: bool, dpi_scale: f64) -> Layout {
        let sidebar_w = if !s.sidebar_visible {
            0
        } else if s.sidebar_collapsed {
            SIDEBAR_COLLAPSED_W
        } else {
            s.sidebar_width
        };
        let bookmarks_h = if s.bookmarks_bar { BOOKMARKS_H } else { 0 };
        let top = TABBAR_H + TOOLBAR_H + bookmarks_h;
        Layout {
            width,
            height,
            sidebar_w,
            tabbar_h: TABBAR_H,
            toolbar_h: TOOLBAR_H,
            bookmarks_h,
            content: ContentRect {
                x: sidebar_w,
                y: top,
                w: (width - sidebar_w).max(0),
                h: (height - top).max(0),
            },
            maximized,
            active,
            dpi_scale,
        }
    }
}

// ---------------------------------------------------------------------------
// Tab / Bookmark / History / Download
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabInfo {
    pub id: String,
    pub url: String,
    pub title: String,
    pub favicon: Option<String>,
    pub loading: bool,
    pub can_go_back: bool,
    pub can_go_forward: bool,
    pub pinned: bool,
    pub group: Option<String>,
    pub audio: bool,
    pub zoom: f64,
    pub internal: bool,
    pub error: Option<String>,
    pub created_at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabGroup {
    pub id: String,
    pub name: String,
    pub color: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Bookmark {
    pub id: String,
    pub title: String,
    pub url: String,
    pub folder_id: Option<String>,
    pub created_at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkFolder {
    pub id: String,
    pub name: String,
    pub created_at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: String,
    pub url: String,
    pub title: String,
    pub visited_at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadItem {
    pub id: String,
    pub file_name: String,
    pub path: String,
    pub url: String,
    pub received: i64,
    pub total: i64,
    pub state: String, // progress | paused | done | cancelled | interrupted
    pub started_at: i64,
    pub completed_at: Option<i64>,
    #[serde(default)]
    pub speed: i64,
    #[serde(default)]
    pub mime: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FreqSite {
    pub url: String,
    pub title: String,
    pub count: i64,
    pub favicon: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperInfo {
    pub active: bool,
    pub url: Option<String>,
    pub colors: Vec<String>,
    pub is_light: bool,
    pub updated_at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub app_version: String,
    pub cef_version: String,
    pub chromium_version: String,
    pub os: String,
    pub os_build: String,
    pub is_win11: bool,
    pub data_dir: String,
    pub default_download_dir: String,
    pub effective_backdrop: String,
    pub hardware_acceleration_active: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PermissionEntry {
    pub origin: String,
    pub permissions: BTreeMap<String, String>,
    pub updated_at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SessionTab {
    pub url: String,
    pub title: String,
    pub favicon: Option<String>,
    pub pinned: bool,
    pub group: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SuggestItem {
    pub kind: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub subtitle: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContextMenuItem {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label_key: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shortcut: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub enabled: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub danger: Option<bool>,
}

impl ContextMenuItem {
    pub fn item(id: &str, label_key: &str) -> Self {
        Self {
            id: id.into(),
            kind: "item".into(),
            label_key: Some(label_key.into()),
            label: None,
            shortcut: None,
            enabled: None,
            danger: None,
        }
    }
    pub fn raw(id: &str, label: &str) -> Self {
        Self {
            id: id.into(),
            kind: "item".into(),
            label_key: None,
            label: Some(label.into()),
            shortcut: None,
            enabled: None,
            danger: None,
        }
    }
    pub fn sep() -> Self {
        Self {
            id: String::new(),
            kind: "separator".into(),
            label_key: None,
            label: None,
            shortcut: None,
            enabled: None,
            danger: None,
        }
    }
    pub fn shortcut(mut self, s: &str) -> Self {
        self.shortcut = Some(s.into());
        self
    }
    pub fn enabled(mut self, e: bool) -> Self {
        self.enabled = Some(e);
        self
    }
    pub fn danger(mut self) -> Self {
        self.danger = Some(true);
        self
    }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

pub fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn new_id(prefix: &str) -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static C: AtomicU64 = AtomicU64::new(1);
    let t = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0);
    let r = C.fetch_add(1, Ordering::Relaxed);
    format!("{}_{:x}{:x}", prefix, t & 0xffff_ffff_ffff, r)
}

pub fn is_internal_url(url: &str) -> bool {
    url.starts_with("virex://")
}

/// Chuẩn hoá URL nội bộ: trả về URL hợp lệ hoặc `virex://newtab`.
pub fn normalize_internal(url: &str) -> String {
    let rest = url.strip_prefix("virex://").unwrap_or("");
    let path = rest.trim_end_matches('/');
    let (host, _) = path.split_once('/').map(|(h, _)| (h, ())).unwrap_or((path, ()));
    match host.to_ascii_lowercase().as_str() {
        "newtab" | "home" => "virex://newtab".into(),
        "settings" => {
            let seg = path.split_once('/').map(|(_, s)| s).unwrap_or("");
            let sec = seg.split('/').next().unwrap_or("");
            match sec {
                "overview" | "appearance" | "personalization" | "search" | "tabs" | "bookmarks" | "history"
                | "downloads" | "privacy" | "performance" | "language" | "about" => {
                    format!("virex://settings/{}", sec)
                }
                _ => "virex://settings".into(),
            }
        }
        "bookmarks" => "virex://bookmarks".into(),
        "history" => "virex://history".into(),
        "downloads" => "virex://downloads".into(),
        "about" => "virex://about".into(),
        _ => INTERNAL_NEWTAB.into(),
    }
}

// ---------------------------------------------------------------------------
// Search engines
// ---------------------------------------------------------------------------

pub fn search_engine_name(engine: &str) -> &'static str {
    match engine {
        "bing" => "Bing",
        "brave" => "Brave Search",
        "duckduckgo" => "DuckDuckGo",
        "custom" => "Tìm kiếm",
        _ => "Google",
    }
}

/// URL tìm kiếm thật cho từng công cụ (không phải trang chủ + từ khoá).
pub fn search_url(settings: &Settings, query: &str) -> String {
    let q = urlencode(query);
    match settings.search_engine.as_str() {
        "bing" => format!("https://www.bing.com/search?q={}&setlang=vi", q),
        "brave" => format!("https://search.brave.com/search?q={}&source=web", q),
        "duckduckgo" => format!("https://duckduckgo.com/?q={}&iax=images&ia=web", q),
        "custom" => {
            let tpl = settings.custom_search_url.trim();
            if tpl.contains("%s") {
                tpl.replace("%s", &q)
            } else {
                format!("https://www.google.com/search?q={}", q)
            }
        }
        _ => format!("https://www.google.com/search?q={}&hl=vi", q),
    }
}

pub fn urlencode(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 3);
    for b in s.as_bytes() {
        match *b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(*b as char),
            b' ' => out.push('+'),
            other => out.push_str(&format!("%{:02X}", other)),
        }
    }
    out
}

pub fn host_of(url: &str) -> String {
    if let Some(rest) = url.split_once("://").map(|(_, r)| r) {
        let host = rest.split(['/', '?', '#']).next().unwrap_or("");
        return host.to_string();
    }
    String::new()
}

pub fn origin_of(url: &str) -> String {
    if let Some((scheme, rest)) = url.split_once("://") {
        let host = rest.split(['/', '?', '#']).next().unwrap_or("");
        return format!("{}://{}", scheme, host);
    }
    String::new()
}

/// Phân tích chuỗi người dùng nhập ở thanh địa chỉ: URL, virex://, hay tìm kiếm.
pub fn resolve_input(settings: &Settings, input: &str) -> String {
    let s = input.trim();
    if s.is_empty() {
        return INTERNAL_NEWTAB.into();
    }
    if s.starts_with("virex://") {
        return normalize_internal(s);
    }
    if s.to_ascii_lowercase().starts_with("view-source:") {
        return s.to_string();
    }
    // Có scheme hợp lệ (http/https/file/about/data...) và không chứa khoảng trắng
    if !s.contains(char::is_whitespace) {
        if let Some((scheme, rest)) = s.split_once("://") {
            let sc = scheme.to_ascii_lowercase();
            if matches!(sc.as_str(), "http" | "https" | "file" | "ftp" | "about" | "data" | "chrome" | "edge")
                && !rest.is_empty()
            {
                return s.to_string();
            }
        }
    }
    // localhost / IP / tên miền có dấu chấm, không khoảng trắng
    if !s.contains(char::is_whitespace) {
        let low = s.to_ascii_lowercase();
        let host_part = low.split(['/', '?', '#']).next().unwrap_or("");
        let is_localhost = host_part == "localhost" || host_part.starts_with("localhost:");
        let is_ip = host_part.split(':').next().map(|h| h.split('.').count() == 4 && h.split('.').all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit()))).unwrap_or(false);
        let is_domain = host_part.contains('.') && !host_part.starts_with('.') && !host_part.ends_with('.')
            && host_part.rsplit('.').next().map(|tld| tld.len() >= 2 && tld.chars().all(|c| c.is_ascii_alphabetic())).unwrap_or(false);
        if is_localhost || is_ip || is_domain {
            if low.starts_with("http://") || low.starts_with("https://") {
                return s.to_string();
            }
            return format!("https://{}", s);
        }
    }
    search_url(settings, s)
}

/// Kiểm tra URL an toàn để hiển thị/điều hướng (http, https, file, virex, view-source, data ảnh...).
pub fn validate_nav_url(url: &str) -> Option<String> {
    let u = url.trim();
    if u.is_empty() {
        return None;
    }
    if u.starts_with("virex://") {
        return Some(normalize_internal(u));
    }
    if u.starts_with("view-source:http://") || u.starts_with("view-source:https://") {
        return Some(u.to_string());
    }
    if let Some((scheme, rest)) = u.split_once("://") {
        let sc = scheme.to_ascii_lowercase();
        if matches!(sc.as_str(), "http" | "https" | "file" | "ftp") && !rest.is_empty() {
            return Some(u.to_string());
        }
    }
    if u.starts_with("about:") {
        return Some(u.to_string());
    }
    None
}
