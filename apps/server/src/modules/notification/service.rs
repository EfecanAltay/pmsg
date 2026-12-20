use serde_json::Value;
use sqlx::Row;

use crate::{
    error::{AppError, AppResult},
    modules::notification::dto::{NotificationItem, NotificationListResponse, NotificationWsEvent},
    state::AppState,
};

fn map_notification(row: &sqlx::postgres::PgRow) -> Result<NotificationItem, sqlx::Error> {
    let payload_raw: String = row.try_get("payload_text")?;
    let payload: Value =
        serde_json::from_str(&payload_raw).unwrap_or(Value::Object(Default::default()));
    Ok(NotificationItem {
        id: row.try_get("id")?,
        kind: row.try_get("kind")?,
        title: row.try_get("title")?,
        body: row.try_get("body")?,
        payload,
        read_at: row.try_get("read_at")?,
        created_at: row.try_get("created_at")?,
    })
}

pub async fn unread_count(state: &AppState, user_id: i64) -> AppResult<i64> {
    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND read_at IS NULL",
    )
    .bind(user_id)
    .fetch_one(&state.db)
    .await?;
    Ok(count)
}

/// Persists a notification in PostgreSQL and immediately pushes it over `/ws/notifications`.
pub async fn notify_user(
    state: &AppState,
    user_id: i64,
    kind: &str,
    title: &str,
    body: &str,
    payload: Value,
) -> AppResult<NotificationItem> {
    let payload_str = serde_json::to_string(&payload).unwrap_or_else(|_| "{}".into());
    let row = sqlx::query(
        "INSERT INTO notifications (user_id, kind, title, body, payload)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         RETURNING id, kind, title, body, payload::text AS payload_text, read_at, created_at",
    )
    .bind(user_id)
    .bind(kind)
    .bind(title)
    .bind(body)
    .bind(payload_str)
    .fetch_one(&state.db)
    .await?;

    let item = map_notification(&row)?;
    if let Ok(frame) = serde_json::to_string(&NotificationWsEvent::New {
        notification: item.clone(),
    }) {
        state.notify_hub.send_to_user(user_id, &frame).await;
    }
    Ok(item)
}

pub async fn list_notifications(
    state: &AppState,
    user_id: i64,
) -> AppResult<NotificationListResponse> {
    let rows = sqlx::query(
        "SELECT id, kind, title, body, payload::text AS payload_text, read_at, created_at
         FROM notifications
         WHERE user_id = $1
         ORDER BY id DESC
         LIMIT 50",
    )
    .bind(user_id)
    .fetch_all(&state.db)
    .await?;

    let mut items = Vec::with_capacity(rows.len());
    for row in &rows {
        items.push(map_notification(row)?);
    }
    let unread = unread_count(state, user_id).await?;
    Ok(NotificationListResponse {
        unread_count: unread,
        items,
    })
}

pub async fn mark_read(state: &AppState, user_id: i64, notification_id: i64) -> AppResult<()> {
    let res = sqlx::query(
        "UPDATE notifications
         SET read_at = COALESCE(read_at, NOW())
         WHERE id = $1 AND user_id = $2",
    )
    .bind(notification_id)
    .bind(user_id)
    .execute(&state.db)
    .await?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound("Bildirim bulunamadı.".into()));
    }
    push_unread_count(state, user_id).await;
    Ok(())
}

pub async fn mark_all_read(state: &AppState, user_id: i64) -> AppResult<()> {
    sqlx::query("UPDATE notifications SET read_at = NOW() WHERE user_id = $1 AND read_at IS NULL")
        .bind(user_id)
        .execute(&state.db)
        .await?;
    push_unread_count(state, user_id).await;
    Ok(())
}

async fn push_unread_count(state: &AppState, user_id: i64) {
    if let Ok(count) = unread_count(state, user_id).await {
        if let Ok(frame) = serde_json::to_string(&NotificationWsEvent::UnreadCount {
            unread_count: count,
        }) {
            state.notify_hub.send_to_user(user_id, &frame).await;
        }
    }
}
