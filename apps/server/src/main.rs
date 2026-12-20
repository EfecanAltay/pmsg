mod config;
mod error;
mod modules;
mod state;
mod win_service;

use std::time::Duration;

use axum::{
    http::{header, HeaderValue, Method},
    response::Html,
};
use sqlx::{postgres::PgPoolOptions, PgPool};
use tokio::{net::TcpListener, sync::oneshot};
use tower_http::{
    cors::{AllowOrigin, CorsLayer},
    trace::TraceLayer,
};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

use crate::{config::Config, state::AppState};

const STATUS_HTML: &str = include_str!("status.html");

pub async fn active_status_page() -> Html<&'static str> {
    Html(STATUS_HTML)
}

async fn boot_configured() -> Result<(Config, PgPool), String> {
    let config = Config::from_env()?;
    let db = PgPoolOptions::new()
        .max_connections(20)
        .acquire_timeout(Duration::from_secs(5))
        .connect(&config.database_url)
        .await
        .map_err(|err| format!("PostgreSQL bağlantısı kurulamadı: {err}"))?;

    sqlx::migrate!("./migrations")
        .run(&db)
        .await
        .map_err(|err| format!("Veritabanı migration başarısız: {err}"))?;

    Ok((config, db))
}

async fn serve_with_shutdown(shutdown_rx: Option<oneshot::Receiver<()>>) {
    let (config, db) = match boot_configured().await {
        Ok(ready) => ready,
        Err(reason) => {
            tracing::error!(
                reason = %reason,
                "Sunucu yapılandırılmamış veya veritabanına ulaşılamıyor. Kurulum için pmsg-server-setup uygulamasını çalıştırın."
            );
            return;
        }
    };

    let addr = config.server_addr.clone();
    let cors_allow_origin = if config.cors_origin.trim() == "*" {
        AllowOrigin::any()
    } else {
        let mut origins: Vec<HeaderValue> = config
            .cors_origin
            .split(',')
            .filter_map(|o| o.trim().parse::<HeaderValue>().ok())
            .collect();
        for desktop_origin in [
            "http://tauri.localhost",
            "https://tauri.localhost",
            "tauri://localhost",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ] {
            if let Ok(val) = desktop_origin.parse::<HeaderValue>() {
                if !origins.contains(&val) {
                    origins.push(val);
                }
            }
        }
        AllowOrigin::list(origins)
    };

    let cors = CorsLayer::new()
        .allow_origin(cors_allow_origin)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PATCH,
            Method::PUT,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE]);

    let state = AppState::new(db, config);
    let app = modules::router()
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(state);

    let listener = match TcpListener::bind(&addr).await {
        Ok(l) => l,
        Err(err) => {
            tracing::error!(addr = %addr, error = %err, "Port dinlenemedi");
            return;
        }
    };

    tracing::info!(addr = %addr, "pmsg-server başlatıldı");
    let graceful = async move {
        match shutdown_rx {
            Some(rx) => {
                let _ = rx.await;
            }
            None => {
                let _ = tokio::signal::ctrl_c().await;
            }
        }
        tracing::info!("Kapatma sinyali alındı, sunucu durduruluyor...");
    };

    if let Err(err) = axum::serve(listener, app)
        .with_graceful_shutdown(graceful)
        .await
    {
        tracing::error!(error = %err, "Sunucu hatası");
    }
}

fn run_runtime(shutdown_rx: Option<oneshot::Receiver<()>>) {
    let rt = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .expect("Tokio runtime oluşturulamadı");
    rt.block_on(serve_with_shutdown(shutdown_rx));
}

#[cfg(windows)]
fn run_service_runtime(shutdown_rx: oneshot::Receiver<()>) {
    run_runtime(Some(shutdown_rx));
}

fn main() {
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "pmsg_server=debug,tower_http=info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let is_service = std::env::args().any(|a| a == "--service");

    #[cfg(windows)]
    if is_service {
        if let Err(err) = win_service::imp::run_as_windows_service(run_service_runtime) {
            tracing::error!("{err}");
            std::process::exit(1);
        }
        return;
    }

    #[cfg(not(windows))]
    if is_service {
        tracing::warn!(
            "--service yalnızca Windows üzerinde desteklenir; konsol modunda başlatılıyor."
        );
    }

    run_runtime(None);
}
