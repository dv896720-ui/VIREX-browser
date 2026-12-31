// CEF App: BrowserProcessHandler (khởi tạo cửa sổ chính + shell + tab ban đầu),
// RenderProcessHandler (RendererSideRouter cho window.cefQuery), đăng ký custom scheme.
use crate::browser;
use crate::model::*;
use crate::scheme;
use crate::shell;
use crate::state::{st, with_state, Tab};
use crate::wallpaper;
use crate::winmain;
use cef::wrapper::message_router::{
    MessageRouterConfig, MessageRouterRendererSide, MessageRouterRendererSideHandlerCallbacks, RendererSideRouter,
};
use cef::*;
use std::sync::{Arc, OnceLock};

pub fn cef_hwnd(raw: isize) -> cef::sys::HWND {
    cef::sys::HWND(raw as *mut _)
}

static RENDER_ROUTER: OnceLock<Arc<RendererSideRouter>> = OnceLock::new();

fn render_router() -> &'static Arc<RendererSideRouter> {
    RENDER_ROUTER.get_or_init(|| RendererSideRouter::new(MessageRouterConfig::default()))
}

/// Thoát message loop khi toàn bộ browser (shell + web tabs) đã đóng trong quá trình thoát.
pub fn maybe_quit_after_close() {
    let should_quit = {
        let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
        if !g.exiting {
            return;
        }
        let shell_alive = g.shell.browser.is_some();
        let any_tab_alive = g.tabs.iter().any(|t| t.browser.is_some());
        !shell_alive && !any_tab_alive
    };
    if should_quit {
        quit_message_loop();
    }
}

wrap_browser_process_handler! {
    struct VirexBrowserProcess;
    impl BrowserProcessHandler {
        fn on_context_initialized(&self) {
            scheme::register_factories();

            with_state(|s| {
                wallpaper::refresh_wallpaper(s, true);
            });

            let main_hwnd = winmain::create_main_window();
            if main_hwnd.is_null() {
                eprintln!("[virex] không tạo được cửa sổ chính");
                quit_message_loop();
                return;
            }
            shell::create_layer_window(main_hwnd);
            shell::create_shell_browser(main_hwnd);

            // Khôi phục phiên làm việc hoặc mở tab mới mặc định
            let initial_tab_to_load = with_state(|s| {
                let restore = s.data.settings.restore_session && !s.data.session_tabs.is_empty();
                if restore {
                    let saved = s.data.session_tabs.clone();
                    let active_idx = s.data.session_active.min(saved.len().saturating_sub(1));
                    for st_tab in saved {
                        let mut t = Tab::new(&st_tab.url);
                        t.title = st_tab.title;
                        t.favicon = st_tab.favicon;
                        t.pinned = st_tab.pinned;
                        t.group = st_tab.group;
                        s.tabs.push(t);
                    }
                    if let Some(t) = s.tabs.get(active_idx) {
                        s.active_tab = t.id.clone();
                    }
                } else {
                    let t = Tab::new(INTERNAL_NEWTAB);
                    s.active_tab = t.id.clone();
                    s.tabs.push(t);
                }
                s.active_idx().and_then(|i| {
                    let t = &s.tabs[i];
                    if !t.internal { Some(t.id.clone()) } else { None }
                })
            });

            if let Some(tid) = initial_tab_to_load {
                browser::ensure_tab_browser(&tid);
            }
        }
    }
}

wrap_render_process_handler! {
    struct VirexRenderProcess;
    impl RenderProcessHandler {
        fn on_context_created(&self, _browser: Option<&mut Browser>, frame: Option<&mut Frame>, context: Option<&mut V8Context>) {
            render_router().on_context_created(_browser.cloned(), frame.cloned(), context.cloned());
        }
        fn on_context_released(&self, browser: Option<&mut Browser>, frame: Option<&mut Frame>, context: Option<&mut V8Context>) {
            render_router().on_context_released(browser.cloned(), frame.cloned(), context.cloned());
        }
        fn on_process_message_received(
            &self,
            browser: Option<&mut Browser>,
            frame: Option<&mut Frame>,
            source_process: ProcessId,
            message: Option<&mut ProcessMessage>,
        ) -> i32 {
            let handled = render_router().on_process_message_received(
                browser.cloned(),
                frame.cloned(),
                Some(source_process),
                message.cloned(),
            );
            if handled { 1 } else { 0 }
        }
    }
}

wrap_app! {
    pub struct VirexApp;
    impl App {
        fn on_before_command_line_processing(&self, _process_type: Option<&CefString>, command_line: Option<&mut CommandLine>) {
            let Some(cl) = command_line else { return };
            let hw = {
                let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
                g.hw_accel_active
            };
            if !hw {
                cl.append_switch(Some(&CefString::from("disable-gpu")));
                cl.append_switch(Some(&CefString::from("disable-gpu-compositing")));
            }
            cl.append_switch(Some(&CefString::from("enable-begin-frame-scheduling")));
        }
        fn on_register_custom_schemes(&self, registrar: Option<&mut SchemeRegistrar>) {
            scheme::register_custom_schemes(registrar);
        }
        fn browser_process_handler(&self) -> Option<BrowserProcessHandler> {
            Some(VirexBrowserProcess::new())
        }
        fn render_process_handler(&self) -> Option<RenderProcessHandler> {
            Some(VirexRenderProcess::new())
        }
    }
}
