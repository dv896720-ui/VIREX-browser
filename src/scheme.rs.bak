// Custom schemes:
//   - virexui://shell/index.html   → giao diện shell nhúng bằng include_str!
//   - virex://wallpaper/current    → ảnh nền desktop Windows thật từ AppState
use crate::state::st;
use cef::wrapper::byte_read_handler::{ByteReadHandler, ByteStream};
use cef::wrapper::stream_resource_handler::StreamResourceHandler;
use cef::*;
use std::sync::{Arc, Mutex};

const SHELL_HTML: &str = include_str!("../ui/dist/index.html");

fn make_resource(bytes: Vec<u8>, mime: &str) -> Option<ResourceHandler> {
    let mut reader_handler = ByteReadHandler::new(Arc::new(Mutex::new(ByteStream::new(bytes))));
    let stream = stream_reader_create_for_handler(Some(&mut reader_handler))?;
    Some(StreamResourceHandler::new_with_stream(mime.to_string(), stream))
}

wrap_scheme_handler_factory! {
    pub struct VirexUiSchemeFactory;
    impl SchemeHandlerFactory {
        fn create(
            &self,
            _browser: Option<&mut Browser>,
            _frame: Option<&mut Frame>,
            _scheme_name: Option<&CefString>,
            request: Option<&mut Request>,
        ) -> Option<ResourceHandler> {
            let url = request.map(|r| CefString::from(&r.url()).to_string()).unwrap_or_default();
            let low = url.to_ascii_lowercase();
            if low.starts_with("virexui://") {
                return make_resource(SHELL_HTML.as_bytes().to_vec(), "text/html; charset=utf-8");
            }
            if low.starts_with("virex://wallpaper/") {
                let (bytes, mime) = {
                    let g = match st().lock() { Ok(g) => g, Err(p) => p.into_inner() };
                    (g.wp.bytes.clone(), if g.wp.mime.is_empty() { "image/jpeg".to_string() } else { g.wp.mime.clone() })
                };
                if !bytes.is_empty() {
                    return make_resource(bytes, &mime);
                }
            }
            None
        }
    }
}

pub fn register_custom_schemes(registrar: Option<&mut SchemeRegistrar>) {
    let Some(r) = registrar else { return };
    use cef::sys::cef_scheme_options_t as Opt;
    let flags = Opt::CEF_SCHEME_OPTION_STANDARD as i32
        | Opt::CEF_SCHEME_OPTION_SECURE as i32
        | Opt::CEF_SCHEME_OPTION_CORS_ENABLED as i32
        | Opt::CEF_SCHEME_OPTION_FETCH_ENABLED as i32
        | Opt::CEF_SCHEME_OPTION_LOCAL as i32;
    r.add_custom_scheme(Some(&CefString::from("virexui")), flags);
    r.add_custom_scheme(Some(&CefString::from("virex")), flags);
}

pub fn register_factories() {
    let _ = register_scheme_handler_factory(
        Some(&CefString::from("virexui")),
        Some(&CefString::from("shell")),
        Some(&mut VirexUiSchemeFactory::new()),
    );
    let _ = register_scheme_handler_factory(
        Some(&CefString::from("virex")),
        Some(&CefString::from("wallpaper")),
        Some(&mut VirexUiSchemeFactory::new()),
    );
}
