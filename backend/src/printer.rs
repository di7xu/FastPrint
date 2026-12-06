use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowsPrinter {
    pub name: String,
    pub driver_name: String,
    pub port_name: String,
    pub is_default: bool,
    pub is_offline: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintJobOptions {
    pub printer_name: String,
    pub copies: i64,
    pub sides: String,       // "single" | "double"
    pub color_mode: String,  // "bw" | "color"
    pub paper_size: String,  // "A4" | "Letter" | "Legal"
    pub fit_to_page: bool,
    pub page_range: Option<String>,
    pub use_system_dialog: Option<bool>,
}

#[derive(Debug, Deserialize)]
struct RawWin32Printer {
    #[serde(rename = "Name")]
    name: String,
    #[serde(rename = "DriverName")]
    driver_name: Option<String>,
    #[serde(rename = "PortName")]
    port_name: Option<String>,
    #[serde(rename = "Default")]
    default: Option<bool>,
    #[serde(rename = "WorkOffline")]
    work_offline: Option<bool>,
}

pub fn list_windows_printers() -> Result<Vec<WindowsPrinter>, String> {
    #[cfg(not(windows))]
    {
        return Ok(Vec::new());
    }

    #[cfg(windows)]
    {
        let mut cmd = Command::new("powershell");
        cmd.args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            "@(Get-CimInstance Win32_Printer | Select-Object Name, DriverName, PortName, Default, WorkOffline) | ConvertTo-Json -Compress",
        ]);
        cmd.creation_flags(CREATE_NO_WINDOW);

        let output = cmd
            .output()
            .map_err(|e| format!("Failed to query Windows printers: {}", e))?;

        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Printer query failed: {}", err.trim()));
        }

        let stdout = String::from_utf8_lossy(&output.stdout);
        let trimmed = stdout.trim();
        if trimmed.is_empty() || trimmed == "null" {
            return Ok(Vec::new());
        }

        let raw_list: Vec<RawWin32Printer> = if trimmed.starts_with('[') {
            serde_json::from_str(trimmed)
                .map_err(|e| format!("Failed to parse printers list: {}", e))?
        } else {
            let single: RawWin32Printer = serde_json::from_str(trimmed)
                .map_err(|e| format!("Failed to parse printer entry: {}", e))?;
            vec![single]
        };

        let mut printers: Vec<WindowsPrinter> = raw_list
            .into_iter()
            .map(|p| WindowsPrinter {
                name: p.name,
                driver_name: p.driver_name.unwrap_or_default(),
                port_name: p.port_name.unwrap_or_default(),
                is_default: p.default.unwrap_or(false),
                is_offline: p.work_offline.unwrap_or(false),
            })
            .collect();

        printers.sort_by(|a, b| b.is_default.cmp(&a.is_default).then(a.name.cmp(&b.name)));
        Ok(printers)
    }
}

pub fn resolve_sumatra_exe() -> Option<PathBuf> {
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            for candidate in [
                exe_dir.join("resources").join("SumatraPDF.exe"),
                exe_dir.join("SumatraPDF.exe"),
            ] {
                if candidate.exists() {
                    return Some(candidate);
                }
            }
        }
    }

    for rel in [
        "src-tauri/resources/SumatraPDF.exe",
        "../src-tauri/resources/SumatraPDF.exe",
        "resources/SumatraPDF.exe",
    ] {
        let p = PathBuf::from(rel);
        if p.exists() {
            return Some(p);
        }
    }

    let pf = PathBuf::from(r"C:\Program Files\Print and Pickup\resources\SumatraPDF.exe");
    if pf.exists() {
        return Some(pf);
    }

    None
}

pub fn print_file_to_windows_printer(
    file_path: &Path,
    file_ext: &str,
    opts: &PrintJobOptions,
) -> Result<String, String> {
    #[cfg(not(windows))]
    {
        let _ = (file_path, file_ext, opts);
        return Err("Direct Windows printing is only supported on Windows".to_string());
    }

    #[cfg(windows)]
    {
        if !file_path.exists() {
            return Err("Document file no longer exists on disk".to_string());
        }

        let copies = opts.copies.clamp(1, 500);
        let use_dialog = opts.use_system_dialog.unwrap_or(false);

        if file_ext == "pdf" {
            if let Some(sumatra_exe) = resolve_sumatra_exe() {
                let mut settings_parts: Vec<String> = Vec::new();
                if let Some(ref range) = opts.page_range {
                    let clean_range: String = range
                        .chars()
                        .filter(|c| c.is_ascii_digit() || matches!(c, ',' | '-'))
                        .collect();
                    if !clean_range.is_empty() {
                        settings_parts.push(clean_range);
                    }
                }
                settings_parts.push(format!("{}x", copies));
                settings_parts.push(if opts.sides == "double" {
                    "duplex".to_string()
                } else {
                    "simplex".to_string()
                });
                settings_parts.push(if opts.color_mode == "color" {
                    "color".to_string()
                } else {
                    "monochrome".to_string()
                });
                let paper = match opts.paper_size.as_str() {
                    "Letter" => "paper=letter",
                    "Legal" => "paper=legal",
                    _ => "paper=A4",
                };
                settings_parts.push(paper.to_string());
                settings_parts.push(if opts.fit_to_page {
                    "fit".to_string()
                } else {
                    "noscale".to_string()
                });

                let settings_str = settings_parts.join(",");
                let mut cmd = Command::new(&sumatra_exe);
                cmd.creation_flags(CREATE_NO_WINDOW);

                if use_dialog {
                    cmd.arg("-print-dialog")
                        .arg("-exit-when-done")
                        .arg(file_path);
                    cmd.spawn()
                        .map_err(|e| format!("Failed to open Windows print dialog: {}", e))?;
                    return Ok("Opened Windows Print Dialog".to_string());
                }

                if opts.printer_name.trim().is_empty() {
                    return Err("Please select a printer first".to_string());
                }

                cmd.arg("-silent")
                    .arg("-exit-when-done")
                    .arg("-print-to")
                    .arg(opts.printer_name.trim())
                    .arg("-print-settings")
                    .arg(&settings_str)
                    .arg(file_path);

                // Wait briefly for SumatraPDF to submit the job to the Windows Print Spooler
                // Note: virtual printers like "Microsoft Print to PDF" show a Save dialog, so spawn without blocking forever
                let is_virtual_port = opts.printer_name.to_lowercase().contains("print to pdf")
                    || opts.printer_name.to_lowercase().contains("xps")
                    || opts.printer_name.to_lowercase().contains("onenote");

                if is_virtual_port {
                    cmd.spawn()
                        .map_err(|e| format!("Failed to send job to {}: {}", opts.printer_name, e))?;
                    return Ok(format!(
                        "Sent to {} ({}x, {}, {})",
                        opts.printer_name,
                        copies,
                        if opts.sides == "double" { "Double-Sided" } else { "Single-Sided" },
                        if opts.color_mode == "color" { "Color" } else { "B&W" }
                    ));
                }

                let status = cmd
                    .status()
                    .map_err(|e| format!("Failed to run print engine: {}", e))?;
                if !status.success() {
                    return Err(format!(
                        "Printer driver rejected job on '{}' (exit {:?})",
                        opts.printer_name,
                        status.code()
                    ));
                }

                return Ok(format!(
                    "Sent to {} ({}x, {}, {})",
                    opts.printer_name,
                    copies,
                    if opts.sides == "double" { "Double-Sided" } else { "Single-Sided" },
                    if opts.color_mode == "color" { "Color" } else { "B&W" }
                ));
            }
        }

        // DOCX or fallback when SumatraPDF is unavailable: invoke Windows PrintTo verb
        if opts.printer_name.trim().is_empty() {
            return Err("Please select a printer first".to_string());
        }

        let ps_script = format!(
            "Start-Process -FilePath '{}' -Verb PrintTo -ArgumentList '\"{}\"'",
            file_path.to_string_lossy().replace('\'', "''"),
            opts.printer_name.trim().replace('\'', "''")
        );

        let mut cmd = Command::new("powershell");
        cmd.args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps_script]);
        cmd.creation_flags(CREATE_NO_WINDOW);

        let out = cmd
            .output()
            .map_err(|e| format!("Failed to invoke Windows PrintTo: {}", e))?;

        if !out.status.success() {
            let err_msg = String::from_utf8_lossy(&out.stderr);
            return Err(format!(
                "No desktop print handler found for .{} files. Use 'Open System Print Dialog' instead. ({})",
                file_ext,
                err_msg.trim()
            ));
        }

        Ok(format!("Sent .{} document to {}", file_ext, opts.printer_name))
    }
}
