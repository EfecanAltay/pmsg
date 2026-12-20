use chrono::{Duration, Utc};
use pmsg_core::Presence;
use sqlx::Row;

use crate::{
    error::{AppError, AppResult},
    modules::{
        auth::dto::{
            AuthResponse, LoginRequest, LogoutRequest, RefreshRequest, RegisterRequest, TokenPair,
        },
        sec::{
            e2ee::validate_public_key,
            password::{hash_password, verify_password},
            token::{generate_refresh_token, hash_refresh_token, sign_access_token},
        },
        user::dto::UserProfile,
    },
    state::AppState,
};

pub fn presence_to_str(p: &Presence) -> &'static str {
    match p {
        Presence::Online => "online",
        Presence::Busy => "busy",
        Presence::Away => "away",
        Presence::Offline => "offline",
    }
}

pub fn str_to_presence(s: &str) -> Presence {
    match s {
        "online" => Presence::Online,
        "busy" => Presence::Busy,
        "away" => Presence::Away,
        _ => Presence::Offline,
    }
}

fn validate_email(email: &str) -> AppResult<String> {
    let e = email.trim().to_ascii_lowercase();
    if e.len() < 5 || e.len() > 120 || !e.contains('@') || !e.contains('.') {
        return Err(AppError::BadRequest(
            "Geçerli bir e-posta adresi girin.".into(),
        ));
    }
    Ok(e)
}

fn validate_username(username: &str) -> AppResult<String> {
    let u = username.trim().to_ascii_lowercase();
    let valid_chars = u
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.');
    if !(3..=32).contains(&u.len()) || !valid_chars {
        return Err(AppError::BadRequest(
            "Kullanıcı adı 3–32 karakter (harf, rakam, _, -, .) olmalıdır.".into(),
        ));
    }
    Ok(u)
}

fn validate_name(name: &str) -> AppResult<String> {
    let n = name.trim();
    if !(1..=40).contains(&n.chars().count()) || n.chars().any(char::is_control) {
        return Err(AppError::BadRequest(
            "Görünen ad 1–40 karakter olmalıdır.".into(),
        ));
    }
    Ok(n.to_owned())
}

async fn issue_tokens(state: &AppState, user_id: i64, username: &str) -> AppResult<TokenPair> {
    let access_token = sign_access_token(
        user_id,
        username,
        &state.config.jwt_secret,
        state.config.access_token_ttl_secs,
    )?;
    let raw_refresh = generate_refresh_token();
    let token_hash = hash_refresh_token(&raw_refresh);
    let expires_at = Utc::now() + Duration::days(state.config.refresh_token_ttl_days);

    sqlx::query("INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)")
        .bind(user_id)
        .bind(token_hash)
        .bind(expires_at)
        .execute(&state.db)
        .await?;

    Ok(TokenPair {
        access_token,
        refresh_token: raw_refresh,
        expires_in: state.config.access_token_ttl_secs,
    })
}

pub async fn register(state: &AppState, req: RegisterRequest) -> AppResult<AuthResponse> {
    let email = validate_email(&req.email)?;
    let username = validate_username(&req.username)?;
    let name = validate_name(&req.name)?;
    let password_hash = hash_password(&req.password)?;

    let validated_key = match req.keys {
        Some(bundle) => {
            let fp = validate_public_key(&bundle.public_key)?;
            Some((bundle, fp))
        }
        None => None,
    };

    let row = sqlx::query(
        "INSERT INTO users (email, username, name, password_hash, status)
         VALUES ($1, $2, $3, $4, 'online')
         RETURNING id, email, username, name, mood, status, pic",
    )
    .bind(&email)
    .bind(&username)
    .bind(&name)
    .bind(&password_hash)
    .fetch_one(&state.db)
    .await?;

    let user = UserProfile {
        id: row.try_get("id")?,
        email: row.try_get("email")?,
        username: row.try_get("username")?,
        name: row.try_get("name")?,
        mood: row.try_get("mood")?,
        status: str_to_presence(row.try_get::<String, _>("status")?.as_str()),
        pic: row.try_get::<i16, _>("pic")? as u8,
    };

    if let Some((bundle, fingerprint)) = validated_key {
        sqlx::query(
            "INSERT INTO user_key_bundles (user_id, public_key, fingerprint, key_version, encrypted_private_key, key_salt, key_iv)
             VALUES ($1, $2, $3, 1, $4, $5, $6)",
        )
        .bind(user.id)
        .bind(bundle.public_key.trim())
        .bind(fingerprint)
        .bind(bundle.encrypted_private_key)
        .bind(bundle.key_salt)
        .bind(bundle.key_iv)
        .execute(&state.db)
        .await?;
    }

    let tokens = issue_tokens(state, user.id, &user.username).await?;
    Ok(AuthResponse {
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_in: tokens.expires_in,
        user,
    })
}

pub async fn login(state: &AppState, req: LoginRequest) -> AppResult<AuthResponse> {
    let identity = req.identity.trim().to_ascii_lowercase();
    if identity.is_empty() || req.password.is_empty() {
        return Err(AppError::BadRequest(
            "E-posta/kullanıcı adı ve şifre zorunludur.".into(),
        ));
    }

    let row = sqlx::query(
        "SELECT id, email, username, name, password_hash, mood, status, pic
         FROM users
         WHERE email = $1 OR username = $1",
    )
    .bind(&identity)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::Unauthorized("Geçersiz kimlik bilgileri.".into()))?;

    let password_hash: String = row.try_get("password_hash")?;
    if !verify_password(&req.password, &password_hash)? {
        return Err(AppError::Unauthorized("Geçersiz kimlik bilgileri.".into()));
    }

    let user_id: i64 = row.try_get("id")?;
    let next_status = req.status.unwrap_or(Presence::Online);
    sqlx::query("UPDATE users SET status = $1, updated_at = NOW() WHERE id = $2")
        .bind(presence_to_str(&next_status))
        .bind(user_id)
        .execute(&state.db)
        .await?;

    let username: String = row.try_get("username")?;
    let user = UserProfile {
        id: user_id,
        email: row.try_get("email")?,
        username: username.clone(),
        name: row.try_get("name")?,
        mood: row.try_get("mood")?,
        status: next_status,
        pic: row.try_get::<i16, _>("pic")? as u8,
    };

    let tokens = issue_tokens(state, user.id, &username).await?;
    Ok(AuthResponse {
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_in: tokens.expires_in,
        user,
    })
}

pub async fn refresh(state: &AppState, req: RefreshRequest) -> AppResult<TokenPair> {
    let token_hash = hash_refresh_token(req.refresh_token.trim());

    let row = sqlx::query(
        "SELECT rt.id, rt.user_id, u.username
         FROM refresh_tokens rt
         JOIN users u ON u.id = rt.user_id
         WHERE rt.token_hash = $1
           AND rt.revoked_at IS NULL
           AND rt.expires_at > NOW()",
    )
    .bind(&token_hash)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::Unauthorized("Refresh token geçersiz veya süresi dolmuş.".into()))?;

    let token_id: i64 = row.try_get("id")?;
    let user_id: i64 = row.try_get("user_id")?;
    let username: String = row.try_get("username")?;

    sqlx::query("UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1")
        .bind(token_id)
        .execute(&state.db)
        .await?;

    issue_tokens(state, user_id, &username).await
}

pub async fn logout(state: &AppState, user_id: i64, req: LogoutRequest) -> AppResult<()> {
    if let Some(raw) = req.refresh_token {
        let token_hash = hash_refresh_token(raw.trim());
        sqlx::query(
            "UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND token_hash = $2",
        )
        .bind(user_id)
        .bind(token_hash)
        .execute(&state.db)
        .await?;
    } else {
        sqlx::query(
            "UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL",
        )
        .bind(user_id)
        .execute(&state.db)
        .await?;
    }

    sqlx::query("UPDATE users SET status = 'offline', updated_at = NOW() WHERE id = $1")
        .bind(user_id)
        .execute(&state.db)
        .await?;

    Ok(())
}
