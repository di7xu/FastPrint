use axum::body::Body;
use futures::StreamExt;
use reqwest::Client;
use std::path::{Path, PathBuf};
use tokio::io::AsyncWriteExt;
use tokio_util::io::ReaderStream;
use uuid::Uuid;

#[derive(Clone)]
pub enum FileStorage {
    Local {
        uploads_dir: PathBuf,
    },
    Supabase {
        client: Client,
        base_url: String,
        service_key: String,
        bucket: String,
    },
}

impl FileStorage {
    pub fn from_env(uploads_dir: PathBuf) -> Self {
        let supa_url = std::env::var("SUPABASE_URL").unwrap_or_default();
        let supa_key = std::env::var("SUPABASE_SERVICE_ROLE_KEY").unwrap_or_default();
        let bucket = std::env::var("SUPABASE_STORAGE_BUCKET")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "print-files".to_string());

        if !supa_url.trim().is_empty() && !supa_key.trim().is_empty() {
            println!("Storage mode: Supabase Storage bucket '{}'", bucket);
            Self::Supabase {
                client: Client::new(),
                base_url: supa_url.trim().trim_end_matches('/').to_string(),
                service_key: supa_key.trim().to_string(),
                bucket,
            }
        } else {
            let _ = std::fs::create_dir_all(&uploads_dir);
            println!("Storage mode: Local disk ({})", uploads_dir.display());
            Self::Local { uploads_dir }
        }
    }

    pub async fn store_from_temp_file(
        &self,
        temp_path: &Path,
        object_name: &str,
        file_ext: &str,
    ) -> Result<String, String> {
        match self {
            Self::Local { uploads_dir } => {
                let target = uploads_dir.join(object_name);
                tokio::fs::rename(temp_path, &target)
                    .await
                    .or_else(|_| std::fs::copy(temp_path, &target).map(|_| ()))
                    .map_err(|e| format!("Failed to persist file locally: {}", e))?;
                let _ = tokio::fs::remove_file(temp_path).await;
                Ok(target.to_string_lossy().to_string())
            }
            Self::Supabase {
                client,
                base_url,
                service_key,
                bucket,
            } => {
                let file = tokio::fs::File::open(temp_path)
                    .await
                    .map_err(|e| format!("Failed to read temp file: {}", e))?;
                let stream = ReaderStream::new(file);
                let body = reqwest::Body::wrap_stream(stream);
                let content_type = if file_ext == "pdf" {
                    "application/pdf"
                } else {
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                };

                let url = format!("{}/storage/v1/object/{}/{}", base_url, bucket, object_name);
                let resp = client
                    .post(&url)
                    .header("Authorization", format!("Bearer {}", service_key))
                    .header("apikey", service_key)
                    .header("Content-Type", content_type)
                    .header("x-upsert", "true")
                    .body(body)
                    .send()
                    .await
                    .map_err(|e| format!("Supabase upload failed: {}", e))?;

                if !resp.status().is_success() {
                    let status = resp.status();
                    let err_text = resp.text().await.unwrap_or_default();
                    return Err(format!(
                        "Supabase upload error ({}): {}",
                        status, err_text
                    ));
                }

                let _ = tokio::fs::remove_file(temp_path).await;
                Ok(format!("supabase://{}", object_name))
            }
        }
    }

    pub async fn stream_file(&self, stored_ref: &str) -> Result<Body, String> {
        if let Some(object_name) = stored_ref.strip_prefix("supabase://") {
            match self {
                Self::Supabase {
                    client,
                    base_url,
                    service_key,
                    bucket,
                } => {
                    let url = format!(
                        "{}/storage/v1/object/authenticated/{}/{}",
                        base_url, bucket, object_name
                    );
                    let resp = client
                        .get(&url)
                        .header("Authorization", format!("Bearer {}", service_key))
                        .header("apikey", service_key)
                        .send()
                        .await
                        .map_err(|e| format!("Supabase download failed: {}", e))?;

                    if !resp.status().is_success() {
                        return Err(format!(
                            "Supabase file missing or inaccessible ({})",
                            resp.status()
                        ));
                    }

                    Ok(Body::from_stream(resp.bytes_stream()))
                }
                Self::Local { .. } => Err(
                    "File was stored in Supabase Storage but Supabase env vars are not configured"
                        .to_string(),
                ),
            }
        } else {
            let file = tokio::fs::File::open(stored_ref)
                .await
                .map_err(|_| "Uploaded file not found on disk".to_string())?;
            Ok(Body::from_stream(ReaderStream::new(file)))
        }
    }

    pub async fn materialize_local_temp(
        &self,
        stored_ref: &str,
        file_ext: &str,
    ) -> Result<(PathBuf, bool), String> {
        if let Some(object_name) = stored_ref.strip_prefix("supabase://") {
            match self {
                Self::Supabase {
                    client,
                    base_url,
                    service_key,
                    bucket,
                } => {
                    let url = format!(
                        "{}/storage/v1/object/authenticated/{}/{}",
                        base_url, bucket, object_name
                    );
                    let resp = client
                        .get(&url)
                        .header("Authorization", format!("Bearer {}", service_key))
                        .header("apikey", service_key)
                        .send()
                        .await
                        .map_err(|e| format!("Supabase download failed: {}", e))?;

                    if !resp.status().is_success() {
                        return Err(format!(
                            "Supabase file missing or inaccessible ({})",
                            resp.status()
                        ));
                    }

                    let tmp_path = std::env::temp_dir()
                        .join(format!("fp_print_{}.{}", Uuid::new_v4().simple(), file_ext));
                    let mut out = tokio::fs::File::create(&tmp_path)
                        .await
                        .map_err(|e| format!("Failed to create temp print file: {}", e))?;
                    let mut stream = resp.bytes_stream();
                    while let Some(chunk) = stream.next().await {
                        let bytes = chunk.map_err(|e| format!("Download stream error: {}", e))?;
                        out.write_all(&bytes)
                            .await
                            .map_err(|e| format!("Temp write failed: {}", e))?;
                    }
                    out.flush()
                        .await
                        .map_err(|e| format!("Temp flush failed: {}", e))?;
                    Ok((tmp_path, true))
                }
                Self::Local { .. } => Err(
                    "File is stored in Supabase Storage but Supabase env vars are missing"
                        .to_string(),
                ),
            }
        } else {
            Ok((PathBuf::from(stored_ref), false))
        }
    }

    pub async fn delete_file(&self, stored_ref: &str) {
        if let Some(object_name) = stored_ref.strip_prefix("supabase://") {
            if let Self::Supabase {
                client,
                base_url,
                service_key,
                bucket,
            } = self
            {
                let url = format!("{}/storage/v1/object/{}/{}", base_url, bucket, object_name);
                let _ = client
                    .delete(&url)
                    .header("Authorization", format!("Bearer {}", service_key))
                    .header("apikey", service_key)
                    .send()
                    .await;
            }
        } else {
            let _ = tokio::fs::remove_file(stored_ref).await;
        }
    }
}
