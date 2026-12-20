#![cfg_attr(windows, windows_subsystem = "windows")]

#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::{
    path::{Path, PathBuf},
    process::Command,
    time::Duration,
};

use serde::{Deserialize, Serialize};
use sqlx::{postgres::PgPoolOptions, Row};
use tauri::{AppHandle, Emitter};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const SERVICE_NAME: &str = "PikoMessangerServer";
const SERVICE_DISPLAY: &str = "Piko Messanger Server";
const DEFAULT_INSTALL_DIR: &str = r"C:\pmsg-server";

#[cfg(has_embedded_server)]
const EMBEDDED_SERVER_EXE: &[u8] = include_bytes!(env!("EMBEDDED_SERVER_EXE"));

#[derive(Debug, Deserialize)]
struct SetupPayload {
    install_dir: String,
    host: String,
    port: u16,
    database: String,
    username: String,
    password: String,
    ssl_mode: String,
    create_if_missing: bool,
    jwt_secret: String,
    server_addr: String,
    cors_origin: String,
}

#[derive(Debug, Deserialize)]
struct UninstallPayload {
    install_dir: String,
    host: String,
    port: u16,
    database: String,
    username: String,
    password: String,
    ssl_mode: String,
    drop_database: bool,
    drop_tables: bool,
    remove_files: bool,
}

#[derive(Debug, Serialize)]
struct StatusResponse {
    service_state: String,
    embedded_ready: bool,
    install_dir: String,
    installed_dir: Option<String>,
    env_found: bool,
    saved_host: Option<String>,
    saved_port: Option<u16>,
    saved_database: Option<String>,
    saved_username: Option<String>,
    saved_server_addr: Option<String>,
    saved_cors_origin: Option<String>,
    saved_jwt_secret: Option<String>,
}

#[derive(Debug, Serialize)]
struct ActionResponse {
    ok: bool,
    message: String,
    service_state: String,
}

#[derive(Debug, Clone, Serialize)]
struct SetupLogEvent {
    level: &'static str,
    message: String,
}

fn emit_log(app: &AppHandle, level: &'static str, message: impl Into<String>) {
    let _ = app.emit(
        "setup-log",
        SetupLogEvent {
            level,
            message: message.into(),
        },
    );
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char);
            }
            other => out.push_str(&format!("%{other:02X}")),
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

fn validate_install_dir(raw: &str) -> Result<PathBuf, String> {
    let trimmed = raw.trim().trim_matches('"');
    if trimmed.is_empty() {
        return Err("Kurulum dizini boş olamaz.".into());
    }
    Ok(PathBuf::from(trimmed))
}

fn build_db_url(
    host: &str,
    port: u16,
    db: &str,
    user: &str,
    password: &str,
    ssl_mode: &str,
) -> Result<String, String> {
    let host = host.trim();
    let user = user.trim();
    if host.is_empty() || user.is_empty() || db.trim().is_empty() {
        return Err("Host, veritabanı adı ve kullanıcı adı zorunludur.".into());
    }
    let ssl = match ssl_mode {
        "disable" | "prefer" | "require" => ssl_mode,
        _ => "disable",
    };
    Ok(format!(
        "postgres://{}:{}@{}:{}/{}?sslmode={}",
        percent_encode(user),
        percent_encode(password),
        host,
        port,
        percent_encode(db.trim()),
        ssl
    ))
}

fn sc_command(args: &[&str]) -> Command {
    let mut cmd = Command::new("sc.exe");
    cmd.args(args);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

fn query_windows_service_state() -> String {
    let output = sc_command(&["query", SERVICE_NAME]).output();
    let Ok(out) = output else {
        return "not_installed".into();
    };
    if !out.status.success() {
        return "not_installed".into();
    }
    let text = String::from_utf8_lossy(&out.stdout).to_ascii_uppercase();
    if text.contains("RUNNING") {
        "running".into()
    } else if text.contains("STOPPED") {
        "stopped".into()
    } else if text.contains("START_PENDING") || text.contains("STOP_PENDING") {
        "pending".into()
    } else {
        "unknown".into()
    }
}

/// Reads the installed service binary folder from `sc.exe qc` if the service is already registered.
fn query_installed_dir() -> Option<PathBuf> {
    let out = sc_command(&["qc", SERVICE_NAME]).output().ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    for line in text.lines() {
        if let Some((_, rhs)) = line.split_once("BINARY_PATH_NAME") {
            let value = rhs.trim_start_matches([' ', ':']).trim();
            let exe_part = if let Some(stripped) = value.strip_prefix('"') {
                stripped.split('"').next().unwrap_or("")
            } else {
                value.split_whitespace().next().unwrap_or("")
            };
            if !exe_part.is_empty() {
                if let Some(parent) = Path::new(exe_part).parent() {
                    return Some(parent.to_path_buf());
                }
            }
        }
    }
    None
}

fn run_sc(args: &[&str]) -> Result<String, String> {
    let out = sc_command(args)
        .output()
        .map_err(|e| format!("sc.exe çalıştırılamadı: {e}"))?;
    let stdout = String::from_utf8_lossy(&out.stdout).trim().to_owned();
    let stderr = String::from_utf8_lossy(&out.stderr).trim().to_owned();
    if out.status.success() {
        Ok(stdout)
    } else {
        let code = out.status.code().unwrap_or(-1);
        if code == 5 || stdout.contains("Access is denied") || stderr.contains("Access is denied") {
            return Err(
                "Windows servisi işlemi için Yönetici (Administrator) yetkisi gerekiyor. pmsg-server-setup uygulamasını 'Yönetici olarak çalıştır' ile açın."
                    .into(),
            );
        }
        Err(format!("sc.exe hatası (kod {code}): {} {}", stdout, stderr))
    }
}

fn write_server_binary(target_exe: &Path) -> Result<(), String> {
    #[cfg(has_embedded_server)]
    {
        std::fs::write(target_exe, EMBEDDED_SERVER_EXE)
            .map_err(|e| format!("{} yazılamadı: {e}", target_exe.display()))?;
        Ok(())
    }

    #[cfg(not(has_embedded_server))]
    {
        for candidate in [
            "target/release/pmsg-server.exe",
            "target/debug/pmsg-server.exe",
            "pmsg-server.exe",
        ] {
            let src = Path::new(candidate);
            if src.is_file() {
                std::fs::copy(src, target_exe)
                    .map_err(|e| format!("{} kopyalanamadı: {e}", target_exe.display()))?;
                return Ok(());
            }
        }
        Err(
            "Gömülü pmsg-server.exe bulunamadı. Önce 'cargo build --release -p pmsg-server' ardından 'cargo build --release -p pmsg-server-setup' ile derleyin."
                .into(),
        )
    }
}

async fn ensure_database_exists(p: &SetupPayload) -> Result<bool, String> {
    let db_name = validate_db_name(&p.database)?;
    let admin_url = build_db_url(
        &p.host,
        p.port,
        "postgres",
        &p.username,
        &p.password,
        &p.ssl_mode,
    )?;
    let admin_pool = PgPoolOptions::new()
        .max_connections(1)
        .acquire_timeout(Duration::from_secs(5))
        .connect(&admin_url)
        .await
        .map_err(|e| format!("PostgreSQL sunucusuna (postgres) bağlanılamadı: {e}"))?;

    let exists: Option<i32> = sqlx::query_scalar("SELECT 1 FROM pg_database WHERE datname = $1")
        .bind(db_name)
        .fetch_optional(&admin_pool)
        .await
        .map_err(|e| format!("Veritabanı kontrolü başarısız: {e}"))?;

    let created = if exists.is_none() {
        let sql = format!("CREATE DATABASE \"{db_name}\"");
        sqlx::query(&sql)
            .execute(&admin_pool)
            .await
            .map_err(|e| format!("'{db_name}' veritabanı oluşturulamadı: {e}"))?;
        true
    } else {
        false
    };
    admin_pool.close().await;
    Ok(created)
}

#[tauri::command]
fn get_status() -> StatusResponse {
    let service_state = query_windows_service_state();
    let installed_dir = query_installed_dir();
    let default_dir = PathBuf::from(DEFAULT_INSTALL_DIR);

    let embedded_ready = cfg!(has_embedded_server);

    let mut resp = StatusResponse {
        service_state,
        embedded_ready,
        install_dir: default_dir.display().to_string(),
        installed_dir: installed_dir.as_ref().map(|p| p.display().to_string()),
        env_found: false,
        saved_host: None,
        saved_port: None,
        saved_database: None,
        saved_username: None,
        saved_server_addr: None,
        saved_cors_origin: None,
        saved_jwt_secret: None,
    };

    let mut candidates = vec![default_dir.join(".env")];
    if let Some(dir) = installed_dir {
        let p = dir.join(".env");
        if !candidates.contains(&p) {
            candidates.push(p);
        }
    }
    candidates.push(PathBuf::from("apps/server/.env"));
    for path in candidates {
        if let Ok(content) = std::fs::read_to_string(&path) {
            resp.env_found = true;
            for line in content.lines() {
                if let Some((k, v)) = line.split_once('=') {
                    let key = k.trim();
                    let val = v.trim().to_owned();
                    match key {
                        "SERVER_ADDR" => resp.saved_server_addr = Some(val),
                        "CORS_ORIGIN" => resp.saved_cors_origin = Some(val),
                        "JWT_SECRET" => resp.saved_jwt_secret = Some(val),
                        "DATABASE_URL" => {
                            if let Some(rest) = val
                                .strip_prefix("postgres://")
                                .or_else(|| val.strip_prefix("postgresql://"))
                            {
                                if let Some((creds, host_and_db)) = rest.split_once('@') {
                                    if let Some((user, _)) = creds.split_once(':') {
                                        resp.saved_username = Some(user.to_owned());
                                    }
                                    if let Some((host_port, db_part)) = host_and_db.split_once('/')
                                    {
                                        let db_clean = db_part.split('?').next().unwrap_or(db_part);
                                        resp.saved_database = Some(db_clean.to_owned());
                                        if let Some((h, p)) = host_port.split_once(':') {
                                            resp.saved_host = Some(h.to_owned());
                                            resp.saved_port = p.parse().ok();
                                        }
                                    }
                                }
                            }
                        }
                        _ => {}
                    }
                }
            }
            break;
        }
    }

    resp
}

#[tauri::command]
async fn test_db(app: AppHandle, payload: SetupPayload) -> Result<String, String> {
    emit_log(
        &app,
        "info",
        format!(
            "PostgreSQL bağlantısı test ediliyor ({}:{}/{})...",
            payload.host.trim(),
            payload.port,
            payload.database.trim()
        ),
    );
    let db_name = validate_db_name(&payload.database)?;
    let url = build_db_url(
        &payload.host,
        payload.port,
        db_name,
        &payload.username,
        &payload.password,
        &payload.ssl_mode,
    )?;

    match PgPoolOptions::new()
        .max_connections(1)
        .acquire_timeout(Duration::from_secs(5))
        .connect(&url)
        .await
    {
        Ok(pool) => {
            let version: String = sqlx::query("SELECT version()")
                .fetch_one(&pool)
                .await
                .map_err(|e| format!("Sorgu hatası: {e}"))?
                .try_get(0)
                .unwrap_or_else(|_| "PostgreSQL".into());
            pool.close().await;
            emit_log(
                &app,
                "ok",
                format!("Veritabanı bağlantısı başarılı: {version}"),
            );
            Ok(format!("Bağlantı başarılı: {version}"))
        }
        Err(err) => {
            if payload.create_if_missing {
                emit_log(
                    &app,
                    "info",
                    format!(
                        "'{db_name}' bulunamadı, bakım veritabanı (postgres) kontrol ediliyor..."
                    ),
                );
                let admin_url = build_db_url(
                    &payload.host,
                    payload.port,
                    "postgres",
                    &payload.username,
                    &payload.password,
                    &payload.ssl_mode,
                )?;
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
                    let msg = format!(
                        "{version} — '{db_name}' veritabanı henüz yok, kurulum sırasında otomatik oluşturulacak."
                    );
                    emit_log(&app, "ok", msg.clone());
                    return Ok(msg);
                }
            }
            let msg = format!("PostgreSQL bağlantısı kurulamadı: {err}");
            emit_log(&app, "err", msg.clone());
            Err(msg)
        }
    }
}

#[tauri::command]
async fn install_server(app: AppHandle, payload: SetupPayload) -> Result<ActionResponse, String> {
    emit_log(&app, "info", "=== Kurulum başlatıldı ===");
    if payload.jwt_secret.trim().len() < 32 {
        emit_log(&app, "err", "JWT_SECRET en az 32 karakter olmalıdır.");
        return Err("JWT_SECRET en az 32 karakter olmalıdır.".into());
    }

    let install_dir = validate_install_dir(&payload.install_dir).inspect_err(|e| {
        emit_log(&app, "err", e.clone());
    })?;
    let db_name = validate_db_name(&payload.database)?.to_owned();
    let database_url = build_db_url(
        &payload.host,
        payload.port,
        &db_name,
        &payload.username,
        &payload.password,
        &payload.ssl_mode,
    )?;

    let created_db = if payload.create_if_missing {
        emit_log(
            &app,
            "info",
            format!("[1/5] Veritabanı kontrol ediliyor ('{db_name}')..."),
        );
        let created = ensure_database_exists(&payload).await.inspect_err(|e| {
            emit_log(&app, "err", e.clone());
        })?;
        if created {
            emit_log(&app, "ok", format!("'{db_name}' veritabanı oluşturuldu."));
        } else {
            emit_log(&app, "ok", format!("'{db_name}' veritabanı zaten mevcut."));
        }
        created
    } else {
        emit_log(&app, "info", "[1/5] Mevcut veritabanı kullanılacak.");
        false
    };

    emit_log(
        &app,
        "info",
        "[2/5] PostgreSQL bağlantısı açılıyor ve tablolar (migration) kuruluyor...",
    );
    let pool = PgPoolOptions::new()
        .max_connections(5)
        .acquire_timeout(Duration::from_secs(5))
        .connect(&database_url)
        .await
        .map_err(|e| {
            let msg = format!("PostgreSQL bağlantısı kurulamadı: {e}");
            emit_log(&app, "err", msg.clone());
            msg
        })?;

    sqlx::migrate!("../server/migrations")
        .run(&pool)
        .await
        .map_err(|e| {
            let msg = format!("Veritabanı tabloları (migration) kurulamadı: {e}");
            emit_log(&app, "err", msg.clone());
            msg
        })?;
    pool.close().await;
    emit_log(
        &app,
        "ok",
        "Veritabanı tabloları (users, contacts, messages, contact_requests, notifications) hazır.",
    );

    let current_state = query_windows_service_state();
    if current_state == "running" {
        emit_log(
            &app,
            "info",
            "Dosya kopyalamak için çalışan mevcut servis durduruluyor...",
        );
        let _ = run_sc(&["stop", SERVICE_NAME]);
        tokio::time::sleep(Duration::from_secs(1)).await;
    }

    emit_log(
        &app,
        "info",
        format!(
            "[3/5] Sunucu dosyaları hedef dizine çıkarılıyor: {}",
            install_dir.display()
        ),
    );
    std::fs::create_dir_all(&install_dir).map_err(|e| {
        let msg = format!(
            "Kurulum dizini oluşturulamadı ({}): {e} (Yönetici olarak çalıştırmayı deneyin)",
            install_dir.display()
        );
        emit_log(&app, "err", msg.clone());
        msg
    })?;

    let target_exe = install_dir.join("pmsg-server.exe");
    write_server_binary(&target_exe).inspect_err(|e| emit_log(&app, "err", e.clone()))?;
    emit_log(
        &app,
        "ok",
        format!("pmsg-server.exe yerleştirildi: {}", target_exe.display()),
    );

    let env_content = format!(
        "DATABASE_URL={}\nJWT_SECRET={}\nACCESS_TOKEN_TTL_SECS=900\nREFRESH_TOKEN_TTL_DAYS=30\nSERVER_ADDR={}\nCORS_ORIGIN={}\nRUST_LOG=pmsg_server=info,tower_http=info\n",
        database_url,
        payload.jwt_secret.trim(),
        payload.server_addr.trim(),
        payload.cors_origin.trim()
    );
    let target_env = install_dir.join(".env");
    std::fs::write(&target_env, &env_content).map_err(|e| {
        let msg = format!("{} yazılamadı: {e}", target_env.display());
        emit_log(&app, "err", msg.clone());
        msg
    })?;
    emit_log(
        &app,
        "ok",
        format!(".env kaydedildi: {}", target_env.display()),
    );

    let exe_str = target_exe
        .to_string_lossy()
        .trim_start_matches(r"\\?\")
        .to_owned();
    let bin_path_val = format!("\"{exe_str}\" --service");

    emit_log(
        &app,
        "info",
        format!("[4/5] Windows servisi ({SERVICE_NAME}) yapılandırılıyor..."),
    );

    if current_state == "not_installed" {
        run_sc(&[
            "create",
            SERVICE_NAME,
            "binPath=",
            &bin_path_val,
            "start=",
            "auto",
            "DisplayName=",
            SERVICE_DISPLAY,
        ])
        .inspect_err(|e| emit_log(&app, "err", e.clone()))?;
        emit_log(
            &app,
            "ok",
            format!("'{SERVICE_NAME}' Windows servisi oluşturuldu."),
        );
    } else {
        run_sc(&[
            "config",
            SERVICE_NAME,
            "binPath=",
            &bin_path_val,
            "start=",
            "auto",
            "DisplayName=",
            SERVICE_DISPLAY,
        ])
        .inspect_err(|e| emit_log(&app, "err", e.clone()))?;
        emit_log(
            &app,
            "ok",
            format!("'{SERVICE_NAME}' Windows servis yapılandırması güncellendi."),
        );
    }
    let _ = run_sc(&[
        "description",
        SERVICE_NAME,
        "Piko Messanger E2EE Sohbet ve Bildirim Sunucusu",
    ]);

    emit_log(
        &app,
        "info",
        format!("[5/5] '{SERVICE_NAME}' servisi başlatılıyor..."),
    );
    run_sc(&["start", SERVICE_NAME]).inspect_err(|e| emit_log(&app, "err", e.clone()))?;
    tokio::time::sleep(Duration::from_millis(800)).await;
    let final_state = query_windows_service_state();
    emit_log(
        &app,
        "ok",
        format!("Kurulum tamamlandı. Servis durumu: {final_state}"),
    );

    let db_msg = if created_db {
        format!("'{db_name}' veritabanı oluşturuldu, tablolar kuruldu")
    } else {
        format!("'{db_name}' tabloları güncellendi")
    };

    Ok(ActionResponse {
        ok: true,
        message: format!(
            "{db_msg}, sunucu '{}' dizinine kuruldu ve '{SERVICE_NAME}' başlatıldı.",
            install_dir.display()
        ),
        service_state: final_state,
    })
}

#[tauri::command]
async fn control_service(app: AppHandle, action: String) -> Result<ActionResponse, String> {
    match action.as_str() {
        "start" => {
            emit_log(
                &app,
                "info",
                format!("'{SERVICE_NAME}' servisi başlatılıyor..."),
            );
            run_sc(&["start", SERVICE_NAME]).inspect_err(|e| emit_log(&app, "err", e.clone()))?;
            tokio::time::sleep(Duration::from_millis(700)).await;
            let st = query_windows_service_state();
            emit_log(&app, "ok", format!("Servis başlatıldı (durum: {st})."));
            Ok(ActionResponse {
                ok: true,
                message: "Windows servisi başlatıldı.".into(),
                service_state: st,
            })
        }
        "stop" => {
            emit_log(
                &app,
                "info",
                format!("'{SERVICE_NAME}' servisi durduruluyor..."),
            );
            run_sc(&["stop", SERVICE_NAME]).inspect_err(|e| emit_log(&app, "err", e.clone()))?;
            tokio::time::sleep(Duration::from_millis(700)).await;
            let st = query_windows_service_state();
            emit_log(&app, "ok", format!("Servis durduruldu (durum: {st})."));
            Ok(ActionResponse {
                ok: true,
                message: "Windows servisi durduruldu.".into(),
                service_state: st,
            })
        }
        _ => Err("Geçersiz servis komutu.".into()),
    }
}

#[tauri::command]
async fn uninstall_server(
    app: AppHandle,
    payload: UninstallPayload,
) -> Result<ActionResponse, String> {
    emit_log(&app, "info", "=== Kaldırma işlemi başlatıldı ===");
    let mut notes: Vec<String> = Vec::new();
    let installed_dir = query_installed_dir()
        .or_else(|| validate_install_dir(&payload.install_dir).ok())
        .unwrap_or_else(|| PathBuf::from(DEFAULT_INSTALL_DIR));

    // 1. Stop & delete Windows Service if installed
    let state = query_windows_service_state();
    if state != "not_installed" {
        if state == "running" {
            emit_log(
                &app,
                "info",
                format!("[1/3] '{SERVICE_NAME}' servisi durduruluyor..."),
            );
            let _ = run_sc(&["stop", SERVICE_NAME]);
            tokio::time::sleep(Duration::from_secs(1)).await;
        }
        emit_log(
            &app,
            "info",
            format!("[1/3] '{SERVICE_NAME}' Windows servisi siliniyor..."),
        );
        run_sc(&["delete", SERVICE_NAME]).inspect_err(|e| emit_log(&app, "err", e.clone()))?;
        emit_log(
            &app,
            "ok",
            format!("'{SERVICE_NAME}' Windows servisi kaldırıldı."),
        );
        notes.push(format!("'{SERVICE_NAME}' Windows servisi kaldırıldı"));
    } else {
        emit_log(&app, "info", "[1/3] Windows servisi zaten kurulu değil.");
        notes.push("Windows servisi zaten kurulu değildi".into());
    }

    // 2. Drop database or drop tables if requested
    if payload.drop_database {
        let db_name = validate_db_name(&payload.database)?;
        emit_log(
            &app,
            "info",
            format!("[2/3] '{db_name}' veritabanı bağlantıları kapatılıyor ve siliniyor..."),
        );
        let admin_url = build_db_url(
            &payload.host,
            payload.port,
            "postgres",
            &payload.username,
            &payload.password,
            &payload.ssl_mode,
        )?;
        let admin_pool = PgPoolOptions::new()
            .max_connections(1)
            .acquire_timeout(Duration::from_secs(5))
            .connect(&admin_url)
            .await
            .map_err(|e| {
                let msg = format!("PostgreSQL (postgres) bağlantısı kurulamadı: {e}");
                emit_log(&app, "err", msg.clone());
                msg
            })?;

        let _ = sqlx::query(
            "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
        )
        .bind(db_name)
        .execute(&admin_pool)
        .await;

        let drop_sql = format!("DROP DATABASE IF EXISTS \"{db_name}\"");
        sqlx::query(&drop_sql)
            .execute(&admin_pool)
            .await
            .map_err(|e| {
                let msg = format!("'{db_name}' veritabanı silinemedi: {e}");
                emit_log(&app, "err", msg.clone());
                msg
            })?;
        admin_pool.close().await;
        emit_log(&app, "ok", format!("'{db_name}' veritabanı silindi."));
        notes.push(format!("'{db_name}' veritabanı silindi"));
    } else if payload.drop_tables {
        let db_name = validate_db_name(&payload.database)?;
        emit_log(
            &app,
            "info",
            format!("[2/3] '{db_name}' içindeki Piko tabloları siliniyor..."),
        );
        let url = build_db_url(
            &payload.host,
            payload.port,
            db_name,
            &payload.username,
            &payload.password,
            &payload.ssl_mode,
        )?;
        let pool = PgPoolOptions::new()
            .max_connections(1)
            .acquire_timeout(Duration::from_secs(5))
            .connect(&url)
            .await
            .map_err(|e| {
                let msg = format!("PostgreSQL bağlantısı kurulamadı: {e}");
                emit_log(&app, "err", msg.clone());
                msg
            })?;

        sqlx::query(
            "DROP TABLE IF EXISTS notifications, contact_requests, messages, contacts, refresh_tokens, user_key_bundles, users, _sqlx_migrations CASCADE",
        )
        .execute(&pool)
        .await
        .map_err(|e| {
            let msg = format!("Tablolar silinemedi: {e}");
            emit_log(&app, "err", msg.clone());
            msg
        })?;
        pool.close().await;
        emit_log(
            &app,
            "ok",
            format!("'{db_name}' içindeki Piko tabloları silindi."),
        );
        notes.push(format!("'{db_name}' içindeki Piko tabloları silindi"));
    } else {
        emit_log(&app, "info", "[2/3] Veritabanı tanımı korunuyor.");
    }

    // 3. Remove installed server files & .env if requested
    if payload.remove_files {
        emit_log(
            &app,
            "info",
            format!(
                "[3/3] Kurulum dizini temizleniyor: {}",
                installed_dir.display()
            ),
        );
        for file_name in ["pmsg-server.exe", ".env"] {
            let p = installed_dir.join(file_name);
            if p.is_file() {
                if let Err(err) = std::fs::remove_file(&p) {
                    emit_log(&app, "err", format!("{} silinemedi: {err}", p.display()));
                } else {
                    emit_log(&app, "ok", format!("Silindi: {}", p.display()));
                }
            }
        }
        let _ = std::fs::remove_dir(&installed_dir);
        notes.push("sunucu dosyaları ve .env kaldırıldı".into());
    } else {
        emit_log(&app, "info", "[3/3] Kurulum dosyaları korunuyor.");
    }

    tokio::time::sleep(Duration::from_millis(500)).await;
    emit_log(&app, "ok", "Kaldırma işlemi tamamlandı.");
    Ok(ActionResponse {
        ok: true,
        message: format!("Kaldırma tamamlandı: {}.", notes.join(", ")),
        service_state: query_windows_service_state(),
    })
}

#[tauri::command]
async fn pick_install_dir(initial_dir: Option<String>) -> Result<Option<String>, String> {
    tokio::task::spawn_blocking(move || {
        let script = r#"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$dlg = New-Object System.Windows.Forms.FolderBrowserDialog
$dlg.Description = 'Piko Messanger Server kurulum dizinini seçin'
$dlg.ShowNewFolderButton = $true
if ($env:PIKO_INIT_DIR -and (Test-Path -LiteralPath $env:PIKO_INIT_DIR)) {
  $dlg.SelectedPath = $env:PIKO_INIT_DIR
}
if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
  Write-Output $dlg.SelectedPath
}
"#;
        let mut cmd = Command::new("powershell.exe");
        cmd.args(["-NoProfile", "-NonInteractive", "-STA", "-Command", script]);
        if let Some(dir) = initial_dir {
            cmd.env("PIKO_INIT_DIR", dir);
        }
        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let out = cmd
            .output()
            .map_err(|e| format!("Klasör seçici açılamadı: {e}"))?;
        let selected = String::from_utf8_lossy(&out.stdout).trim().to_owned();
        if selected.is_empty() {
            Ok(None)
        } else {
            Ok(Some(selected))
        }
    })
    .await
    .map_err(|e| format!("Klasör seçici görevi başarısız: {e}"))?
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_status,
            pick_install_dir,
            test_db,
            install_server,
            control_service,
            uninstall_server
        ])
        .run(tauri::generate_context!())
        .expect("Piko Server Setup başlatılamadı");
}
