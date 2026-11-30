mod browser;
mod download;
mod sync;

use tauri::Manager;

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(download::DownloadState::default())
        .setup(|app| {
            let main_window = app.get_webview_window("main").ok_or_else(|| {
                std::io::Error::new(
                    std::io::ErrorKind::NotFound,
                    "Tauri main window was not created",
                )
            })?;
            main_window.set_decorations(false)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            greet,
            download::start_download,
            download::cancel_download,
            download::retry_download,
            sync::load_local_sync_data,
            sync::save_local_sync_data,
            sync::get_sync_account,
            sync::login_google,
            sync::logout_google,
            sync::delete_virex_account,
            sync::fetch_sync_groups,
            sync::write_sync_group,
            browser::set_browser_tab_zoom,
            browser::navigate_browser_tab,
            browser::set_active_browser_tab,
            browser::resize_browser_tab,
            browser::close_browser_tab,
            browser::browser_history,
            browser::browser_history_state
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
