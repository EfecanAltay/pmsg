use serde_json::json;
use sqlx::Row;

use crate::{
    error::{AppError, AppResult},
    modules::{
        auth::service::{presence_to_str, str_to_presence},
        notification::service as notify,
        sec::e2ee::validate_public_key,
        user::dto::{
            AddContactRequest, ContactItem, ContactRequestItem, ContactRequestListResponse,
            KeyBackupResponse, PublicKeyResponse, PublicUser, UpdateContactRequest,
            UpdateProfileRequest, UpsertKeyBundleRequest, UserProfile,
        },
    },
    state::AppState,
};

pub async fn get_me(state: &AppState, user_id: i64) -> AppResult<UserProfile> {
    let row =
        sqlx::query("SELECT id, email, username, name, mood, status, pic FROM users WHERE id = $1")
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
            return Err(AppError::BadRequest(
                "Görünen ad 1–40 karakter olmalıdır.".into(),
            ));
        }
        current.name = trimmed.to_owned();
    }
    if let Some(mood) = req.mood {
        let trimmed = mood.trim();
        if trimmed.chars().count() > 100 {
            return Err(AppError::BadRequest(
                "Kişisel ileti en fazla 100 karakter olabilir.".into(),
            ));
        }
        current.mood = trimmed.to_owned();
    }
    if let Some(pic) = req.pic {
        if pic > 8 {
            return Err(AppError::BadRequest(
                "Avatar numarası 0–8 arasında olmalıdır.".into(),
            ));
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
    let row = sqlx::query("SELECT id, username, name, mood, status, pic FROM users WHERE id = $1")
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

pub async fn send_contact_request(
    state: &AppState,
    requester_id: i64,
    req: AddContactRequest,
) -> AppResult<ContactRequestItem> {
    let target_id = if let Some(id) = req.peer_id {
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

    if target_id == requester_id {
        return Err(AppError::BadRequest(
            "Kendinizi kişi listesine ekleyemezsiniz.".into(),
        ));
    }

    let already_contact: Option<i32> =
        sqlx::query_scalar("SELECT 1 FROM contacts WHERE owner_id = $1 AND peer_id = $2")
            .bind(requester_id)
            .bind(target_id)
            .fetch_optional(&state.db)
            .await?;
    if already_contact.is_some() {
        return Err(AppError::Conflict(
            "Bu kullanıcı zaten kişi listenizde.".into(),
        ));
    }

    let pending_exists: Option<i32> = sqlx::query_scalar(
        "SELECT 1 FROM contact_requests
         WHERE status = 'pending'
           AND ((requester_id = $1 AND target_id = $2) OR (requester_id = $2 AND target_id = $1))",
    )
    .bind(requester_id)
    .bind(target_id)
    .fetch_optional(&state.db)
    .await?;
    if pending_exists.is_some() {
        return Err(AppError::Conflict(
            "Bu kullanıcıyla bekleyen bir arkadaşlık isteği zaten var.".into(),
        ));
    }

    let favorite = req.favorite.unwrap_or(false);
    let nickname = req
        .nickname
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty());

    let row = sqlx::query(
        "INSERT INTO contact_requests (requester_id, target_id, favorite, nickname, status)
         VALUES ($1, $2, $3, $4, 'pending')
         RETURNING id, status, created_at",
    )
    .bind(requester_id)
    .bind(target_id)
    .bind(favorite)
    .bind(&nickname)
    .fetch_one(&state.db)
    .await?;

    let request_id: i64 = row.try_get("id")?;
    let requester = get_public_user(state, requester_id).await?;
    let target = get_public_user(state, target_id).await?;

    let _ = notify::notify_user(
        state,
        target_id,
        "contact_request:received",
        "Yeni arkadaşlık isteği",
        &format!("{} seni kişi listesine eklemek istiyor.", requester.name),
        json!({
            "request_id": request_id,
            "requester_id": requester.id,
            "requester_name": requester.name,
            "requester_username": requester.username,
        }),
    )
    .await;

    Ok(ContactRequestItem {
        id: request_id,
        requester,
        target,
        favorite,
        nickname,
        status: row.try_get("status")?,
        created_at: row.try_get("created_at")?,
    })
}

pub async fn list_contact_requests(
    state: &AppState,
    user_id: i64,
) -> AppResult<ContactRequestListResponse> {
    let rows = sqlx::query(
        "SELECT
            cr.id, cr.favorite, cr.nickname, cr.status, cr.created_at,
            r.id AS r_id, r.username AS r_username, r.name AS r_name, r.mood AS r_mood, r.status AS r_status, r.pic AS r_pic,
            t.id AS t_id, t.username AS t_username, t.name AS t_name, t.mood AS t_mood, t.status AS t_status, t.pic AS t_pic
         FROM contact_requests cr
         JOIN users r ON r.id = cr.requester_id
         JOIN users t ON t.id = cr.target_id
         WHERE cr.status = 'pending' AND (cr.target_id = $1 OR cr.requester_id = $1)
         ORDER BY cr.id DESC",
    )
    .bind(user_id)
    .fetch_all(&state.db)
    .await?;

    let mut incoming = Vec::new();
    let mut outgoing = Vec::new();
    for row in rows {
        let requester = PublicUser {
            id: row.try_get("r_id")?,
            username: row.try_get("r_username")?,
            name: row.try_get("r_name")?,
            mood: row.try_get("r_mood")?,
            status: str_to_presence(row.try_get::<String, _>("r_status")?.as_str()),
            pic: row.try_get::<i16, _>("r_pic")? as u8,
        };
        let target = PublicUser {
            id: row.try_get("t_id")?,
            username: row.try_get("t_username")?,
            name: row.try_get("t_name")?,
            mood: row.try_get("t_mood")?,
            status: str_to_presence(row.try_get::<String, _>("t_status")?.as_str()),
            pic: row.try_get::<i16, _>("t_pic")? as u8,
        };
        let item = ContactRequestItem {
            id: row.try_get("id")?,
            favorite: row.try_get("favorite")?,
            nickname: row.try_get("nickname")?,
            status: row.try_get("status")?,
            created_at: row.try_get("created_at")?,
            requester,
            target,
        };
        if item.target.id == user_id {
            incoming.push(item);
        } else {
            outgoing.push(item);
        }
    }

    Ok(ContactRequestListResponse { incoming, outgoing })
}

pub async fn accept_contact_request(
    state: &AppState,
    user_id: i64,
    request_id: i64,
) -> AppResult<ContactItem> {
    let mut tx = state.db.begin().await?;

    let row = sqlx::query(
        "SELECT requester_id, target_id, favorite, nickname
         FROM contact_requests
         WHERE id = $1 AND target_id = $2 AND status = 'pending'
         FOR UPDATE",
    )
    .bind(request_id)
    .bind(user_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::NotFound("Bekleyen arkadaşlık isteği bulunamadı.".into()))?;

    let requester_id: i64 = row.try_get("requester_id")?;
    let target_id: i64 = row.try_get("target_id")?;
    let favorite: bool = row.try_get("favorite")?;
    let nickname: Option<String> = row.try_get("nickname")?;

    sqlx::query(
        "UPDATE contact_requests SET status = 'accepted', responded_at = NOW() WHERE id = $1",
    )
    .bind(request_id)
    .execute(&mut *tx)
    .await?;

    // Mutual contact insertion: requester -> target AND target -> requester.
    sqlx::query(
        "INSERT INTO contacts (owner_id, peer_id, favorite, nickname)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (owner_id, peer_id) DO NOTHING",
    )
    .bind(requester_id)
    .bind(target_id)
    .bind(favorite)
    .bind(&nickname)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO contacts (owner_id, peer_id, favorite, nickname)
         VALUES ($1, $2, FALSE, NULL)
         ON CONFLICT (owner_id, peer_id) DO NOTHING",
    )
    .bind(target_id)
    .bind(requester_id)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;

    let acceptor = get_public_user(state, target_id).await?;
    let requester = get_public_user(state, requester_id).await?;

    let _ = notify::notify_user(
        state,
        requester_id,
        "contact_request:accepted",
        "Arkadaşlık isteği onaylandı",
        &format!("{} arkadaşlık isteğini kabul etti.", acceptor.name),
        json!({
            "request_id": request_id,
            "peer_id": acceptor.id,
            "peer_name": acceptor.name,
            "peer_username": acceptor.username,
        }),
    )
    .await;

    Ok(ContactItem {
        id: requester.id,
        username: requester.username,
        name: requester.name,
        mood: requester.mood,
        status: requester.status,
        pic: requester.pic,
        favorite: false,
        nickname: None,
    })
}

pub async fn reject_contact_request(
    state: &AppState,
    user_id: i64,
    request_id: i64,
) -> AppResult<()> {
    let row = sqlx::query(
        "UPDATE contact_requests
         SET status = 'rejected', responded_at = NOW()
         WHERE id = $1 AND target_id = $2 AND status = 'pending'
         RETURNING requester_id",
    )
    .bind(request_id)
    .bind(user_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::NotFound("Bekleyen arkadaşlık isteği bulunamadı.".into()))?;

    let requester_id: i64 = row.try_get("requester_id")?;
    let rejector = get_public_user(state, user_id).await?;

    let _ = notify::notify_user(
        state,
        requester_id,
        "contact_request:rejected",
        "Arkadaşlık isteği reddedildi",
        &format!("{} arkadaşlık isteğini reddetti.", rejector.name),
        json!({
            "request_id": request_id,
            "peer_id": rejector.id,
        }),
    )
    .await;

    Ok(())
}

pub async fn update_contact(
    state: &AppState,
    owner_id: i64,
    peer_id: i64,
    req: UpdateContactRequest,
) -> AppResult<ContactItem> {
    let row =
        sqlx::query("SELECT favorite, nickname FROM contacts WHERE owner_id = $1 AND peer_id = $2")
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
    let res = sqlx::query(
        "DELETE FROM contacts
         WHERE (owner_id = $1 AND peer_id = $2) OR (owner_id = $2 AND peer_id = $1)",
    )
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

pub async fn get_user_public_key(state: &AppState, target_id: i64) -> AppResult<PublicKeyResponse> {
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
