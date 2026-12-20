use chrono::{DateTime, Utc};
use pmsg_core::{Presence, Style};
use serde::{Deserialize, Serialize};

use crate::modules::sec::e2ee::DEFAULT_E2EE_ALGORITHM;

#[derive(Debug, Clone, Serialize)]
pub struct EncryptedMessageDto {
    pub id: i64,
    pub sender_id: i64,
    pub receiver_id: i64,
    pub ciphertext: String,
    pub iv: String,
    pub algorithm: String,
    pub sender_key_version: i32,
    pub receiver_key_version: i32,
    pub nudge: bool,
    pub style: Style,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct HistoryQuery {
    pub before_id: Option<i64>,
    pub limit: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type")]
pub enum ClientWsEvent {
    #[serde(rename = "chat:send")]
    Send {
        receiver_id: i64,
        ciphertext: String,
        iv: String,
        #[serde(default = "default_algorithm")]
        algorithm: String,
        #[serde(default = "default_key_version")]
        sender_key_version: i32,
        #[serde(default = "default_key_version")]
        receiver_key_version: i32,
        #[serde(default)]
        style: Style,
    },
    #[serde(rename = "chat:nudge")]
    Nudge { receiver_id: i64 },
    #[serde(rename = "chat:typing")]
    Typing { receiver_id: i64, typing: bool },
    #[serde(rename = "presence:set")]
    SetPresence { status: Presence },
}

#[derive(Debug, Serialize)]
#[serde(tag = "type")]
pub enum ServerWsEvent {
    #[serde(rename = "chat:message")]
    Message(EncryptedMessageDto),
    #[serde(rename = "chat:typing")]
    Typing { sender_id: i64, typing: bool },
    #[serde(rename = "presence:update")]
    PresenceUpdate { user_id: i64, status: Presence },
    #[serde(rename = "error")]
    Error { code: String, message: String },
}

fn default_algorithm() -> String {
    DEFAULT_E2EE_ALGORITHM.to_string()
}

fn default_key_version() -> i32 {
    1
}
