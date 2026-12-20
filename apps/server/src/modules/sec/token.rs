use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use chrono::{Duration, Utc};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AccessClaims {
    pub sub: i64,
    pub username: String,
    pub iat: i64,
    pub exp: i64,
}

pub fn sign_access_token(
    user_id: i64,
    username: &str,
    secret: &str,
    ttl_secs: i64,
) -> AppResult<String> {
    let now = Utc::now();
    let claims = AccessClaims {
        sub: user_id,
        username: username.to_owned(),
        iat: now.timestamp(),
        exp: (now + Duration::seconds(ttl_secs)).timestamp(),
    };
    encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .map_err(|e| AppError::Internal(format!("Token imzalanamadı: {e}")))
}

pub fn verify_access_token(token: &str, secret: &str) -> AppResult<AccessClaims> {
    decode::<AccessClaims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &Validation::default(),
    )
    .map(|data| data.claims)
    .map_err(|_| AppError::Unauthorized("Geçersiz veya süresi dolmuş oturum belirteci.".into()))
}

pub fn generate_refresh_token() -> String {
    let mut bytes = [0u8; 48];
    rand::thread_rng().fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

pub fn hash_refresh_token(raw_token: &str) -> String {
    let digest = Sha256::digest(raw_token.as_bytes());
    hex::encode(digest)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn signs_and_verifies_jwt() {
        let secret = "0123456789abcdef0123456789abcdef";
        let token = sign_access_token(42, "efe", secret, 600).expect("sign");
        let claims = verify_access_token(&token, secret).expect("verify");
        assert_eq!(claims.sub, 42);
        assert_eq!(claims.username, "efe");
    }

    #[test]
    fn hashes_refresh_token_deterministically() {
        let raw = generate_refresh_token();
        assert_eq!(hash_refresh_token(&raw), hash_refresh_token(&raw));
        assert_eq!(hash_refresh_token(&raw).len(), 64);
    }
}
