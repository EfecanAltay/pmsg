use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Query, State,
    },
    http::{header, HeaderMap},
    response::Response,
};
use futures_util::{SinkExt, StreamExt};
use pmsg_core::Presence;
use serde::Deserialize;
use tokio::sync::mpsc;

use crate::{
    error::{AppError, AppResult},
    modules::{
        chat::{
            dto::{ClientWsEvent, ServerWsEvent},
            service::{self, SaveEncryptedInput},
        },
        sec::token::verify_access_token,
    },
    state::AppState,
};

#[derive(Debug, Deserialize)]
pub struct WsAuthQuery {
    pub token: Option<String>,
}

pub async fn ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<WsAuthQuery>,
) -> AppResult<Response> {
    let token = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .map(str::to_owned)
        .or(query.token)
        .ok_or_else(|| AppError::Unauthorized("WebSocket token eksik.".into()))?;

    let claims = verify_access_token(&token, &state.config.jwt_secret)?;
    let user_id = claims.sub;

    Ok(ws.on_upgrade(move |socket| handle_socket(socket, state, user_id)))
}

async fn broadcast_presence(state: &AppState, user_id: i64, status: Presence) {
    if let Ok(watchers) = service::list_presence_watchers(state, user_id).await {
        if let Ok(payload) =
            serde_json::to_string(&ServerWsEvent::PresenceUpdate { user_id, status })
        {
            state.hub.broadcast_to_users(&watchers, &payload).await;
            state.hub.send_to_user(user_id, &payload).await;
        }
    }
}

async fn send_error(tx: &mpsc::UnboundedSender<String>, code: &str, message: String) {
    if let Ok(payload) = serde_json::to_string(&ServerWsEvent::Error {
        code: code.to_string(),
        message,
    }) {
        let _ = tx.send(payload);
    }
}

async fn handle_socket(socket: WebSocket, state: AppState, user_id: i64) {
    let (mut ws_sender, mut ws_receiver) = socket.split();
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();

    let (conn_id, is_first) = state.hub.register(user_id, tx.clone()).await;
    if is_first {
        let _ = service::set_user_presence(&state, user_id, &Presence::Online).await;
        broadcast_presence(&state, user_id, Presence::Online).await;
    }

    let send_task = tokio::spawn(async move {
        while let Some(msg) = rx.recv().await {
            if ws_sender.send(Message::Text(msg.into())).await.is_err() {
                break;
            }
        }
    });

    while let Some(Ok(frame)) = ws_receiver.next().await {
        match frame {
            Message::Text(text) => {
                let parsed: Result<ClientWsEvent, _> = serde_json::from_str(&text);
                match parsed {
                    Ok(ClientWsEvent::Send {
                        receiver_id,
                        ciphertext,
                        iv,
                        algorithm,
                        sender_key_version,
                        receiver_key_version,
                        style,
                    }) => {
                        match service::save_encrypted_message(
                            &state,
                            SaveEncryptedInput {
                                sender_id: user_id,
                                receiver_id,
                                ciphertext,
                                iv,
                                algorithm,
                                sender_key_version,
                                receiver_key_version,
                                style,
                            },
                        )
                        .await
                        {
                            Ok(saved) => {
                                if let Ok(payload) =
                                    serde_json::to_string(&ServerWsEvent::Message(saved))
                                {
                                    state.hub.send_to_user(receiver_id, &payload).await;
                                    state.hub.send_to_user(user_id, &payload).await;
                                }
                            }
                            Err(err) => send_error(&tx, "SEND_FAILED", format!("{err:?}")).await,
                        }
                    }
                    Ok(ClientWsEvent::Nudge { receiver_id }) => {
                        match service::save_nudge(&state, user_id, receiver_id).await {
                            Ok(saved) => {
                                if let Ok(payload) =
                                    serde_json::to_string(&ServerWsEvent::Message(saved))
                                {
                                    state.hub.send_to_user(receiver_id, &payload).await;
                                    state.hub.send_to_user(user_id, &payload).await;
                                }
                            }
                            Err(err) => send_error(&tx, "NUDGE_FAILED", format!("{err:?}")).await,
                        }
                    }
                    Ok(ClientWsEvent::Typing {
                        receiver_id,
                        typing,
                    }) => {
                        if let Ok(payload) = serde_json::to_string(&ServerWsEvent::Typing {
                            sender_id: user_id,
                            typing,
                        }) {
                            state.hub.send_to_user(receiver_id, &payload).await;
                        }
                    }
                    Ok(ClientWsEvent::SetPresence { status }) => {
                        if service::set_user_presence(&state, user_id, &status)
                            .await
                            .is_ok()
                        {
                            broadcast_presence(&state, user_id, status).await;
                        }
                    }
                    Err(_) => {
                        send_error(
                            &tx,
                            "INVALID_EVENT",
                            "Geçersiz WebSocket olay formatı.".into(),
                        )
                        .await;
                    }
                }
            }
            Message::Close(_) => break,
            _ => {}
        }
    }

    send_task.abort();
    let is_last = state.hub.unregister(user_id, conn_id).await;
    if is_last {
        let _ = service::set_user_presence(&state, user_id, &Presence::Offline).await;
        broadcast_presence(&state, user_id, Presence::Offline).await;
    }
}
