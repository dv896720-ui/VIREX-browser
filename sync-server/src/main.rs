use std::{env, net::SocketAddr, time::Duration};

use aes_gcm::{
    Aes256Gcm, KeyInit, Nonce,
    aead::{Aead, OsRng, rand_core::RngCore},
};
use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{delete, get, post, put},
};
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header, jwk::JwkSet};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use sqlx::{PgPool, postgres::PgPoolOptions};
use tower_http::{
    cors::{AllowOrigin, CorsLayer},
    trace::TraceLayer,
};

const MAX_GROUP_BYTES: usize = 5 * 1024 * 1024;
const SYNC_GROUPS: [&str; 5] = ["bookmarks", "history", "settings", "tabs", "downloads"];

#[derive(Clone)]
struct AppState {
    pool: PgPool,
    http: reqwest::Client,
    google_client_id: String,
    encryption_key: [u8; 32],
    session_days: i64,
}

#[derive(Debug)]
struct ApiError {
    status: StatusCode,
    message: String,
}

impl ApiError {
    fn new(status: StatusCode, message: impl Into<String>) -> Self {
        Self {
            status,
            message: message.into(),
        }
    }

    fn internal() -> Self {
        Self::new(StatusCode::INTERNAL_SERVER_ERROR, "Internal server error")
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (
            self.status,
            Json(ErrorBody {
                error: self.message,
            }),
        )
            .into_response()
    }
}

#[derive(Serialize)]
struct ErrorBody {
    error: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GoogleLoginRequest {
    id_token: String,
    nonce: String,
}

#[derive(Deserialize)]
struct GoogleClaims {
    iss: String,
    sub: String,
    aud: String,
    exp: usize,
    nonce: Option<String>,
    email: String,
    email_verified: bool,
    name: Option<String>,
    picture: Option<String>,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Account {
    email: String,
    name: String,
    picture_url: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LoginResponse {
    session_token: String,
    expires_at: DateTime<Utc>,
    account: Account,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncSnapshot {
    revision: i64,
    updated_at: DateTime<Utc>,
    data: Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncWrite {
    base_revision: i64,
    data: Value,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncConflict {
    conflict: bool,
    snapshot: SyncSnapshot,
}

#[derive(Deserialize)]
struct SyncQuery {
    groups: Option<String>,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            env::var("RUST_LOG")
                .unwrap_or_else(|_| "virex_sync_server=info,tower_http=info".into()),
        )
        .init();

    let database_url = required_env("DATABASE_URL")?;
    let google_client_id = required_env("VIREX_GOOGLE_CLIENT_ID")?;
    let encryption_key = decode_encryption_key(&required_env("VIREX_DATA_ENCRYPTION_KEY")?)?;
    let session_days = env::var("VIREX_SESSION_DAYS")
        .unwrap_or_else(|_| "30".into())
        .parse::<i64>()?;
    if !(1..=90).contains(&session_days) {
        return Err("VIREX_SESSION_DAYS must be between 1 and 90".into());
    }

    let pool = PgPoolOptions::new()
        .max_connections(10)
        .connect(&database_url)
        .await?;
    sqlx::migrate!("./migrations").run(&pool).await?;

    let state = AppState {
        pool,
        http: reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(5))
            .timeout(Duration::from_secs(15))
            .build()?,
        google_client_id,
        encryption_key,
        session_days,
    };

    let app = Router::new()
        .route("/health", get(health))
        .route("/v1/auth/google", post(login_google))
        .route("/v1/auth/me", get(current_account))
        .route("/v1/auth/logout", post(logout))
        .route("/v1/account", delete(delete_account))
        .route("/v1/sync", get(read_sync_groups))
        .route("/v1/sync/{group}", put(write_sync_group))
        .with_state(state)
        .layer(cors_layer())
        .layer(TraceLayer::new_for_http());

    let bind = env::var("VIREX_BIND").unwrap_or_else(|_| "127.0.0.1:3030".into());
    let address: SocketAddr = bind.parse()?;
    let listener = tokio::net::TcpListener::bind(address).await?;
    tracing::info!("VIREX Sync API listening on {address}");
    axum::serve(listener, app).await?;
    Ok(())
}

fn required_env(name: &str) -> Result<String, Box<dyn std::error::Error>> {
    env::var(name).map_err(|_| format!("Required environment variable {name} is missing").into())
}

fn decode_encryption_key(value: &str) -> Result<[u8; 32], Box<dyn std::error::Error>> {
    let decoded = base64::engine::general_purpose::STANDARD.decode(value)?;
    let key: [u8; 32] = decoded
        .try_into()
        .map_err(|_| "VIREX_DATA_ENCRYPTION_KEY must decode to exactly 32 bytes")?;
    Ok(key)
}

fn cors_layer() -> CorsLayer {
    let configured = env::var("VIREX_CORS_ORIGINS").unwrap_or_else(|_| {
        "http://tauri.localhost,https://tauri.localhost,http://localhost:1420".into()
    });
    let origins = configured
        .split(',')
        .filter_map(|origin| HeaderValue::from_str(origin.trim()).ok())
        .collect::<Vec<_>>();

    CorsLayer::new()
        .allow_origin(AllowOrigin::list(origins))
        .allow_methods([Method::GET, Method::POST, Method::PUT, Method::DELETE])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE])
}

async fn health() -> &'static str {
    "ok"
}

async fn login_google(
    State(state): State<AppState>,
    Json(request): Json<GoogleLoginRequest>,
) -> Result<Json<LoginResponse>, ApiError> {
    if request.id_token.len() > 16_384 || request.nonce.len() > 256 || request.nonce.is_empty() {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "Invalid Google credential",
        ));
    }
    let claims = verify_google_id_token(&state, &request.id_token, &request.nonce).await?;
    let name = claims
        .name
        .filter(|name| !name.trim().is_empty())
        .unwrap_or_else(|| claims.email.clone());
    let picture_url = claims.picture.filter(|url| url.starts_with("https://"));
    let account = Account {
        email: claims.email,
        name,
        picture_url,
    };
    let account_json = serde_json::to_vec(&account).map_err(|error| {
        tracing::error!("Failed to serialize verified account profile: {error}");
        ApiError::internal()
    })?;
    let (profile_nonce, profile_ciphertext) = encrypt_data(&state.encryption_key, &account_json)?;

    sqlx::query(
        "INSERT INTO accounts (google_sub, profile_nonce, profile_ciphertext) \
         VALUES ($1, $2, $3) \
         ON CONFLICT (google_sub) DO UPDATE SET profile_nonce = EXCLUDED.profile_nonce, \
         profile_ciphertext = EXCLUDED.profile_ciphertext, updated_at = now()",
    )
    .bind(&claims.sub)
    .bind(profile_nonce)
    .bind(profile_ciphertext)
    .execute(&state.pool)
    .await
    .map_err(|error| {
        tracing::error!("Failed to persist Google account: {error}");
        ApiError::internal()
    })?;

    let session_token = new_session_token();
    let expires_at = Utc::now() + ChronoDuration::days(state.session_days);
    sqlx::query("INSERT INTO sessions (token_hash, google_sub, expires_at) VALUES ($1, $2, $3)")
        .bind(hash_session_token(&session_token))
        .bind(&claims.sub)
        .bind(expires_at)
        .execute(&state.pool)
        .await
        .map_err(|error| {
            tracing::error!("Failed to create VIREX session: {error}");
            ApiError::internal()
        })?;

    Ok(Json(LoginResponse {
        session_token,
        expires_at,
        account,
    }))
}

async fn verify_google_id_token(
    state: &AppState,
    token: &str,
    expected_nonce: &str,
) -> Result<GoogleClaims, ApiError> {
    let header = decode_header(token)
        .map_err(|_| ApiError::new(StatusCode::UNAUTHORIZED, "Invalid Google ID token"))?;
    if header.alg != Algorithm::RS256 {
        return Err(ApiError::new(
            StatusCode::UNAUTHORIZED,
            "Unsupported Google ID token algorithm",
        ));
    }
    let key_id = header.kid.ok_or_else(|| {
        ApiError::new(
            StatusCode::UNAUTHORIZED,
            "Google ID token has no signing key identifier",
        )
    })?;
    let jwks: JwkSet = state
        .http
        .get("https://www.googleapis.com/oauth2/v3/certs")
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|error| {
            tracing::error!("Unable to fetch Google's public signing keys: {error}");
            ApiError::new(
                StatusCode::BAD_GATEWAY,
                "Unable to verify Google identity right now",
            )
        })?
        .json()
        .await
        .map_err(|error| {
            tracing::error!("Invalid Google JWKS response: {error}");
            ApiError::new(
                StatusCode::BAD_GATEWAY,
                "Unable to verify Google identity right now",
            )
        })?;
    let jwk = jwks
        .keys
        .iter()
        .find(|key| key.common.key_id.as_deref() == Some(&key_id))
        .ok_or_else(|| {
            ApiError::new(StatusCode::UNAUTHORIZED, "Google signing key was not found")
        })?;
    let decoding_key = DecodingKey::from_jwk(jwk)
        .map_err(|_| ApiError::new(StatusCode::UNAUTHORIZED, "Invalid Google signing key"))?;

    let mut validation = Validation::new(Algorithm::RS256);
    validation.set_issuer(&["https://accounts.google.com", "accounts.google.com"]);
    validation.set_audience(&[state.google_client_id.as_str()]);
    let claims = decode::<GoogleClaims>(token, &decoding_key, &validation)
        .map_err(|_| {
            ApiError::new(
                StatusCode::UNAUTHORIZED,
                "Google ID token verification failed",
            )
        })?
        .claims;
    if claims.sub.is_empty()
        || (claims.iss != "https://accounts.google.com" && claims.iss != "accounts.google.com")
        || claims.aud != state.google_client_id
        || claims.nonce.as_deref() != Some(expected_nonce)
        || !claims.email_verified
        || claims.email.is_empty()
        || claims.exp <= Utc::now().timestamp() as usize
    {
        return Err(ApiError::new(
            StatusCode::UNAUTHORIZED,
            "Google account claims are invalid",
        ));
    }
    Ok(claims)
}

async fn current_account(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Account>, ApiError> {
    let google_sub = authenticate(&state, &headers).await?;
    let profile = sqlx::query_as::<_, (Vec<u8>, Vec<u8>)>(
        "SELECT profile_nonce, profile_ciphertext FROM accounts WHERE google_sub = $1",
    )
    .bind(google_sub)
    .fetch_one(&state.pool)
    .await
    .map_err(|error| {
        tracing::error!("Failed to read VIREX account: {error}");
        ApiError::internal()
    })?;
    let profile = decrypt_data(&state.encryption_key, &profile.0, &profile.1)?;
    serde_json::from_value(profile).map(Json).map_err(|error| {
        tracing::error!("Stored account profile is invalid: {error}");
        ApiError::internal()
    })
}

async fn logout(State(state): State<AppState>, headers: HeaderMap) -> Result<StatusCode, ApiError> {
    let token = bearer_token(&headers)?;
    sqlx::query("DELETE FROM sessions WHERE token_hash = $1")
        .bind(hash_session_token(token))
        .execute(&state.pool)
        .await
        .map_err(|error| {
            tracing::error!("Failed to revoke VIREX session: {error}");
            ApiError::internal()
        })?;
    Ok(StatusCode::NO_CONTENT)
}

async fn delete_account(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<StatusCode, ApiError> {
    let google_sub = authenticate(&state, &headers).await?;
    sqlx::query("DELETE FROM accounts WHERE google_sub = $1")
        .bind(google_sub)
        .execute(&state.pool)
        .await
        .map_err(|error| {
            tracing::error!("Failed to delete VIREX account: {error}");
            ApiError::internal()
        })?;
    Ok(StatusCode::NO_CONTENT)
}

async fn read_sync_groups(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<SyncQuery>,
) -> Result<Json<std::collections::BTreeMap<String, SyncSnapshot>>, ApiError> {
    let google_sub = authenticate(&state, &headers).await?;
    let selected = match query.groups {
        Some(groups) => groups
            .split(',')
            .map(|group| group.trim().to_owned())
            .collect::<Vec<_>>(),
        None => SYNC_GROUPS
            .iter()
            .map(|group| (*group).to_owned())
            .collect(),
    };
    if selected
        .iter()
        .any(|group| !SYNC_GROUPS.contains(&group.as_str()))
    {
        return Err(ApiError::new(StatusCode::BAD_REQUEST, "Unknown sync group"));
    }
    let rows = sqlx::query_as::<_, (String, i64, Vec<u8>, Vec<u8>, DateTime<Utc>)>(
        "SELECT group_name, revision, nonce, ciphertext, updated_at FROM sync_records \
         WHERE google_sub = $1 AND group_name = ANY($2)",
    )
    .bind(google_sub)
    .bind(&selected)
    .fetch_all(&state.pool)
    .await
    .map_err(|error| {
        tracing::error!("Failed to read sync data: {error}");
        ApiError::internal()
    })?;
    let mut snapshots = std::collections::BTreeMap::new();
    for (group, revision, nonce, ciphertext, updated_at) in rows {
        let data = decrypt_data(&state.encryption_key, &nonce, &ciphertext)?;
        snapshots.insert(
            group,
            SyncSnapshot {
                revision,
                updated_at,
                data,
            },
        );
    }
    Ok(Json(snapshots))
}

async fn write_sync_group(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(group): Path<String>,
    Json(write): Json<SyncWrite>,
) -> Result<Response, ApiError> {
    let google_sub = authenticate(&state, &headers).await?;
    if !SYNC_GROUPS.contains(&group.as_str()) || write.base_revision < 0 {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "Invalid sync group or revision",
        ));
    }
    let bytes = serde_json::to_vec(&write.data)
        .map_err(|_| ApiError::new(StatusCode::BAD_REQUEST, "Sync data is not valid JSON"))?;
    if bytes.len() > MAX_GROUP_BYTES {
        return Err(ApiError::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "Sync group exceeds 5 MiB",
        ));
    }
    let (nonce, ciphertext) = encrypt_data(&state.encryption_key, &bytes)?;

    let updated = sqlx::query_as::<_, (i64, DateTime<Utc>)>(
        "INSERT INTO sync_records (google_sub, group_name, revision, nonce, ciphertext) \
         VALUES ($1, $2, 1, $3, $4) \
         ON CONFLICT (google_sub, group_name) DO UPDATE SET \
         revision = sync_records.revision + 1, nonce = EXCLUDED.nonce, \
         ciphertext = EXCLUDED.ciphertext, updated_at = now() \
         WHERE sync_records.revision = $5 RETURNING revision, updated_at",
    )
    .bind(&google_sub)
    .bind(&group)
    .bind(nonce)
    .bind(ciphertext)
    .bind(write.base_revision)
    .fetch_optional(&state.pool)
    .await
    .map_err(|error| {
        tracing::error!("Failed to write sync data: {error}");
        ApiError::internal()
    })?;

    if let Some((revision, updated_at)) = updated {
        return Ok((
            StatusCode::OK,
            Json(SyncSnapshot {
                revision,
                updated_at,
                data: write.data,
            }),
        )
            .into_response());
    }

    let current = load_sync_group(&state, &google_sub, &group)
        .await?
        .ok_or_else(|| ApiError::internal())?;
    Ok((
        StatusCode::CONFLICT,
        Json(SyncConflict {
            conflict: true,
            snapshot: current,
        }),
    )
        .into_response())
}

async fn load_sync_group(
    state: &AppState,
    google_sub: &str,
    group: &str,
) -> Result<Option<SyncSnapshot>, ApiError> {
    let row = sqlx::query_as::<_, (i64, Vec<u8>, Vec<u8>, DateTime<Utc>)>(
        "SELECT revision, nonce, ciphertext, updated_at FROM sync_records \
         WHERE google_sub = $1 AND group_name = $2",
    )
    .bind(google_sub)
    .bind(group)
    .fetch_optional(&state.pool)
    .await
    .map_err(|error| {
        tracing::error!("Failed to load conflicted sync data: {error}");
        ApiError::internal()
    })?;
    row.map(|(revision, nonce, ciphertext, updated_at)| {
        Ok(SyncSnapshot {
            revision,
            updated_at,
            data: decrypt_data(&state.encryption_key, &nonce, &ciphertext)?,
        })
    })
    .transpose()
}

async fn authenticate(state: &AppState, headers: &HeaderMap) -> Result<String, ApiError> {
    let token = bearer_token(headers)?;
    let google_sub = sqlx::query_scalar::<_, String>(
        "SELECT google_sub FROM sessions WHERE token_hash = $1 AND expires_at > now()",
    )
    .bind(hash_session_token(token))
    .fetch_optional(&state.pool)
    .await
    .map_err(|error| {
        tracing::error!("Failed to authenticate VIREX session: {error}");
        ApiError::internal()
    })?
    .ok_or_else(|| ApiError::new(StatusCode::UNAUTHORIZED, "VIREX session expired or revoked"))?;
    Ok(google_sub)
}

fn bearer_token(headers: &HeaderMap) -> Result<&str, ApiError> {
    headers
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
        .filter(|value| !value.is_empty() && value.len() <= 256)
        .ok_or_else(|| ApiError::new(StatusCode::UNAUTHORIZED, "A VIREX session is required"))
}

fn new_session_token() -> String {
    let mut bytes = [0_u8; 32];
    OsRng.fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

fn hash_session_token(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}

fn encrypt_data(key: &[u8; 32], plaintext: &[u8]) -> Result<(Vec<u8>, Vec<u8>), ApiError> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| ApiError::internal())?;
    let mut nonce = [0_u8; 12];
    rand::rngs::OsRng.fill_bytes(&mut nonce);
    let ciphertext = cipher
        .encrypt(Nonce::from_slice(&nonce), plaintext)
        .map_err(|_| ApiError::internal())?;
    Ok((nonce.to_vec(), ciphertext))
}

fn decrypt_data(key: &[u8; 32], nonce: &[u8], ciphertext: &[u8]) -> Result<Value, ApiError> {
    let nonce: [u8; 12] = nonce.try_into().map_err(|_| ApiError::internal())?;
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| ApiError::internal())?;
    let plaintext = cipher
        .decrypt(Nonce::from_slice(&nonce), ciphertext)
        .map_err(|_| ApiError::internal())?;
    serde_json::from_slice(&plaintext).map_err(|_| ApiError::internal())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn session_tokens_are_url_safe_and_have_sufficient_length() {
        let token = new_session_token();
        assert_eq!(token.len(), 43);
        assert!(
            token
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
        );
        assert_ne!(
            hash_session_token(&token),
            hash_session_token("another-session")
        );
    }

    #[test]
    fn sync_payload_encryption_round_trips_and_uses_unique_nonces() {
        let key = [7_u8; 32];
        let payload = br#"{"records":[{"id":"bookmark-1"}]}"#;
        let (nonce_a, encrypted_a) = encrypt_data(&key, payload).unwrap();
        let (nonce_b, _) = encrypt_data(&key, payload).unwrap();

        assert_ne!(nonce_a, nonce_b);
        assert_ne!(encrypted_a, payload);
        assert_eq!(
            decrypt_data(&key, &nonce_a, &encrypted_a).unwrap(),
            serde_json::from_slice::<Value>(payload).unwrap()
        );
        assert!(decrypt_data(&[8_u8; 32], &nonce_a, &encrypted_a).is_err());
    }

    #[test]
    fn encryption_key_requires_exactly_32_decoded_bytes() {
        let valid = base64::engine::general_purpose::STANDARD.encode([1_u8; 32]);
        assert_eq!(decode_encryption_key(&valid).unwrap(), [1_u8; 32]);
        let invalid = base64::engine::general_purpose::STANDARD.encode([1_u8; 31]);
        assert!(decode_encryption_key(&invalid).is_err());
    }
}
