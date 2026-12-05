use lopdf::Document;
use std::path::Path;

/// Verifies that the uploaded PDF is structurally readable and returns its exact page count.
pub fn count_pdf_pages(path: &Path) -> Result<i64, String> {
    let doc = Document::load(path).map_err(|e| format!("Invalid PDF file: {}", e))?;
    let count = doc.get_pages().len() as i64;
    if count <= 0 {
        return Err("PDF contains zero pages".to_string());
    }
    Ok(count)
}
