use std::{
    collections::HashMap,
    env,
    io::ErrorKind,
    path::{Path, PathBuf},
    sync::Arc,
    time::{Duration, Instant},
};

use futures_util::StreamExt;
use percent_encoding::percent_decode_str;
use reqwest::{
    Client,
    header::{CONTENT_DISPOSITION, COOKIE, REFERER},
};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State, webview::Webview};
use tokio::{
    fs::{self, File, OpenOptions},
    io::{AsyncWriteExt, copy},
    sync::{Mutex, OwnedSemaphorePermit, Semaphore, watch},
};
use url::Url;
use uuid::Uuid;

const MAX_ACTIVE_DOWNLOADS: usize = 2;
const PROGRESS_INTERVAL_MS: u128 = 250;
const NETWORK_IDLE_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Clone)]
pub struct DownloadState {
    client: Result<Client, String>,
    slots: Arc<Semaphore>,
    cancellations: Arc<Mutex<HashMap<String, watch::Sender<bool>>>>,
    retry_requests: Arc<Mutex<HashMap<String, RetryRequest>>>,
}

impl Default for DownloadState {
    fn default() -> Self {
        Self {
            client: Client::builder()
                .connect_timeout(NETWORK_IDLE_TIMEOUT)
                .build()
                .map_err(|error| error.to_string()),
            slots: Arc::new(Semaphore::new(MAX_ACTIVE_DOWNLOADS)),
            cancellations: Arc::new(Mutex::new(HashMap::new())),
            retry_requests: Arc::new(Mutex::new(HashMap::new())),
        }
    }
}

#[derive(Clone, Default)]
struct DownloadRequestOptions {
    cookie_header: Option<String>,
    referer: Option<String>,
    file_name_hint: Option<String>,
}

#[derive(Clone)]
struct RetryRequest {
    url: Url,
    options: DownloadRequestOptions,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadStarted {
    id: String,
    file_name: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadProgress {
    id: String,
    file_name: String,
    downloaded_bytes: u64,
    total_bytes: Option<u64>,
    speed_bytes_per_sec: u64,
    percent: Option<f64>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadFinished {
    id: String,
    file_name: String,
    path: String,
    total_bytes: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadError {
    id: String,
    file_name: String,
    error: String,
    cancelled: bool,
    retryable: bool,
}

struct DownloadResult {
    file_name: String,
    path: PathBuf,
    total_bytes: u64,
}

#[derive(Debug)]
enum DownloadFailure {
    Cancelled,
    Failed(String),
}

#[tauri::command]
pub async fn start_download(
    app: AppHandle,
    state: State<'_, DownloadState>,
    id: String,
    url: String,
) -> Result<String, String> {
    let id = Uuid::parse_str(&id)
        .map_err(|_| "Mã tác vụ tải xuống không hợp lệ".to_string())?
        .to_string();
    let url = parse_http_url(&url)?;

    start_download_task(
        app,
        state.inner().clone(),
        id,
        url,
        DownloadRequestOptions::default(),
    )
    .await
}

#[tauri::command]
pub async fn retry_download(
    app: AppHandle,
    state: State<'_, DownloadState>,
    id: String,
) -> Result<String, String> {
    let id = Uuid::parse_str(&id)
        .map_err(|_| "Mã tác vụ tải xuống không hợp lệ".to_string())?
        .to_string();
    let request = state
        .retry_requests
        .lock()
        .await
        .get(&id)
        .cloned()
        .ok_or_else(|| "Không còn thông tin để thử lại tác vụ này".to_string())?;

    start_download_task(app, state.inner().clone(), id, request.url, request.options).await
}

#[tauri::command]
pub async fn cancel_download(id: String, state: State<'_, DownloadState>) -> Result<(), String> {
    let cancellations = state.cancellations.lock().await;
    let sender = cancellations
        .get(&id)
        .ok_or_else(|| "Tác vụ tải xuống không còn hoạt động".to_string())?;
    sender
        .send(true)
        .map_err(|_| "Không thể gửi yêu cầu hủy tác vụ tải xuống".to_string())
}

pub fn start_webview_download(
    app: AppHandle,
    webview: Webview,
    url: Url,
    suggested_file_name: String,
) {
    let id = Uuid::new_v4().to_string();
    let file_name = sanitize_filename(suggested_file_name);
    let file_name = if file_name.is_empty() {
        filename_from_url(&url)
    } else {
        file_name
    };

    let state = app.state::<DownloadState>().inner().clone();

    tauri::async_runtime::spawn(async move {
        let cookie_url = url.clone();
        let context = tauri::async_runtime::spawn_blocking(move || {
            let cookies = webview
                .cookies_for_url(cookie_url)
                .map_err(|error| error.to_string())?
                .iter()
                .map(|cookie| format!("{}={}", cookie.name(), cookie.value()))
                .collect::<Vec<_>>()
                .join("; ");
            let referer = webview.url().ok().map(|url| url.to_string());
            Ok::<_, String>((cookies, referer))
        })
        .await;

        let (cookies, referer) = match context {
            Ok(Ok(context)) => context,
            Ok(Err(error)) => {
                emit_event(
                    &app,
                    "download-error",
                    DownloadError {
                        id,
                        file_name,
                        error: format!("Không thể đọc cookie của website: {error}"),
                        cancelled: false,
                        retryable: false,
                    },
                );
                return;
            }
            Err(error) => {
                emit_event(
                    &app,
                    "download-error",
                    DownloadError {
                        id,
                        file_name,
                        error: format!("Không thể đọc thông tin website: {error}"),
                        cancelled: false,
                        retryable: false,
                    },
                );
                return;
            }
        };
        let options = DownloadRequestOptions {
            cookie_header: (!cookies.is_empty()).then_some(cookies),
            referer,
            file_name_hint: Some(file_name.clone()),
        };
        let state_for_retry = state.clone();
        if let Err(error) = start_download_task(app.clone(), state, id.clone(), url, options).await
        {
            let retryable = state_for_retry
                .retry_requests
                .lock()
                .await
                .contains_key(&id);
            emit_event(
                &app,
                "download-error",
                DownloadError {
                    id,
                    file_name,
                    error,
                    cancelled: false,
                    retryable,
                },
            );
        }
    });
}

async fn start_download_task(
    app: AppHandle,
    state: DownloadState,
    id: String,
    url: Url,
    options: DownloadRequestOptions,
) -> Result<String, String> {
    let client = state
        .client
        .as_ref()
        .map_err(|error| format!("Không thể khởi tạo HTTP client: {error}"))?
        .clone();
    let (cancel_tx, cancel_rx) = watch::channel(false);

    let mut cancellations = state.cancellations.lock().await;
    if cancellations.contains_key(&id) {
        return Err("Mã tác vụ tải xuống đã tồn tại".to_string());
    }

    state.retry_requests.lock().await.insert(
        id.clone(),
        RetryRequest {
            url: url.clone(),
            options: options.clone(),
        },
    );

    let permit = state
        .slots
        .clone()
        .try_acquire_owned()
        .map_err(|_| "Đã đạt giới hạn 2 tác vụ tải đồng thời".to_string())?;
    cancellations.insert(id.clone(), cancel_tx);
    drop(cancellations);

    let file_name = options
        .file_name_hint
        .clone()
        .unwrap_or_else(|| filename_from_url(&url));
    emit_event(
        &app,
        "download-started",
        DownloadStarted {
            id: id.clone(),
            file_name,
        },
    );

    tokio::spawn(run_download(
        app,
        state,
        client,
        id.clone(),
        url,
        options,
        cancel_rx,
        permit,
    ));

    Ok(id)
}

async fn run_download(
    app: AppHandle,
    state: DownloadState,
    client: Client,
    id: String,
    url: Url,
    options: DownloadRequestOptions,
    mut cancel_rx: watch::Receiver<bool>,
    _permit: OwnedSemaphorePermit,
) {
    let mut file_name = options
        .file_name_hint
        .clone()
        .unwrap_or_else(|| filename_from_url(&url));
    let directory = downloads_directory();
    let temp_path = directory
        .as_ref()
        .ok()
        .map(|path| path.join(format!(".virex-{id}.part")));

    let result = match directory {
        Ok(directory) => match fs::create_dir_all(&directory).await {
            Ok(()) => {
                download_to_temp(
                    &app,
                    &client,
                    &url,
                    &id,
                    &directory,
                    &mut file_name,
                    &options,
                    &mut cancel_rx,
                )
                .await
            }
            Err(error) => Err(DownloadFailure::Failed(format!(
                "Không thể tạo thư mục Downloads: {error}"
            ))),
        },
        Err(error) => Err(DownloadFailure::Failed(error)),
    };

    let retryable = matches!(&result, Err(DownloadFailure::Failed(_)));
    match result {
        Ok(download) => {
            emit_event(
                &app,
                "download-finished",
                DownloadFinished {
                    id: id.clone(),
                    file_name: download.file_name,
                    path: download.path.to_string_lossy().into_owned(),
                    total_bytes: download.total_bytes,
                },
            );
        }
        Err(failure) => {
            let cancelled = matches!(failure, DownloadFailure::Cancelled);
            let error = match failure {
                DownloadFailure::Cancelled => "Đã hủy tải xuống".to_string(),
                DownloadFailure::Failed(message) => message,
            };
            emit_event(
                &app,
                "download-error",
                DownloadError {
                    id: id.clone(),
                    file_name,
                    error,
                    cancelled,
                    retryable,
                },
            );
        }
    }

    if !retryable {
        state.retry_requests.lock().await.remove(&id);
    }

    if let Some(temp_path) = temp_path {
        if let Err(error) = fs::remove_file(&temp_path).await {
            if error.kind() != ErrorKind::NotFound {
                eprintln!("Failed to remove temporary download file: {error}");
            }
        }
    }

    state.cancellations.lock().await.remove(&id);
}

async fn download_to_temp(
    app: &AppHandle,
    client: &Client,
    url: &Url,
    id: &str,
    directory: &Path,
    file_name: &mut String,
    options: &DownloadRequestOptions,
    cancel_rx: &mut watch::Receiver<bool>,
) -> Result<DownloadResult, DownloadFailure> {
    let mut request = client.get(url.clone());
    if let Some(cookie_header) = &options.cookie_header {
        request = request.header(COOKIE, cookie_header);
    }
    if let Some(referer) = &options.referer {
        request = request.header(REFERER, referer);
    }

    let response = tokio::select! {
        _ = cancel_rx.changed() => return Err(DownloadFailure::Cancelled),
        result = request.send() => {
            result.map_err(|error| DownloadFailure::Failed(format!("Lỗi kết nối: {error}")))?
        }
    };

    if !response.status().is_success() {
        return Err(DownloadFailure::Failed(format!(
            "Máy chủ trả về HTTP {}",
            response.status()
        )));
    }

    *file_name = response
        .headers()
        .get(CONTENT_DISPOSITION)
        .and_then(|value| value.to_str().ok())
        .and_then(filename_from_content_disposition)
        .map(sanitize_filename)
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| {
            if file_name.is_empty() {
                filename_from_url(url)
            } else {
                file_name.clone()
            }
        });
    let total_bytes = response.content_length();
    let temp_path = directory.join(format!(".virex-{id}.part"));
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temp_path)
        .await
        .map_err(|error| DownloadFailure::Failed(format!("Không thể tạo file tạm: {error}")))?;

    let mut stream = response.bytes_stream();
    let started = Instant::now();
    let mut last_progress = started;
    let mut downloaded_bytes = 0_u64;

    loop {
        let chunk = tokio::select! {
            _ = cancel_rx.changed() => return Err(DownloadFailure::Cancelled),
            next = stream.next() => next,
        };

        let Some(chunk) = chunk else {
            break;
        };
        let chunk = chunk
            .map_err(|error| DownloadFailure::Failed(format!("Lỗi khi nhận dữ liệu: {error}")))?;

        file.write_all(&chunk)
            .await
            .map_err(|error| DownloadFailure::Failed(format!("Lỗi ghi file: {error}")))?;
        downloaded_bytes = downloaded_bytes.saturating_add(chunk.len() as u64);

        if last_progress.elapsed().as_millis() >= PROGRESS_INTERVAL_MS {
            emit_progress(app, id, file_name, downloaded_bytes, total_bytes, started);
            last_progress = Instant::now();
        }
    }

    file.flush()
        .await
        .map_err(|error| DownloadFailure::Failed(format!("Lỗi hoàn tất file: {error}")))?;
    drop(file);

    if *cancel_rx.borrow() {
        return Err(DownloadFailure::Cancelled);
    }

    emit_progress(app, id, file_name, downloaded_bytes, total_bytes, started);

    let path = publish_without_overwrite(directory, &temp_path, file_name, cancel_rx).await?;

    Ok(DownloadResult {
        file_name: file_name.clone(),
        path,
        total_bytes: downloaded_bytes,
    })
}

fn emit_progress(
    app: &AppHandle,
    id: &str,
    file_name: &str,
    downloaded_bytes: u64,
    total_bytes: Option<u64>,
    started: Instant,
) {
    let elapsed = started.elapsed().as_secs_f64();
    let speed_bytes_per_sec = if elapsed > 0.0 {
        (downloaded_bytes as f64 / elapsed) as u64
    } else {
        0
    };
    let percent = total_bytes
        .filter(|total| *total > 0)
        .map(|total| (downloaded_bytes as f64 / total as f64 * 100.0).min(100.0));

    emit_event(
        app,
        "download-progress",
        DownloadProgress {
            id: id.to_string(),
            file_name: file_name.to_string(),
            downloaded_bytes,
            total_bytes,
            speed_bytes_per_sec,
            percent,
        },
    );
}

async fn publish_without_overwrite(
    directory: &Path,
    temp_path: &Path,
    file_name: &str,
    cancel_rx: &mut watch::Receiver<bool>,
) -> Result<PathBuf, DownloadFailure> {
    let (stem, extension) = split_filename(file_name);

    for suffix in 0_u32.. {
        let candidate_name = if suffix == 0 {
            file_name.to_string()
        } else if extension.is_empty() {
            format!("{stem} ({suffix})")
        } else {
            format!("{stem} ({suffix}).{extension}")
        };
        let candidate = directory.join(candidate_name);

        match fs::hard_link(temp_path, &candidate).await {
            Ok(()) => return Ok(candidate),
            Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
            Err(_) => {
                match OpenOptions::new()
                    .write(true)
                    .create_new(true)
                    .open(&candidate)
                    .await
                {
                    Ok(mut destination) => {
                        let mut source = match File::open(temp_path).await {
                            Ok(source) => source,
                            Err(error) => {
                                drop(destination);
                                remove_partial_file(&candidate).await;
                                return Err(DownloadFailure::Failed(format!(
                                    "Không thể đọc file tạm: {error}"
                                )));
                            }
                        };
                        let copied = tokio::select! {
                            _ = cancel_rx.changed() => Err(DownloadFailure::Cancelled),
                            result = copy(&mut source, &mut destination) => {
                                result.map(|_| ()).map_err(|error| {
                                    DownloadFailure::Failed(format!("Lỗi lưu file: {error}"))
                                })
                            }
                        };
                        if let Err(failure) = copied {
                            drop(source);
                            drop(destination);
                            remove_partial_file(&candidate).await;
                            return Err(failure);
                        }
                        if *cancel_rx.borrow() {
                            drop(source);
                            drop(destination);
                            remove_partial_file(&candidate).await;
                            return Err(DownloadFailure::Cancelled);
                        }
                        if let Err(error) = destination.flush().await {
                            drop(destination);
                            remove_partial_file(&candidate).await;
                            return Err(DownloadFailure::Failed(format!(
                                "Lỗi hoàn tất file: {error}"
                            )));
                        }
                        return Ok(candidate);
                    }
                    Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
                    Err(error) => {
                        return Err(DownloadFailure::Failed(format!(
                            "Không thể tạo file đích: {error}"
                        )));
                    }
                }
            }
        }
    }

    unreachable!("the suffix counter cannot be exhausted")
}

async fn remove_partial_file(path: &Path) {
    if let Err(error) = fs::remove_file(path).await {
        if error.kind() != ErrorKind::NotFound {
            eprintln!("Failed to remove partial download file: {error}");
        }
    }
}

fn filename_from_content_disposition(value: &str) -> Option<String> {
    let parameters = split_header_parameters(value).into_iter().skip(1);
    let mut regular_name = None;

    for parameter in parameters {
        let Some((key, value)) = parameter.trim().split_once('=') else {
            continue;
        };
        let value = value.trim();

        if key.trim().eq_ignore_ascii_case("filename*") {
            if let Some((_, encoded)) = value.split_once("''") {
                if let Ok(name) = percent_decode_str(encoded).decode_utf8() {
                    return Some(name.into_owned());
                }
            }
        } else if key.trim().eq_ignore_ascii_case("filename") {
            regular_name = Some(
                value
                    .strip_prefix('"')
                    .and_then(|value| value.strip_suffix('"'))
                    .unwrap_or(value)
                    .replace("\\\"", "\"")
                    .replace("\\\\", "\\"),
            );
        }
    }

    regular_name
}

fn split_header_parameters(value: &str) -> Vec<&str> {
    let mut parameters = Vec::new();
    let mut start = 0;
    let mut in_quotes = false;
    let mut escaped = false;

    for (index, character) in value.char_indices() {
        if escaped {
            escaped = false;
            continue;
        }
        if in_quotes && character == '\\' {
            escaped = true;
            continue;
        }
        if character == '"' {
            in_quotes = !in_quotes;
        } else if character == ';' && !in_quotes {
            parameters.push(&value[start..index]);
            start = index + 1;
        }
    }

    parameters.push(&value[start..]);
    parameters
}

fn parse_http_url(value: &str) -> Result<Url, String> {
    let url = Url::parse(value).map_err(|error| format!("URL không hợp lệ: {error}"))?;
    if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() {
        return Err("Chỉ hỗ trợ URL HTTP hoặc HTTPS".to_string());
    }
    Ok(url)
}

#[cfg(test)]
mod tests {
    use super::{
        filename_from_content_disposition, filename_from_url, parse_http_url, sanitize_filename,
    };
    use url::Url;

    #[test]
    fn prefers_utf8_content_disposition_filename() {
        let filename = filename_from_content_disposition(
            "attachment; filename=\"fallback.zip\"; filename*=UTF-8''t%E1%BA%A3i.zip",
        );
        assert_eq!(filename.as_deref(), Some("tải.zip"));
    }

    #[test]
    fn preserves_quoted_semicolons_and_rejects_non_http_urls() {
        let filename =
            filename_from_content_disposition("attachment; filename=\"chapter; one.zip\"");
        assert_eq!(filename.as_deref(), Some("chapter; one.zip"));
        assert!(parse_http_url("ftp://example.com/archive.zip").is_err());
        assert!(parse_http_url("https://example.com/archive.zip").is_ok());
    }

    #[test]
    fn sanitizes_path_separators_and_reserved_windows_names() {
        assert_eq!(sanitize_filename("../CON.txt".to_string()), ".._CON.txt");
        assert_eq!(sanitize_filename("NUL".to_string()), "_NUL");
    }

    #[test]
    fn uses_last_nonempty_url_path_segment() {
        let url = Url::parse("https://example.com/files/my%20file.zip/").unwrap();
        assert_eq!(filename_from_url(&url), "my file.zip");
    }

    #[tokio::test]
    async fn publishing_preserves_existing_file_and_adds_suffix() {
        let directory =
            std::env::temp_dir().join(format!("virex-download-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let existing_path = directory.join("archive.zip");
        let temp_path = directory.join(".download.part");
        std::fs::write(&existing_path, b"existing").unwrap();
        std::fs::write(&temp_path, b"new file").unwrap();
        let (_cancel_tx, mut cancel_rx) = tokio::sync::watch::channel(false);

        let saved_path =
            super::publish_without_overwrite(&directory, &temp_path, "archive.zip", &mut cancel_rx)
                .await
                .unwrap();

        assert_eq!(saved_path, directory.join("archive (1).zip"));
        assert_eq!(std::fs::read(&existing_path).unwrap(), b"existing");
        assert_eq!(std::fs::read(&saved_path).unwrap(), b"new file");
        std::fs::remove_dir_all(directory).unwrap();
    }
}

fn filename_from_url(url: &Url) -> String {
    url.path_segments()
        .and_then(|segments| segments.filter(|segment| !segment.is_empty()).next_back())
        .map(|segment| percent_decode_str(segment).decode_utf8_lossy().into_owned())
        .map(sanitize_filename)
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| "download".to_string())
}

fn sanitize_filename(name: String) -> String {
    let mut safe = name
        .chars()
        .map(|character| {
            if character.is_control() || r#"<>:"/\|?*"#.contains(character) {
                '_'
            } else {
                character
            }
        })
        .collect::<String>();
    safe = safe
        .trim()
        .trim_end_matches(|character| character == '.' || character == ' ')
        .to_string();

    if safe.is_empty() || safe == "." || safe == ".." {
        return String::new();
    }

    safe = safe.chars().take(180).collect();
    let stem = Path::new(&safe)
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or(&safe)
        .to_ascii_uppercase();
    if matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (stem.len() == 4
            && (stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.as_bytes()[3].is_ascii_digit()
            && stem.as_bytes()[3] != b'0')
    {
        safe.insert(0, '_');
    }
    safe
}

fn split_filename(file_name: &str) -> (String, String) {
    let path = Path::new(file_name);
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or(file_name)
        .to_string();
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_string();
    (stem, extension)
}

fn downloads_directory() -> Result<PathBuf, String> {
    #[cfg(windows)]
    let profile = env::var_os("USERPROFILE");
    #[cfg(not(windows))]
    let profile = env::var_os("HOME");

    profile
        .map(PathBuf::from)
        .map(|path| path.join("Downloads"))
        .ok_or_else(|| "Không xác định được thư mục Downloads của người dùng".to_string())
}

fn emit_event<T: Serialize + Clone>(app: &AppHandle, event: &str, payload: T) {
    if let Err(error) = app.emit(event, payload) {
        eprintln!("Failed to emit {event} event: {error}");
    }
}
