use chrono::{DateTime, Utc};
use pmsg_core::Presence;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
pub struct UserProfile {
    pub id: i64,
    pub email: String,
    pub username: String,
    pub name: String,
    pub mood: String,
    pub status: Presence,
    pub pic: u8,
}

#[derive(Debug, Clone, Serialize)]
pub struct PublicUser {
    pub id: i64,
    pub username: String,
    pub name: String,
    pub mood: String,
    pub status: Presence,
    pub pic: u8,
}

#[derive(Debug, Deserialize)]
pub struct UpdateProfileRequest {
    pub name: Option<String>,
    pub mood: Option<String>,
    pub pic: Option<u8>,
    pub status: Option<Presence>,
}

#[derive(Debug, Deserialize)]
pub struct SearchQuery {
    pub q: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ContactItem {
    pub id: i64,
    pub username: String,
    pub name: String,
    pub mood: String,
    pub status: Presence,
    pub pic: u8,
    pub favorite: bool,
    pub nickname: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct AddContactRequest {
    pub peer_id: Option<i64>,
    pub identity: Option<String>,
    pub favorite: Option<bool>,
    pub nickname: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateContactRequest {
    pub favorite: Option<bool>,
    pub nickname: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ContactRequestItem {
    pub id: i64,
    pub requester: PublicUser,
    pub target: PublicUser,
    pub favorite: bool,
    pub nickname: Option<String>,
    pub status: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
pub struct ContactRequestListResponse {
    pub incoming: Vec<ContactRequestItem>,
    pub outgoing: Vec<ContactRequestItem>,
}

#[derive(Debug, Deserialize)]
pub struct UpsertKeyBundleRequest {
    pub public_key: String,
    pub encrypted_private_key: Option<String>,
    pub key_salt: Option<String>,
    pub key_iv: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct PublicKeyResponse {
    pub user_id: i64,
    pub public_key: String,
    pub fingerprint: String,
    pub key_version: i32,
}

#[derive(Debug, Serialize)]
pub struct KeyBackupResponse {
    pub public_key: String,
    pub fingerprint: String,
    pub key_version: i32,
    pub encrypted_private_key: Option<String>,
    pub key_salt: Option<String>,
    pub key_iv: Option<String>,
}
