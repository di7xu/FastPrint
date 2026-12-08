use crate::db::{OrderRecord, ShopPaymentCredentials};
use hmac::{Hmac, Mac};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha2::Sha256;

type HmacSha256 = Hmac<Sha256>;

#[derive(Debug, Clone)]
pub struct ResolvedRazorpayCreds {
    pub key_id: String,
    pub key_secret: String,
    pub route_account_id: Option<String>,
    pub settled_to: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatedPaymentSession {
    pub order_id: String,
    pub razorpay_order_id: String,
    pub key_id: String,
    pub amount_paise: i64,
    pub currency: String,
    pub shop_name: String,
    pub customer_name: String,
    pub token: String,
    pub settled_to: String,
}

#[derive(Debug, Deserialize)]
struct RazorpayOrderResponse {
    id: String,
    amount: i64,
    currency: String,
}

pub fn resolve_credentials(creds: &ShopPaymentCredentials) -> Result<ResolvedRazorpayCreds, String> {
    let shop_key = creds.razorpay_key_id.trim();
    let shop_secret = creds.razorpay_key_secret.trim();

    if !shop_key.is_empty() && !shop_secret.is_empty() {
        return Ok(ResolvedRazorpayCreds {
            key_id: shop_key.to_string(),
            key_secret: shop_secret.to_string(),
            route_account_id: None,
            settled_to: "shop_merchant".to_string(),
        });
    }

    let plat_key = std::env::var("RAZORPAY_KEY_ID").unwrap_or_default();
    let plat_secret = std::env::var("RAZORPAY_KEY_SECRET").unwrap_or_default();

    if !plat_key.trim().is_empty() && !plat_secret.trim().is_empty() {
        let acc = creds.razorpay_account_id.trim();
        let has_route = acc.starts_with("acc_") && acc.len() > 6;
        return Ok(ResolvedRazorpayCreds {
            key_id: plat_key.trim().to_string(),
            key_secret: plat_secret.trim().to_string(),
            route_account_id: if has_route {
                Some(acc.to_string())
            } else {
                None
            },
            settled_to: if has_route {
                "route_account".to_string()
            } else {
                "platform".to_string()
            },
        });
    }

    Err(
        "Online payment is not active yet for this shop. Configure Merchant Key ID & Secret in Shop Payment Setup."
            .to_string(),
    )
}

pub async fn create_razorpay_order(
    order: &OrderRecord,
    shop_name: &str,
    creds: &ResolvedRazorpayCreds,
) -> Result<CreatedPaymentSession, String> {
    let amount_paise = (order.total_amount * 100.0).round() as i64;
    if amount_paise < 100 {
        return Err("Minimum online payment amount is ₹1.00.".to_string());
    }

    let mut payload = serde_json::json!({
        "amount": amount_paise,
        "currency": "INR",
        "receipt": order.id,
        "notes": {
            "shop_slug": order.shop_slug,
            "token": order.token,
            "order_id": order.id,
        }
    });

    if let Some(ref account_id) = creds.route_account_id {
        let fee_bps: i64 = std::env::var("PLATFORM_FEE_BPS")
            .ok()
            .and_then(|v| v.trim().parse::<i64>().ok())
            .unwrap_or(0)
            .clamp(0, 1500);
        let transfer_paise = (amount_paise - (amount_paise * fee_bps / 10_000)).max(100);
        payload["transfers"] = serde_json::json!([
            {
                "account": account_id,
                "amount": transfer_paise,
                "currency": "INR",
                "notes": {
                    "shop_slug": order.shop_slug,
                    "token": order.token
                },
                "on_hold": 0
            }
        ]);
    }

    let client = Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(|e| format!("Payment client init error: {}", e))?;

    let resp = client
        .post("https://api.razorpay.com/v1/orders")
        .basic_auth(&creds.key_id, Some(&creds.key_secret))
        .header("Content-Type", "application/json")
        .body(payload.to_string())
        .send()
        .await
        .map_err(|e| format!("Failed to reach payment gateway: {}", e))?;

    let status = resp.status();
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Payment gateway read error: {}", e))?;

    if !status.is_success() {
        let text = String::from_utf8_lossy(&bytes);
        return Err(format!("Payment setup rejected ({}): {}", status, text));
    }

    let parsed: RazorpayOrderResponse = serde_json::from_slice(&bytes)
        .map_err(|e| format!("Unexpected payment response: {}", e))?;

    Ok(CreatedPaymentSession {
        order_id: order.id.clone(),
        razorpay_order_id: parsed.id,
        key_id: creds.key_id.clone(),
        amount_paise: parsed.amount,
        currency: parsed.currency,
        shop_name: shop_name.to_string(),
        customer_name: order.customer_name.clone(),
        token: order.token.clone(),
        settled_to: creds.settled_to.clone(),
    })
}

pub fn verify_hmac_sha256_hex(message: &[u8], signature_hex: &str, secret: &str) -> bool {
    let Ok(sig_bytes) = hex::decode(signature_hex.trim()) else {
        return false;
    };
    let Ok(mut mac) = HmacSha256::new_from_slice(secret.trim().as_bytes()) else {
        return false;
    };
    mac.update(message);
    mac.verify_slice(&sig_bytes).is_ok()
}

pub fn verify_checkout_signature(
    razorpay_order_id: &str,
    razorpay_payment_id: &str,
    signature: &str,
    key_secret: &str,
) -> bool {
    let payload = format!("{}|{}", razorpay_order_id.trim(), razorpay_payment_id.trim());
    verify_hmac_sha256_hex(payload.as_bytes(), signature, key_secret)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checkout_hmac_signature_verifies_and_rejects_tampering() {
        let secret = "rzp_test_secret_12345";
        let order_id = "order_ABC123";
        let payment_id = "pay_XYZ789";

        let mut mac = HmacSha256::new_from_slice(secret.as_bytes()).unwrap();
        mac.update(format!("{}|{}", order_id, payment_id).as_bytes());
        let valid_sig = hex::encode(mac.finalize().into_bytes());

        assert!(verify_checkout_signature(order_id, payment_id, &valid_sig, secret));
        assert!(!verify_checkout_signature(order_id, "pay_TAMPERED", &valid_sig, secret));
        assert!(!verify_checkout_signature(order_id, payment_id, "deadbeef", secret));
    }

    #[test]
    fn webhook_raw_body_hmac_verifies() {
        let secret = "whsec_demo_999";
        let body = br#"{"event":"order.paid","payload":{"order":{"entity":{"id":"order_1"}}}}"#;

        let mut mac = HmacSha256::new_from_slice(secret.as_bytes()).unwrap();
        mac.update(body);
        let valid_sig = hex::encode(mac.finalize().into_bytes());

        assert!(verify_hmac_sha256_hex(body, &valid_sig, secret));
        assert!(!verify_hmac_sha256_hex(br#"{"tampered":true}"#, &valid_sig, secret));
    }
}
