use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
};

use tokio::sync::{mpsc, RwLock};

type UserSessions = Vec<(u64, mpsc::UnboundedSender<String>)>;

#[derive(Clone, Default)]
pub struct ConnectionHub {
    next_conn_id: Arc<AtomicU64>,
    connections: Arc<RwLock<HashMap<i64, UserSessions>>>,
}

impl ConnectionHub {
    pub fn new() -> Self {
        Self::default()
    }

    /// Registers a new WebSocket connection for `user_id`.
    /// Returns `(conn_id, is_first_connection)`.
    pub async fn register(&self, user_id: i64, tx: mpsc::UnboundedSender<String>) -> (u64, bool) {
        let conn_id = self.next_conn_id.fetch_add(1, Ordering::Relaxed);
        let mut map = self.connections.write().await;
        let entry = map.entry(user_id).or_default();
        let is_first = entry.is_empty();
        entry.push((conn_id, tx));
        (conn_id, is_first)
    }

    /// Unregisters a connection. Returns `true` if the user has no remaining open connections.
    pub async fn unregister(&self, user_id: i64, conn_id: u64) -> bool {
        let mut map = self.connections.write().await;
        if let Some(list) = map.get_mut(&user_id) {
            list.retain(|(id, _)| *id != conn_id);
            if list.is_empty() {
                map.remove(&user_id);
                return true;
            }
            return false;
        }
        true
    }

    /// Sends a serialized JSON payload to all open connections of `user_id`.
    pub async fn send_to_user(&self, user_id: i64, payload: &str) {
        let map = self.connections.read().await;
        if let Some(list) = map.get(&user_id) {
            for (_, tx) in list {
                let _ = tx.send(payload.to_owned());
            }
        }
    }

    /// Sends a serialized JSON payload to multiple users.
    pub async fn broadcast_to_users(&self, user_ids: &[i64], payload: &str) {
        let map = self.connections.read().await;
        for uid in user_ids {
            if let Some(list) = map.get(uid) {
                for (_, tx) in list {
                    let _ = tx.send(payload.to_owned());
                }
            }
        }
    }
}
