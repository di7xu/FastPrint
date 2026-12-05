use std::path::PathBuf;

#[tokio::main]
async fn main() {
    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(8080);

    let root_dir = resolve_project_root();
    let frontend_dist = root_dir.join("frontend").join("dist");
    let dist_opt = if frontend_dist.join("index.html").exists() {
        Some(frontend_dist)
    } else {
        None
    };

    if let Err(e) = print_pickup_server::start_server(root_dir, dist_opt, port).await {
        eprintln!("Fatal server error: {}", e);
        std::process::exit(1);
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
