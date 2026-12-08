pub mod db;
pub mod payments;
pub mod pdf;
pub mod printer;
pub mod routes;
pub mod storage;
pub mod updater;

use axum::extract::DefaultBodyLimit;
use axum::http::{HeaderValue, Method};
use axum::routing::{get, patch, post};
use axum::Router;
use db::Database;
use routes::{
    check_app_update, create_order, create_order_payment, download_app_update, get_order,
    get_shop, health, install_app_update, list_orders, list_printers, list_shops,
    mark_order_counter_paid, network_info, print_order, razorpay_webhook, sse_events,
    stream_order_file, supabase_keepalive, update_order_status, update_shop, verify_order_payment,
    AppState,
};
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;
use storage::FileStorage;
use tokio::sync::broadcast;
use tower_http::compression::Compression;
use tower_http::cors::{AllowOrigin, Any, CorsLayer};
use tower_http::services::{ServeDir, ServeFile};

pub async fn start_server(
    data_dir: PathBuf,
    frontend_dist: Option<PathBuf>,
    port: u16,
) -> Result<(), String> {
    dotenvy::dotenv().ok();

    let db_path = data_dir.join("data").join("print_pickup.db");
    let uploads_dir = data_dir.join("uploads");

    let db = Database::init(&db_path).await?;
    let storage = FileStorage::from_env(uploads_dir);
    let (events_tx, _) = broadcast::channel(256);

    let state = Arc::new(AppState {
        db,
        storage,
        events_tx,
        port,
        data_dir,
    });

    let cors = build_cors_layer();

    let api_router = Router::new()
        .route("/api/health", get(health))
        .route("/api/network-info", get(network_info))
        .route("/api/shops", get(list_shops))
        .route("/api/shops/{slug}", get(get_shop).put(update_shop))
        .route(
            "/api/shops/{slug}/orders",
            get(list_orders).post(create_order),
        )
        .route("/api/orders/{id}", get(get_order))
        .route("/api/orders/{id}/status", patch(update_order_status))
        .route("/api/orders/{id}/print", post(print_order))
        .route("/api/orders/{id}/create-payment", post(create_order_payment))
        .route("/api/orders/{id}/verify-payment", post(verify_order_payment))
        .route("/api/orders/{id}/mark-paid", post(mark_order_counter_paid))
        .route("/api/payments/webhook", post(razorpay_webhook))
        .route("/api/printers", get(list_printers))
        .route("/api/files/{id}", get(stream_order_file))
        .route("/api/events/{slug}", get(sse_events))
        .route("/api/app/update-check", get(check_app_update))
        .route("/api/app/download-update", post(download_app_update))
        .route("/api/app/install-update", post(install_app_update))
        .route("/api/keepalive", get(supabase_keepalive))
        .layer(DefaultBodyLimit::max(100 * 1024 * 1024))
        .layer(cors)
        .with_state(state);

    let app = match frontend_dist {
        Some(dist) if dist.join("index.html").exists() => {
            let index_file = dist.join("index.html");
            let spa_service =
                Compression::new(ServeDir::new(&dist).fallback(ServeFile::new(index_file)));
            api_router.fallback_service(spa_service)
        }
        _ => api_router.route("/", get(health)),
    };

    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .map_err(|e| format!("Failed to bind port {}: {}", port, e))?;

    println!("Print & Pickup listening on http://0.0.0.0:{}", port);

    // Background Supabase keep-alive loop (every 6 hours when SUPABASE_URL is configured)
    tokio::spawn(async {
        tokio::time::sleep(std::time::Duration::from_secs(15)).await;
        loop {
            if let Err(err) = updater::ping_supabase_keepalive().await {
                eprintln!("Keep-alive check skipped/failed: {}", err);
            }
            tokio::time::sleep(std::time::Duration::from_secs(6 * 60 * 60)).await;
        }
    });

    axum::serve(listener, app)
        .await
        .map_err(|e| format!("Server error: {}", e))
}

fn build_cors_layer() -> CorsLayer {
    let raw = std::env::var("ALLOWED_ORIGINS").unwrap_or_else(|_| "*".to_string());
    let trimmed = raw.trim();

    let base = CorsLayer::new()
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers(Any);

    if trimmed.is_empty() || trimmed == "*" {
        return base.allow_origin(Any);
    }

    let origins: Vec<HeaderValue> = trimmed
        .split(',')
        .filter_map(|s| HeaderValue::from_str(s.trim().trim_end_matches('/')).ok())
        .collect();

    if origins.is_empty() {
        base.allow_origin(Any)
    } else {
        base.allow_origin(AllowOrigin::list(origins))
    }
}
