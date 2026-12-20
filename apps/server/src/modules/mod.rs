pub mod auth;
pub mod chat;
pub mod sec;
pub mod user;

use axum::{routing::get, Json, Router};
use serde_json::{json, Value};

use crate::state::AppState;

async fn health() -> Json<Value> {
    Json(json!({ "status": "ok", "service": "pmsg-server" }))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/health", get(health))
        .nest("/api/auth", auth::routes::router())
        .nest("/api/users", user::routes::router())
        .nest("/api/chat", chat::routes::router())
        .route("/ws", get(chat::ws::ws_handler))
}
