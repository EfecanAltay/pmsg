use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    routing::{get, patch, post, put},
    Json, Router,
};

use crate::{
    error::AppResult,
    modules::{
        sec::extractor::AuthUser,
        user::{
            dto::{
                AddContactRequest, ContactItem, ContactRequestItem, ContactRequestListResponse,
                KeyBackupResponse, PublicKeyResponse, PublicUser, SearchQuery,
                UpdateContactRequest, UpdateProfileRequest, UpsertKeyBundleRequest, UserProfile,
            },
            service,
        },
    },
    state::AppState,
};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/me", get(get_me).patch(update_me).delete(delete_me))
        .route("/me/keys", put(upsert_my_keys))
        .route("/me/key-backup", get(get_my_key_backup))
        .route("/search", get(search_users))
        .route("/contacts", get(list_contacts).post(send_contact_request))
        .route(
            "/contacts/{peer_id}",
            patch(update_contact).delete(remove_contact),
        )
        .route("/contact-requests", get(list_contact_requests))
        .route(
            "/contact-requests/{request_id}/accept",
            post(accept_contact_request),
        )
        .route(
            "/contact-requests/{request_id}/reject",
            post(reject_contact_request),
        )
        .route("/{id}", get(get_public_user))
        .route("/{id}/keys", get(get_user_public_key))
}

async fn get_me(State(state): State<AppState>, auth: AuthUser) -> AppResult<Json<UserProfile>> {
    Ok(Json(service::get_me(&state, auth.user_id).await?))
}

async fn update_me(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateProfileRequest>,
) -> AppResult<Json<UserProfile>> {
    Ok(Json(service::update_me(&state, auth.user_id, req).await?))
}

async fn delete_me(State(state): State<AppState>, auth: AuthUser) -> AppResult<StatusCode> {
    service::delete_me(&state, auth.user_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn search_users(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<SearchQuery>,
) -> AppResult<Json<Vec<PublicUser>>> {
    Ok(Json(
        service::search_users(&state, auth.user_id, &query.q).await?,
    ))
}

async fn get_public_user(
    State(state): State<AppState>,
    _auth: AuthUser,
    Path(id): Path<i64>,
) -> AppResult<Json<PublicUser>> {
    Ok(Json(service::get_public_user(&state, id).await?))
}

async fn list_contacts(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<Vec<ContactItem>>> {
    Ok(Json(service::list_contacts(&state, auth.user_id).await?))
}

async fn send_contact_request(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<AddContactRequest>,
) -> AppResult<(StatusCode, Json<ContactRequestItem>)> {
    let created = service::send_contact_request(&state, auth.user_id, req).await?;
    Ok((StatusCode::ACCEPTED, Json(created)))
}

async fn list_contact_requests(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<ContactRequestListResponse>> {
    Ok(Json(
        service::list_contact_requests(&state, auth.user_id).await?,
    ))
}

async fn accept_contact_request(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(request_id): Path<i64>,
) -> AppResult<Json<ContactItem>> {
    Ok(Json(
        service::accept_contact_request(&state, auth.user_id, request_id).await?,
    ))
}

async fn reject_contact_request(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(request_id): Path<i64>,
) -> AppResult<StatusCode> {
    service::reject_contact_request(&state, auth.user_id, request_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn update_contact(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(peer_id): Path<i64>,
    Json(req): Json<UpdateContactRequest>,
) -> AppResult<Json<ContactItem>> {
    Ok(Json(
        service::update_contact(&state, auth.user_id, peer_id, req).await?,
    ))
}

async fn remove_contact(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(peer_id): Path<i64>,
) -> AppResult<StatusCode> {
    service::remove_contact(&state, auth.user_id, peer_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn upsert_my_keys(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpsertKeyBundleRequest>,
) -> AppResult<Json<PublicKeyResponse>> {
    Ok(Json(
        service::upsert_my_keys(&state, auth.user_id, req).await?,
    ))
}

async fn get_my_key_backup(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<KeyBackupResponse>> {
    Ok(Json(
        service::get_my_key_backup(&state, auth.user_id).await?,
    ))
}

async fn get_user_public_key(
    State(state): State<AppState>,
    _auth: AuthUser,
    Path(id): Path<i64>,
) -> AppResult<Json<PublicKeyResponse>> {
    Ok(Json(service::get_user_public_key(&state, id).await?))
}
