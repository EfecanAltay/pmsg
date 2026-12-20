use sqlx::Row;

use crate::{
    error::{AppError, AppResult},
    modules::{
        auth::service::{presence_to_str, str_to_presence},
        sec::e2ee::validate_public_key,
        user::dto::{
            AddContactRequest, ContactItem, KeyBackupResponse, PublicKeyResponse, PublicUser,
            UpdateContactRequest, UpdateProfileRequest, UpsertKeyBundleRequest, UserProfile,
        },
    },
    state::AppState,
};

pub async fn get_me(state: &AppState, user_id: i64) -> AppResult<UserProfile> {
    let row = sqlx::query(
        "SELECT id, email, username, name, mood, status, pic FROM users WHERE id = $1",
    )
    .bind(user_id)
    .fetch_one(&state.db)
    .await?;

    Ok(UserProfile {
        id: row.try_get("id")?,
        email: row.try_get("email")?,
        username: row.try_get("username")?,
        name: row.try_get("name")?,
        mood: row.try_get("mood")?,
        status: str_to_presence(row.try_get::<String, _>("status")?.as_str()),
        pic: row.try_get::<i16, _>("pic")? as u8,
    })
}

pub async fn update_me(
    state: &AppState,
    user_id: i64,
    req: UpdateProfileRequest,
) -> AppResult<UserProfile> {
    let mut current = get_me(state, user_id).await?;

    if let Some(name) = req.name {
        let trimmed = name.trim();
        if !(1..=40).contains(&trimmed.chars().count()) || trimmed.chars().any(char::is_control) {
            return Err(AppError::BadRequest("Görünen ad 1–40 karakter olmalıdır.".into()));
        }
        current.name = trimmed.to_owned();
    }
    if let Some(mood) = req.mood {
        let trimmed = mood.trim();
        if trimmed.chars().count() > 100 {
            return Err(AppError::BadRequest("Kişisel ileti en fazla 100 karakter olabilir.".into()));
        }
        current.mood = trimmed.to_owned();
    }
    if let Some(pic) = req.pic {
        if pic > 8 {
            return Err(AppError::BadRequest("Avatar numarası 0–8 arasında olmalıdır.".into()));
        }
        current.pic = pic;
    }
    if let Some(status) = req.status {
        current.status = status;
    }

    sqlx::query(
        "UPDATE users
         SET name = $1, mood = $2, pic = $3, status = $4, updated_at = NOW()
         WHERE id = $5",
    )
    .bind(&current.name)
    .bind(&current.mood)
    .bind(current.pic as i16)
    .bind(presence_to_str(&current.status))
    .bind(user_id)
    .execute(&state.db)
    .await?;

    Ok(current)
}

pub async fn delete_me(state: &AppState, user_id: i64) -> AppResult<()> {
    sqlx::query("DELETE FROM users WHERE id = $1")
        .bind(user_id)
        .execute(&state.db)
        .await?;
    Ok(())
}

pub async fn get_public_user(state: &AppState, target_id: i64) -> AppResult<PublicUser> {
    let row = sqlx::query(
        "SELECT id, username, name, mood, status, pic FROM users WHERE id = $1",
    )
    .bind(target_id)
    .fetch_one(&state.db)
    .await?;

    Ok(PublicUser {
        id: row.try_get("id")?,
        username: row.try_get("username")?,
        name: row.try_get("name")?,
        mood: row.try_get("mood")?,
        status: str_to_presence(row.try_get::<String, _>("status")?.as_str()),
        pic: row.try_get::<i16, _>("pic")? as u8,
    })
}

pub async fn search_users(
    state: &AppState,
    requester_id: i64,
    query: &str,
) -> AppResult<Vec<PublicUser>> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let pattern = format!("%{}%", q.to_lowercase());
    let rows = sqlx::query(
        "SELECT id, username, name, mood, status, pic
         FROM users
         WHERE id <> $1
           AND (LOWER(username) LIKE $2 OR LOWER(email) LIKE $2 OR LOWER(name) LIKE $2)
         ORDER BY name ASC
         LIMIT 25",
    )
    .bind(requester_id)
    .bind(pattern)
    .fetch_all(&state.db)
    .await?;

    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        out.push(PublicUser {
            id: row.try_get("id")?,
            username: row.try_get("username")?,
            name: row.try_get("name")?,
            mood: row.try_get("mood")?,
            status: str_to_presence(row.try_get::<String, _>("status")?.as_str()),
            pic: row.try_get::<i16, _>("pic")? as u8,
        });
    }
    Ok(out)
}

pub async fn list_contacts(state: &AppState, owner_id: i64) -> AppResult<Vec<ContactItem>> {
    let rows = sqlx::query(
        "SELECT u.id, u.username, u.name, u.mood, u.status, u.pic, c.favorite, c.nickname
         FROM contacts c
         JOIN users u ON u.id = c.peer_id
         WHERE c.owner_id = $1
         ORDER BY c.favorite DESC, u.name ASC",
    )
    .bind(owner_id)
    .fetch_all(&state.db)
    .await?;

    let mut contacts = Vec::with_capacity(rows.len());
    for row in rows {
        contacts.push(ContactItem {
            id: row.try_get("id")?,
            username: row.try_get("username")?,
            name: row.try_get("name")?,
            mood: row.try_get("mood")?,
            status: str_to_presence(row.try_get::<String, _>("status")?.as_str()),
            pic: row.try_get::<i16, _>("pic")? as u8,
            favorite: row.try_get("favorite")?,
            nickname: row.try_get("nickname")?,
        });
    }
    Ok(contacts)
}

pub async fn add_contact(
    state: &AppState,
    owner_id: i64,
    req: AddContactRequest,
) -> AppResult<ContactItem> {
    let peer_id = if let Some(id) = req.peer_id {
        id
    } else if let Some(identity) = req.identity {
        let ident = identity.trim().to_ascii_lowercase();
        if ident.is_empty() {
            return Err(AppError::BadRequest("Kişi bilgisi boş olamaz.".into()));
        }
        let row = sqlx::query("SELECT id FROM users WHERE email = $1 OR username = $1")
            .bind(ident)
            .fetch_optional(&state.db)
            .await?
            .ok_or_else(|| AppError::NotFound("Kullanıcı bulunamadı.".into()))?;
        row.try_get("id")?
    } else {
        return Err(AppError::BadRequest(
            "peer_id veya identity alanı gereklidir.".into(),
        ));
    };

    if peer_id == owner_id {
        return Err(AppError::BadRequest(
            "Kendinizi kişi listesine ekleyemezsiniz.".into(),
        ));
    }

    let favorite = req.favorite.unwrap_or(false);
    let nickname = req
        .nickname
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty());

    sqlx::query(
        "INSERT INTO contacts (owner_id, peer_id, favorite, nickname)
         VALUES ($1, $2, $3, $4)",
    )
    .bind(owner_id)
    .bind(peer_id)
    .bind(favorite)
    .bind(&nickname)
    .execute(&state.db)
    .await?;

    let peer = get_public_user(state, peer_id).await?;
    Ok(ContactItem {
        id: peer.id,
        username: peer.username,
        name: peer.name,
        mood: peer.mood,
        status: peer.status,
        pic: peer.pic,
        favorite,
        nickname,
    })
}

pub async fn update_contact(
    state: &AppState,
    owner_id: i64,
    peer_id: i64,
    req: UpdateContactRequest,
) -> AppResult<ContactItem> {
    let row = sqlx::query(
        "SELECT favorite, nickname FROM contacts WHERE owner_id = $1 AND peer_id = $2",
    )
    .bind(owner_id)
    .bind(peer_id)
    .fetch_one(&state.db)
    .await?;

    let favorite = req.favorite.unwrap_or(row.try_get("favorite")?);
    let nickname = match req.nickname {
        Some(n) => {
            let trimmed = n.trim().to_owned();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed)
            }
        }
        None => row.try_get("nickname")?,
    };

    sqlx::query(
        "UPDATE contacts SET favorite = $1, nickname = $2 WHERE owner_id = $3 AND peer_id = $4",
    )
    .bind(favorite)
    .bind(&nickname)
    .bind(owner_id)
    .bind(peer_id)
    .execute(&state.db)
    .await?;

    let peer = get_public_user(state, peer_id).await?;
    Ok(ContactItem {
        id: peer.id,
        username: peer.username,
        name: peer.name,
        mood: peer.mood,
        status: peer.status,
        pic: peer.pic,
        favorite,
        nickname,
    })
}

pub async fn remove_contact(state: &AppState, owner_id: i64, peer_id: i64) -> AppResult<()> {
    let res = sqlx::query("DELETE FROM contacts WHERE owner_id = $1 AND peer_id = $2")
        .bind(owner_id)
        .bind(peer_id)
        .execute(&state.db)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound("Kişi listenizde bulunamadı.".into()));
    }
    Ok(())
}

pub async fn upsert_my_keys(
    state: &AppState,
    user_id: i64,
    req: UpsertKeyBundleRequest,
) -> AppResult<PublicKeyResponse> {
    let fingerprint = validate_public_key(&req.public_key)?;
    let row = sqlx::query(
        "INSERT INTO user_key_bundles (user_id, public_key, fingerprint, key_version, encrypted_private_key, key_salt, key_iv)
         VALUES ($1, $2, $3, 1, $4, $5, $6)
         ON CONFLICT (user_id) DO UPDATE SET
           public_key = EXCLUDED.public_key,
           fingerprint = EXCLUDED.fingerprint,
           key_version = user_key_bundles.key_version + 1,
           encrypted_private_key = EXCLUDED.encrypted_private_key,
           key_salt = EXCLUDED.key_salt,
           key_iv = EXCLUDED.key_iv,
           updated_at = NOW()
         RETURNING user_id, public_key, fingerprint, key_version",
    )
    .bind(user_id)
    .bind(req.public_key.trim())
    .bind(&fingerprint)
    .bind(req.encrypted_private_key)
    .bind(req.key_salt)
    .bind(req.key_iv)
    .fetch_one(&state.db)
    .await?;

    Ok(PublicKeyResponse {
        user_id: row.try_get("user_id")?,
        public_key: row.try_get("public_key")?,
        fingerprint: row.try_get("fingerprint")?,
        key_version: row.try_get("key_version")?,
    })
}

pub async fn get_my_key_backup(state: &AppState, user_id: i64) -> AppResult<KeyBackupResponse> {
    let row = sqlx::query(
        "SELECT public_key, fingerprint, key_version, encrypted_private_key, key_salt, key_iv
         FROM user_key_bundles WHERE user_id = $1",
    )
    .bind(user_id)
    .fetch_one(&state.db)
    .await?;

    Ok(KeyBackupResponse {
        public_key: row.try_get("public_key")?,
        fingerprint: row.try_get("fingerprint")?,
        key_version: row.try_get("key_version")?,
        encrypted_private_key: row.try_get("encrypted_private_key")?,
        key_salt: row.try_get("key_salt")?,
        key_iv: row.try_get("key_iv")?,
    })
}

pub async fn get_user_public_key(
    state: &AppState,
    target_id: i64,
) -> AppResult<PublicKeyResponse> {
    let row = sqlx::query(
        "SELECT user_id, public_key, fingerprint, key_version
         FROM user_key_bundles WHERE user_id = $1",
    )
    .bind(target_id)
    .fetch_one(&state.db)
    .await?;

    Ok(PublicKeyResponse {
        user_id: row.try_get("user_id")?,
        public_key: row.try_get("public_key")?,
        fingerprint: row.try_get("fingerprint")?,
        key_version: row.try_get("key_version")?,
    })
}
