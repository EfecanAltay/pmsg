use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Query, State,
    },
    http::{header, HeaderMap},
    response::Response,
};
use futures_util::{SinkExt, StreamExt};
use serde::Deserialize;
use tokio::sync::mpsc;

use crate::{
    error::{AppError, AppResult},
    modules::{
        notification::{dto::NotificationWsEvent, service},
        sec::token::verify_access_token,
    },
    state::AppState,
};

#[derive(Debug, Deserialize)]
pub struct NotifyWsQuery {
    pub token: Option<String>,
}

pub async fn ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<NotifyWsQuery>,
) -> AppResult<Response> {
    let token = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .map(str::to_owned)
        .or(query.token)
        .ok_or_else(|| AppError::Unauthorized("Bildirim WebSocket token eksik.".into()))?;

    let claims = verify_access_token(&token, &state.config.jwt_secret)?;
    let user_id = claims.sub;

    Ok(ws.on_upgrade(move |socket| handle_notification_socket(socket, state, user_id)))
}

async fn handle_notification_socket(socket: WebSocket, state: AppState, user_id: i64) {
    let (mut ws_sender, mut ws_receiver) = socket.split();
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();

    let (conn_id, _) = state.notify_hub.register(user_id, tx.clone()).await;

    // Immediately push current unread notification count upon connect.
    if let Ok(count) = service::unread_count(&state, user_id).await {
        if let Ok(frame) = serde_json::to_string(&NotificationWsEvent::UnreadCount {
            unread_count: count,
        }) {
            let _ = tx.send(frame);
        }
    }

    let send_task = tokio::spawn(async move {
        while let Some(msg) = rx.recv().await {
            if ws_sender.send(Message::Text(msg.into())).await.is_err() {
                break;
            }
        }
    });

    while let Some(Ok(frame)) = ws_receiver.next().await {
        if matches!(frame, Message::Close(_)) {
            break;
        }
    }

    send_task.abort();
    state.notify_hub.unregister(user_id, conn_id).await;
}
