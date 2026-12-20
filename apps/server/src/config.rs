use std::{env, path::Path};

#[derive(Clone, Debug)]
pub struct Config {
    pub database_url: String,
    pub jwt_secret: String,
    pub access_token_ttl_secs: i64,
    pub refresh_token_ttl_days: i64,
    pub server_addr: String,
    pub cors_origin: String,
}

fn load_dotenv() {
    if dotenvy::dotenv().is_ok() {
        return;
    }
    let server_env = Path::new("apps/server/.env");
    if server_env.is_file() && dotenvy::from_path(server_env).is_ok() {
        return;
    }
    if let Ok(exe) = env::current_exe() {
        if let Some(dir) = exe.parent() {
            let exe_env = dir.join(".env");
            if exe_env.is_file() {
                let _ = dotenvy::from_path(exe_env);
            }
        }
    }
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        load_dotenv();

        let database_url = env::var("DATABASE_URL")
            .map_err(|_| "DATABASE_URL ortam değişkeni tanımlı değil.".to_string())?;
        let jwt_secret = env::var("JWT_SECRET")
            .map_err(|_| "JWT_SECRET ortam değişkeni tanımlı değil.".to_string())?;
        if jwt_secret.len() < 32 {
            return Err("JWT_SECRET en az 32 karakter olmalıdır.".to_string());
        }

        let access_token_ttl_secs = env::var("ACCESS_TOKEN_TTL_SECS")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(900);
        let refresh_token_ttl_days = env::var("REFRESH_TOKEN_TTL_DAYS")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(30);
        let server_addr =
            env::var("SERVER_ADDR").unwrap_or_else(|_| "127.0.0.1:8080".to_string());
        let cors_origin =
            env::var("CORS_ORIGIN").unwrap_or_else(|_| "http://127.0.0.1:5173".to_string());

        Ok(Self {
            database_url,
            jwt_secret,
            access_token_ttl_secs,
            refresh_token_ttl_days,
            server_addr,
            cors_origin,
        })
    }
}
