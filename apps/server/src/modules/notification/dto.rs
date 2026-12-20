use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::Value;

#[derive(Debug, Clone, Serialize)]
pub struct NotificationItem {
    pub id: i64,
    pub kind: String,
    pub title: String,
    pub body: String,
    pub payload: Value,
    pub read_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
pub struct NotificationListResponse {
    pub unread_count: i64,
    pub items: Vec<NotificationItem>,
}

#[derive(Debug, Serialize)]
#[serde(tag = "type")]
pub enum NotificationWsEvent {
    #[serde(rename = "notification:new")]
    New { notification: NotificationItem },
    #[serde(rename = "notification:unread_count")]
    UnreadCount { unread_count: i64 },
}
