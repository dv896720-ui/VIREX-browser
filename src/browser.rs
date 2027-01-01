// Trình duyệt web thật (CEF native child window): tạo/ẩn/hiện/định vị browser theo layout,
// xử lý vòng đời, tiêu đề, favicon, điều hướng, tải xuống, menu ngữ cảnh, hộp thoại JS, tìm trong trang, quyền & DNT.
use crate::model::{
    default_download_dir, host_of, is_internal_url, new_id, now_ms, origin_of, resolve_input,
    search_engine_name, validate_nav_url, ContextMenuItem, HistoryEntry, Layout as ModelLayout,
};
use crate::state::{st, with_state, ActiveDownload, PendingMenu};
use crate::winutil;
use cef::*;
use serde_json::json;
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use windows_sys::Win32::UI::WindowsAndMessaging::{SetWindowPos, ShowWindow, SWP_NOACTIVATE, SWP_NOZORDER, SW_HIDE, SW_SHOW};

type WinHwnd = *mut core::ffi::c_void;

/// Tính RECT vật lý (px) cho vùng content của trình duyệt con.
pub fn content_rect_px(layout: &ModelLayout) -> (i32, i32, i32, i32) {
    let sc = if layout.dpi_scale > 0.0 { layout.dpi_scale } else { 1.0 };
    let x = (layout.content.x as f64 * sc).round() as i32;
    let y = (layout.content.y as f64 * sc).round() as i32;
    let w = ((layout.content.w as f64 * sc).round() as i32).max(1);
    let h = ((layout.content.h as f64 * sc).round() as i32).max(1);
    (x, y, w, h)
}

/// Tạo native child CEF browser cho một tab web.
pub fn ensure_tab_browser(tab_id: &str) {
    let main_hwnd = winutil::MAIN_HWND.load(Ordering::Relaxed);
    if main_hwnd == 0 {
        return;
    }
    let (need, url, layout, is_active) = {
        let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
        let Some(t) = g.tab(tab_id) else { return };
        if t.internal {
            return;
        }
        let need = t.browser.is_none();
        let target = if t.web_url.is_empty() { t.url.clone() } else { t.web_url.clone() };
        (need, target, g.layout.clone(), g.active_tab == tab_id)
    };
    if !need {
        sync_tab_visibility();
        return;
    }

    let (x, y, w, h) = content_rect_px(&layout);
    let rect = Rect { x, y, width: w, height: h };
    let window_info = WindowInfo::default().set_as_child(crate::app::cef_hwnd(main_hwnd), &rect);
    let settings = BrowserSettings::default();
    let mut client = WebClient::new(tab_id.to_string());
    let u = CefString::from(url.as_str());
    let _ = browser_host_create_browser(Some(&window_info), Some(&mut client), Some(&u), Some(&settings), None, None);
    let _ = is_active;
}

/// Đồng bộ kích thước & trạng thái ẩn/hiện của mọi browser web con theo tab đang hoạt động.
pub fn sync_tab_visibility() {
    let (layout, active_id, entries) = {
        let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
        let list: Vec<(String, bool, Option<Browser>)> = g
            .tabs
            .iter()
            .map(|t| (t.id.clone(), t.internal, t.browser.clone()))
            .collect();
        (g.layout.clone(), g.active_tab.clone(), list)
    };
    let (x, y, w, h) = content_rect_px(&layout);

    for (id, internal, browser) in entries {
        let Some(b) = browser else { continue };
        if b.is_valid() == 0 {
            continue;
        }
        let Some(host) = b.host() else { continue };
        let hwnd = host.window_handle().0 as WinHwnd;
        if hwnd.is_null() {
            continue;
        }
        let visible = id == active_id && !internal;
        unsafe {
            if visible {
                SetWindowPos(hwnd, std::ptr::null_mut(), x, y, w, h, SWP_NOZORDER | SWP_NOACTIVATE);
                ShowWindow(hwnd, SW_SHOW);
                host.was_resized();
            } else {
                ShowWindow(hwnd, SW_HIDE);
            }
        }
    }
}

/// Chuyển đổi zoom ratio (1.0 = 100%) sang zoom_level của Chromium.
pub fn zoom_ratio_to_level(ratio: f64) -> f64 {
    let r = ratio.clamp(0.25, 5.0);
    r.ln() / 1.2f64.ln()
}

/// Thực thi điều hướng URL cho tab hiện tại.
pub fn navigate_active(raw_input: &str) {
    let (tab_id, target, internal) = {
        let mut g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
        let resolved = resolve_input(&g.data.settings, raw_input);
        let is_int = is_internal_url(&resolved);
        let Some(tab) = g.active_tab.clone().into() else { return };
        let tab_id: String = tab;
        if let Some(t) = g.tab_mut(&tab_id) {
            t.error = None;
            if is_int {
                if t.internal {
                    if t.internal_idx + 1 < t.internal_hist.len() {
                        t.internal_hist.truncate(t.internal_idx + 1);
                    }
                    if t.internal_hist.last().map(|s| s.as_str()) != Some(resolved.as_str()) {
                        t.internal_hist.push(resolved.clone());
                        t.internal_idx = t.internal_hist.len() - 1;
                    }
                } else {
                    t.internal_hist = vec![resolved.clone()];
                    t.internal_idx = 0;
                }
                t.url = resolved.clone();
                t.internal = true;
                t.loading = false;
            } else {
                t.url = resolved.clone();
                t.web_url = resolved.clone();
                t.internal = false;
                t.loading = true;
                t.lazy = false;
            }
        }
        g.emit_tabs();
        (tab_id, resolved, is_int)
    };

    if internal {
        sync_tab_visibility();
        return;
    }

    let browser = {
        let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
        g.tab(&tab_id).and_then(|t| t.browser.clone())
    };
    if let Some(b) = browser {
        if b.is_valid() != 0 {
            if let Some(f) = b.main_frame() {
                f.load_url(Some(&CefString::from(target.as_str())));
            }
            sync_tab_visibility();
            return;
        }
    }
    ensure_tab_browser(&tab_id);
}

// ---------------------------------------------------------------------------
// CEF Client cho tab web
// ---------------------------------------------------------------------------

wrap_life_span_handler! {
    struct WebLifeSpan { tab_id: String }
    impl LifeSpanHandler {
        fn on_after_created(&self, browser: Option<&mut Browser>) {
            let Some(b) = browser.cloned() else { return };
            let bid = b.identifier();
            with_state(|s| {
                if let Some(t) = s.tab_mut(&self.tab_id) {
                    t.browser = Some(b.clone());
                    t.browser_id = Some(bid);
                    t.lazy = false;
                }
                s.emit_tabs();
            });
            sync_tab_visibility();
        }
        fn on_before_popup(
            &self,
            _browser: Option<&mut Browser>,
            _frame: Option<&mut Frame>,
            _popup_id: i32,
            target_url: Option<&CefString>,
            _target_frame_name: Option<&CefString>,
            _target_disposition: WindowOpenDisposition,
            _user_gesture: i32,
            _popup_features: Option<&PopupFeatures>,
            _window_info: Option<&mut WindowInfo>,
            _client: Option<&mut Option<Client>>,
            _settings: Option<&mut BrowserSettings>,
            _extra_info: Option<&mut Option<DictionaryValue>>,
            _no_javascript_access: Option<&mut i32>,
        ) -> i32 {
            if let Some(u) = target_url {
                let s = u.to_string();
                if let Some(valid) = validate_nav_url(&s) {
                    crate::ipc::open_new_tab(&valid, true, false, None);
                }
            }
            1 // mở trong tab mới thay vì cửa sổ popup rời
        }
        fn on_before_close(&self, browser: Option<&mut Browser>) {
            let bid = browser.map(|b| b.identifier());
            with_state(|s| {
                if let Some(id) = bid {
                    if let Some(idx) = s.find_tab_by_browser_id(id) {
                        s.tabs[idx].browser = None;
                        s.tabs[idx].browser_id = None;
                    }
                }
            });
            crate::app::maybe_quit_after_close();
        }
    }
}

wrap_load_handler! {
    struct WebLoad { tab_id: String }
    impl LoadHandler {
        fn on_loading_state_change(
            &self,
            _browser: Option<&mut Browser>,
            is_loading: i32,
            _can_go_back: i32,
            _can_go_forward: i32,
        ) {
            with_state(|s| {
                if let Some(t) = s.tab_mut(&self.tab_id) {
                    t.loading = is_loading != 0;
                    if is_loading == 0 {
                        // Ghi lịch sử khi trang web tải xong
                        if !t.internal && (t.url.starts_with("http://") || t.url.starts_with("https://")) {
                            let url = t.url.clone();
                            let title = if t.title.is_empty() { host_of(&url) } else { t.title.clone() };
                            let dup = s.data.history.first().map(|h| h.url == url && (now_ms() - h.visited_at) < 4000).unwrap_or(false);
                            if !dup {
                                s.data.history.insert(0, HistoryEntry {
                                    id: new_id("h"),
                                    url,
                                    title,
                                    visited_at: now_ms(),
                                });
                                s.data.history.truncate(2000);
                                s.emit_history();
                                s.bump_data();
                            }
                        }
                    }
                }
                s.emit_tabs();
            });
        }
        fn on_load_error(
            &self,
            _browser: Option<&mut Browser>,
            frame: Option<&mut Frame>,
            error_code: Errorcode,
            error_text: Option<&CefString>,
            failed_url: Option<&CefString>,
        ) {
            if !frame.map(|f| f.is_main() != 0).unwrap_or(false) {
                return;
            }
            if error_code == Errorcode::ABORTED {
                return;
            }
            let text = error_text.map(|s| s.to_string()).unwrap_or_default();
            let url = failed_url.map(|s| s.to_string()).unwrap_or_default();
            let msg = format!("Không thể tải trang ({text}): {url}");
            with_state(|s| {
                if let Some(t) = s.tab_mut(&self.tab_id) {
                    t.error = Some(msg.clone());
                    t.loading = false;
                }
                s.toast("error", &msg);
                s.emit_tabs();
            });
        }
    }
}

wrap_display_handler! {
    struct WebDisplay { tab_id: String }
    impl DisplayHandler {
        fn on_address_change(&self, _browser: Option<&mut Browser>, frame: Option<&mut Frame>, url: Option<&CefString>) {
            if !frame.map(|f| f.is_main() != 0).unwrap_or(false) {
                return;
            }
            let Some(u) = url.map(|s| s.to_string()) else { return };
            with_state(|s| {
                if let Some(t) = s.tab_mut(&self.tab_id) {
                    t.web_url = u.clone();
                    if !t.internal {
                        t.url = u;
                    }
                }
                s.emit_tabs();
            });
        }
        fn on_title_change(&self, _browser: Option<&mut Browser>, title: Option<&CefString>) {
            let Some(title) = title.map(|s| s.to_string()) else { return };
            with_state(|s| {
                if let Some(t) = s.tab_mut(&self.tab_id) {
                    t.title = title.clone();
                    let url = t.url.clone();
                    if let Some(h) = s.data.history.iter_mut().find(|h| h.url == url) {
                        if h.title.is_empty() || h.title == host_of(&url) {
                            h.title = title;
                        }
                    }
                }
                s.emit_tabs();
            });
        }
        fn on_favicon_urlchange(&self, _browser: Option<&mut Browser>, icon_urls: Option<&mut CefStringList>) {
            let Some(list) = icon_urls else { return };
            let mut chosen: Option<String> = None;
            for item in list.clone().into_iter() {
                let s = item.to_string();
                if s.starts_with("http://") || s.starts_with("https://") || s.starts_with("data:image/") {
                    chosen = Some(s);
                    break;
                }
            }
            if let Some(fav) = chosen {
                with_state(|s| {
                    let origin = if let Some(t) = s.tab_mut(&self.tab_id) {
                        let o = origin_of(&t.web_url);
                        t.favicon = Some(fav.clone());
                        o
                    } else {
                        String::new()
                    };
                    if !origin.is_empty() {
                        s.data.favicons.insert(origin, fav);
                    }
                    s.emit_tabs();
                });
            }
        }
    }
}

wrap_download_handler! {
    struct WebDownload;
    impl DownloadHandler {
        fn can_download(
            &self,
            _browser: Option<&mut Browser>,
            _url: Option<&CefString>,
            _request_method: Option<&CefString>,
        ) -> i32 {
            1
        }
        fn on_before_download(
            &self,
            _browser: Option<&mut Browser>,
            download_item: Option<&mut cef::DownloadItem>,
            suggested_name: Option<&CefString>,
            callback: Option<&mut BeforeDownloadCallback>,
        ) -> i32 {
            let Some(cb) = callback else { return 0 };
            let name = suggested_name.map(|s| s.to_string()).unwrap_or_else(|| "download.bin".into());
            let (dl_dir, ask) = {
                let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
                let dir = if g.data.settings.download_dir.is_empty() { default_download_dir() } else { g.data.settings.download_dir.clone() };
                (dir, g.data.settings.ask_download_dir)
            };
            let target = PathBuf::from(&dl_dir).join(&name);
            let target_str = target.to_string_lossy().to_string();
            let id = format!("dl_{}", download_item.as_ref().map(|d| d.id()).unwrap_or(0));
            let url = download_item.as_ref().map(|d| CefString::from(&d.url()).to_string()).unwrap_or_default();
            let total = download_item.as_ref().map(|d| d.total_bytes()).unwrap_or(-1);
            let speed = download_item.as_ref().map(|d| d.current_speed()).unwrap_or(0);
            let mime = download_item
                .as_ref()
                .map(|d| CefString::from(&d.mime_type()).to_string())
                .unwrap_or_default();

            with_state(|s| {
                s.data.downloads.insert(0, crate::model::DownloadItem {
                    id: id.clone(),
                    file_name: name,
                    path: target_str.clone(),
                    url,
                    received: 0,
                    total,
                    state: "progress".into(),
                    started_at: now_ms(),
                    completed_at: None,
                    speed,
                    mime,
                });
                s.downloads_rt.insert(id, ActiveDownload { item: download_item.cloned(), cb: None, last_emit_ms: now_ms() });
                s.emit_downloads();
                s.persist();
            });
            cb.cont(Some(&CefString::from(target_str.as_str())), if ask { 1 } else { 0 });
            1
        }
        fn on_download_updated(
            &self,
            _browser: Option<&mut Browser>,
            download_item: Option<&mut cef::DownloadItem>,
            callback: Option<&mut DownloadItemCallback>,
        ) {
            let Some(item) = download_item else { return };
            let id = format!("dl_{}", item.id());
            let received = item.received_bytes();
            let total = item.total_bytes();
            let speed = item.current_speed();
            let mime = CefString::from(&item.mime_type()).to_string();
            let full_path = CefString::from(&item.full_path()).to_string();
            let state = if item.is_complete() != 0 {
                "done"
            } else if item.is_canceled() != 0 {
                "cancelled"
            } else if item.is_interrupted() != 0 {
                "interrupted"
            } else if item.is_paused() != 0 {
                "paused"
            } else {
                "progress"
            };
            let now = now_ms();
            with_state(|s| {
                let mut should_emit = state != "progress";
                if let Some(rt) = s.downloads_rt.get_mut(&id) {
                    rt.item = Some(item.clone());
                    rt.cb = callback.cloned();
                    if now - rt.last_emit_ms >= 250 || should_emit {
                        rt.last_emit_ms = now;
                        should_emit = true;
                    }
                }
                if let Some(d) = s.data.downloads.iter_mut().find(|d| d.id == id) {
                    d.received = received;
                    d.total = total;
                    d.speed = speed;
                    if !mime.is_empty() {
                        d.mime = mime;
                    }
                    if !full_path.is_empty() {
                        d.path = full_path.clone();
                        if let Some(fname) = std::path::Path::new(&full_path).file_name() {
                            d.file_name = fname.to_string_lossy().to_string();
                        }
                    }
                    let changed_state = d.state != state;
                    d.state = state.into();
                    if state == "done" || state == "cancelled" || state == "interrupted" {
                        d.completed_at = Some(now);
                        if changed_state {
                            should_emit = true;
                            s.persist();
                        }
                    }
                }
                if should_emit {
                    s.emit_downloads();
                }
            });
        }
    }
}

wrap_context_menu_handler! {
    struct WebContextMenu;
    impl ContextMenuHandler {
        fn on_before_context_menu(
            &self,
            _browser: Option<&mut Browser>,
            _frame: Option<&mut Frame>,
            _params: Option<&mut ContextMenuParams>,
            _model: Option<&mut MenuModel>,
        ) {
        }
        fn run_context_menu(
            &self,
            browser: Option<&mut Browser>,
            _frame: Option<&mut Frame>,
            params: Option<&mut ContextMenuParams>,
            _model: Option<&mut MenuModel>,
            callback: Option<&mut RunContextMenuCallback>,
        ) -> i32 {
            let Some(cb) = callback.cloned() else { return 0 };
            let Some(p) = params else { return 0 };
            let x = p.xcoord();
            let y = p.ycoord();
            let link = CefString::from(&p.link_url()).to_string();
            let src = CefString::from(&p.source_url()).to_string();
            let sel = CefString::from(&p.selection_text()).to_string();
            let can_back = browser.as_ref().map(|b| b.can_go_back() != 0).unwrap_or(false);
            let can_fwd = browser.as_ref().map(|b| b.can_go_forward() != 0).unwrap_or(false);
            let is_edit = p.is_editable() != 0;

            let menu_id = new_id("ctx");
            let mut items: Vec<ContextMenuItem> = Vec::new();
            let mut map: Vec<(i32, String)> = Vec::new();

            if !link.is_empty() {
                items.push(ContextMenuItem::item("openLinkInNewTab", "ctx.openLinkNewTab"));
                items.push(ContextMenuItem::item("copyLink", "ctx.copyLink"));
                items.push(ContextMenuItem::sep());
            }
            if !src.is_empty() {
                items.push(ContextMenuItem::item("openImageInNewTab", "ctx.openImageNewTab"));
                items.push(ContextMenuItem::item("copyImageAddress", "ctx.copyImageAddress"));
                items.push(ContextMenuItem::sep());
            }
            if is_edit {
                items.push(ContextMenuItem::item("undo", "ctx.undo").shortcut("Ctrl+Z"));
                items.push(ContextMenuItem::item("redo", "ctx.redo").shortcut("Ctrl+Y"));
                items.push(ContextMenuItem::sep());
                items.push(ContextMenuItem::item("cut", "ctx.cut").shortcut("Ctrl+X"));
                items.push(ContextMenuItem::item("copy", "ctx.copy").shortcut("Ctrl+C"));
                items.push(ContextMenuItem::item("paste", "ctx.paste").shortcut("Ctrl+V"));
                items.push(ContextMenuItem::item("selectAll", "ctx.selectAll").shortcut("Ctrl+A"));
                items.push(ContextMenuItem::sep());
            } else if !sel.is_empty() {
                items.push(ContextMenuItem::item("copy", "ctx.copy").shortcut("Ctrl+C"));
                let eng = {
                    let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
                    search_engine_name(&g.data.settings.search_engine).to_string()
                };
                let short: String = sel.chars().take(24).collect();
                items.push(ContextMenuItem::raw("searchSelection", &format!("Tìm “{short}” với {eng}")));
                items.push(ContextMenuItem::sep());
            }
            items.push(ContextMenuItem::item("back", "ctx.back").enabled(can_back).shortcut("Alt+←"));
            items.push(ContextMenuItem::item("forward", "ctx.forward").enabled(can_fwd).shortcut("Alt+→"));
            items.push(ContextMenuItem::item("reload", "ctx.reload").shortcut("Ctrl+R"));
            items.push(ContextMenuItem::sep());
            items.push(ContextMenuItem::item("print", "ctx.print").shortcut("Ctrl+P"));
            items.push(ContextMenuItem::item("inspect", "ctx.inspect").shortcut("F12"));

            // Lưu thông tin phụ để xử lý select
            for (i, it) in items.iter().enumerate() {
                if !it.id.is_empty() {
                    map.push((i as i32, format!("{}|{}|{}|{}", it.id, link, src, sel)));
                }
            }

            with_state(|s| {
                let abs_x = s.layout.content.x + x;
                let abs_y = s.layout.content.y + y;
                s.ctx_menus.insert(menu_id.clone(), PendingMenu { callback: cb, items: map });
                s.push_event(json!({
                    "type": "pageContextMenu",
                    "menuId": menu_id,
                    "x": abs_x,
                    "y": abs_y,
                    "items": items,
                }));
            });
            1
        }
    }
}

wrap_jsdialog_handler! {
    struct WebJsDialog;
    impl JsdialogHandler {
        fn on_jsdialog(
            &self,
            _browser: Option<&mut Browser>,
            _origin_url: Option<&CefString>,
            dialog_type: JsdialogType,
            message_text: Option<&CefString>,
            default_prompt_text: Option<&CefString>,
            callback: Option<&mut JsdialogCallback>,
            _suppress_message: Option<&mut i32>,
        ) -> i32 {
            let Some(cb) = callback.cloned() else { return 0 };
            let kind = if dialog_type == JsdialogType::CONFIRM {
                "confirm"
            } else if dialog_type == JsdialogType::PROMPT {
                "prompt"
            } else {
                "alert"
            };
            let msg = message_text.map(|s| s.to_string()).unwrap_or_default();
            let def = default_prompt_text.map(|s| s.to_string()).unwrap_or_default();
            with_state(|s| {
                s.jsdialog = Some(cb);
                s.push_event(json!({
                    "type": "jsdialog",
                    "kind": kind,
                    "message": msg,
                    "defaultValue": def,
                }));
            });
            1
        }
    }
}

wrap_find_handler! {
    struct WebFind;
    impl FindHandler {
        fn on_find_result(
            &self,
            _browser: Option<&mut Browser>,
            _identifier: i32,
            count: i32,
            _selection_rect: Option<&Rect>,
            active_match_ordinal: i32,
            _final_update: i32,
        ) {
            with_state(|s| {
                s.push_event(json!({
                    "type": "findResult",
                    "matches": count.max(0),
                    "activeMatch": active_match_ordinal.max(0),
                }));
            });
        }
    }
}

wrap_keyboard_handler! {
    struct WebKeyboard;
    impl KeyboardHandler {
        fn on_pre_key_event(
            &self,
            _browser: Option<&mut Browser>,
            event: Option<&KeyEvent>,
            _os_event: Option<&mut sys::MSG>,
            _is_keyboard_shortcut: Option<&mut i32>,
        ) -> i32 {
            let Some(ev) = event else { return 0 };
            if ev.type_ != KeyEventType::RAWKEYDOWN {
                return 0;
            }
            const EF_SHIFT: u32 = 1 << 1;
            const EF_CTRL: u32 = 1 << 2;
            const EF_ALT: u32 = 1 << 3;
            let ctrl = (ev.modifiers & EF_CTRL) != 0;
            let shift = (ev.modifiers & EF_SHIFT) != 0;
            let alt = (ev.modifiers & EF_ALT) != 0;
            let vk = ev.windows_key_code;

            if ctrl && !alt {
                match vk {
                    0x4C => { with_state(|s| s.command("focusAddress", None)); return 1; } // Ctrl+L
                    0x46 => { with_state(|s| s.command("openFind", None)); return 1; } // Ctrl+F
                    0x54 if !shift => { crate::ipc::open_new_tab("virex://newtab", true, false, None); return 1; } // Ctrl+T
                    0x54 if shift => { crate::ipc::reopen_last_tab(); return 1; } // Ctrl+Shift+T
                    0x57 => { crate::ipc::close_active_tab(); return 1; } // Ctrl+W
                    0x48 => { navigate_active("virex://history"); return 1; } // Ctrl+H
                    0x4A => { navigate_active("virex://downloads"); return 1; } // Ctrl+J
                    0x52 => { crate::ipc::reload_active(shift); return 1; } // Ctrl+R
                    0x09 => { crate::ipc::switch_tab_offset(if shift { -1 } else { 1 }); return 1; } // Ctrl+Tab
                    _ => {}
                }
            }
            if vk == 0x74 { crate::ipc::reload_active(shift); return 1; } // F5
            if vk == 0x7B { crate::ipc::inspect_active(); return 1; } // F12
            if alt && vk == 0x25 { crate::ipc::go_back_active(); return 1; } // Alt+Left
            if alt && vk == 0x27 { crate::ipc::go_forward_active(); return 1; } // Alt+Right
            0
        }
    }
}

wrap_client! {
    pub struct WebClient {
        tab_id: String,
    }
    impl Client {
        fn life_span_handler(&self) -> Option<LifeSpanHandler> {
            Some(WebLifeSpan::new(self.tab_id.clone()))
        }
        fn load_handler(&self) -> Option<LoadHandler> {
            Some(WebLoad::new(self.tab_id.clone()))
        }
        fn display_handler(&self) -> Option<DisplayHandler> {
            Some(WebDisplay::new(self.tab_id.clone()))
        }
        fn download_handler(&self) -> Option<DownloadHandler> {
            Some(WebDownload::new())
        }
        fn context_menu_handler(&self) -> Option<ContextMenuHandler> {
            Some(WebContextMenu::new())
        }
        fn jsdialog_handler(&self) -> Option<JsdialogHandler> {
            Some(WebJsDialog::new())
        }
        fn find_handler(&self) -> Option<FindHandler> {
            Some(WebFind::new())
        }
        fn keyboard_handler(&self) -> Option<KeyboardHandler> {
            Some(WebKeyboard::new())
        }
    }
}
