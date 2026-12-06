use lopdf::Document;
use std::path::Path;

/// Verifies that the uploaded PDF is structurally readable and returns its exact page count.
pub fn count_pdf_pages(path: &Path) -> Result<i64, String> {
    let doc = Document::load(path).map_err(|e| {
        let msg = e.to_string().to_lowercase();
        if msg.contains("encrypt") || msg.contains("password") || msg.contains("decrypt") {
            "This PDF is password-protected. Please unlock it first before uploading.".to_string()
        } else {
            format!("Invalid PDF file: {}", e)
        }
    })?;

    if doc.is_encrypted() {
        return Err(
            "This PDF is password-protected. Please unlock it first before uploading.".to_string(),
        );
    }

    let count = doc.get_pages().len() as i64;
    if count <= 0 {
        return Err("PDF contains zero pages".to_string());
    }
    Ok(count)
}
