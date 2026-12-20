use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    routing::get,
    Json, Router,
};

use crate::{
    error::AppResult,
    modules::{
        chat::{
            dto::{EncryptedMessageDto, HistoryQuery},
            service,
        },
        sec::extractor::AuthUser,
    },
    state::AppState,
};

pub fn router() -> Router<AppState> {
    Router::new().route(
        "/messages/{peer_id}",
        get(list_messages).delete(clear_messages),
    )
}

async fn list_messages(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(peer_id): Path<i64>,
    Query(query): Query<HistoryQuery>,
) -> AppResult<Json<Vec<EncryptedMessageDto>>> {
    Ok(Json(
        service::list_messages(&state, auth.user_id, peer_id, query.before_id, query.limit)
            .await?,
    ))
}

async fn clear_messages(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(peer_id): Path<i64>,
) -> AppResult<StatusCode> {
    service::clear_messages(&state, auth.user_id, peer_id).await?;
    Ok(StatusCode::NO_CONTENT)
}
