use pmsg_core::Presence;
use serde::{Deserialize, Serialize};

use crate::modules::user::dto::UserProfile;

#[derive(Debug, Deserialize)]
pub struct InitialKeyBundle {
    pub public_key: String,
    pub encrypted_private_key: Option<String>,
    pub key_salt: Option<String>,
    pub key_iv: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct RegisterRequest {
    pub email: String,
    pub username: String,
    pub name: String,
    pub password: String,
    pub keys: Option<InitialKeyBundle>,
}

#[derive(Debug, Deserialize)]
pub struct LoginRequest {
    pub identity: String,
    pub password: String,
    pub status: Option<Presence>,
}

#[derive(Debug, Deserialize)]
pub struct RefreshRequest {
    pub refresh_token: String,
}

#[derive(Debug, Deserialize)]
pub struct LogoutRequest {
    pub refresh_token: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct AuthResponse {
    pub access_token: String,
    pub refresh_token: String,
    pub expires_in: i64,
    pub user: UserProfile,
}

#[derive(Debug, Serialize)]
pub struct TokenPair {
    pub access_token: String,
    pub refresh_token: String,
    pub expires_in: i64,
}
