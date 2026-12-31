// Lưu trữ bền vững: %LOCALAPPDATA%\VIREX\Browser\data.json
use crate::model::*;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct WindowState {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
    pub maximized: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Persisted {
    pub settings: Settings,
    pub bookmarks: Vec<Bookmark>,
    pub folders: Vec<BookmarkFolder>,
    pub history: Vec<HistoryEntry>,
    pub downloads: Vec<DownloadItem>,
    pub groups: Vec<TabGroup>,
    pub session_tabs: Vec<SessionTab>,
    pub session_active: usize,
    pub permissions: BTreeMap<String, PermissionEntry>,
    pub favicons: BTreeMap<String, String>,
    pub pending_clear_storage: bool,
    pub window: Option<WindowState>,
}

impl Default for Persisted {
    fn default() -> Self {
        Self {
            settings: Settings::default(),
            bookmarks: Vec::new(),
            folders: Vec::new(),
            history: Vec::new(),
            downloads: Vec::new(),
            groups: Vec::new(),
            session_tabs: Vec::new(),
            session_active: 0,
            permissions: BTreeMap::new(),
            favicons: BTreeMap::new(),
            pending_clear_storage: false,
            window: None,
        }
    }
}

pub fn data_dir() -> PathBuf {
    let base = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| {
        let p = std::env::var("USERPROFILE").unwrap_or_else(|_| "C:\\".into());
        format!("{}\\AppData\\Local", p)
    });
    PathBuf::from(base).join("VIREX").join("Browser")
}

pub fn cef_root_dir() -> PathBuf {
    data_dir().join("User Data")
}

pub fn cef_cache_dir() -> PathBuf {
    cef_root_dir().join("Cache")
}

pub fn data_file() -> PathBuf {
    data_dir().join("data.json")
}

pub fn ensure_dirs() {
    let _ = std::fs::create_dir_all(data_dir());
    let _ = std::fs::create_dir_all(cef_root_dir());
    let _ = std::fs::create_dir_all(cef_cache_dir());
}

pub fn load() -> Persisted {
    let path = data_file();
    match std::fs::read_to_string(&path) {
        Ok(text) => match serde_json::from_str::<Persisted>(&text) {
            Ok(mut data) => {
                data.settings.normalize();
                // Tải xuống dở dang từ phiên trước không thể tiếp tục sau khi khởi động lại.
                for d in &mut data.downloads {
                    if d.state == "progress" || d.state == "paused" {
                        d.state = "interrupted".into();
                        d.completed_at = Some(now_ms());
                    }
                }
                data
            }
            Err(e) => {
                // Giữ lại bản sao để không mất dữ liệu người dùng.
                eprintln!("[virex] data.json không hợp lệ: {e}; sao lưu sang data.json.bak");
                let _ = std::fs::copy(&path, data_dir().join("data.json.bak"));
                Persisted::default()
            }
        },
        Err(_) => Persisted::default(),
    }
}

pub fn save(data: &Persisted) -> bool {
    let dir = data_dir();
    if std::fs::create_dir_all(&dir).is_err() {
        return false;
    }
    let tmp = dir.join("data.json.tmp");
    let Ok(text) = serde_json::to_string(data) else {
        return false;
    };
    if std::fs::write(&tmp, text).is_err() {
        return false;
    }
    match std::fs::rename(&tmp, dir.join("data.json")) {
        Ok(_) => true,
        Err(_) => {
            // thử lại một lần sau khi xoá đích (một số bộ lọc/AV giữ file)
            let _ = std::fs::remove_file(dir.join("data.json"));
            std::fs::rename(&tmp, dir.join("data.json")).is_ok()
        }
    }
}

/// Xoá các thư mục dữ liệu trang web (localStorage, IndexedDB...) khi khởi động, trước khi CEF khởi tạo.
pub fn clear_web_storage_dirs() {
    let root = cef_root_dir();
    let targets = [
        "Local Storage",
        "Session Storage",
        "IndexedDB",
        "databases",
        "Service Worker",
        "Shared Storage",
        "File System",
    ];
    for t in targets {
        let p: &Path = &root.join(t);
        if p.exists() {
            let _ = std::fs::remove_dir_all(p);
        }
        let alt = PathBuf::from(cef_cache_dir()).join(t);
        if alt.exists() {
            let _ = std::fs::remove_dir_all(alt);
        }
    }
}
