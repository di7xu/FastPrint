use crate::db::{Database, NewOrderInput, OrderRecord, ShopConfig, UpdateShopPayload};
use crate::payments::{
    create_razorpay_order, resolve_credentials, verify_checkout_signature, verify_hmac_sha256_hex,
};
use crate::pdf::count_pdf_pages;
use crate::printer::{list_windows_printers, print_file_to_windows_printer, PrintJobOptions};
use crate::storage::FileStorage;
use crate::updater::{
    check_for_updates, download_and_verify_installer, launch_msi_installer,
    ping_supabase_keepalive,
};
use axum::body::Bytes;
use axum::extract::{Multipart, Path, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::Json;
use futures::stream::Stream;
use serde::{Deserialize, Serialize};
use std::convert::Infallible;
use std::net::UdpSocket;
use std::sync::Arc;
use tokio::io::AsyncWriteExt;
use tokio::sync::broadcast;
use tokio_stream::wrappers::BroadcastStream;
use tokio_stream::StreamExt;
use uuid::Uuid;

#[derive(Clone)]
pub struct AppState {
    pub db: Database,
    pub storage: FileStorage,
    pub events_tx: broadcast::Sender<SseMessage>,
    pub port: u16,
    pub data_dir: std::path::PathBuf,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SseMessage {
    pub shop_slug: String,
    pub event_type: String,
    pub payload: serde_json::Value,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatusPayload {
    pub status: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiError {
    pub error: String,
}

fn json_error(status: StatusCode, msg: impl Into<String>) -> Response {
    (status, Json(ApiError { error: msg.into() })).into_response()
}

pub async fn health() -> impl IntoResponse {
    Json(serde_json::json!({ "status": "ok", "engine": "rust-axum" }))
}

pub async fn network_info(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    let lan_ip = UdpSocket::bind("0.0.0.0:0")
        .and_then(|sock| {
            sock.connect("8.8.8.8:80")?;
            sock.local_addr()
        })
        .map(|addr| addr.ip().to_string())
        .ok();

    Json(serde_json::json!({
        "lanIp": lan_ip,
        "port": state.port
    }))
}

pub async fn list_shops(State(state): State<Arc<AppState>>) -> Response {
    match state.db.list_shops().await {
        Ok(shops) => Json(shops).into_response(),
        Err(e) => json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

pub async fn get_shop(State(state): State<Arc<AppState>>, Path(slug): Path<String>) -> Response {
    match state.db.get_shop(&slug).await {
        Ok(Some(shop)) => Json(shop).into_response(),
        Ok(None) => json_error(StatusCode::NOT_FOUND, "Shop not found"),
        Err(e) => json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

pub async fn update_shop(
    State(state): State<Arc<AppState>>,
    Path(slug): Path<String>,
    Json(payload): Json<UpdateShopPayload>,
) -> Response {
    if payload.name.trim().is_empty() {
        return json_error(StatusCode::BAD_REQUEST, "Shop name cannot be empty");
    }
    if payload.print_options.is_empty() {
        return json_error(
            StatusCode::BAD_REQUEST,
            "At least one print option must be active",
        );
    }

    let clean_slug = slug
        .trim()
        .to_lowercase()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' {
                c
            } else {
                '-'
            }
        })
        .collect::<String>();

    match state.db.upsert_shop(&clean_slug, payload).await {
        Ok(shop) => {
            broadcast_shop_update(&state.events_tx, &shop);
            Json(shop).into_response()
        }
        Err(e) => json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

pub async fn list_orders(State(state): State<Arc<AppState>>, Path(slug): Path<String>) -> Response {
    match state.db.list_orders(&slug).await {
        Ok(orders) => Json(orders).into_response(),
        Err(e) => json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

pub async fn get_order(State(state): State<Arc<AppState>>, Path(id): Path<String>) -> Response {
    match state.db.get_order(&id).await {
        Ok(Some(order)) => Json(order).into_response(),
        Ok(None) => json_error(StatusCode::NOT_FOUND, "Order not found"),
        Err(e) => json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

pub async fn create_order(
    State(state): State<Arc<AppState>>,
    Path(slug): Path<String>,
    mut multipart: Multipart,
) -> Response {
    let mut customer_name = String::from("Student");
    let mut print_option_id = String::new();
    let mut sides = String::from("single");
    let mut copies: i64 = 1;
    let mut client_page_count: i64 = 1;
    let mut addon_ids: Vec<String> = Vec::new();
    let mut payment_method = String::from("counter");

    let mut original_file_name = String::new();
    let mut file_ext = String::new();
    let mut object_name = String::new();
    let mut temp_path: Option<std::path::PathBuf> = None;
    let mut file_size_bytes: i64 = 0;

    while let Ok(Some(mut field)) = multipart.next_field().await {
        let name = field.name().unwrap_or("").to_string();
        if name == "file" {
            let fname = field
                .file_name()
                .map(|s| s.to_string())
                .unwrap_or_else(|| "document.pdf".to_string());
            let lower = fname.to_lowercase();
            let ext = if lower.ends_with(".pdf") {
                "pdf".to_string()
            } else if lower.ends_with(".docx") {
                "docx".to_string()
            } else {
                return json_error(
                    StatusCode::BAD_REQUEST,
                    "Only .pdf and .docx files are supported",
                );
            };

            original_file_name = sanitize_filename(&fname);
            file_ext = ext.clone();
            object_name = format!("{}.{}", Uuid::new_v4().simple(), ext);

            let tmp_target = std::env::temp_dir().join(format!("fp_{}", object_name));
            let mut out_file = match tokio::fs::File::create(&tmp_target).await {
                Ok(f) => f,
                Err(e) => {
                    return json_error(
                        StatusCode::INTERNAL_SERVER_ERROR,
                        format!("Temp file error: {}", e),
                    )
                }
            };

            let mut total_bytes: i64 = 0;
            while let Ok(Some(chunk)) = field.chunk().await {
                total_bytes += chunk.len() as i64;
                if let Err(e) = out_file.write_all(&chunk).await {
                    let _ = tokio::fs::remove_file(&tmp_target).await;
                    return json_error(
                        StatusCode::INTERNAL_SERVER_ERROR,
                        format!("Failed to write upload: {}", e),
                    );
                }
            }
            if let Err(e) = out_file.flush().await {
                let _ = tokio::fs::remove_file(&tmp_target).await;
                return json_error(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    format!("Failed to flush upload: {}", e),
                );
            }
            file_size_bytes = total_bytes;
            temp_path = Some(tmp_target);
        } else if let Ok(text) = field.text().await {
            match name.as_str() {
                "customerName" => customer_name = text,
                "printOptionId" => print_option_id = text,
                "sides" => {
                    if text == "double" {
                        sides = "double".to_string();
                    }
                }
                "copies" => copies = text.parse::<i64>().unwrap_or(1).clamp(1, 500),
                "pageCount" => client_page_count = text.parse::<i64>().unwrap_or(1).clamp(1, 5000),
                "addonIds" => {
                    if let Ok(parsed) = serde_json::from_str::<Vec<String>>(&text) {
                        addon_ids = parsed;
                    }
                }
                "paymentMethod" => {
                    if text == "online" {
                        payment_method = "online".to_string();
                    }
                }
                _ => {}
            }
        }
    }

    let Some(tmp_file) = temp_path else {
        return json_error(StatusCode::BAD_REQUEST, "Please attach a PDF or DOCX file");
    };

    if print_option_id.trim().is_empty() {
        let _ = tokio::fs::remove_file(&tmp_file).await;
        return json_error(StatusCode::BAD_REQUEST, "Please select a print option");
    }

    let verified_pages = if file_ext == "pdf" {
        let path_clone = tmp_file.clone();
        match tokio::task::spawn_blocking(move || count_pdf_pages(&path_clone)).await {
            Ok(Ok(pages)) => pages,
            Ok(Err(err_msg)) => {
                let _ = tokio::fs::remove_file(&tmp_file).await;
                return json_error(StatusCode::BAD_REQUEST, err_msg);
            }
            Err(_) => {
                let _ = tokio::fs::remove_file(&tmp_file).await;
                return json_error(StatusCode::INTERNAL_SERVER_ERROR, "PDF verification failed");
            }
        }
    } else {
        client_page_count
    };

    let stored_ref = match state
        .storage
        .store_from_temp_file(&tmp_file, &object_name, &file_ext)
        .await
    {
        Ok(r) => r,
        Err(e) => {
            let _ = tokio::fs::remove_file(&tmp_file).await;
            return json_error(StatusCode::INTERNAL_SERVER_ERROR, e);
        }
    };

    let input = NewOrderInput {
        shop_slug: slug.clone(),
        customer_name,
        file_name: original_file_name,
        file_ext,
        stored_file_path: stored_ref.clone(),
        file_size_bytes,
        page_count: verified_pages,
        print_option_id,
        sides,
        copies,
        addon_ids,
        payment_method,
    };

    match state.db.create_order(input).await {
        Ok(Ok(order)) => {
            if order.payment_status != "awaiting_payment" {
                broadcast_order_event(&state.events_tx, "order_created", &order);
            }
            (StatusCode::CREATED, Json(order)).into_response()
        }
        Ok(Err(business_err)) => {
            state.storage.delete_file(&stored_ref).await;
            json_error(StatusCode::BAD_REQUEST, business_err)
        }
        Err(db_err) => {
            state.storage.delete_file(&stored_ref).await;
            json_error(StatusCode::INTERNAL_SERVER_ERROR, db_err)
        }
    }
}

pub async fn update_order_status(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Json(payload): Json<UpdateStatusPayload>,
) -> Response {
    let status = payload.status.as_str();
    if !matches!(status, "placed" | "printing" | "ready") {
        return json_error(StatusCode::BAD_REQUEST, "Invalid order status");
    }

    match state.db.update_order_status(&id, status).await {
        Ok(Some((order, file_to_delete))) => {
            if let Some(stored_ref) = file_to_delete {
                state.storage.delete_file(&stored_ref).await;
            }
            broadcast_order_event(&state.events_tx, "order_updated", &order);
            Json(order).into_response()
        }
        Ok(None) => json_error(StatusCode::NOT_FOUND, "Order not found"),
        Err(e) => json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyPaymentPayload {
    pub razorpay_order_id: String,
    pub razorpay_payment_id: String,
    pub razorpay_signature: String,
}

pub async fn create_order_payment(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> Response {
    let order = match state.db.get_order(&id).await {
        Ok(Some(o)) => o,
        Ok(None) => return json_error(StatusCode::NOT_FOUND, "Order not found"),
        Err(e) => return json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    if order.payment_status == "paid" {
        return json_error(StatusCode::BAD_REQUEST, "Order is already paid.");
    }

    let shop = match state.db.get_shop(&order.shop_slug).await {
        Ok(Some(s)) => s,
        Ok(None) => return json_error(StatusCode::NOT_FOUND, "Shop not found"),
        Err(e) => return json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let raw_creds = match state.db.get_shop_payment_credentials(&order.shop_slug).await {
        Ok(Some(c)) => c,
        Ok(None) => return json_error(StatusCode::NOT_FOUND, "Shop not found"),
        Err(e) => return json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let resolved = match resolve_credentials(&raw_creds) {
        Ok(c) => c,
        Err(msg) => return json_error(StatusCode::BAD_REQUEST, msg),
    };

    let session = match create_razorpay_order(&order, &shop.name, &resolved).await {
        Ok(s) => s,
        Err(err) => return json_error(StatusCode::BAD_GATEWAY, err),
    };

    if let Err(err) = state
        .db
        .set_order_razorpay_order_id(&order.id, &session.razorpay_order_id, &session.settled_to)
        .await
    {
        return json_error(StatusCode::INTERNAL_SERVER_ERROR, err);
    }

    Json(session).into_response()
}

pub async fn verify_order_payment(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Json(payload): Json<VerifyPaymentPayload>,
) -> Response {
    let order = match state.db.get_order(&id).await {
        Ok(Some(o)) => o,
        Ok(None) => return json_error(StatusCode::NOT_FOUND, "Order not found"),
        Err(e) => return json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    if order.payment_status == "paid" {
        return Json(order).into_response();
    }

    if order.razorpay_order_id.trim().is_empty()
        || order.razorpay_order_id != payload.razorpay_order_id.trim()
    {
        return json_error(
            StatusCode::BAD_REQUEST,
            "Payment reference does not match this print order.",
        );
    }

    let raw_creds = match state.db.get_shop_payment_credentials(&order.shop_slug).await {
        Ok(Some(c)) => c,
        Ok(None) => return json_error(StatusCode::NOT_FOUND, "Shop not found"),
        Err(e) => return json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let resolved = match resolve_credentials(&raw_creds) {
        Ok(c) => c,
        Err(msg) => return json_error(StatusCode::BAD_REQUEST, msg),
    };

    if !verify_checkout_signature(
        &payload.razorpay_order_id,
        &payload.razorpay_payment_id,
        &payload.razorpay_signature,
        &resolved.key_secret,
    ) {
        return json_error(
            StatusCode::BAD_REQUEST,
            "Payment signature could not be verified.",
        );
    }

    match state
        .db
        .mark_order_paid(&order.id, "paid", Some(payload.razorpay_payment_id.trim()))
        .await
    {
        Ok(Some((updated, newly_paid))) => {
            if newly_paid {
                broadcast_order_event(&state.events_tx, "order_created", &updated);
            }
            Json(updated).into_response()
        }
        Ok(None) => json_error(StatusCode::NOT_FOUND, "Order not found"),
        Err(e) => json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

pub async fn mark_order_counter_paid(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> Response {
    match state.db.mark_order_paid(&id, "counter_paid", None).await {
        Ok(Some((updated, _))) => {
            broadcast_order_event(&state.events_tx, "order_updated", &updated);
            Json(updated).into_response()
        }
        Ok(None) => json_error(StatusCode::NOT_FOUND, "Order not found"),
        Err(e) => json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

pub async fn razorpay_webhook(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let webhook_secret = std::env::var("RAZORPAY_WEBHOOK_SECRET").unwrap_or_default();
    if webhook_secret.trim().is_empty() {
        return json_error(StatusCode::SERVICE_UNAVAILABLE, "Webhook secret is not set");
    }

    let sig = headers
        .get("x-razorpay-signature")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");

    if !verify_hmac_sha256_hex(&body, sig, &webhook_secret) {
        return json_error(StatusCode::BAD_REQUEST, "Invalid webhook signature");
    }

    let Ok(event_json) = serde_json::from_slice::<serde_json::Value>(&body) else {
        return json_error(StatusCode::BAD_REQUEST, "Invalid JSON payload");
    };

    let event_name = event_json["event"].as_str().unwrap_or("");
    if matches!(event_name, "order.paid" | "payment.captured") {
        let payment_entity = &event_json["payload"]["payment"]["entity"];
        let order_entity = &event_json["payload"]["order"]["entity"];

        let rzp_order_id = order_entity["id"]
            .as_str()
            .or_else(|| payment_entity["order_id"].as_str())
            .unwrap_or("")
            .trim();
        let rzp_payment_id = payment_entity["id"].as_str().unwrap_or("").trim();

        if !rzp_order_id.is_empty() {
            if let Ok(Some(order_id)) = state.db.find_order_id_by_razorpay_order_id(rzp_order_id).await {
                if let Ok(Some((updated, newly_paid))) = state
                    .db
                    .mark_order_paid(
                        &order_id,
                        "paid",
                        if rzp_payment_id.is_empty() {
                            None
                        } else {
                            Some(rzp_payment_id)
                        },
                    )
                    .await
                {
                    if newly_paid {
                        broadcast_order_event(&state.events_tx, "order_created", &updated);
                    }
                }
            }
        }
    }

    Json(serde_json::json!({ "ok": true })).into_response()
}

pub async fn stream_order_file(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> Response {
    let record = match state.db.get_order_file(&id).await {
        Ok(Some(r)) => r,
        Ok(None) => return json_error(StatusCode::NOT_FOUND, "Order not found"),
        Err(e) => return json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let (file_name, file_ext, path_opt) = record;
    let Some(stored_ref) = path_opt else {
        return json_error(
            StatusCode::GONE,
            "File has been auto-cleaned after order completion.",
        );
    };

    let body = match state.storage.stream_file(&stored_ref).await {
        Ok(b) => b,
        Err(e) => return json_error(StatusCode::NOT_FOUND, e),
    };

    let content_type = if file_ext == "pdf" {
        "application/pdf"
    } else {
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    };

    let mut resp = Response::new(body);
    let headers = resp.headers_mut();
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(content_type));
    if let Ok(disp) = HeaderValue::from_str(&format!("inline; filename=\"{}\"", file_name)) {
        headers.insert(header::CONTENT_DISPOSITION, disp);
    }
    resp
}

pub async fn list_printers() -> Response {
    match tokio::task::spawn_blocking(list_windows_printers).await {
        Ok(Ok(printers)) => Json(printers).into_response(),
        Ok(Err(e)) => json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
        Err(_) => json_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to list printers"),
    }
}

pub async fn print_order(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Json(opts): Json<PrintJobOptions>,
) -> Response {
    let record = match state.db.get_order_file(&id).await {
        Ok(Some(r)) => r,
        Ok(None) => return json_error(StatusCode::NOT_FOUND, "Order not found"),
        Err(e) => return json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let (_file_name, file_ext, path_opt) = record;
    let Some(stored_ref) = path_opt else {
        return json_error(
            StatusCode::GONE,
            "Document is no longer available because this order was already completed.",
        );
    };

    let (local_path, should_delete_temp) =
        match state.storage.materialize_local_temp(&stored_ref, &file_ext).await {
            Ok(res) => res,
            Err(e) => return json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
        };

    let path_for_print = local_path.clone();
    let ext_clone = file_ext.clone();
    let print_result = tokio::task::spawn_blocking(move || {
        print_file_to_windows_printer(&path_for_print, &ext_clone, &opts)
    })
    .await;

    if should_delete_temp {
        let _ = tokio::fs::remove_file(&local_path).await;
    }

    let message = match print_result {
        Ok(Ok(msg)) => msg,
        Ok(Err(e)) => return json_error(StatusCode::BAD_REQUEST, e),
        Err(_) => return json_error(StatusCode::INTERNAL_SERVER_ERROR, "Print worker failed"),
    };

    // Move order status to 'printing' if still 'placed'
    let current = match state.db.get_order(&id).await {
        Ok(Some(o)) => o,
        Ok(None) => return json_error(StatusCode::NOT_FOUND, "Order not found"),
        Err(e) => return json_error(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let final_order = if current.status == "placed" {
        match state.db.update_order_status(&id, "printing").await {
            Ok(Some((updated, _))) => {
                broadcast_order_event(&state.events_tx, "order_updated", &updated);
                updated
            }
            _ => current,
        }
    } else {
        current
    };

    Json(serde_json::json!({
        "order": final_order,
        "message": message
    }))
    .into_response()
}

pub async fn sse_events(
    State(state): State<Arc<AppState>>,
    Path(slug): Path<String>,
) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let rx = state.events_tx.subscribe();
    let stream = BroadcastStream::new(rx).filter_map(move |msg| match msg {
        Ok(ev) if ev.shop_slug == slug => {
            let data = serde_json::to_string(&ev.payload).unwrap_or_default();
            Some(Ok(Event::default().event(ev.event_type).data(data)))
        }
        _ => None,
    });

    Sse::new(stream).keep_alive(KeepAlive::default())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadUpdatePayload {
    pub download_url: String,
    pub installer_filename: String,
    #[serde(default)]
    pub sha256: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallUpdatePayload {
    pub file_path: String,
}

pub async fn check_app_update() -> Response {
    let result = check_for_updates().await;
    Json(result).into_response()
}

pub async fn supabase_keepalive() -> Response {
    match ping_supabase_keepalive().await {
        Ok(true) => Json(serde_json::json!({ "ok": true, "pinged": true })).into_response(),
        Ok(false) => Json(serde_json::json!({
            "ok": true,
            "pinged": false,
            "reason": "Supabase env not configured"
        }))
        .into_response(),
        Err(err) => json_error(StatusCode::BAD_GATEWAY, err),
    }
}

pub async fn download_app_update(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<DownloadUpdatePayload>,
) -> Response {
    if payload.download_url.trim().is_empty() {
        return json_error(StatusCode::BAD_REQUEST, "Installer source is missing");
    }
    match download_and_verify_installer(
        &state.data_dir,
        payload.download_url.trim(),
        payload.installer_filename.trim(),
        &payload.sha256,
    )
    .await
    {
        Ok(res) => Json(res).into_response(),
        Err(err) => json_error(StatusCode::BAD_GATEWAY, err),
    }
}

pub async fn install_app_update(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<InstallUpdatePayload>,
) -> Response {
    match launch_msi_installer(&state.data_dir, payload.file_path.trim()) {
        Ok(()) => Json(serde_json::json!({
            "started": true,
            "message": "Windows update setup started."
        }))
        .into_response(),
        Err(err) => json_error(StatusCode::BAD_REQUEST, err),
    }
}

fn broadcast_shop_update(tx: &broadcast::Sender<SseMessage>, shop: &ShopConfig) {
    if let Ok(val) = serde_json::to_value(shop) {
        let _ = tx.send(SseMessage {
            shop_slug: shop.slug.clone(),
            event_type: "shop_updated".to_string(),
            payload: val,
        });
    }
}

fn broadcast_order_event(tx: &broadcast::Sender<SseMessage>, event_type: &str, order: &OrderRecord) {
    if let Ok(val) = serde_json::to_value(order) {
        let _ = tx.send(SseMessage {
            shop_slug: order.shop_slug.clone(),
            event_type: event_type.to_string(),
            payload: val,
        });
    }
}

fn sanitize_filename(name: &str) -> String {
    let base = name
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("document.pdf")
        .trim();
    let cleaned: String = base
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | ' ') {
                c
            } else {
                '_'
            }
        })
        .collect();
    if cleaned.is_empty() {
        "document.pdf".to_string()
    } else {
        cleaned
    }
}
