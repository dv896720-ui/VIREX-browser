// Cầu nối IPC BrowserSideRouter (window.cefQuery) xử lý toàn bộ lệnh theo docs/CONTRACT.md.
use crate::browser;
use crate::model::{
    default_download_dir, is_hex_color, new_id, now_ms, resolve_input, search_engine_name,
    search_url, Bookmark, BookmarkFolder, HistoryEntry, PermissionEntry, Settings as ModelSettings,
    SuggestItem, TabGroup, DEFAULT_ACCENT, INTERNAL_NEWTAB,
};
use crate::state::{st, system_info, with_state, ClosedTab, Tab};
use crate::wallpaper;
use crate::winutil;
use cef::wrapper::message_router::{
    BrowserSideCallback, BrowserSideHandler, BrowserSideRouter, MessageRouterBrowserSide, MessageRouterConfig,
};
use cef::*;
use serde_json::{json, Value};
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex, OnceLock};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::ReleaseCapture;
use windows_sys::Win32::UI::WindowsAndMessaging::*;

type WinHwnd = *mut core::ffi::c_void;

static ROUTER: OnceLock<Arc<BrowserSideRouter>> = OnceLock::new();

pub fn router() -> &'static Arc<BrowserSideRouter> {
    ROUTER.get_or_init(|| {
        let r = BrowserSideRouter::new(MessageRouterConfig::default());
        r.add_handler(Arc::new(VirexIpcHandler), false);
        r
    })
}

fn ok_resp(data: Value) -> String {
    json!({ "ok": true, "data": data }).to_string()
}

fn err_resp(msg: &str) -> String {
    json!({ "ok": false, "error": msg }).to_string()
}

// ---------------------------------------------------------------------------
// Helper thao tác tab dùng chung (gọi được cả từ keyboard handler)
// ---------------------------------------------------------------------------

pub fn open_new_tab(url: &str, activate: bool, pinned: bool, group: Option<String>) -> String {
    let target = if url.trim().is_empty() {
        INTERNAL_NEWTAB.to_string()
    } else {
        resolve_input(&st().lock().unwrap().data.settings, url)
    };
    let mut tab = Tab::new(&target);
    tab.pinned = pinned;
    tab.group = group;
    let id = tab.id.clone();
    let is_int = tab.internal;
    with_state(|s| {
        s.tabs.push(tab);
        if activate || s.active_tab.is_empty() {
            s.active_tab = id.clone();
        }
        s.emit_tabs();
    });
    if !is_int && activate {
        browser::ensure_tab_browser(&id);
    } else {
        browser::sync_tab_visibility();
    }
    id
}

pub fn close_tab_by_id(id: &str) {
    let (browser_to_close, next_lazy) = {
        let mut g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
        let Some(idx) = g.tabs.iter().position(|t| t.id == id) else { return };
        let removed = g.tabs.remove(idx);
        let b = removed.browser.clone();
        g.closed_tabs.push(ClosedTab {
            session: removed.session(),
            internal: removed.internal,
            hist: removed.internal_hist,
            idx: removed.internal_idx,
        });
        if g.closed_tabs.len() > 25 {
            g.closed_tabs.remove(0);
        }
        if g.tabs.is_empty() {
            let nt = Tab::new(INTERNAL_NEWTAB);
            g.active_tab = nt.id.clone();
            g.tabs.push(nt);
        } else if g.active_tab == id {
            let new_idx = idx.min(g.tabs.len() - 1);
            g.active_tab = g.tabs[new_idx].id.clone();
        }
        let active_lazy = g.active_idx().and_then(|i| {
            let t = &g.tabs[i];
            if !t.internal && t.browser.is_none() { Some(t.id.clone()) } else { None }
        });
        g.emit_tabs();
        (b, active_lazy)
    };
    if let Some(b) = browser_to_close {
        if let Some(h) = b.host() {
            h.close_browser(1);
        }
    }
    if let Some(aid) = next_lazy {
        browser::ensure_tab_browser(&aid);
    } else {
        browser::sync_tab_visibility();
    }
}

pub fn close_active_tab() {
    let id = {
        let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
        g.active_tab.clone()
    };
    if !id.is_empty() {
        close_tab_by_id(&id);
    }
}

pub fn reopen_last_tab() -> String {
    let (tab_id, is_int) = {
        let mut g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
        let Some(c) = g.closed_tabs.pop() else { return String::new() };
        let mut t = Tab::new(&c.session.url);
        t.title = c.session.title;
        t.favicon = c.session.favicon;
        t.pinned = c.session.pinned;
        t.group = c.session.group;
        t.internal = c.internal;
        t.internal_hist = c.hist;
        t.internal_idx = c.idx;
        let id = t.id.clone();
        let is_int = t.internal;
        g.active_tab = id.clone();
        g.tabs.push(t);
        g.emit_tabs();
        (id, is_int)
    };
    if !is_int {
        browser::ensure_tab_browser(&tab_id);
    } else {
        browser::sync_tab_visibility();
    }
    tab_id
}

pub fn switch_tab_offset(delta: i32) {
    let aid = {
        let mut g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
        if g.tabs.len() < 2 {
            return;
        }
        let cur = g.active_idx().unwrap_or(0) as i32;
        let n = g.tabs.len() as i32;
        let next = ((cur + delta) % n + n) % n;
        let id = g.tabs[next as usize].id.clone();
        g.active_tab = id.clone();
        g.emit_tabs();
        id
    };
    browser::ensure_tab_browser(&aid);
    browser::sync_tab_visibility();
}

pub fn go_back_active() {
    let b = {
        let mut g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
        let Some(idx) = g.active_idx() else { return };
        let t = &mut g.tabs[idx];
        if t.internal {
            if t.internal_idx > 0 {
                t.internal_idx -= 1;
                t.url = t.internal_hist[t.internal_idx].clone();
                g.emit_tabs();
                None
            } else if t.browser.is_some() {
                t.internal = false;
                t.url = t.web_url.clone();
                g.emit_tabs();
                None
            } else {
                None
            }
        } else {
            t.browser.clone()
        }
    };
    if let Some(br) = b {
        if br.can_go_back() != 0 {
            br.go_back();
        }
    } else {
        browser::sync_tab_visibility();
    }
}

pub fn go_forward_active() {
    let b = {
        let mut g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
        let Some(idx) = g.active_idx() else { return };
        let t = &mut g.tabs[idx];
        if t.internal {
            if t.internal_idx + 1 < t.internal_hist.len() {
                t.internal_idx += 1;
                t.url = t.internal_hist[t.internal_idx].clone();
                g.emit_tabs();
            }
            None
        } else {
            t.browser.clone()
        }
    };
    if let Some(br) = b {
        if br.can_go_forward() != 0 {
            br.go_forward();
        }
    }
}

pub fn reload_active(ignore_cache: bool) {
    let b = {
        let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
        g.active_idx().and_then(|i| if g.tabs[i].internal { None } else { g.tabs[i].browser.clone() })
    };
    if let Some(br) = b {
        if ignore_cache { br.reload_ignore_cache(); } else { br.reload(); }
    }
}

pub fn inspect_active() {
    let b = {
        let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
        g.active_idx().and_then(|i| g.tabs[i].browser.clone())
    };
    if let Some(br) = b {
        if let Some(h) = br.host() {
            let wi = WindowInfo::default();
            let bs = BrowserSettings::default();
            h.show_dev_tools(Some(&wi), None, Some(&bs), None);
        }
    }
}

fn active_web_browser() -> Option<Browser> {
    let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
    g.active_idx().and_then(|i| if g.tabs[i].internal { None } else { g.tabs[i].browser.clone() })
}

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------

struct VirexIpcHandler;

impl BrowserSideHandler for VirexIpcHandler {
    fn on_query_str(
        &self,
        _browser: Option<Browser>,
        _frame: Option<Frame>,
        _query_id: i64,
        request: &str,
        _persistent: bool,
        callback: Arc<Mutex<dyn BrowserSideCallback>>,
    ) -> bool {
        let resp = match serde_json::from_str::<Value>(request) {
            Ok(v) => {
                let cmd = v.get("cmd").and_then(|x| x.as_str()).unwrap_or("");
                let args = v.get("args").cloned().unwrap_or_else(|| json!({}));
                dispatch(cmd, &args)
            }
            Err(_) => err_resp("Yêu cầu IPC không hợp lệ"),
        };
        if let Ok(cb) = callback.lock() {
            cb.success_str(&resp);
        }
        true
    }
}

fn str_arg<'a>(args: &'a Value, key: &str) -> &'a str {
    args.get(key).and_then(|v| v.as_str()).unwrap_or("")
}

fn dispatch(cmd: &str, args: &Value) -> String {
    match cmd {
        // ---- App & Window ----
        "app.bootstrap" => {
            let sys = system_info();
            let data = with_state(|s| {
                s.shell.ready = true;
                let pending = std::mem::take(&mut s.shell.pending_events);
                s.outbox.extend(pending);
                let hist: Vec<&HistoryEntry> = s.data.history.iter().take(300).collect();
                json!({
                    "settings": s.data.settings,
                    "bookmarks": s.data.bookmarks,
                    "folders": s.data.folders,
                    "history": hist,
                    "downloads": s.data.downloads,
                    "tabs": s.tab_infos(),
                    "activeTabId": s.active_tab,
                    "groups": s.data.groups,
                    "closedCount": s.closed_tabs.len(),
                    "layout": s.layout,
                    "wallpaper": s.wp.info,
                    "frequent": s.frequent_sites(),
                    "system": sys,
                    "dataVersion": s.data_version,
                })
            });
            ok_resp(data)
        }
        "window.minimize" => {
            let h = winutil::MAIN_HWND.load(Ordering::Relaxed);
            if h != 0 { unsafe { ShowWindow(h as WinHwnd, SW_MINIMIZE); } }
            ok_resp(json!({}))
        }
        "window.toggleMaximize" => {
            let h = winutil::MAIN_HWND.load(Ordering::Relaxed);
            if h != 0 {
                unsafe {
                    if IsZoomed(h as WinHwnd) != 0 {
                        ShowWindow(h as WinHwnd, SW_RESTORE);
                    } else {
                        ShowWindow(h as WinHwnd, SW_MAXIMIZE);
                    }
                }
            }
            ok_resp(json!({}))
        }
        "window.close" => {
            let h = winutil::MAIN_HWND.load(Ordering::Relaxed);
            if h != 0 { unsafe { PostMessageW(h as WinHwnd, WM_CLOSE, 0, 0); } }
            ok_resp(json!({}))
        }
        "window.dragStart" => {
            let h = winutil::MAIN_HWND.load(Ordering::Relaxed);
            if h != 0 {
                unsafe {
                    ReleaseCapture();
                    SendMessageW(h as WinHwnd, WM_NCLBUTTONDOWN, HTCAPTION as usize, 0);
                }
            }
            ok_resp(json!({}))
        }
        "window.openShellDevTools" => {
            let b = {
                let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
                g.shell.browser.clone()
            };
            if let Some(br) = b {
                if let Some(h) = br.host() {
                    h.show_dev_tools(Some(&WindowInfo::default()), None, Some(&BrowserSettings::default()), None);
                }
            }
            ok_resp(json!({}))
        }

        // ---- Tabs & Groups ----
        "tab.new" => {
            let url = str_arg(args, "url");
            let bg = args.get("background").and_then(|v| v.as_bool()).unwrap_or(false);
            let activate = args.get("activate").and_then(|v| v.as_bool()).unwrap_or(!bg);
            let pinned = args.get("pinned").and_then(|v| v.as_bool()).unwrap_or(false);
            let group = args.get("group").and_then(|v| v.as_str()).map(|s| s.to_string());
            let id = open_new_tab(url, activate, pinned, group);
            ok_resp(json!({ "id": id }))
        }
        "tab.close" => {
            let id = str_arg(args, "id");
            close_tab_by_id(id);
            ok_resp(json!({}))
        }
        "tab.activate" => {
            let id = str_arg(args, "id");
            let need_web = with_state(|s| {
                if s.tabs.iter().any(|t| t.id == id) {
                    s.active_tab = id.to_string();
                    s.emit_tabs();
                    s.tab(id).map(|t| !t.internal && t.browser.is_none()).unwrap_or(false)
                } else {
                    false
                }
            });
            if need_web {
                browser::ensure_tab_browser(id);
            } else {
                browser::sync_tab_visibility();
            }
            ok_resp(json!({}))
        }
        "tab.move" => {
            let id = str_arg(args, "id");
            let to = args.get("index").and_then(|v| v.as_i64()).unwrap_or(0) as usize;
            with_state(|s| {
                if let Some(from) = s.tabs.iter().position(|t| t.id == id) {
                    let tab = s.tabs.remove(from);
                    let dest = to.min(s.tabs.len());
                    s.tabs.insert(dest, tab);
                    // Giữ tab ghim luôn đứng trước
                    s.tabs.sort_by_key(|t| !t.pinned);
                    s.emit_tabs();
                }
            });
            ok_resp(json!({}))
        }
        "tab.duplicate" => {
            let id = str_arg(args, "id");
            let (url, pinned, group) = {
                let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
                match g.tab(id) {
                    Some(t) => (t.url.clone(), t.pinned, t.group.clone()),
                    None => return err_resp("Không tìm thấy thẻ"),
                }
            };
            let new_id = open_new_tab(&url, true, pinned, group);
            ok_resp(json!({ "id": new_id }))
        }
        "tab.setPinned" => {
            let id = str_arg(args, "id");
            let pinned = args.get("pinned").and_then(|v| v.as_bool()).unwrap_or(false);
            with_state(|s| {
                if let Some(t) = s.tab_mut(id) { t.pinned = pinned; }
                s.tabs.sort_by_key(|t| !t.pinned);
                s.emit_tabs();
            });
            ok_resp(json!({}))
        }
        "tab.setGroup" => {
            let id = str_arg(args, "id");
            let group = args.get("group").and_then(|v| v.as_str()).map(|s| s.to_string());
            with_state(|s| {
                if let Some(t) = s.tab_mut(id) { t.group = group; }
                s.emit_tabs();
            });
            ok_resp(json!({}))
        }
        "tab.reopen" => {
            let id = reopen_last_tab();
            ok_resp(json!({ "id": id }))
        }
        "group.create" => {
            let name = str_arg(args, "name").trim().to_string();
            let color = str_arg(args, "color").trim().to_string();
            let grp = TabGroup {
                id: new_id("grp"),
                name: if name.is_empty() { "Nhóm".into() } else { name },
                color: if is_hex_color(&color) { color } else { DEFAULT_ACCENT.into() },
            };
            with_state(|s| {
                s.data.groups.push(grp.clone());
                s.emit_tabs();
                s.persist();
            });
            ok_resp(serde_json::to_value(grp).unwrap_or(json!({})))
        }
        "group.update" => {
            let id = str_arg(args, "id");
            let res = with_state(|s| {
                if let Some(g) = s.data.groups.iter_mut().find(|g| g.id == id) {
                    if let Some(n) = args.get("name").and_then(|v| v.as_str()) { g.name = n.trim().to_string(); }
                    if let Some(c) = args.get("color").and_then(|v| v.as_str()) {
                        if is_hex_color(c) { g.color = c.to_string(); }
                    }
                    let c = g.clone();
                    s.emit_tabs();
                    s.persist();
                    Some(c)
                } else {
                    None
                }
            });
            match res {
                Some(g) => ok_resp(serde_json::to_value(g).unwrap_or(json!({}))),
                None => err_resp("Không tìm thấy nhóm"),
            }
        }
        "group.remove" => {
            let id = str_arg(args, "id");
            with_state(|s| {
                s.data.groups.retain(|g| g.id != id);
                for t in &mut s.tabs {
                    if t.group.as_deref() == Some(id) { t.group = None; }
                }
                s.emit_tabs();
                s.persist();
            });
            ok_resp(json!({}))
        }

        // ---- Navigation ----
        "nav.go" => {
            browser::navigate_active(str_arg(args, "url"));
            ok_resp(json!({}))
        }
        "nav.back" => { go_back_active(); ok_resp(json!({})) }
        "nav.forward" => { go_forward_active(); ok_resp(json!({})) }
        "nav.reload" => {
            let ign = args.get("ignoreCache").and_then(|v| v.as_bool()).unwrap_or(false);
            reload_active(ign);
            ok_resp(json!({}))
        }
        "nav.stop" => {
            if let Some(b) = active_web_browser() { b.stop_load(); }
            ok_resp(json!({}))
        }
        "nav.home" => {
            browser::navigate_active(INTERNAL_NEWTAB);
            ok_resp(json!({}))
        }
        "nav.openInNewTab" => {
            let url = str_arg(args, "url");
            let bg = args.get("background").and_then(|v| v.as_bool()).unwrap_or(false);
            let group = args.get("group").and_then(|v| v.as_str()).map(|s| s.to_string());
            let id = open_new_tab(url, !bg, false, group);
            ok_resp(json!({ "id": id }))
        }
        "nav.zoom" => {
            let reset = args.get("reset").and_then(|v| v.as_bool()).unwrap_or(false);
            let delta = args.get("delta").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let (br, z) = with_state(|s| {
                let Some(idx) = s.active_idx() else { return (None, 1.0) };
                let t = &mut s.tabs[idx];
                t.zoom = if reset { 1.0 } else { ((t.zoom + delta).clamp(0.25, 5.0) * 100.0).round() / 100.0 };
                let b = t.browser.clone();
                let z = t.zoom;
                s.emit_tabs();
                (b, z)
            });
            if let Some(b) = br {
                if let Some(h) = b.host() { h.set_zoom_level(browser::zoom_ratio_to_level(z)); }
            }
            ok_resp(json!({}))
        }
        "nav.find" => {
            let text = str_arg(args, "text");
            let forward = args.get("forward").and_then(|v| v.as_bool()).unwrap_or(true);
            let match_case = args.get("matchCase").and_then(|v| v.as_bool()).unwrap_or(false);
            if let Some(b) = active_web_browser() {
                if let Some(h) = b.host() {
                    h.find(Some(&CefString::from(text)), if forward { 1 } else { 0 }, if match_case { 1 } else { 0 }, 0);
                }
            }
            ok_resp(json!({}))
        }
        "nav.findStop" => {
            if let Some(b) = active_web_browser() {
                if let Some(h) = b.host() { h.stop_finding(1); }
            }
            ok_resp(json!({}))
        }
        "page.edit" => {
            if let Some(b) = active_web_browser() {
                if let Some(f) = b.focused_frame().or_else(|| b.main_frame()) {
                    match str_arg(args, "action") {
                        "undo" => f.undo(),
                        "redo" => f.redo(),
                        "cut" => f.cut(),
                        "copy" => f.copy(),
                        "paste" => f.paste(),
                        "selectAll" => f.select_all(),
                        _ => {}
                    }
                }
            }
            ok_resp(json!({}))
        }
        "page.inspect" => { inspect_active(); ok_resp(json!({})) }
        "page.print" => {
            if let Some(b) = active_web_browser() {
                if let Some(h) = b.host() { h.print(); }
            }
            ok_resp(json!({}))
        }
        "suggest.query" => {
            let q = str_arg(args, "query").trim().to_string();
            let items = with_state(|s| {
                let mut out: Vec<SuggestItem> = Vec::new();
                if q.is_empty() {
                    return out;
                }
                let ql = q.to_lowercase();
                let resolved = resolve_input(&s.data.settings, &q);
                let eng = search_engine_name(&s.data.settings.search_engine);
                if resolved.starts_with("http://") || resolved.starts_with("https://") {
                    if !q.contains(' ') && q.contains('.') {
                        out.push(SuggestItem { kind: "url".into(), title: q.clone(), subtitle: Some(resolved.clone()), url: Some(resolved) });
                    }
                }
                out.push(SuggestItem { kind: "search".into(), title: q.clone(), subtitle: Some(format!("Tìm với {eng}")), url: Some(search_url(&s.data.settings, &q)) });
                for b in &s.data.bookmarks {
                    if b.title.to_lowercase().contains(&ql) || b.url.to_lowercase().contains(&ql) {
                        out.push(SuggestItem { kind: "bookmark".into(), title: b.title.clone(), subtitle: Some(b.url.clone()), url: Some(b.url.clone()) });
                        if out.len() >= 8 { break; }
                    }
                }
                for h in &s.data.history {
                    if h.title.to_lowercase().contains(&ql) || h.url.to_lowercase().contains(&ql) {
                        if !out.iter().any(|x| x.url.as_deref() == Some(h.url.as_str())) {
                            out.push(SuggestItem { kind: "history".into(), title: if h.title.is_empty() { h.url.clone() } else { h.title.clone() }, subtitle: Some(h.url.clone()), url: Some(h.url.clone()) });
                        }
                        if out.len() >= 10 { break; }
                    }
                }
                out
            });
            ok_resp(json!({ "items": items }))
        }
        "pageContextMenu.select" => {
            let menu_id = str_arg(args, "menuId");
            let item_id = str_arg(args, "itemId");
            let found = with_state(|s| s.ctx_menus.remove(menu_id));
            if let Some(pm) = found {
                pm.callback.cancel();
                let meta = pm.items.iter().find(|(_, v)| v.starts_with(&format!("{item_id}|"))).map(|(_, v)| v.clone()).unwrap_or_default();
                let parts: Vec<&str> = meta.splitn(4, '|').collect();
                let link = parts.get(1).copied().unwrap_or("");
                let src = parts.get(2).copied().unwrap_or("");
                let sel = parts.get(3).copied().unwrap_or("");
                match item_id {
                    "back" => go_back_active(),
                    "forward" => go_forward_active(),
                    "reload" => reload_active(false),
                    "print" => { if let Some(b) = active_web_browser() { if let Some(h) = b.host() { h.print(); } } }
                    "inspect" => inspect_active(),
                    "openLinkInNewTab" => if !link.is_empty() { open_new_tab(link, true, false, None); },
                    "copyLink" => if !link.is_empty() { winutil::clipboard_set(link); },
                    "openImageInNewTab" => if !src.is_empty() { open_new_tab(src, true, false, None); },
                    "copyImageAddress" => if !src.is_empty() { winutil::clipboard_set(src); },
                    "searchSelection" => if !sel.is_empty() {
                        let u = { let g = st().lock().unwrap(); search_url(&g.data.settings, sel) };
                        open_new_tab(&u, true, false, None);
                    },
                    "undo" | "redo" | "cut" | "copy" | "paste" | "selectAll" => {
                        if let Some(b) = active_web_browser() {
                            if let Some(f) = b.focused_frame().or_else(|| b.main_frame()) {
                                match item_id {
                                    "undo" => f.undo(), "redo" => f.redo(), "cut" => f.cut(),
                                    "copy" => f.copy(), "paste" => f.paste(), "selectAll" => f.select_all(),
                                    _ => {}
                                }
                            }
                        }
                    }
                    _ => {}
                }
            }
            ok_resp(json!({}))
        }
        "pageContextMenu.close" => {
            let menu_id = str_arg(args, "menuId");
            if let Some(pm) = with_state(|s| s.ctx_menus.remove(menu_id)) {
                pm.callback.cancel();
            }
            ok_resp(json!({}))
        }

        // ---- Bookmarks ----
        "bookmarks.add" => {
            let url = str_arg(args, "url").trim().to_string();
            let title = str_arg(args, "title").trim().to_string();
            let folder_id = args.get("folderId").and_then(|v| v.as_str()).map(|s| s.to_string()).filter(|s| !s.is_empty());
            let bm = Bookmark { id: new_id("bm"), title: if title.is_empty() { url.clone() } else { title }, url, folder_id, created_at: now_ms() };
            with_state(|s| {
                s.data.bookmarks.push(bm.clone());
                s.emit_bookmarks();
                s.persist();
            });
            ok_resp(serde_json::to_value(bm).unwrap_or(json!({})))
        }
        "bookmarks.update" => {
            let id = str_arg(args, "id");
            let res = with_state(|s| {
                if let Some(b) = s.data.bookmarks.iter_mut().find(|b| b.id == id) {
                    if let Some(t) = args.get("title").and_then(|v| v.as_str()) { b.title = t.trim().to_string(); }
                    if let Some(u) = args.get("url").and_then(|v| v.as_str()) { b.url = u.trim().to_string(); }
                    if let Some(fid) = args.get("folderId") {
                        b.folder_id = fid.as_str().map(|x| x.to_string()).filter(|x| !x.is_empty());
                    }
                    let c = b.clone();
                    s.emit_bookmarks();
                    s.persist();
                    Some(c)
                } else { None }
            });
            match res {
                Some(b) => ok_resp(serde_json::to_value(b).unwrap_or(json!({}))),
                None => err_resp("Không tìm thấy dấu trang"),
            }
        }
        "bookmarks.remove" => {
            let id = str_arg(args, "id");
            with_state(|s| {
                s.data.bookmarks.retain(|b| b.id != id);
                s.emit_bookmarks();
                s.persist();
            });
            ok_resp(json!({}))
        }
        "bookmarks.folderAdd" => {
            let name = str_arg(args, "name").trim().to_string();
            let f = BookmarkFolder { id: new_id("fld"), name: if name.is_empty() { "Thư mục".into() } else { name }, created_at: now_ms() };
            with_state(|s| {
                s.data.folders.push(f.clone());
                s.emit_bookmarks();
                s.persist();
            });
            ok_resp(serde_json::to_value(f).unwrap_or(json!({})))
        }
        "bookmarks.folderRename" => {
            let id = str_arg(args, "id");
            let name = str_arg(args, "name").trim().to_string();
            let res = with_state(|s| {
                if let Some(f) = s.data.folders.iter_mut().find(|f| f.id == id) {
                    f.name = name;
                    let c = f.clone();
                    s.emit_bookmarks();
                    s.persist();
                    Some(c)
                } else { None }
            });
            match res {
                Some(f) => ok_resp(serde_json::to_value(f).unwrap_or(json!({}))),
                None => err_resp("Không tìm thấy thư mục"),
            }
        }
        "bookmarks.folderRemove" => {
            let id = str_arg(args, "id");
            with_state(|s| {
                s.data.folders.retain(|f| f.id != id);
                for b in &mut s.data.bookmarks {
                    if b.folder_id.as_deref() == Some(id) { b.folder_id = None; }
                }
                s.emit_bookmarks();
                s.persist();
            });
            ok_resp(json!({}))
        }
        "bookmarks.reorder" => {
            let folder_id = args.get("folderId").and_then(|v| v.as_str()).map(|s| s.to_string());
            let ids: Vec<String> = args.get("ids").and_then(|v| v.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect()).unwrap_or_default();
            with_state(|s| {
                let mut in_folder: Vec<Bookmark> = s.data.bookmarks.iter().filter(|b| b.folder_id == folder_id).cloned().collect();
                in_folder.sort_by_key(|b| ids.iter().position(|id| id == &b.id).unwrap_or(usize::MAX));
                let mut it = in_folder.into_iter();
                for b in &mut s.data.bookmarks {
                    if b.folder_id == folder_id {
                        if let Some(n) = it.next() { *b = n; }
                    }
                }
                s.emit_bookmarks();
                s.persist();
            });
            ok_resp(json!({}))
        }
        "bookmarks.export" => {
            let owner = winutil::MAIN_HWND.load(Ordering::Relaxed) as WinHwnd;
            let picked = winutil::file_dialog(owner, "Xuất dấu trang VIREX", &[("JSON", "*.json")], true, "virex-bookmarks.json", "json");
            if let Some(path) = picked {
                let payload = {
                    let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
                    json!({ "bookmarks": g.data.bookmarks, "folders": g.data.folders }).to_string()
                };
                if std::fs::write(&path, payload).is_ok() {
                    return ok_resp(json!({ "path": path.to_string_lossy().to_string() }));
                }
                return err_resp("Không ghi được tệp");
            }
            ok_resp(json!({ "path": null }))
        }
        "bookmarks.import" => {
            let owner = winutil::MAIN_HWND.load(Ordering::Relaxed) as WinHwnd;
            let picked = winutil::file_dialog(owner, "Nhập dấu trang VIREX", &[("JSON", "*.json")], false, "", "json");
            if let Some(path) = picked {
                if let Ok(text) = std::fs::read_to_string(&path) {
                    if let Ok(v) = serde_json::from_str::<Value>(&text) {
                        let (added, folders_added) = with_state(|s| {
                            let mut fa = 0usize;
                            let mut ba = 0usize;
                            if let Some(arr) = v.get("folders").and_then(|x| x.as_array()) {
                                for f in arr {
                                    if let Ok(fld) = serde_json::from_value::<BookmarkFolder>(f.clone()) {
                                        if !s.data.folders.iter().any(|x| x.id == fld.id) {
                                            s.data.folders.push(fld);
                                            fa += 1;
                                        }
                                    }
                                }
                            }
                            if let Some(arr) = v.get("bookmarks").and_then(|x| x.as_array()) {
                                for b in arr {
                                    if let Ok(bm) = serde_json::from_value::<Bookmark>(b.clone()) {
                                        if !s.data.bookmarks.iter().any(|x| x.url == bm.url && x.folder_id == bm.folder_id) {
                                            s.data.bookmarks.push(bm);
                                            ba += 1;
                                        }
                                    }
                                }
                            }
                            s.emit_bookmarks();
                            s.persist();
                            (ba, fa)
                        });
                        return ok_resp(json!({ "added": added, "foldersAdded": folders_added }));
                    }
                }
                return err_resp("Tệp JSON không hợp lệ");
            }
            ok_resp(json!({ "added": 0, "foldersAdded": 0 }))
        }

        // ---- History ----
        "history.search" => {
            let q = str_arg(args, "query").to_lowercase();
            let limit = args.get("limit").and_then(|v| v.as_u64()).unwrap_or(200) as usize;
            let list: Vec<HistoryEntry> = {
                let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
                g.data.history.iter().filter(|h| q.is_empty() || h.title.to_lowercase().contains(&q) || h.url.to_lowercase().contains(&q)).take(limit).cloned().collect()
            };
            ok_resp(serde_json::to_value(list).unwrap_or(json!([])))
        }
        "history.remove" => {
            let id = str_arg(args, "id");
            with_state(|s| {
                s.data.history.retain(|h| h.id != id);
                s.emit_history();
                s.persist();
            });
            ok_resp(json!({}))
        }
        "history.clear" => {
            let range = str_arg(args, "range");
            let now = now_ms();
            let cutoff = match range {
                "hour" => now - 3_600_000,
                "day" => now - 86_400_000,
                "week" => now - 7 * 86_400_000,
                _ => 0,
            };
            with_state(|s| {
                if cutoff == 0 { s.data.history.clear(); } else { s.data.history.retain(|h| h.visited_at < cutoff); }
                s.emit_history();
                s.persist();
            });
            ok_resp(json!({}))
        }

        // ---- Downloads ----
        "downloads.pause" => {
            let id = str_arg(args, "id");
            let cb = { let g = st().lock().unwrap(); g.downloads_rt.get(id).and_then(|r| r.cb.clone()) };
            if let Some(c) = cb { c.pause(); }
            ok_resp(json!({}))
        }
        "downloads.resume" => {
            let id = str_arg(args, "id");
            let cb = { let g = st().lock().unwrap(); g.downloads_rt.get(id).and_then(|r| r.cb.clone()) };
            if let Some(c) = cb { c.resume(); }
            ok_resp(json!({}))
        }
        "downloads.retry" => {
            let id = str_arg(args, "id");
            let resumed = with_state(|s| {
                match s.downloads_rt.get(id) {
                    Some(rt) => rt.cb.as_ref().map(|c| {
                        c.resume();
                        true
                    }),
                    None => None,
                }
                .unwrap_or(false)
            });
            if resumed {
                ok_resp(json!({}))
            } else {
                err_resp("Không thể thử lại tải này")
            }
        }
        "downloads.cancel" => {
            let id = str_arg(args, "id");
            let cb = { let g = st().lock().unwrap(); g.downloads_rt.get(id).and_then(|r| r.cb.clone()) };
            if let Some(c) = cb { c.cancel(); }
            with_state(|s| {
                if let Some(d) = s.data.downloads.iter_mut().find(|d| d.id == id) {
                    d.state = "cancelled".into();
                    d.completed_at = Some(now_ms());
                }
                s.emit_downloads();
                s.persist();
            });
            ok_resp(json!({}))
        }
        "downloads.remove" => {
            let id = str_arg(args, "id");
            with_state(|s| {
                s.data.downloads.retain(|d| d.id != id);
                s.downloads_rt.remove(id);
                s.emit_downloads();
                s.persist();
            });
            ok_resp(json!({}))
        }
        "downloads.clear" => {
            with_state(|s| {
                s.data.downloads.retain(|d| d.state == "progress" || d.state == "paused");
                s.emit_downloads();
                s.persist();
            });
            ok_resp(json!({}))
        }
        "downloads.open" => {
            let id = str_arg(args, "id");
            let path = { let g = st().lock().unwrap(); g.data.downloads.iter().find(|d| d.id == id).map(|d| d.path.clone()) };
            if let Some(p) = path { winutil::shell_open_path(&p); }
            ok_resp(json!({}))
        }
        "downloads.openFolder" => {
            let id = str_arg(args, "id");
            let path = { let g = st().lock().unwrap(); g.data.downloads.iter().find(|d| d.id == id).map(|d| d.path.clone()) };
            if let Some(p) = path { winutil::reveal_in_explorer(&p); }
            ok_resp(json!({}))
        }
        "downloads.revealDefaultFolder" => {
            let dir = { let g = st().lock().unwrap(); if g.data.settings.download_dir.is_empty() { default_download_dir() } else { g.data.settings.download_dir.clone() } };
            winutil::open_folder(&dir);
            ok_resp(json!({}))
        }
        "downloads.chooseFolder" => {
            let owner = winutil::MAIN_HWND.load(Ordering::Relaxed) as WinHwnd;
            let picked = winutil::pick_folder(owner, "Chọn thư mục tải xuống");
            if let Some(p) = picked {
                let ps = p.to_string_lossy().to_string();
                with_state(|s| {
                    s.data.settings.download_dir = ps.clone();
                    s.emit_settings();
                    s.persist();
                });
                return ok_resp(json!({ "path": ps }));
            }
            ok_resp(json!({ "path": "" }))
        }

        // ---- Settings & Personalization ----
        "settings.set" => {
            let patch = args.get("patch").cloned().unwrap_or_else(|| json!({}));
            let res = with_state(|s| {
                let mut cur = serde_json::to_value(&s.data.settings).unwrap_or_else(|_| json!({}));
                if let (Some(dst), Some(src)) = (cur.as_object_mut(), patch.as_object()) {
                    for (k, v) in src { dst.insert(k.clone(), v.clone()); }
                }
                if let Ok(mut ns) = serde_json::from_value::<ModelSettings>(cur) {
                    ns.normalize();
                    s.data.settings = ns;
                }
                wallpaper::refresh_wallpaper(s, false);
                s.recompute_layout();
                s.emit_settings();
                s.emit_layout();
                s.emit_wallpaper();
                s.persist();
                json!({
                    "settings": s.data.settings,
                    "layout": s.layout,
                    "wallpaper": s.wp.info,
                })
            });
            crate::winmain::apply_dwm_from_state();
            browser::sync_tab_visibility();
            ok_resp(res)
        }
        "settings.resetAppearance" => {
            let res = with_state(|s| {
                let d = ModelSettings::default();
                s.data.settings.theme = d.theme;
                s.data.settings.accent = d.accent;
                s.data.settings.custom_bg = d.custom_bg;
                s.data.settings.custom_surface = d.custom_surface;
                s.data.settings.custom_text = d.custom_text;
                s.data.settings.desktop_wallpaper = d.desktop_wallpaper;
                s.data.settings.wallpaper_colors_only = d.wallpaper_colors_only;
                s.data.settings.wallpaper_in_ui = d.wallpaper_in_ui;
                s.data.settings.wallpaper_dim = d.wallpaper_dim;
                s.data.settings.blur = d.blur;
                s.data.settings.blur_intensity = d.blur_intensity;
                s.data.settings.backdrop = d.backdrop;
                s.data.settings.sidebar_visible = d.sidebar_visible;
                s.data.settings.sidebar_collapsed = d.sidebar_collapsed;
                s.data.settings.sidebar_width = d.sidebar_width;
                s.data.settings.density = d.density;
                s.data.settings.radius = d.radius;
                s.data.settings.shadow = d.shadow;
                s.data.settings.animations = d.animations;
                s.data.settings.animation_speed = d.animation_speed;
                s.data.settings.reduced_effects = d.reduced_effects;
                s.data.settings.newtab_layout = d.newtab_layout;
                s.data.settings.newtab_show_clock = d.newtab_show_clock;
                s.data.settings.newtab_show_date = d.newtab_show_date;
                s.data.settings.newtab_show_search = d.newtab_show_search;
                s.data.settings.newtab_show_frequent = d.newtab_show_frequent;
                s.data.settings.newtab_show_bookmarks = d.newtab_show_bookmarks;
                s.data.settings.newtab_show_recent = d.newtab_show_recent;
                s.data.settings.newtab_background = d.newtab_background;
                s.data.settings.newtab_bg_image = d.newtab_bg_image;
                s.data.settings.newtab_bg_fit = d.newtab_bg_fit;
                s.data.settings.newtab_brightness = d.newtab_brightness;
                wallpaper::refresh_wallpaper(s, false);
                s.recompute_layout();
                s.emit_settings();
                s.emit_layout();
                s.emit_wallpaper();
                s.persist();
                json!({
                    "settings": s.data.settings,
                    "layout": s.layout,
                    "wallpaper": s.wp.info,
                })
            });
            crate::winmain::apply_dwm_from_state();
            browser::sync_tab_visibility();
            ok_resp(res)
        }
        "wallpaper.refresh" => {
            let info = with_state(|s| {
                wallpaper::refresh_wallpaper(s, true);
                s.emit_wallpaper();
                s.wp.info.clone()
            });
            ok_resp(serde_json::to_value(info).unwrap_or(json!({})))
        }
        "app.restart" => {
            if let Ok(exe) = std::env::current_exe() {
                let _ = std::process::Command::new(exe).spawn();
            }
            let h = winutil::MAIN_HWND.load(Ordering::Relaxed);
            if h != 0 { unsafe { PostMessageW(h as WinHwnd, WM_CLOSE, 0, 0); } }
            ok_resp(json!({}))
        }

        // ---- Privacy / Permissions / JSDialog ----
        "privacy.clear" => {
            let types: Vec<String> = args.get("types").and_then(|v| v.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect()).unwrap_or_default();
            let mut cleared: Vec<String> = Vec::new();
            for tp in &types {
                match tp.as_str() {
                    "cookies" => {
                        if let Some(cm) = cookie_manager_get_global_manager(None) {
                            cm.delete_cookies(None, None, None);
                            cleared.push("cookies".into());
                        }
                    }
                    "history" => {
                        with_state(|s| { s.data.history.clear(); s.emit_history(); s.persist(); });
                        cleared.push("history".into());
                    }
                    "downloads" => {
                        with_state(|s| {
                            s.data.downloads.retain(|d| d.state == "progress" || d.state == "paused");
                            s.emit_downloads();
                            s.persist();
                        });
                        cleared.push("downloads".into());
                    }
                    "storage" => {
                        with_state(|s| { s.data.pending_clear_storage = true; s.persist(); });
                        cleared.push("storage".into());
                    }
                    "cache" => {
                        cleared.push("cache".into());
                    }
                    _ => {}
                }
            }
            ok_resp(json!({ "cleared": cleared }))
        }
        "permissions.list" => {
            let items: Vec<PermissionEntry> = {
                let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
                g.data.permissions.values().cloned().collect()
            };
            ok_resp(json!({ "items": items }))
        }
        "permissions.revoke" => {
            let origin = str_arg(args, "origin");
            with_state(|s| { s.data.permissions.remove(origin); s.persist(); });
            ok_resp(json!({}))
        }
        "permissions.revokeAll" => {
            with_state(|s| { s.data.permissions.clear(); s.persist(); });
            ok_resp(json!({}))
        }
        "jsdialog.reply" => {
            let accept = args.get("accept").and_then(|v| v.as_bool()).unwrap_or(false);
            let text = str_arg(args, "text");
            if let Some(cb) = with_state(|s| s.jsdialog.take()) {
                cb.cont(if accept { 1 } else { 0 }, Some(&CefString::from(text)));
            }
            ok_resp(json!({}))
        }
        _ => err_resp(&format!("Lệnh chưa hỗ trợ: {cmd}")),
    }
}
