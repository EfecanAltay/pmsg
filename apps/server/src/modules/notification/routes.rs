use axum::{
    extract::{Path, State},
    http::StatusCode,
    routing::{get, patch, post},
    Json, Router,
};

use crate::{
    error::AppResult,
    modules::{
        notification::{dto::NotificationListResponse, service},
        sec::extractor::AuthUser,
    },
    state::AppState,
};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_notifications))
        .route("/{id}/read", patch(mark_read))
        .route("/read-all", post(mark_all_read))
}

async fn list_notifications(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<NotificationListResponse>> {
    Ok(Json(
        service::list_notifications(&state, auth.user_id).await?,
    ))
}

async fn mark_read(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<i64>,
) -> AppResult<StatusCode> {
    service::mark_read(&state, auth.user_id, id).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn mark_all_read(State(state): State<AppState>, auth: AuthUser) -> AppResult<StatusCode> {
    service::mark_all_read(&state, auth.user_id).await?;
    Ok(StatusCode::NO_CONTENT)
}
