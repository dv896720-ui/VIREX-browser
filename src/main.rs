// VIREX Browser V2.0 — Điểm vào chính (Rust + CEF 158)
#![cfg_attr(all(not(debug_assertions), target_os = "windows"), windows_subsystem = "windows")]

mod app;
mod browser;
mod ipc;
mod model;
mod scheme;
mod shell;
mod state;
mod store;
mod wallpaper;
mod winmain;
mod winutil;

use cef::*;

fn main() {
    let _ = api_hash(sys::CEF_API_VERSION_LAST, 0);
    let args = args::Args::new();
    let Some(cmd) = args.as_cmd_line() else {
        return;
    };
    let switch = CefString::from("type");
    let is_browser_process = cmd.has_switch(Some(&switch)) != 1;

    let mut cef_app = app::VirexApp::new();
    let ret = execute_process(Some(args.as_main_args()), Some(&mut cef_app), std::ptr::null_mut());
    if !is_browser_process {
        std::process::exit(if ret >= 0 { 0 } else { 1 });
    }
    if ret != -1 {
        eprintln!("[virex] execute_process failed: {ret}");
        std::process::exit(1);
    }

    // Chuẩn bị thư mục dữ liệu & dọn storage nếu người dùng yêu cầu trước khi CEF khởi tạo
    store::ensure_dirs();
    state::init_state_from_disk();
    let need_clear = state::with_state(|s| {
        if s.data.pending_clear_storage {
            s.data.pending_clear_storage = false;
            s.persist();
            true
        } else {
            false
        }
    });
    if need_clear {
        store::clear_web_storage_dirs();
    }

    let settings = Settings {
        no_sandbox: 1,
        windowless_rendering_enabled: 1,
        root_cache_path: CefString::from(store::cef_root_dir().to_string_lossy().as_ref()),
        cache_path: CefString::from(store::cef_cache_dir().to_string_lossy().as_ref()),
        locale: CefString::from("vi"),
        accept_language_list: CefString::from("vi-VN,vi,en-US,en"),
        log_severity: LogSeverity::WARNING,
        ..Default::default()
    };

    let ok = initialize(
        Some(args.as_main_args()),
        Some(&settings),
        Some(&mut cef_app),
        std::ptr::null_mut(),
    );
    if ok != 1 {
        eprintln!("[virex] CEF initialize thất bại");
        std::process::exit(1);
    }

    run_message_loop();
    shutdown();
}
