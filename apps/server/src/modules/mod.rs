pub mod auth;
pub mod chat;
pub mod notification;
pub mod sec;
pub mod user;

use axum::{routing::get, Json, Router};
use serde_json::{json, Value};

use crate::{setup::active_status_page, state::AppState};

async fn health() -> Json<Value> {
    Json(json!({ "status": "ok", "service": "pmsg-server" }))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(active_status_page))
        .route("/setup", get(active_status_page))
        .route("/health", get(health))
        .nest("/api/auth", auth::routes::router())
        .nest("/api/users", user::routes::router())
        .nest("/api/chat", chat::routes::router())
        .nest("/api/notifications", notification::routes::router())
        .route("/ws", get(chat::ws::ws_handler))
        .route("/ws/notifications", get(notification::ws::ws_handler))
}
