use std::{io::Write, net::IpAddr, time::Duration};

use atomicwrites::{AllowOverwrite, AtomicFile};
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use rand::{RngCore, rngs::OsRng};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    time::timeout,
};
use url::Url;
use uuid::Uuid;

const KEYRING_SERVICE: &str = "com.virex.browser";
const KEYRING_ACCOUNT: &str = "cloud-sync-session";
const LOCAL_SYNC_FILE: &str = "sync-data.json";
const MAX_LOCAL_SYNC_BYTES: usize = 20 * 1024 * 1024;
const MAX_GROUP_BYTES: usize = 5 * 1024 * 1024;
const ALLOWED_GROUPS: [&str; 5] = ["bookmarks", "history", "settings", "tabs", "downloads"];

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncAccount {
    pub email: String,
    pub name: String,
    pub picture_url: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GoogleTokenResponse {
    id_token: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackendLoginResponse {
    session_token: String,
    account: SyncAccount,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncSnapshot {
    pub revision: i64,
    pub updated_at: String,
    pub data: Value,
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum SyncWriteResult {
    Applied { snapshot: SyncSnapshot },
    Conflict { snapshot: SyncSnapshot },
}

#[tauri::command]
pub fn load_local_sync_data(app: AppHandle) -> Result<Value, String> {
    let path = local_sync_path(&app)?;
    match std::fs::read(&path) {
        Ok(bytes) => {
            if bytes.len() > MAX_LOCAL_SYNC_BYTES {
                return Err("Dữ liệu đồng bộ trên thiết bị vượt quá giới hạn.".to_string());
            }
            serde_json::from_slice(&bytes)
                .map_err(|error| format!("Không thể đọc dữ liệu đồng bộ trên thiết bị: {error}"))
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            Ok(serde_json::json!({ "version": 1 }))
        }
        Err(error) => Err(format!(
            "Không thể mở dữ liệu đồng bộ trên thiết bị: {error}"
        )),
    }
}

#[tauri::command]
pub fn save_local_sync_data(app: AppHandle, data: Value) -> Result<(), String> {
    let bytes = serde_json::to_vec(&data)
        .map_err(|error| format!("Không thể mã hóa dữ liệu đồng bộ trên thiết bị: {error}"))?;
    if bytes.len() > MAX_LOCAL_SYNC_BYTES {
        return Err("Dữ liệu đồng bộ trên thiết bị vượt quá giới hạn 20 MiB.".to_string());
    }

    let path = local_sync_path(&app)?;
    let parent = path
        .parent()
        .ok_or_else(|| "Không xác định được thư mục dữ liệu của VIREX.".to_string())?;
    std::fs::create_dir_all(parent)
        .map_err(|error| format!("Không thể tạo thư mục dữ liệu của VIREX: {error}"))?;
    AtomicFile::new(&path, AllowOverwrite)
        .write(|file| file.write_all(&bytes))
        .map_err(|error| format!("Không thể lưu dữ liệu đồng bộ trên thiết bị: {error}"))
}

fn local_sync_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|directory| directory.join(LOCAL_SYNC_FILE))
        .map_err(|error| format!("Không thể xác định thư mục dữ liệu của VIREX: {error}"))
}

#[tauri::command]
pub async fn get_sync_account(backend_url: String) -> Result<Option<SyncAccount>, String> {
    let Some(token) = read_session_token()? else {
        return Ok(None);
    };
    let backend_url = validate_backend_url(&backend_url)?;
    let response = http_client()?
        .get(format!("{backend_url}/v1/auth/me"))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|error| format!("Không thể kết nối VIREX Sync: {error}"))?;
    if response.status() == reqwest::StatusCode::UNAUTHORIZED {
        delete_session_token()?;
        return Err("Phiên VIREX đã hết hạn hoặc bị thu hồi. Hãy đăng nhập lại.".to_string());
    }
    response
        .error_for_status()
        .map_err(|error| format!("Không thể tải thông tin tài khoản VIREX: {error}"))?
        .json::<SyncAccount>()
        .await
        .map(Some)
        .map_err(|error| format!("Phản hồi tài khoản VIREX không hợp lệ: {error}"))
}

#[tauri::command]
pub async fn login_google(
    app: AppHandle,
    client_id: String,
    backend_url: String,
) -> Result<SyncAccount, String> {
    if client_id.trim().is_empty() || client_id.len() > 512 {
        return Err("Google OAuth Client ID chưa được cấu hình.".to_string());
    }
    let backend_url = validate_backend_url(&backend_url)?;

    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|error| format!("Không thể mở callback OAuth cục bộ: {error}"))?;
    let redirect_uri = format!(
        "http://127.0.0.1:{}/oauth2/callback",
        listener
            .local_addr()
            .map_err(|error| format!("Không thể đọc cổng callback OAuth: {error}"))?
            .port()
    );

    let mut verifier_bytes = [0_u8; 32];
    OsRng.fill_bytes(&mut verifier_bytes);
    let code_verifier = URL_SAFE_NO_PAD.encode(verifier_bytes);
    let code_challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(code_verifier.as_bytes()));
    let state = Uuid::new_v4().to_string();
    let nonce = Uuid::new_v4().to_string();
    let mut authorization_url = Url::parse("https://accounts.google.com/o/oauth2/v2/auth")
        .map_err(|error| format!("Không thể tạo URL đăng nhập Google: {error}"))?;
    authorization_url
        .query_pairs_mut()
        .append_pair("client_id", client_id.trim())
        .append_pair("redirect_uri", &redirect_uri)
        .append_pair("response_type", "code")
        .append_pair("scope", "openid email profile")
        .append_pair("code_challenge", &code_challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", &state)
        .append_pair("nonce", &nonce)
        .append_pair("prompt", "select_account");

    app.opener()
        .open_url(authorization_url.to_string(), None::<&str>)
        .map_err(|error| format!("Không thể mở trình duyệt để đăng nhập Google: {error}"))?;

    let code = timeout(
        Duration::from_secs(300),
        receive_oauth_code(listener, state),
    )
    .await
    .map_err(|_| "Đăng nhập Google đã hết thời gian chờ.".to_string())??;

    let client = http_client()?;
    let tokens = client
        .post("https://oauth2.googleapis.com/token")
        .form(&[
            ("client_id", client_id.trim()),
            ("code", code.as_str()),
            ("code_verifier", code_verifier.as_str()),
            ("grant_type", "authorization_code"),
            ("redirect_uri", redirect_uri.as_str()),
        ])
        .send()
        .await
        .map_err(|error| format!("Không thể đổi mã OAuth từ Google: {error}"))?
        .error_for_status()
        .map_err(|error| format!("Google từ chối mã OAuth: {error}"))?
        .json::<GoogleTokenResponse>()
        .await
        .map_err(|error| format!("Phản hồi OAuth của Google không hợp lệ: {error}"))?;

    let response = client
        .post(format!("{backend_url}/v1/auth/google"))
        .json(&serde_json::json!({
            "idToken": tokens.id_token,
            "nonce": nonce,
        }))
        .send()
        .await
        .map_err(|error| format!("Không thể xác minh tài khoản với VIREX Sync: {error}"))?
        .error_for_status()
        .map_err(|error| format!("VIREX Sync từ chối xác minh tài khoản: {error}"))?
        .json::<BackendLoginResponse>()
        .await
        .map_err(|error| format!("Phản hồi xác thực VIREX không hợp lệ: {error}"))?;

    if response.session_token.len() < 32 {
        return Err("VIREX Sync trả về phiên không hợp lệ.".to_string());
    }
    write_session_token(&response.session_token)?;
    Ok(response.account)
}

async fn receive_oauth_code(
    listener: TcpListener,
    expected_state: String,
) -> Result<String, String> {
    let (mut stream, _) = listener
        .accept()
        .await
        .map_err(|error| format!("Không nhận được callback OAuth: {error}"))?;
    let request = read_http_request(&mut stream).await?;
    let result = parse_oauth_callback(&request, &expected_state);
    let (status, body) = match &result {
        Ok(_) => (
            "200 OK",
            "Đăng nhập hoàn tất. Bạn có thể quay lại VIREX Browser.",
        ),
        Err(_) => (
            "400 Bad Request",
            "Đăng nhập thất bại. Hãy quay lại VIREX Browser.",
        ),
    };
    let response = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    stream
        .write_all(response.as_bytes())
        .await
        .map_err(|error| format!("Không thể hoàn tất callback OAuth: {error}"))?;
    result
}

async fn read_http_request(stream: &mut TcpStream) -> Result<String, String> {
    let mut request = Vec::new();
    let mut chunk = [0_u8; 1024];
    while request.len() <= 8192 {
        let count = stream
            .read(&mut chunk)
            .await
            .map_err(|error| format!("Không thể đọc callback OAuth: {error}"))?;
        if count == 0 {
            break;
        }
        request.extend_from_slice(&chunk[..count]);
        if request.windows(4).any(|window| window == b"\r\n\r\n") {
            return String::from_utf8(request)
                .map_err(|error| format!("Callback OAuth không phải UTF-8: {error}"));
        }
    }
    Err("Callback OAuth vượt quá giới hạn kích thước.".to_string())
}

fn parse_oauth_callback(request: &str, expected_state: &str) -> Result<String, String> {
    let target = request
        .lines()
        .next()
        .and_then(|line| line.strip_prefix("GET "))
        .and_then(|line| line.split_whitespace().next())
        .ok_or_else(|| "Yêu cầu callback OAuth không hợp lệ.".to_string())?;
    let callback = Url::parse(&format!("http://127.0.0.1{target}"))
        .map_err(|error| format!("URL callback OAuth không hợp lệ: {error}"))?;
    if callback.path() != "/oauth2/callback" {
        return Err("Đường dẫn callback OAuth không hợp lệ.".to_string());
    }
    let params = callback
        .query_pairs()
        .collect::<std::collections::HashMap<_, _>>();
    if params.get("state").map(|value| value.as_ref()) != Some(expected_state) {
        return Err("Trạng thái OAuth không khớp.".to_string());
    }
    if let Some(error) = params.get("error") {
        return Err(format!("Google không hoàn tất đăng nhập: {error}"));
    }
    params
        .get("code")
        .filter(|code| !code.is_empty() && code.len() <= 4096)
        .map(|code| code.to_string())
        .ok_or_else(|| "Google không trả về mã OAuth.".to_string())
}

#[tauri::command]
pub async fn logout_google(backend_url: String) -> Result<(), String> {
    let token = read_session_token()?;
    let Some(token) = token else {
        return Ok(());
    };
    let backend_url = validate_backend_url(&backend_url)?;
    let client = http_client()?;
    let response = client
        .post(format!("{backend_url}/v1/auth/logout"))
        .bearer_auth(&token)
        .send()
        .await;
    delete_session_token()?;
    match response {
        Ok(response)
            if response.status().is_success()
                || response.status() == reqwest::StatusCode::UNAUTHORIZED =>
        {
            Ok(())
        }
        Ok(response) => Err(format!(
            "Đã đăng xuất khỏi thiết bị này nhưng máy chủ chưa xác nhận thu hồi phiên (HTTP {}).",
            response.status()
        )),
        Err(error) => Err(format!(
            "Đã xóa phiên khỏi thiết bị này; không thể xác nhận thu hồi phiên trên máy chủ: {error}"
        )),
    }
}

#[tauri::command]
pub async fn delete_virex_account(backend_url: String) -> Result<(), String> {
    let token =
        read_session_token()?.ok_or_else(|| "Bạn chưa đăng nhập VIREX Account.".to_string())?;
    let backend_url = validate_backend_url(&backend_url)?;
    http_client()?
        .delete(format!("{backend_url}/v1/account"))
        .bearer_auth(&token)
        .send()
        .await
        .map_err(|error| format!("Không thể yêu cầu xóa tài khoản: {error}"))?
        .error_for_status()
        .map_err(|error| format!("Máy chủ chưa xóa được tài khoản: {error}"))?;
    delete_session_token()
}

#[tauri::command]
pub async fn fetch_sync_groups(
    backend_url: String,
    groups: Vec<String>,
) -> Result<std::collections::BTreeMap<String, SyncSnapshot>, String> {
    validate_groups(&groups)?;
    let token = require_session_token()?;
    let backend_url = validate_backend_url(&backend_url)?;
    let response = http_client()?
        .get(format!("{backend_url}/v1/sync"))
        .query(&[("groups", groups.join(","))])
        .bearer_auth(token)
        .send()
        .await
        .map_err(|error| format!("Không thể tải dữ liệu từ VIREX Sync: {error}"))?
        .error_for_status()
        .map_err(|error| format!("VIREX Sync từ chối tải dữ liệu: {error}"))?;
    response
        .json()
        .await
        .map_err(|error| format!("Dữ liệu VIREX Sync không hợp lệ: {error}"))
}

#[tauri::command]
pub async fn write_sync_group(
    backend_url: String,
    group: String,
    base_revision: i64,
    data: Value,
) -> Result<SyncWriteResult, String> {
    validate_groups(std::slice::from_ref(&group))?;
    let bytes = serde_json::to_vec(&data)
        .map_err(|error| format!("Không thể mã hóa nhóm đồng bộ: {error}"))?;
    if bytes.len() > MAX_GROUP_BYTES {
        return Err("Nhóm dữ liệu đồng bộ vượt quá giới hạn 5 MiB.".to_string());
    }
    let token = require_session_token()?;
    let backend_url = validate_backend_url(&backend_url)?;
    let response = http_client()?
        .put(format!("{backend_url}/v1/sync/{group}"))
        .bearer_auth(token)
        .json(&serde_json::json!({ "baseRevision": base_revision, "data": data }))
        .send()
        .await
        .map_err(|error| format!("Không thể gửi dữ liệu tới VIREX Sync: {error}"))?;

    if response.status() == reqwest::StatusCode::CONFLICT {
        let conflict = response
            .json::<serde_json::Value>()
            .await
            .map_err(|error| format!("Phản hồi xung đột VIREX không hợp lệ: {error}"))?;
        let snapshot = serde_json::from_value(
            conflict
                .get("snapshot")
                .cloned()
                .ok_or_else(|| "VIREX Sync không trả về snapshot xung đột.".to_string())?,
        )
        .map_err(|error| format!("Snapshot xung đột không hợp lệ: {error}"))?;
        return Ok(SyncWriteResult::Conflict { snapshot });
    }

    let snapshot = response
        .error_for_status()
        .map_err(|error| format!("VIREX Sync từ chối lưu dữ liệu: {error}"))?
        .json::<SyncSnapshot>()
        .await
        .map_err(|error| format!("Phản hồi lưu VIREX Sync không hợp lệ: {error}"))?;
    Ok(SyncWriteResult::Applied { snapshot })
}

fn validate_groups(groups: &[String]) -> Result<(), String> {
    if groups
        .iter()
        .any(|group| !ALLOWED_GROUPS.contains(&group.as_str()))
    {
        return Err("Nhóm dữ liệu đồng bộ không hợp lệ.".to_string());
    }
    Ok(())
}

fn http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|error| format!("Không thể khởi tạo kết nối VIREX Sync: {error}"))
}

fn validate_backend_url(value: &str) -> Result<String, String> {
    let value = value.trim().trim_end_matches('/');
    let parsed =
        Url::parse(value).map_err(|error| format!("VIREX Sync URL không hợp lệ: {error}"))?;
    let is_local_http = parsed.scheme() == "http"
        && parsed.host_str().is_some_and(|host| {
            host == "localhost" || host.parse::<IpAddr>().is_ok_and(|ip| ip.is_loopback())
        });
    if (parsed.scheme() != "https" && !is_local_http)
        || parsed.host_str().is_none()
        || parsed.username() != ""
        || parsed.password().is_some()
        || parsed.path() != "/"
        || parsed.query().is_some()
        || parsed.fragment().is_some()
    {
        return Err("VIREX Sync phải dùng HTTPS (HTTP chỉ được phép trên localhost).".to_string());
    }
    Ok(value.to_string())
}

fn session_entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
        .map_err(|error| format!("Không thể truy cập kho thông tin bảo mật của Windows: {error}"))
}

fn read_session_token() -> Result<Option<String>, String> {
    match session_entry()?.get_password() {
        Ok(token) => Ok(Some(token)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(format!("Không thể đọc phiên VIREX an toàn: {error}")),
    }
}

fn require_session_token() -> Result<String, String> {
    read_session_token()?.ok_or_else(|| "Hãy đăng nhập VIREX Account trước.".to_string())
}

fn write_session_token(token: &str) -> Result<(), String> {
    session_entry()?.set_password(token).map_err(|error| {
        format!("Không thể lưu phiên an toàn trong Windows Credential Manager: {error}")
    })
}

fn delete_session_token() -> Result<(), String> {
    match session_entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(format!(
            "Không thể xóa phiên VIREX khỏi Windows Credential Manager: {error}"
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn oauth_callback_requires_matching_state_and_expected_path() {
        let valid =
            "GET /oauth2/callback?code=abc&state=state-1 HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n";
        assert_eq!(parse_oauth_callback(valid, "state-1").unwrap(), "abc");
        assert!(parse_oauth_callback(valid, "state-2").is_err());
        assert!(
            parse_oauth_callback(
                "GET /other?code=abc&state=state-1 HTTP/1.1\r\n\r\n",
                "state-1"
            )
            .is_err()
        );
    }

    #[test]
    fn sync_groups_are_allowlisted_and_backend_url_requires_tls() {
        assert!(validate_groups(&["bookmarks".into(), "history".into()]).is_ok());
        assert!(validate_groups(&["tokens".into()]).is_err());
        assert!(validate_backend_url("https://sync.example.test").is_ok());
        assert!(validate_backend_url("http://127.0.0.1:3030").is_ok());
        assert!(validate_backend_url("http://sync.example.test").is_err());
        assert!(validate_backend_url("https://user:pass@sync.example.test").is_err());
    }
}
