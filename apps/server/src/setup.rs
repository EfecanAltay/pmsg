use std::{
    path::{Path, PathBuf},
    sync::Arc,
    time::Duration,
};

use axum::{
    extract::State,
    http::StatusCode,
    response::{Html, IntoResponse},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use sqlx::{postgres::PgPoolOptions, PgPool, Row};
use tokio::{
    net::TcpListener,
    sync::{oneshot, Mutex},
};

use crate::config::Config;

const SETUP_HTML: &str = include_str!("setup.html");
const STATUS_HTML: &str = include_str!("status.html");

pub async fn active_status_page() -> Html<&'static str> {
    Html(STATUS_HTML)
}

#[derive(Debug, Deserialize)]
pub struct SetupPayload {
    pub host: String,
    pub port: u16,
    pub database: String,
    pub username: String,
    pub password: String,
    pub ssl_mode: String,
    #[serde(default = "default_create_if_missing")]
    pub create_if_missing: bool,
    pub jwt_secret: String,
    pub server_addr: String,
    pub cors_origin: String,
}

fn default_create_if_missing() -> bool {
    true
}

#[derive(Serialize)]
struct TestResponse {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    message: Option<String>,
}

#[derive(Serialize)]
struct ApplyResponse {
    ok: bool,
    message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    env_path: Option<String>,
}

type ReadySender = oneshot::Sender<(Config, PgPool)>;

#[derive(Clone)]
struct SetupState {
    done_tx: Arc<Mutex<Option<ReadySender>>>,
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char);
            }
            other => {
                out.push_str(&format!("%{other:02X}"));
            }
        }
    }
    out
}

fn validate_db_name(name: &str) -> Result<&str, String> {
    let trimmed = name.trim();
    let valid_start = trimmed
        .chars()
        .next()
        .is_some_and(|c| c.is_ascii_alphabetic() || c == '_');
    let valid_chars = trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');
    if !(1..=63).contains(&trimmed.len()) || !valid_start || !valid_chars {
        return Err(
            "Veritabanı adı harf veya '_' ile başlamalı, en fazla 63 karakter (harf, rakam, _, -) olmalıdır."
                .into(),
        );
    }
    Ok(trimmed)
}

fn build_database_url_for(p: &SetupPayload, db_override: Option<&str>) -> Result<String, String> {
    let host = p.host.trim();
    let db = match db_override {
        Some(override_name) => override_name,
        None => validate_db_name(&p.database)?,
    };
    let user = p.username.trim();
    if host.is_empty() || user.is_empty() {
        return Err("Host, veritabanı adı ve kullanıcı adı zorunludur.".into());
    }
    let ssl = match p.ssl_mode.as_str() {
        "disable" | "prefer" | "require" => p.ssl_mode.as_str(),
        _ => "disable",
    };
    Ok(format!(
        "postgres://{}:{}@{}:{}/{}?sslmode={}",
        percent_encode(user),
        percent_encode(&p.password),
        host,
        p.port,
        percent_encode(db),
        ssl
    ))
}

fn build_database_url(p: &SetupPayload) -> Result<String, String> {
    build_database_url_for(p, None)
}

/// Connects to the maintenance `postgres` database and creates the target database if missing.
/// Returns `Ok(true)` if the database was newly created, `Ok(false)` if it already existed.
async fn ensure_database_exists(p: &SetupPayload) -> Result<bool, String> {
    let db_name = validate_db_name(&p.database)?;
    let admin_url = build_database_url_for(p, Some("postgres"))?;
    let admin_pool = PgPoolOptions::new()
        .max_connections(1)
        .acquire_timeout(Duration::from_secs(5))
        .connect(&admin_url)
        .await
        .map_err(|err| format!("PostgreSQL sunucusuna (postgres) bağlanılamadı: {err}"))?;

    let exists: Option<i32> = sqlx::query_scalar("SELECT 1 FROM pg_database WHERE datname = $1")
        .bind(db_name)
        .fetch_optional(&admin_pool)
        .await
        .map_err(|err| format!("Veritabanı kontrolü başarısız: {err}"))?;

    let created = if exists.is_none() {
        // `db_name` is strictly validated by `validate_db_name` (alphanumeric, _, -).
        let create_sql = format!("CREATE DATABASE \"{db_name}\"");
        sqlx::query(&create_sql)
            .execute(&admin_pool)
            .await
            .map_err(|err| format!("'{db_name}' veritabanı oluşturulamadı: {err}"))?;
        true
    } else {
        false
    };

    admin_pool.close().await;
    Ok(created)
}

fn resolve_env_path() -> PathBuf {
    let workspace_server = Path::new("apps/server");
    if workspace_server.is_dir() {
        workspace_server.join(".env")
    } else {
        PathBuf::from(".env")
    }
}

fn write_env_file(path: &Path, config: &Config) -> Result<(), String> {
    let content = format!(
        "DATABASE_URL={}\nJWT_SECRET={}\nACCESS_TOKEN_TTL_SECS={}\nREFRESH_TOKEN_TTL_DAYS={}\nSERVER_ADDR={}\nCORS_ORIGIN={}\nRUST_LOG=pmsg_server=debug,tower_http=info\n",
        config.database_url,
        config.jwt_secret,
        config.access_token_ttl_secs,
        config.refresh_token_ttl_days,
        config.server_addr,
        config.cors_origin
    );
    std::fs::write(path, content).map_err(|e| format!(".env dosyası yazılamadı: {e}"))
}

async fn setup_page() -> Html<&'static str> {
    Html(SETUP_HTML)
}

async fn test_connection(Json(payload): Json<SetupPayload>) -> impl IntoResponse {
    let url = match build_database_url(&payload) {
        Ok(u) => u,
        Err(msg) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(TestResponse {
                    ok: false,
                    version: None,
                    message: Some(msg),
                }),
            );
        }
    };

    let pool = match PgPoolOptions::new()
        .max_connections(2)
        .acquire_timeout(Duration::from_secs(5))
        .connect(&url)
        .await
    {
        Ok(p) => p,
        Err(err) => {
            if payload.create_if_missing {
                if let Ok(admin_url) = build_database_url_for(&payload, Some("postgres")) {
                    if let Ok(admin_pool) = PgPoolOptions::new()
                        .max_connections(1)
                        .acquire_timeout(Duration::from_secs(5))
                        .connect(&admin_url)
                        .await
                    {
                        let version = sqlx::query("SELECT version()")
                            .fetch_one(&admin_pool)
                            .await
                            .ok()
                            .and_then(|r| r.try_get::<String, _>(0).ok())
                            .unwrap_or_else(|| "PostgreSQL".into());
                        admin_pool.close().await;
                        return (
                            StatusCode::OK,
                            Json(TestResponse {
                                ok: true,
                                version: Some(format!(
                                    "{version} — '{}' veritabanı henüz yok, kurulum sırasında otomatik oluşturulacak.",
                                    payload.database.trim()
                                )),
                                message: None,
                            }),
                        );
                    }
                }
            }
            return (
                StatusCode::BAD_REQUEST,
                Json(TestResponse {
                    ok: false,
                    version: None,
                    message: Some(format!("PostgreSQL bağlantısı kurulamadı: {err}")),
                }),
            );
        }
    };

    let version_res = sqlx::query("SELECT version()").fetch_one(&pool).await;
    pool.close().await;

    match version_res {
        Ok(row) => {
            let version: String = row.try_get(0).unwrap_or_else(|_| "PostgreSQL".into());
            (
                StatusCode::OK,
                Json(TestResponse {
                    ok: true,
                    version: Some(version),
                    message: None,
                }),
            )
        }
        Err(err) => (
            StatusCode::BAD_REQUEST,
            Json(TestResponse {
                ok: false,
                version: None,
                message: Some(format!("Sorgu başarısız: {err}")),
            }),
        ),
    }
}

async fn apply_setup(
    State(state): State<SetupState>,
    Json(payload): Json<SetupPayload>,
) -> impl IntoResponse {
    if payload.jwt_secret.trim().len() < 32 {
        return (
            StatusCode::BAD_REQUEST,
            Json(ApplyResponse {
                ok: false,
                message: "JWT_SECRET en az 32 karakter olmalıdır.".into(),
                env_path: None,
            }),
        );
    }

    let database_url = match build_database_url(&payload) {
        Ok(u) => u,
        Err(msg) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(ApplyResponse {
                    ok: false,
                    message: msg,
                    env_path: None,
                }),
            );
        }
    };

    let created_db = if payload.create_if_missing {
        match ensure_database_exists(&payload).await {
            Ok(created) => created,
            Err(msg) => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(ApplyResponse {
                        ok: false,
                        message: msg,
                        env_path: None,
                    }),
                );
            }
        }
    } else {
        false
    };

    let pool = match PgPoolOptions::new()
        .max_connections(20)
        .acquire_timeout(Duration::from_secs(5))
        .connect(&database_url)
        .await
    {
        Ok(p) => p,
        Err(err) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(ApplyResponse {
                    ok: false,
                    message: format!("PostgreSQL bağlantısı kurulamadı: {err}"),
                    env_path: None,
                }),
            );
        }
    };

    if let Err(err) = sqlx::migrate!("./migrations").run(&pool).await {
        pool.close().await;
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ApplyResponse {
                ok: false,
                message: format!("Tablo kurulumu (migration) başarısız: {err}"),
                env_path: None,
            }),
        );
    }

    let config = Config {
        database_url,
        jwt_secret: payload.jwt_secret.trim().to_owned(),
        access_token_ttl_secs: 900,
        refresh_token_ttl_days: 30,
        server_addr: if payload.server_addr.trim().is_empty() {
            "127.0.0.1:8080".into()
        } else {
            payload.server_addr.trim().to_owned()
        },
        cors_origin: if payload.cors_origin.trim().is_empty() {
            "http://127.0.0.1:5173".into()
        } else {
            payload.cors_origin.trim().to_owned()
        },
    };

    let env_path = resolve_env_path();
    if let Err(msg) = write_env_file(&env_path, &config) {
        pool.close().await;
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ApplyResponse {
                ok: false,
                message: msg,
                env_path: None,
            }),
        );
    }

    if let Some(tx) = state.done_tx.lock().await.take() {
        let _ = tx.send((config, pool));
    }

    let message = if created_db {
        format!(
            "'{}' veritabanı oluşturuldu, tablolar kuruldu ve .env kaydedildi.",
            payload.database.trim()
        )
    } else {
        "Veritabanı tabloları kuruldu ve .env kaydedildi.".into()
    };

    (
        StatusCode::OK,
        Json(ApplyResponse {
            ok: true,
            message,
            env_path: Some(env_path.display().to_string()),
        }),
    )
}

/// Runs the interactive web Setup Wizard until the database is configured and migrated.
pub async fn run_setup_wizard(bind_addr: &str) -> Option<(Config, PgPool)> {
    let (done_tx, done_rx) = oneshot::channel::<(Config, PgPool)>();
    let (shutdown_tx, shutdown_rx) = oneshot::channel::<()>();

    let state = SetupState {
        done_tx: Arc::new(Mutex::new(Some(done_tx))),
    };

    let app = Router::new()
        .route("/", get(setup_page))
        .route("/setup", get(setup_page))
        .route("/setup/test", post(test_connection))
        .route("/setup/apply", post(apply_setup))
        .with_state(state);

    let listener = match TcpListener::bind(bind_addr).await {
        Ok(l) => l,
        Err(err) => {
            tracing::error!(addr = %bind_addr, error = %err, "Kurulum sunucusu başlatılamadı");
            return None;
        }
    };

    tracing::warn!(
        url = %format!("http://{bind_addr}/setup"),
        "Sunucu KURULUM MODUNDA başlatıldı. Tarayıcıda açın"
    );

    let server_task = tokio::spawn(async move {
        let _ = axum::serve(listener, app)
            .with_graceful_shutdown(async move {
                let _ = shutdown_rx.await;
            })
            .await;
    });

    let result = tokio::select! {
        res = done_rx => res.ok(),
        _ = tokio::signal::ctrl_c() => None,
    };

    // Give the HTTP response a moment to flush before transitioning to the main API server.
    if result.is_some() {
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    let _ = shutdown_tx.send(());
    let _ = server_task.await;

    result
}
