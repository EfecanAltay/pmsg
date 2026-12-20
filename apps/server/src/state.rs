use std::sync::Arc;
use sqlx::PgPool;

use crate::{config::Config, modules::chat::hub::ConnectionHub};

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub config: Arc<Config>,
    pub hub: ConnectionHub,
    pub notify_hub: ConnectionHub,
}

impl AppState {
    pub fn new(db: PgPool, config: Config) -> Self {
        Self {
            db,
            config: Arc::new(config),
            hub: ConnectionHub::new(),
            notify_hub: ConnectionHub::new(),
        }
    }
}
