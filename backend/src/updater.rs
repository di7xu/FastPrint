use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use tokio::io::AsyncWriteExt;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseInfo {
    pub version: String,
    pub title: String,
    #[serde(default = "default_channel")]
    pub channel: String,
    #[serde(default)]
    pub summary: String,
    #[serde(default)]
    pub highlights: Vec<String>,
    #[serde(default)]
    pub installer_filename: String,
    pub download_url: String,
    #[serde(default)]
    pub file_size_bytes: u64,
    #[serde(default)]
    pub sha256: String,
    #[serde(default)]
    pub mandatory: bool,
    #[serde(default)]
    pub published_at: String,
}

fn default_channel() -> String {
    "stable".to_string()
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WebReleaseManifest {
    latest_version: String,
    #[serde(default)]
    releases: Vec<ReleaseInfo>,
}

#[derive(Debug, Deserialize)]
struct SupabaseReleaseRow {
    version: String,
    title: String,
    channel: Option<String>,
    summary: Option<String>,
    highlights: Option<serde_json::Value>,
    installer_filename: Option<String>,
    download_url: String,
    file_size_bytes: Option<i64>,
    sha256: Option<String>,
    mandatory: Option<bool>,
    published_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub release: Option<ReleaseInfo>,
    pub checked_source: String,
    pub offline_notice: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadUpdateResult {
    pub file_path: String,
    pub file_name: String,
    pub size_bytes: u64,
    pub verified_sha256: String,
}

const DEFAULT_SUPABASE_URL: &str = "https://irmmcchqedxaifpyvppm.supabase.co";
const DEFAULT_SUPABASE_PUBLISHABLE_KEY: &str = "sb_publishable_uWccS5zXg0CRbpy49-cENg_QRZXYDzb";
const DEFAULT_MANIFEST_URL: &str = "https://fastprints.vercel.app/releases.json";

pub fn current_app_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

pub fn is_newer_version(candidate: &str, current: &str) -> bool {
    let parse = |raw: &str| -> (u64, u64, u64) {
        let clean = raw.trim().trim_start_matches(['v', 'V']);
        let core = clean.split('-').next().unwrap_or("0.0.0");
        let mut parts = core.split('.');
        let major = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
        let minor = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
        let patch = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
        (major, minor, patch)
    };
    parse(candidate) > parse(current)
}

fn resolve_download_url(raw_url: &str, manifest_url: &str) -> String {
    if raw_url.starts_with("http://") || raw_url.starts_with("https://") {
        return raw_url.to_string();
    }
    if let Ok(base) = reqwest::Url::parse(manifest_url) {
        if let Ok(joined) = base.join(raw_url) {
            return joined.to_string();
        }
    }
    raw_url.to_string()
}

pub async fn check_for_updates() -> UpdateCheckResult {
    let current = current_app_version().to_string();
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(8))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());

    let explicit_manifest = std::env::var("UPDATE_MANIFEST_URL")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let explicit_supa_url = std::env::var("SUPABASE_URL")
        .ok()
        .map(|s| s.trim().trim_end_matches('/').to_string())
        .filter(|s| !s.is_empty());

    // 1. Try Supabase Cloud table first (unless explicit local manifest override is set without SUPABASE_URL)
    let try_supabase = explicit_supa_url.is_some() || explicit_manifest.is_none();
    if try_supabase {
        let base = explicit_supa_url
            .clone()
            .unwrap_or_else(|| DEFAULT_SUPABASE_URL.to_string());
        let supa_key = std::env::var("SUPABASE_ANON_KEY")
            .or_else(|_| std::env::var("SUPABASE_SERVICE_ROLE_KEY"))
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| DEFAULT_SUPABASE_PUBLISHABLE_KEY.to_string());

        let endpoint = format!(
            "{}/rest/v1/app_releases?is_published=eq.true&order=published_at.desc&limit=1",
            base
        );
        if let Ok(resp) = client
            .get(&endpoint)
            .header("apikey", &supa_key)
            .header("Authorization", format!("Bearer {}", supa_key))
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(bytes) = resp.bytes().await {
                    if let Ok(rows) = serde_json::from_slice::<Vec<SupabaseReleaseRow>>(&bytes) {
                        if let Some(row) = rows.into_iter().next() {
                            let highlights = row
                                .highlights
                                .and_then(|v| serde_json::from_value::<Vec<String>>(v).ok())
                                .unwrap_or_default();
                            let release = ReleaseInfo {
                                version: row.version.clone(),
                                title: row.title,
                                channel: row.channel.unwrap_or_else(|| "stable".to_string()),
                                summary: row.summary.unwrap_or_default(),
                                highlights,
                                installer_filename: row.installer_filename.unwrap_or_else(|| {
                                    format!("Print and Pickup_{}_x64_en-US.msi", row.version)
                                }),
                                download_url: row.download_url,
                                file_size_bytes: row.file_size_bytes.unwrap_or(0).max(0) as u64,
                                sha256: row.sha256.unwrap_or_default(),
                                mandatory: row.mandatory.unwrap_or(false),
                                published_at: row.published_at.unwrap_or_default(),
                            };
                            let available = is_newer_version(&release.version, &current);
                            return UpdateCheckResult {
                                current_version: current,
                                latest_version: release.version.clone(),
                                update_available: available,
                                release: Some(release),
                                checked_source: "cloud".to_string(),
                                offline_notice: None,
                            };
                        }
                    }
                }
            }
        }
    }

    // 2. Fallback to configured or hosted website manifest URL
    let manifest_url = explicit_manifest.unwrap_or_else(|| DEFAULT_MANIFEST_URL.to_string());

    match client.get(&manifest_url).send().await {
        Ok(resp) if resp.status().is_success() => {
            let parsed_manifest = match resp.bytes().await {
                Ok(bytes) => serde_json::from_slice::<WebReleaseManifest>(&bytes).ok(),
                Err(_) => None,
            };
            match parsed_manifest {
                Some(parsed) => {
                    let matched = parsed
                        .releases
                        .into_iter()
                        .next()
                        .map(|mut rel| {
                            rel.download_url = resolve_download_url(&rel.download_url, &manifest_url);
                            rel
                        });
                    let latest = matched
                        .as_ref()
                        .map(|r| r.version.clone())
                        .unwrap_or_else(|| parsed.latest_version.clone());
                    let available = is_newer_version(&latest, &current);
                    UpdateCheckResult {
                        current_version: current,
                        latest_version: latest,
                        update_available: available,
                        release: matched,
                        checked_source: "feed".to_string(),
                        offline_notice: None,
                    }
                }
                None => UpdateCheckResult {
                    current_version: current.clone(),
                    latest_version: current,
                    update_available: false,
                    release: None,
                    checked_source: "feed".to_string(),
                    offline_notice: Some(
                        "Unable to read update details right now. Please try again shortly."
                            .to_string(),
                    ),
                },
            }
        }
        _ => UpdateCheckResult {
            current_version: current.clone(),
            latest_version: current,
            update_available: false,
            release: None,
            checked_source: "offline".to_string(),
            offline_notice: Some(
                "Could not reach update service right now. Connect online or open the local product site to check."
                    .to_string(),
            ),
        },
    }
}

pub async fn download_and_verify_installer(
    data_dir: &Path,
    download_url: &str,
    filename: &str,
    expected_sha256: &str,
) -> Result<DownloadUpdateResult, String> {
    let updates_dir = data_dir.join("updates");
    tokio::fs::create_dir_all(&updates_dir)
        .await
        .map_err(|e| format!("Failed to prepare updates folder: {}", e))?;

    let safe_name: String = filename
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | ' ') {
                c
            } else {
                '_'
            }
        })
        .collect();
    let final_name = if safe_name.trim().to_lowercase().ends_with(".msi") {
        safe_name.trim().to_string()
    } else {
        "Print-and-Pickup-update.msi".to_string()
    };

    let dest_path = updates_dir.join(&final_name);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .map_err(|e| format!("Failed to prepare download client: {}", e))?;

    let mut response = client
        .get(download_url)
        .send()
        .await
        .map_err(|e| format!("Download failed: {}", e))?;

    if !response.status().is_success() {
        return Err(format!(
            "Installer download returned status {}",
            response.status()
        ));
    }

    let mut file = tokio::fs::File::create(&dest_path)
        .await
        .map_err(|e| format!("Unable to save installer: {}", e))?;

    let mut hasher = Sha256::new();
    let mut total_bytes: u64 = 0;

    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|e| format!("Download interrupted: {}", e))?
    {
        hasher.update(&chunk);
        total_bytes += chunk.len() as u64;
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("Disk write error: {}", e))?;
    }
    file.flush()
        .await
        .map_err(|e| format!("Disk flush error: {}", e))?;

    let digest_hex = hasher
        .finalize()
        .iter()
        .map(|b| format!("{:02X}", b))
        .collect::<String>();

    let expected_clean = expected_sha256.trim().to_uppercase();
    if !expected_clean.is_empty() && digest_hex != expected_clean {
        let _ = tokio::fs::remove_file(&dest_path).await;
        return Err("Installer verification failed. Download cancelled for safety.".to_string());
    }

    Ok(DownloadUpdateResult {
        file_path: dest_path.to_string_lossy().to_string(),
        file_name: final_name,
        size_bytes: total_bytes,
        verified_sha256: digest_hex,
    })
}

pub fn launch_msi_installer(data_dir: &Path, file_path: &str) -> Result<(), String> {
    let updates_dir: PathBuf = data_dir.join("updates");
    let canonical_dir = std::fs::canonicalize(&updates_dir)
        .map_err(|_| "Updates folder is missing.".to_string())?;
    let canonical_file = std::fs::canonicalize(file_path)
        .map_err(|_| "Downloaded installer could not be located.".to_string())?;

    if !canonical_file.starts_with(&canonical_dir) {
        return Err("Invalid installer path.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("msiexec")
            .arg("/i")
            .arg(canonical_file)
            .spawn()
            .map_err(|e| format!("Unable to open Windows installer: {}", e))?;
        return Ok(());
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = canonical_file;
        Err("Installer launch is supported only on Windows.".to_string())
    }
}

pub async fn ping_supabase_keepalive() -> Result<bool, String> {
    let supa_url = std::env::var("SUPABASE_URL")
        .ok()
        .map(|s| s.trim().trim_end_matches('/').to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| DEFAULT_SUPABASE_URL.to_string());

    let supa_key = std::env::var("SUPABASE_ANON_KEY")
        .or_else(|_| std::env::var("SUPABASE_SERVICE_ROLE_KEY"))
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| DEFAULT_SUPABASE_PUBLISHABLE_KEY.to_string());

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(8))
        .build()
        .map_err(|e| format!("Keep-alive client error: {}", e))?;

    let endpoint = format!("{}/rest/v1/app_releases?select=version&limit=1", supa_url);
    let resp = client
        .get(&endpoint)
        .header("apikey", &supa_key)
        .header("Authorization", format!("Bearer {}", supa_key))
        .send()
        .await
        .map_err(|e| format!("Supabase keep-alive request failed: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Supabase keep-alive returned status {}", resp.status()));
    }
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::{is_newer_version, resolve_download_url};

    #[test]
    fn semver_comparison_works() {
        assert!(is_newer_version("0.2.0", "0.1.0"));
        assert!(is_newer_version("v0.1.1", "0.1.0"));
        assert!(is_newer_version("1.0.0", "0.9.9"));
        assert!(!is_newer_version("0.1.0", "0.1.0"));
        assert!(!is_newer_version("0.0.9", "0.1.0"));
    }

    #[test]
    fn relative_and_absolute_download_urls_resolve() {
        assert_eq!(
            resolve_download_url(
                "/downloads/Print%20and%20Pickup_0.1.0_x64_en-US.msi",
                "https://fastprints.vercel.app/releases.json"
            ),
            "https://fastprints.vercel.app/downloads/Print%20and%20Pickup_0.1.0_x64_en-US.msi"
        );
        assert_eq!(
            resolve_download_url(
                "https://example.supabase.co/storage/v1/object/public/installers/app.msi",
                "https://fastprints.vercel.app/releases.json"
            ),
            "https://example.supabase.co/storage/v1/object/public/installers/app.msi"
        );
    }
}
