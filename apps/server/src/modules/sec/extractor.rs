use axum::{
    extract::FromRequestParts,
    http::{header, request::Parts},
};

use crate::{
    error::AppError,
    modules::sec::token::verify_access_token,
    state::AppState,
};

#[derive(Debug, Clone)]
pub struct AuthUser {
    pub user_id: i64,
    #[allow(dead_code)]
    pub username: String,
}

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let auth_header = parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .ok_or_else(|| AppError::Unauthorized("Authorization başlığı eksik.".into()))?;

        let token = auth_header
            .strip_prefix("Bearer ")
            .ok_or_else(|| AppError::Unauthorized("Bearer token formatı bekleniyor.".into()))?;

        let claims = verify_access_token(token, &state.config.jwt_secret)?;
        Ok(Self {
            user_id: claims.sub,
            username: claims.username,
        })
    }
}
