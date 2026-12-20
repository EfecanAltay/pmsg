use pmsg_core::{Presence, Style};
use serde_json::json;
use sqlx::Row;

use crate::{
    error::{AppError, AppResult},
    modules::{
        auth::service::presence_to_str,
        chat::dto::EncryptedMessageDto,
        notification::service as notify,
        sec::e2ee::{validate_encrypted_envelope, DEFAULT_E2EE_ALGORITHM},
    },
    state::AppState,
};

async fn ensure_mutual_contacts(state: &AppState, a: i64, b: i64) -> AppResult<()> {
    let ok: Option<i32> =
        sqlx::query_scalar("SELECT 1 FROM contacts WHERE owner_id = $1 AND peer_id = $2")
            .bind(a)
            .bind(b)
            .fetch_optional(&state.db)
            .await?;

    if ok.is_none() {
        return Err(AppError::BadRequest(
            "Mesajlaşabilmek için karşı kullanıcının arkadaşlık isteğinizi onaylaması gerekir."
                .into(),
        ));
    }
    Ok(())
}

fn style_to_str(s: &Style) -> &'static str {
    match s {
        Style::Normal => "normal",
        Style::Bold => "bold",
        Style::Italic => "italic",
        Style::Blue => "blue",
        Style::Purple => "purple",
    }
}

fn str_to_style(s: &str) -> Style {
    match s {
        "bold" => Style::Bold,
        "italic" => Style::Italic,
        "blue" => Style::Blue,
        "purple" => Style::Purple,
        _ => Style::Normal,
    }
}

fn map_message_row(row: &sqlx::postgres::PgRow) -> Result<EncryptedMessageDto, sqlx::Error> {
    Ok(EncryptedMessageDto {
        id: row.try_get("id")?,
        sender_id: row.try_get("sender_id")?,
        receiver_id: row.try_get("receiver_id")?,
        ciphertext: row.try_get("ciphertext")?,
        iv: row.try_get("iv")?,
        algorithm: row.try_get("algorithm")?,
        sender_key_version: row.try_get("sender_key_version")?,
        receiver_key_version: row.try_get("receiver_key_version")?,
        nudge: row.try_get("nudge")?,
        style: str_to_style(row.try_get::<String, _>("style")?.as_str()),
        created_at: row.try_get("created_at")?,
    })
}

pub struct SaveEncryptedInput {
    pub sender_id: i64,
    pub receiver_id: i64,
    pub ciphertext: String,
    pub iv: String,
    pub algorithm: String,
    pub sender_key_version: i32,
    pub receiver_key_version: i32,
    pub style: Style,
}

pub async fn save_encrypted_message(
    state: &AppState,
    input: SaveEncryptedInput,
) -> AppResult<EncryptedMessageDto> {
    if input.sender_id == input.receiver_id {
        return Err(AppError::BadRequest(
            "Kendinize mesaj gönderemezsiniz.".into(),
        ));
    }
    ensure_mutual_contacts(state, input.sender_id, input.receiver_id).await?;
    validate_encrypted_envelope(&input.ciphertext, &input.iv, &input.algorithm)?;

    let row = sqlx::query(
        "INSERT INTO messages
            (sender_id, receiver_id, ciphertext, iv, algorithm, sender_key_version, receiver_key_version, nudge, style)
         VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, $8)
         RETURNING id, sender_id, receiver_id, ciphertext, iv, algorithm, sender_key_version, receiver_key_version, nudge, style, created_at",
    )
    .bind(input.sender_id)
    .bind(input.receiver_id)
    .bind(input.ciphertext)
    .bind(input.iv)
    .bind(input.algorithm)
    .bind(input.sender_key_version)
    .bind(input.receiver_key_version)
    .bind(style_to_str(&input.style))
    .fetch_one(&state.db)
    .await?;

    let msg = map_message_row(&row)?;
    let _ = notify::notify_user(
        state,
        input.receiver_id,
        "chat:message",
        "Yeni şifreli mesaj",
        "Yeni bir mesaj aldınız.",
        json!({ "message_id": msg.id, "sender_id": input.sender_id }),
    )
    .await;
    Ok(msg)
}

pub async fn save_nudge(
    state: &AppState,
    sender_id: i64,
    receiver_id: i64,
) -> AppResult<EncryptedMessageDto> {
    if sender_id == receiver_id {
        return Err(AppError::BadRequest(
            "Kendinize titreşim gönderemezsiniz.".into(),
        ));
    }
    ensure_mutual_contacts(state, sender_id, receiver_id).await?;
    let row = sqlx::query(
        "INSERT INTO messages
            (sender_id, receiver_id, ciphertext, iv, algorithm, sender_key_version, receiver_key_version, nudge, style)
         VALUES ($1, $2, '', '', $3, 0, 0, TRUE, 'normal')
         RETURNING id, sender_id, receiver_id, ciphertext, iv, algorithm, sender_key_version, receiver_key_version, nudge, style, created_at",
    )
    .bind(sender_id)
    .bind(receiver_id)
    .bind(DEFAULT_E2EE_ALGORITHM)
    .fetch_one(&state.db)
    .await?;

    let msg = map_message_row(&row)?;
    let _ = notify::notify_user(
        state,
        receiver_id,
        "chat:nudge",
        "Titreşim aldınız",
        "Bir kişi size titreşim gönderdi.",
        json!({ "message_id": msg.id, "sender_id": sender_id }),
    )
    .await;
    Ok(msg)
}

pub async fn list_messages(
    state: &AppState,
    user_id: i64,
    peer_id: i64,
    before_id: Option<i64>,
    limit: Option<i64>,
) -> AppResult<Vec<EncryptedMessageDto>> {
    let limit = limit.unwrap_or(50).clamp(1, 200);
    let rows = if let Some(before) = before_id {
        sqlx::query(
            "SELECT id, sender_id, receiver_id, ciphertext, iv, algorithm, sender_key_version, receiver_key_version, nudge, style, created_at
             FROM messages
             WHERE ((sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1))
               AND id < $3
             ORDER BY id DESC
             LIMIT $4",
        )
        .bind(user_id)
        .bind(peer_id)
        .bind(before)
        .bind(limit)
        .fetch_all(&state.db)
        .await?
    } else {
        sqlx::query(
            "SELECT id, sender_id, receiver_id, ciphertext, iv, algorithm, sender_key_version, receiver_key_version, nudge, style, created_at
             FROM messages
             WHERE (sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1)
             ORDER BY id DESC
             LIMIT $3",
        )
        .bind(user_id)
        .bind(peer_id)
        .bind(limit)
        .fetch_all(&state.db)
        .await?
    };

    let mut out = Vec::with_capacity(rows.len());
    for row in rows.iter().rev() {
        out.push(map_message_row(row)?);
    }
    Ok(out)
}

pub async fn clear_messages(state: &AppState, user_id: i64, peer_id: i64) -> AppResult<()> {
    sqlx::query(
        "DELETE FROM messages
         WHERE (sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1)",
    )
    .bind(user_id)
    .bind(peer_id)
    .execute(&state.db)
    .await?;
    Ok(())
}

pub async fn set_user_presence(state: &AppState, user_id: i64, status: &Presence) -> AppResult<()> {
    sqlx::query("UPDATE users SET status = $1, updated_at = NOW() WHERE id = $2")
        .bind(presence_to_str(status))
        .bind(user_id)
        .execute(&state.db)
        .await?;
    Ok(())
}

/// Returns users who have `user_id` in their contact list so presence updates can be pushed.
pub async fn list_presence_watchers(state: &AppState, user_id: i64) -> AppResult<Vec<i64>> {
    let rows = sqlx::query("SELECT owner_id FROM contacts WHERE peer_id = $1")
        .bind(user_id)
        .fetch_all(&state.db)
        .await?;
    let mut ids = Vec::with_capacity(rows.len());
    for row in rows {
        ids.push(row.try_get("owner_id")?);
    }
    Ok(ids)
}
