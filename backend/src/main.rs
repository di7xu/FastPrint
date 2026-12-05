mod db;
mod pdf;
mod routes;
mod storage;

use axum::extract::DefaultBodyLimit;
use axum::http::{HeaderValue, Method};
use axum::routing::{get, patch};
use axum::Router;
use db::Database;
use routes::{
    create_order, get_order, get_shop, health, list_orders, list_shops, network_info, sse_events,
    stream_order_file, update_order_status, update_shop, AppState,
};
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;
use storage::FileStorage;
use tokio::sync::broadcast;
use tower_http::cors::{AllowOrigin, Any, CorsLayer};
use tower_http::services::{ServeDir, ServeFile};

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();

    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(8080);

    let root_dir = resolve_project_root();
    let db_path = root_dir.join("data").join("print_pickup.db");
    let uploads_dir = root_dir.join("uploads");
    let frontend_dist = root_dir.join("frontend").join("dist");

    let db = Database::init(&db_path)
        .await
        .expect("Failed to initialize database");
    let storage = FileStorage::from_env(uploads_dir);
    let (events_tx, _) = broadcast::channel(256);

    let state = Arc::new(AppState {
        db,
        storage,
        events_tx,
        port,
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
        .route("/api/files/{id}", get(stream_order_file))
        .route("/api/events/{slug}", get(sse_events))
        .layer(DefaultBodyLimit::max(100 * 1024 * 1024)) // 100 MB streaming upload limit
        .layer(cors)
        .with_state(state);

    let index_file = frontend_dist.join("index.html");
    let app = if index_file.exists() {
        let spa_service = ServeDir::new(&frontend_dist).fallback(ServeFile::new(index_file));
        api_router.fallback_service(spa_service)
    } else {
        api_router.route("/", get(health))
    };

    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    println!(
        "Print & Pickup Rust Server listening on http://0.0.0.0:{}",
        port
    );

    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("Failed to bind port");
    axum::serve(listener, app).await.expect("Server error");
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

fn resolve_project_root() -> PathBuf {
    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    if cwd.join("frontend").exists() || cwd.join("backend").exists() {
        return cwd;
    }
    if cwd.file_name().and_then(|s| s.to_str()) == Some("backend") {
        if let Some(parent) = cwd.parent() {
            return parent.to_path_buf();
        }
    }
    cwd
}
