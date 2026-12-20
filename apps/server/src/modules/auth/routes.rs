use axum::{extract::State, http::StatusCode, routing::post, Json, Router};

use crate::{
    error::AppResult,
    modules::{
        auth::{
            dto::{
                AuthResponse, LoginRequest, LogoutRequest, RefreshRequest, RegisterRequest,
                TokenPair,
            },
            service,
        },
        sec::extractor::AuthUser,
    },
    state::AppState,
};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/register", post(register))
        .route("/login", post(login))
        .route("/refresh", post(refresh))
        .route("/logout", post(logout))
}

async fn register(
    State(state): State<AppState>,
    Json(req): Json<RegisterRequest>,
) -> AppResult<(StatusCode, Json<AuthResponse>)> {
    let resp = service::register(&state, req).await?;
    Ok((StatusCode::CREATED, Json(resp)))
}

async fn login(
    State(state): State<AppState>,
    Json(req): Json<LoginRequest>,
) -> AppResult<Json<AuthResponse>> {
    Ok(Json(service::login(&state, req).await?))
}

async fn refresh(
    State(state): State<AppState>,
    Json(req): Json<RefreshRequest>,
) -> AppResult<Json<TokenPair>> {
    Ok(Json(service::refresh(&state, req).await?))
}

async fn logout(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<LogoutRequest>,
) -> AppResult<StatusCode> {
    service::logout(&state, auth.user_id, req).await?;
    Ok(StatusCode::NO_CONTENT)
}
