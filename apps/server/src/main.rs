mod config;
mod error;
mod modules;
mod setup;
mod state;

use std::time::Duration;

use axum::http::{header, HeaderValue, Method};
use sqlx::{postgres::PgPoolOptions, PgPool};
use tokio::net::TcpListener;
use tower_http::{cors::CorsLayer, trace::TraceLayer};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

use crate::{config::Config, state::AppState};

async fn try_boot_configured() -> Result<(Config, PgPool), String> {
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

#[tokio::main]
async fn main() {
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "pmsg_server=debug,tower_http=info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let (config, db) = match try_boot_configured().await {
        Ok(ready) => ready,
        Err(reason) => {
            tracing::warn!(reason = %reason, "Yapılandırma veya veritabanı hazır değil; kurulum ekranı açılıyor");
            let setup_addr = std::env::var("SERVER_ADDR")
                .unwrap_or_else(|_| "127.0.0.1:8080".to_string());
            match setup::run_setup_wizard(&setup_addr).await {
                Some(ready) => ready,
                None => {
                    tracing::info!("Kurulum tamamlanmadan çıkıldı.");
                    return;
                }
            }
        }
    };

    let addr = config.server_addr.clone();
    let cors_origin = config
        .cors_origin
        .parse::<HeaderValue>()
        .unwrap_or_else(|_| HeaderValue::from_static("http://127.0.0.1:5173"));

    let cors = CorsLayer::new()
        .allow_origin(cors_origin)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PATCH,
            Method::PUT,
            Method::DELETE,
        ])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE]);

    let state = AppState::new(db, config);
    let app = modules::router()
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(state);

    let listener = TcpListener::bind(&addr).await.unwrap_or_else(|err| {
        tracing::error!(addr = %addr, error = %err, "Port dinlenemedi");
        std::process::exit(1);
    });

    tracing::info!(addr = %addr, "pmsg-server başlatıldı");
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .unwrap_or_else(|err| tracing::error!(error = %err, "Sunucu hatası"));
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
    tracing::info!("Kapatma sinyali alındı, sunucu durduruluyor...");
}
