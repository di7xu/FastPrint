#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Manager, RunEvent, Url, WebviewUrl, WebviewWindowBuilder};

fn log_line(data_dir: &Path, msg: &str) {
    let _ = fs::create_dir_all(data_dir);
    if let Ok(mut file) = OpenOptions::new()
        .create(true)
        .append(true)
        .open(data_dir.join("startup.log"))
    {
        let _ = writeln!(file, "{}", msg);
    }
}

fn pick_port(preferred: u16) -> u16 {
    if let Ok(listener) = TcpListener::bind(("0.0.0.0", preferred)) {
        return listener.local_addr().map(|a| a.port()).unwrap_or(preferred);
    }
    if let Ok(listener) = TcpListener::bind(("0.0.0.0", 0)) {
        return listener.local_addr().map(|a| a.port()).unwrap_or(preferred);
    }
    preferred
}

fn resolve_frontend_dist(app: &tauri::AppHandle) -> Option<PathBuf> {
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            for candidate in [
                exe_dir.join("_up_").join("frontend").join("dist"),
                exe_dir.join("frontend_dist"),
            ] {
                if candidate.join("index.html").exists() {
                    return Some(candidate);
                }
            }
        }
    }

    if let Ok(res_dir) = app.path().resource_dir() {
        for candidate in [
            res_dir.join("frontend_dist"),
            res_dir.join("_up_").join("frontend").join("dist"),
        ] {
            if candidate.join("index.html").exists() {
                return Some(candidate);
            }
        }
    }

    for rel in ["../frontend/dist", "frontend/dist"] {
        let p = PathBuf::from(rel);
        if p.join("index.html").exists() {
            return Some(p);
        }
    }
    None
}

fn open_main_window(app: &tauri::AppHandle, port: u16, log_dir: &Path) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.set_focus();
        return;
    }

    let target_url: Url = format!("http://127.0.0.1:{}/owner", port)
        .parse()
        .expect("valid local URL");

    match WebviewWindowBuilder::new(app, "main", WebviewUrl::External(target_url))
        .title("Print & Pickup")
        .inner_size(1240.0, 800.0)
        .min_inner_size(900.0, 620.0)
        .center()
        .build()
    {
        Ok(_) => log_line(log_dir, "Desktop window opened"),
        Err(err) => log_line(
            log_dir,
            &format!("Desktop window deferred (headless/locked screen): {}", err),
        ),
    }
}

fn main() {
    let fallback_log_dir = std::env::var_os("LOCALAPPDATA")
        .map(|p| PathBuf::from(p).join("com.fastprint.desktop"))
        .unwrap_or_else(|| PathBuf::from("."));

    let panic_dir = fallback_log_dir.clone();
    std::panic::set_hook(Box::new(move |info| {
        log_line(&panic_dir, &format!("PANIC: {}", info));
    }));

    let setup_log_dir = fallback_log_dir.clone();
    let app = tauri::Builder::default()
        .setup(move |app| {
            let handle = app.handle().clone();
            let data_dir = app
                .path()
                .app_local_data_dir()
                .unwrap_or_else(|_| PathBuf::from("."));
            let frontend_dist = resolve_frontend_dist(&handle);
            let port: u16 = std::env::var("PORT")
                .ok()
                .and_then(|s| s.parse().ok())
                .unwrap_or_else(|| pick_port(8080));

            log_line(
                &data_dir,
                &format!(
                    "Starting Print & Pickup on port {} | dist={:?}",
                    port, frontend_dist
                ),
            );

            let server_log_dir = data_dir.clone();
            std::thread::spawn(move || {
                let rt = tokio::runtime::Runtime::new().expect("tokio runtime");
                rt.block_on(async move {
                    if let Err(err) =
                        print_pickup_server::start_server(data_dir, frontend_dist, port).await
                    {
                        log_line(&server_log_dir, &format!("Server error: {}", err));
                    }
                });
            });

            let deadline = Instant::now() + Duration::from_secs(6);
            let mut connected = false;
            while Instant::now() < deadline {
                if TcpStream::connect(("127.0.0.1", port)).is_ok() {
                    connected = true;
                    break;
                }
                std::thread::sleep(Duration::from_millis(40));
            }
            log_line(
                &setup_log_dir,
                &format!("Server socket ready={}", connected),
            );

            // System tray keeps counter server reliable and allows re-opening window anytime
            let open_item = MenuItem::with_id(app, "open", "Open Print & Pickup", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open_item, &quit_item])?;

            let tray_log_dir = setup_log_dir.clone();
            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Print & Pickup")
                .on_menu_event(move |app_handle, event| match event.id.as_ref() {
                    "open" => open_main_window(app_handle, port, &tray_log_dir),
                    "quit" => app_handle.exit(0),
                    _ => {}
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            let _tray = tray_builder.build(app)?;

            open_main_window(&handle, port, &setup_log_dir);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error building Print & Pickup desktop application");

    app.run(|_app_handle, event| {
        if let RunEvent::ExitRequested { api, .. } = event {
            // Keep tray/server alive only when no window was open; explicit Quit exits cleanly
            if _app_handle.webview_windows().is_empty() {
                api.prevent_exit();
            }
        }
    });
}
