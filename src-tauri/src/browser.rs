use std::sync::{Arc, Mutex};
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, Window,
    webview::{DownloadEvent, PageLoadEvent, WebviewBuilder, WebviewWindowBuilder, NewWindowResponse, NewWindowFeatures},
};
use url::Url;

use crate::download;

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct BrowserNavigation {
    tab_id: u32,
    url: String,
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct BrowserPageLoad {
    tab_id: u32,
    url: String,
    state: &'static str,
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct BrowserNavigationCompleted {
    tab_id: u32,
    url: String,
    success: bool,
    title: String,
    favicon_url: Option<String>,
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct BrowserTabTitle {
    tab_id: u32,
    url: String,
    title: String,
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct BrowserTabFavicon {
    tab_id: u32,
    url: String,
    favicon_url: String,
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct BrowserUrlChanged {
    tab_id: u32,
    url: String,
    is_new_document: bool,
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserHistoryState {
    tab_id: u32,
    can_go_back: bool,
    can_go_forward: bool,
}

#[cfg(target_os = "windows")]
fn attach_navigation_completed_handler(
    app: AppHandle,
    webview: &tauri::Webview,
    tab_id: u32,
) -> Result<(), String> {
    webview
        .with_webview(move |platform_webview| {
            let app_for_completion = app.clone();
            let app_for_favicon = app.clone();
            let app_for_source = app.clone();
            use windows::core::{Interface, PWSTR};

            let handler = webview2_com::NavigationCompletedEventHandler::create(Box::new(
                move |sender, args| {
                    let (Some(sender), Some(args)) = (sender, args) else {
                        return Ok(());
                    };

                    let mut source = windows::core::PWSTR::null();
                    unsafe {
                        sender.Source(&mut source)?;
                    }
                    let url = webview2_com::take_pwstr(source);
                    if url == "about:blank" {
                        return Ok(());
                    }

                    let mut document_title = PWSTR::null();
                    unsafe {
                        sender.DocumentTitle(&mut document_title)?;
                    }
                    let title = webview2_com::take_pwstr(document_title);

                    let mut success = windows::core::BOOL(0);
                    unsafe {
                        args.IsSuccess(&mut success)?;
                    }
                    let favicon_url = if success.as_bool() {
                        match sender.cast::<
                            webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_15,
                        >() {
                            Ok(favicon_webview) => {
                                let mut favicon_uri = PWSTR::null();
                                match unsafe { favicon_webview.FaviconUri(&mut favicon_uri) } {
                                    Ok(()) => {
                                        let favicon_uri = webview2_com::take_pwstr(favicon_uri);
                                        (!favicon_uri.is_empty()).then_some(favicon_uri)
                                    }
                                    Err(error) => {
                                        eprintln!("Failed to read WebView2 favicon URI: {error}");
                                        None
                                    }
                                }
                            }
                            Err(_) => None,
                        }
                    } else {
                        None
                    };

                    if let Err(error) = app_for_completion.emit_to(
                        "main",
                        "browser-navigation-completed",
                        BrowserNavigationCompleted {
                            tab_id,
                            url,
                            success: success.as_bool(),
                            title,
                            favicon_url,
                        },
                    ) {
                        eprintln!("Failed to emit browser-navigation-completed event: {error}");
                    }
                    Ok(())
                },
            ));
            let favicon_handler =
                webview2_com::FaviconChangedEventHandler::create(Box::new(move |sender, _args| {
                    let Some(sender) = sender else {
                        return Ok(());
                    };
                    let favicon_webview = sender.cast::<
                        webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_15,
                    >()?;
                    let mut source = PWSTR::null();
                    let mut favicon_uri = PWSTR::null();
                    unsafe {
                        sender.Source(&mut source)?;
                        favicon_webview.FaviconUri(&mut favicon_uri)?;
                    }
                    let url = webview2_com::take_pwstr(source);
                    if url == "about:blank" {
                        return Ok(());
                    }
                    let favicon_url = webview2_com::take_pwstr(favicon_uri);

                    if let Err(error) = app_for_favicon.emit_to(
                        "main",
                        "browser-tab-favicon",
                        BrowserTabFavicon {
                            tab_id,
                            url,
                            favicon_url,
                        },
                    ) {
                        eprintln!("Failed to emit browser-tab-favicon event: {error}");
                    }
                    Ok(())
                }));
            let source_handler =
                webview2_com::SourceChangedEventHandler::create(Box::new(move |sender, args| {
                    let (Some(sender), Some(args)) = (sender, args) else {
                        return Ok(());
                    };
                    let mut source = PWSTR::null();
                    let mut is_new_document = windows::core::BOOL(0);
                    unsafe {
                        sender.Source(&mut source)?;
                        args.IsNewDocument(&mut is_new_document)?;
                    }
                    let url = webview2_com::take_pwstr(source);
                    let Ok(url) = parse_web_url(&url) else {
                        return Ok(());
                    };

                    if let Err(error) = app_for_source.emit_to(
                        "main",
                        "browser-url-changed",
                        BrowserUrlChanged {
                            tab_id,
                            url: url.to_string(),
                            is_new_document: is_new_document.as_bool(),
                        },
                    ) {
                        eprintln!("Failed to emit browser-url-changed event: {error}");
                    }
                    Ok(())
                }));
            let result = unsafe {
                let controller = platform_webview.controller();
                controller.CoreWebView2().and_then(|core_webview| {
                    let mut token = 0;
                    core_webview.add_NavigationCompleted(&handler, &mut token)?;
                    let mut source_token = 0;
                    core_webview.add_SourceChanged(&source_handler, &mut source_token)?;
                    if let Ok(favicon_webview) = core_webview.cast::<
                            webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_15,
                        >() {
                            let mut favicon_token = 0;
                            if let Err(error) = favicon_webview
                                .add_FaviconChanged(&favicon_handler, &mut favicon_token)
                            {
                                eprintln!("Failed to attach WebView2 favicon handler: {error}");
                            }
                        }
                    Ok(())
                })
            };
            if let Err(error) = result {
                eprintln!("Failed to attach WebView2 navigation handler: {error}");
            }
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn set_browser_tab_zoom(app: AppHandle, tab_id: u32, scale: f64) -> Result<(), String> {
    let label = webview_label(tab_id);
    if let Some(webview) = app.get_webview(&label) {
        webview.set_zoom(scale).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn webview_label(tab_id: u32) -> String {
    format!("browser-tab-{tab_id}")
}

fn parse_web_url(value: &str) -> Result<Url, String> {
    let url = Url::parse(value).map_err(|error| format!("URL không hợp lệ: {error}"))?;
    if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() {
        return Err("Chỉ hỗ trợ website HTTP hoặc HTTPS".to_string());
    }
    Ok(url)
}

fn set_bounds(
    webview: &tauri::Webview,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    if ![x, y, width, height].into_iter().all(f64::is_finite) || width <= 0.0 || height <= 0.0 {
        return Err("Kích thước vùng website không hợp lệ".to_string());
    }
    webview
        .set_position(LogicalPosition::new(x, y))
        .map_err(|error| error.to_string())?;
    webview
        .set_size(LogicalSize::new(width, height))
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn navigate_browser_tab(
    app: AppHandle,
    tab_id: u32,
    url: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    let url = parse_web_url(&url)?;
    let label = webview_label(tab_id);
    let window: Window = app
        .get_window("main")
        .ok_or_else(|| "Không tìm thấy cửa sổ trình duyệt".to_string())?;

    if let Some(webview) = app.get_webview(&label) {
        set_bounds(&webview, x, y, width, height)?;
        webview.navigate(url).map_err(|error| error.to_string())?;
        webview.show().map_err(|error| error.to_string())?;
        return Ok(());
    }

    let blank_url = Url::parse("about:blank").map_err(|error| error.to_string())?;
    let app_for_download = app.clone();
    let app_for_navigation = app.clone();
    let app_for_popup = app.clone();
    let app_for_page_load = app.clone();
    let app_for_title = app.clone();
    #[cfg(not(target_os = "windows"))]
    let app_for_fallback_completion = app.clone();
    let builder = WebviewBuilder::new(label.clone(), WebviewUrl::External(blank_url))
        .on_navigation(move |url| {
            if url.as_str() == "about:blank" {
                return true;
            }
            if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() {
                return false;
            }
            if let Some(tab_id) = label
                .strip_prefix("browser-tab-")
                .and_then(|value| value.parse::<u32>().ok())
            {
                if let Err(error) = app_for_navigation.emit_to(
                    "main",
                    "browser-navigation",
                    BrowserNavigation {
                        tab_id,
                        url: url.to_string(),
                    },
                ) {
                    eprintln!("Failed to emit browser-navigation event: {error}");
                }
            }
            true
        })
        .on_document_title_changed(move |webview, title| {
            let Some(tab_id) = webview
                .label()
                .strip_prefix("browser-tab-")
                .and_then(|value| value.parse::<u32>().ok())
            else {
                return;
            };
            let url = match webview.url() {
                Ok(url) if matches!(url.scheme(), "http" | "https") => url.to_string(),
                Ok(_) => return,
                Err(error) => {
                    eprintln!("Failed to read browser tab URL for title update: {error}");
                    return;
                }
            };
            if let Err(error) = app_for_title.emit_to(
                "main",
                "browser-tab-title",
                BrowserTabTitle { tab_id, url, title },
            ) {
                eprintln!("Failed to emit browser-tab-title event: {error}");
            }
        })
        .on_page_load(move |webview, payload| {
            let Some(tab_id) = webview
                .label()
                .strip_prefix("browser-tab-")
                .and_then(|value| value.parse::<u32>().ok())
            else {
                return;
            };
            if payload.url().as_str() == "about:blank" {
                return;
            }
            let state = match payload.event() {
                PageLoadEvent::Started => "started",
                PageLoadEvent::Finished => "finished",
            };
            if let Err(error) = app_for_page_load.emit_to(
                "main",
                "browser-page-load",
                BrowserPageLoad {
                    tab_id,
                    url: payload.url().to_string(),
                    state,
                },
            ) {
                eprintln!("Failed to emit browser-page-load event: {error}");
            }
            #[cfg(not(target_os = "windows"))]
            if matches!(payload.event(), PageLoadEvent::Finished) {
                if let Err(error) = app_for_fallback_completion.emit_to(
                    "main",
                    "browser-navigation-completed",
                    BrowserNavigationCompleted {
                        tab_id,
                        url: payload.url().to_string(),
                        success: true,
                        title: String::new(),
                        favicon_url: None,
                    },
                ) {
                    eprintln!("Failed to emit browser-navigation-completed event: {error}");
                }
            }
        })
        .on_new_window(move |url, features| {
            let app = app_for_popup.clone();
            let label = format!("popup-{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis());
            if let Ok(w) = WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(url))
                .title("VIREX Popup")
                .inner_size(800.0, 600.0)
                .on_page_load(|webview, payload| {
                    let host = payload.url().host_str().unwrap_or("website");
                    let _ = webview.set_title(&format!("Đăng nhập – {}", host));
                })
                .build() {
                NewWindowResponse::Create { window: w }
            } else {
                NewWindowResponse::Deny
            }
        })
        .on_download(move |webview, event| match event {
            DownloadEvent::Requested { url, destination } => {
                let file_name = destination
                    .file_name()
                    .and_then(|name| name.to_str())
                    .unwrap_or_default()
                    .to_string();
                download::start_webview_download(app_for_download.clone(), webview, url, file_name);
                false
            }
            DownloadEvent::Finished { .. } => true,
            _ => true,
        });

    let webview = window
        .add_child(
            builder,
            LogicalPosition::new(x, y),
            LogicalSize::new(width, height),
        )
        .map_err(|error| format!("Không thể tạo vùng duyệt web: {error}"))?;
    #[cfg(target_os = "windows")]
    attach_navigation_completed_handler(app.clone(), &webview, tab_id)?;
    webview.navigate(url).map_err(|error| error.to_string())?;
    webview.set_focus().map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn set_active_browser_tab(app: AppHandle, tab_id: Option<u32>) -> Result<(), String> {
    let active_label = tab_id.map(webview_label);
    for (label, webview) in app.webviews() {
        if !label.starts_with("browser-tab-") {
            continue;
        }
        let result = if Some(label.as_str()) == active_label.as_deref() {
            webview.show()
        } else {
            webview.hide()
        };
        result.map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn resize_browser_tab(
    app: AppHandle,
    tab_id: u32,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    let label = webview_label(tab_id);
    let webview = app
        .get_webview(&label)
        .ok_or_else(|| "Không tìm thấy tab website".to_string())?;
    set_bounds(&webview, x, y, width, height)
}

#[tauri::command]
pub fn close_browser_tab(app: AppHandle, tab_id: u32) -> Result<(), String> {
    let label = webview_label(tab_id);
    if let Some(webview) = app.get_webview(&label) {
        webview.close().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn browser_history(app: AppHandle, tab_id: u32, action: String) -> Result<(), String> {
    let label = webview_label(tab_id);
    let webview = app
        .get_webview(&label)
        .ok_or_else(|| "Tab này chưa mở website".to_string())?;
    match action.as_str() {
        "back" => {
            #[cfg(target_os = "windows")]
            {
                webview
                    .with_webview(move |platform_webview| {
                        if let Ok(core) = unsafe { platform_webview.controller().CoreWebView2() } {
                            if let Err(error) = unsafe { core.GoBack() } {
                                eprintln!("Failed to navigate browser tab back: {error}");
                            }
                        }
                    })
                    .map_err(|error| error.to_string())?
            }
            #[cfg(not(target_os = "windows"))]
            {
                webview
                    .eval("history.back()")
                    .map_err(|error| error.to_string())?
            }
            Ok(())
        }
        "forward" => {
            #[cfg(target_os = "windows")]
            {
                webview
                    .with_webview(move |platform_webview| {
                        if let Ok(core) = unsafe { platform_webview.controller().CoreWebView2() } {
                            if let Err(error) = unsafe { core.GoForward() } {
                                eprintln!("Failed to navigate browser tab forward: {error}");
                            }
                        }
                    })
                    .map_err(|error| error.to_string())?
            }
            #[cfg(not(target_os = "windows"))]
            {
                webview
                    .eval("history.forward()")
                    .map_err(|error| error.to_string())?
            }
            Ok(())
        }
        "reload" => webview.reload(),
        "stop" => webview.eval("window.stop()"),
        _ => return Err("Lệnh điều hướng không hợp lệ".to_string()),
    }
    .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn browser_history_state(app: AppHandle, tab_id: u32) -> Result<BrowserHistoryState, String> {
    let webview = app
        .get_webview(&webview_label(tab_id))
        .ok_or_else(|| "Tab này chưa mở website".to_string())?;

    #[cfg(target_os = "windows")]
    {
        let state = Arc::new(Mutex::new((false, false)));
        let state_for_read = state.clone();
        webview
            .with_webview(move |platform_webview| {
                if let Ok(core) = unsafe { platform_webview.controller().CoreWebView2() } {
                    let mut back = windows::core::BOOL(0);
                    let mut forward = windows::core::BOOL(0);
                    unsafe {
                        if let Err(error) = core.CanGoBack(&mut back) {
                            eprintln!("Failed to read browser tab back state: {error}");
                        }
                        if let Err(error) = core.CanGoForward(&mut forward) {
                            eprintln!("Failed to read browser tab forward state: {error}");
                        }
                    }
                    if let Ok(mut state) = state_for_read.lock() {
                        *state = (back.as_bool(), forward.as_bool());
                    }
                }
            })
            .map_err(|error| error.to_string())?;
        let (can_go_back, can_go_forward) = *state
            .lock()
            .map_err(|_| "Không thể đọc trạng thái lịch sử".to_string())?;

        Ok(BrowserHistoryState {
            tab_id,
            can_go_back,
            can_go_forward,
        })
    }

    #[cfg(not(target_os = "windows"))]
    {
        Ok(BrowserHistoryState {
            tab_id,
            can_go_back: false,
            can_go_forward: false,
        })
    }
}
