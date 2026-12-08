use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sqlx::postgres::{PgConnectOptions, PgPoolOptions, PgRow};
use sqlx::{PgPool, Row};
use std::path::Path;
use std::str::FromStr;
use std::sync::{Arc, Mutex};
use uuid::Uuid;

#[derive(Clone)]
pub enum Database {
    Sqlite(Arc<Mutex<Connection>>),
    Postgres(PgPool),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintOption {
    pub id: String,
    pub name: String,
    pub description: String,
    pub single_price: f64,
    pub double_price: f64,
    pub sort_order: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Addon {
    pub id: String,
    pub name: String,
    pub price: f64,
    pub sort_order: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShopConfig {
    pub slug: String,
    pub name: String,
    pub location: String,
    pub is_online: bool,
    pub payment_mode: String,
    pub upi_id: String,
    pub razorpay_account_id: String,
    pub razorpay_key_id: String,
    pub has_key_secret: bool,
    pub online_payment_ready: bool,
    pub print_options: Vec<PrintOption>,
    pub addons: Vec<Addon>,
}

#[derive(Debug, Clone)]
pub struct ShopPaymentCredentials {
    pub payment_mode: String,
    pub upi_id: String,
    pub razorpay_account_id: String,
    pub razorpay_key_id: String,
    pub razorpay_key_secret: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderAddon {
    pub name: String,
    pub price: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderRecord {
    pub id: String,
    pub shop_slug: String,
    pub token: String,
    pub customer_name: String,
    pub file_name: String,
    pub file_ext: String,
    pub has_file: bool,
    pub file_size_bytes: i64,
    pub page_count: i64,
    pub print_option_name: String,
    pub sides: String,
    pub copies: i64,
    pub addons: Vec<OrderAddon>,
    pub total_amount: f64,
    pub status: String,
    pub payment_method: String,
    pub payment_status: String,
    pub razorpay_order_id: String,
    pub razorpay_payment_id: String,
    pub settled_to: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateShopPayload {
    pub name: String,
    pub location: String,
    pub is_online: bool,
    #[serde(default = "default_payment_mode")]
    pub payment_mode: String,
    #[serde(default)]
    pub upi_id: String,
    #[serde(default)]
    pub razorpay_account_id: String,
    #[serde(default)]
    pub razorpay_key_id: String,
    #[serde(default)]
    pub razorpay_key_secret: Option<String>,
    #[serde(default)]
    pub clear_key_secret: bool,
    pub print_options: Vec<PrintOptionInput>,
    pub addons: Vec<AddonInput>,
}

fn default_payment_mode() -> String {
    "pay_at_counter".to_string()
}

pub fn normalize_payment_mode(raw: &str) -> String {
    match raw.trim() {
        "online_razorpay" | "both" | "pay_at_counter" => raw.trim().to_string(),
        _ => "pay_at_counter".to_string(),
    }
}

pub fn platform_razorpay_configured() -> bool {
    let key = std::env::var("RAZORPAY_KEY_ID").unwrap_or_default();
    let sec = std::env::var("RAZORPAY_KEY_SECRET").unwrap_or_default();
    !key.trim().is_empty() && !sec.trim().is_empty()
}

pub fn is_online_payment_ready(key_id: &str, key_secret: &str) -> bool {
    (!key_id.trim().is_empty() && !key_secret.trim().is_empty()) || platform_razorpay_configured()
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintOptionInput {
    pub id: Option<String>,
    pub name: String,
    pub description: String,
    pub single_price: f64,
    pub double_price: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonInput {
    pub id: Option<String>,
    pub name: String,
    pub price: f64,
}

pub struct NewOrderInput {
    pub shop_slug: String,
    pub customer_name: String,
    pub file_name: String,
    pub file_ext: String,
    pub stored_file_path: String,
    pub file_size_bytes: i64,
    pub page_count: i64,
    pub print_option_id: String,
    pub sides: String,
    pub copies: i64,
    pub addon_ids: Vec<String>,
    pub payment_method: String,
}

impl Database {
    pub async fn init(sqlite_fallback_path: &Path) -> Result<Self, String> {
        let db_url = std::env::var("DATABASE_URL").unwrap_or_default();
        if db_url.starts_with("postgres://") || db_url.starts_with("postgresql://") {
            // statement_cache_capacity(0) is required for Supabase PgBouncer port 6543 pooler
            let options = PgConnectOptions::from_str(&db_url)
                .map_err(|e| format!("Invalid DATABASE_URL: {}", e))?
                .statement_cache_capacity(0);

            let pool = PgPoolOptions::new()
                .max_connections(8)
                .connect_with(options)
                .await
                .map_err(|e| format!("Failed to connect to PostgreSQL: {}", e))?;

            let db = Self::Postgres(pool);
            db.init_postgres_schema().await?;
            println!("Database mode: PostgreSQL (Supabase)");
            Ok(db)
        } else {
            if let Some(parent) = sqlite_fallback_path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let conn = Connection::open(sqlite_fallback_path)
                .map_err(|e| format!("SQLite open failed: {}", e))?;
            conn.execute_batch(
                "PRAGMA journal_mode = WAL;
                 PRAGMA synchronous = NORMAL;
                 PRAGMA foreign_keys = ON;",
            )
            .map_err(|e| format!("SQLite pragma failed: {}", e))?;

            let db = Self::Sqlite(Arc::new(Mutex::new(conn)));
            db.init_sqlite_schema().map_err(|e| e.to_string())?;
            println!(
                "Database mode: Local SQLite WAL ({})",
                sqlite_fallback_path.display()
            );
            Ok(db)
        }
    }

    async fn init_postgres_schema(&self) -> Result<(), String> {
        let Self::Postgres(pool) = self else {
            return Ok(());
        };

        let ddl_statements = [
            "CREATE TABLE IF NOT EXISTS shops (
                slug TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                location TEXT NOT NULL,
                is_online BIGINT NOT NULL DEFAULT 1,
                next_token_seq BIGINT NOT NULL DEFAULT 101,
                payment_mode TEXT NOT NULL DEFAULT 'pay_at_counter',
                upi_id TEXT NOT NULL DEFAULT '',
                razorpay_account_id TEXT NOT NULL DEFAULT '',
                razorpay_key_id TEXT NOT NULL DEFAULT '',
                razorpay_key_secret TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL
            )",
            "ALTER TABLE shops ADD COLUMN IF NOT EXISTS payment_mode TEXT NOT NULL DEFAULT 'pay_at_counter'",
            "ALTER TABLE shops ADD COLUMN IF NOT EXISTS upi_id TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE shops ADD COLUMN IF NOT EXISTS razorpay_account_id TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE shops ADD COLUMN IF NOT EXISTS razorpay_key_id TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE shops ADD COLUMN IF NOT EXISTS razorpay_key_secret TEXT NOT NULL DEFAULT ''",
            "CREATE TABLE IF NOT EXISTS print_options (
                id TEXT PRIMARY KEY,
                shop_slug TEXT NOT NULL REFERENCES shops(slug) ON DELETE CASCADE,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                single_price DOUBLE PRECISION NOT NULL,
                double_price DOUBLE PRECISION NOT NULL,
                sort_order BIGINT NOT NULL DEFAULT 0
            )",
            "CREATE TABLE IF NOT EXISTS addons (
                id TEXT PRIMARY KEY,
                shop_slug TEXT NOT NULL REFERENCES shops(slug) ON DELETE CASCADE,
                name TEXT NOT NULL,
                price DOUBLE PRECISION NOT NULL,
                sort_order BIGINT NOT NULL DEFAULT 0
            )",
            "CREATE TABLE IF NOT EXISTS orders (
                id TEXT PRIMARY KEY,
                shop_slug TEXT NOT NULL REFERENCES shops(slug) ON DELETE CASCADE,
                token TEXT NOT NULL,
                customer_name TEXT NOT NULL DEFAULT 'Student',
                file_name TEXT NOT NULL,
                file_ext TEXT NOT NULL,
                stored_file_path TEXT,
                file_size_bytes BIGINT NOT NULL,
                page_count BIGINT NOT NULL,
                print_option_name TEXT NOT NULL,
                sides TEXT NOT NULL,
                copies BIGINT NOT NULL,
                addons_json TEXT NOT NULL DEFAULT '[]',
                total_amount DOUBLE PRECISION NOT NULL,
                status TEXT NOT NULL,
                payment_method TEXT NOT NULL DEFAULT 'counter',
                payment_status TEXT NOT NULL DEFAULT 'counter_pending',
                razorpay_order_id TEXT NOT NULL DEFAULT '',
                razorpay_payment_id TEXT NOT NULL DEFAULT '',
                settled_to TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'counter'",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'counter_pending'",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS settled_to TEXT NOT NULL DEFAULT ''",
        ];

        for stmt in ddl_statements {
            sqlx::query(stmt)
                .execute(pool)
                .await
                .map_err(|e| format!("Postgres schema error: {}", e))?;
        }

        Ok(())
    }

    fn init_sqlite_schema(&self) -> Result<(), rusqlite::Error> {
        let Self::Sqlite(arc_conn) = self else {
            return Ok(());
        };
        let conn = arc_conn.lock().unwrap();
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS shops (
                slug TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                location TEXT NOT NULL,
                is_online INTEGER NOT NULL DEFAULT 1,
                next_token_seq INTEGER NOT NULL DEFAULT 101,
                payment_mode TEXT NOT NULL DEFAULT 'pay_at_counter',
                upi_id TEXT NOT NULL DEFAULT '',
                razorpay_account_id TEXT NOT NULL DEFAULT '',
                razorpay_key_id TEXT NOT NULL DEFAULT '',
                razorpay_key_secret TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS print_options (
                id TEXT PRIMARY KEY,
                shop_slug TEXT NOT NULL REFERENCES shops(slug) ON DELETE CASCADE,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                single_price REAL NOT NULL,
                double_price REAL NOT NULL,
                sort_order INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS addons (
                id TEXT PRIMARY KEY,
                shop_slug TEXT NOT NULL REFERENCES shops(slug) ON DELETE CASCADE,
                name TEXT NOT NULL,
                price REAL NOT NULL,
                sort_order INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS orders (
                id TEXT PRIMARY KEY,
                shop_slug TEXT NOT NULL REFERENCES shops(slug) ON DELETE CASCADE,
                token TEXT NOT NULL,
                customer_name TEXT NOT NULL DEFAULT 'Student',
                file_name TEXT NOT NULL,
                file_ext TEXT NOT NULL,
                stored_file_path TEXT,
                file_size_bytes INTEGER NOT NULL,
                page_count INTEGER NOT NULL,
                print_option_name TEXT NOT NULL,
                sides TEXT NOT NULL,
                copies INTEGER NOT NULL,
                addons_json TEXT NOT NULL DEFAULT '[]',
                total_amount REAL NOT NULL,
                status TEXT NOT NULL,
                payment_method TEXT NOT NULL DEFAULT 'counter',
                payment_status TEXT NOT NULL DEFAULT 'counter_pending',
                razorpay_order_id TEXT NOT NULL DEFAULT '',
                razorpay_payment_id TEXT NOT NULL DEFAULT '',
                settled_to TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );",
        )?;

        Self::ensure_sqlite_columns(
            &conn,
            "shops",
            &[
                ("payment_mode", "TEXT NOT NULL DEFAULT 'pay_at_counter'"),
                ("upi_id", "TEXT NOT NULL DEFAULT ''"),
                ("razorpay_account_id", "TEXT NOT NULL DEFAULT ''"),
                ("razorpay_key_id", "TEXT NOT NULL DEFAULT ''"),
                ("razorpay_key_secret", "TEXT NOT NULL DEFAULT ''"),
            ],
        )?;
        Self::ensure_sqlite_columns(
            &conn,
            "orders",
            &[
                ("payment_method", "TEXT NOT NULL DEFAULT 'counter'"),
                ("payment_status", "TEXT NOT NULL DEFAULT 'counter_pending'"),
                ("razorpay_order_id", "TEXT NOT NULL DEFAULT ''"),
                ("razorpay_payment_id", "TEXT NOT NULL DEFAULT ''"),
                ("settled_to", "TEXT NOT NULL DEFAULT ''"),
            ],
        )?;

        Ok(())
    }

    fn ensure_sqlite_columns(
        conn: &Connection,
        table: &str,
        cols: &[(&str, &str)],
    ) -> Result<(), rusqlite::Error> {
        let mut stmt = conn.prepare(&format!("PRAGMA table_info({})", table))?;
        let existing: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(1))?
            .collect::<Result<Vec<_>, _>>()?;
        for (col_name, col_def) in cols {
            if !existing.iter().any(|c| c == col_name) {
                conn.execute(
                    &format!("ALTER TABLE {} ADD COLUMN {} {}", table, col_name, col_def),
                    [],
                )?;
            }
        }
        Ok(())
    }

    pub async fn list_shops(&self) -> Result<Vec<ShopConfig>, String> {
        match self {
            Self::Sqlite(arc_conn) => {
                let slugs: Vec<String> = {
                    let conn = arc_conn.lock().unwrap();
                    let mut stmt = conn
                        .prepare("SELECT slug FROM shops ORDER BY updated_at DESC")
                        .map_err(|e| e.to_string())?;
                    let rows = stmt
                        .query_map([], |row| row.get(0))
                        .map_err(|e| e.to_string())?
                        .collect::<Result<Vec<_>, _>>()
                        .map_err(|e| e.to_string())?;
                    rows
                };
                let mut list = Vec::new();
                for slug in slugs {
                    if let Some(cfg) = self.get_shop(&slug).await? {
                        list.push(cfg);
                    }
                }
                Ok(list)
            }
            Self::Postgres(pool) => {
                let slugs: Vec<String> =
                    sqlx::query_scalar("SELECT slug FROM shops ORDER BY updated_at DESC")
                        .fetch_all(pool)
                        .await
                        .map_err(|e| e.to_string())?;
                let mut list = Vec::new();
                for slug in slugs {
                    if let Some(cfg) = self.get_shop(&slug).await? {
                        list.push(cfg);
                    }
                }
                Ok(list)
            }
        }
    }

    pub async fn get_shop(&self, slug: &str) -> Result<Option<ShopConfig>, String> {
        match self {
            Self::Sqlite(arc_conn) => {
                let conn = arc_conn.lock().unwrap();
                let shop_row = conn
                    .query_row(
                        "SELECT slug, name, location, is_online, payment_mode, upi_id,
                                razorpay_account_id, razorpay_key_id, razorpay_key_secret
                         FROM shops WHERE slug = ?1",
                        params![slug],
                        |row| {
                            Ok((
                                row.get::<_, String>(0)?,
                                row.get::<_, String>(1)?,
                                row.get::<_, String>(2)?,
                                row.get::<_, i64>(3)? != 0,
                                row.get::<_, String>(4)?,
                                row.get::<_, String>(5)?,
                                row.get::<_, String>(6)?,
                                row.get::<_, String>(7)?,
                                row.get::<_, String>(8)?,
                            ))
                        },
                    )
                    .optional()
                    .map_err(|e| e.to_string())?;

                let Some((
                    slug,
                    name,
                    location,
                    is_online,
                    payment_mode,
                    upi_id,
                    razorpay_account_id,
                    razorpay_key_id,
                    razorpay_key_secret,
                )) = shop_row
                else {
                    return Ok(None);
                };

                let mut opt_stmt = conn
                    .prepare(
                        "SELECT id, name, description, single_price, double_price, sort_order
                         FROM print_options WHERE shop_slug = ?1 ORDER BY sort_order ASC",
                    )
                    .map_err(|e| e.to_string())?;
                let print_options = opt_stmt
                    .query_map(params![slug], |row| {
                        Ok(PrintOption {
                            id: row.get(0)?,
                            name: row.get(1)?,
                            description: row.get(2)?,
                            single_price: row.get(3)?,
                            double_price: row.get(4)?,
                            sort_order: row.get(5)?,
                        })
                    })
                    .map_err(|e| e.to_string())?
                    .collect::<Result<Vec<_>, _>>()
                    .map_err(|e| e.to_string())?;

                let mut add_stmt = conn
                    .prepare(
                        "SELECT id, name, price, sort_order
                         FROM addons WHERE shop_slug = ?1 ORDER BY sort_order ASC",
                    )
                    .map_err(|e| e.to_string())?;
                let addons = add_stmt
                    .query_map(params![slug], |row| {
                        Ok(Addon {
                            id: row.get(0)?,
                            name: row.get(1)?,
                            price: row.get(2)?,
                            sort_order: row.get(3)?,
                        })
                    })
                    .map_err(|e| e.to_string())?
                    .collect::<Result<Vec<_>, _>>()
                    .map_err(|e| e.to_string())?;

                Ok(Some(ShopConfig {
                    slug,
                    name,
                    location,
                    is_online,
                    payment_mode: normalize_payment_mode(&payment_mode),
                    upi_id,
                    razorpay_account_id,
                    online_payment_ready: is_online_payment_ready(&razorpay_key_id, &razorpay_key_secret),
                    has_key_secret: !razorpay_key_secret.trim().is_empty(),
                    razorpay_key_id,
                    print_options,
                    addons,
                }))
            }
            Self::Postgres(pool) => {
                let row_opt = sqlx::query(
                    "SELECT slug, name, location, is_online, payment_mode, upi_id,
                            razorpay_account_id, razorpay_key_id, razorpay_key_secret
                     FROM shops WHERE slug = $1",
                )
                .bind(slug)
                .fetch_optional(pool)
                .await
                .map_err(|e| e.to_string())?;

                let Some(row) = row_opt else {
                    return Ok(None);
                };

                let shop_slug: String = row.try_get(0).map_err(|e| e.to_string())?;
                let name: String = row.try_get(1).map_err(|e| e.to_string())?;
                let location: String = row.try_get(2).map_err(|e| e.to_string())?;
                let is_online_num: i64 = row.try_get(3).map_err(|e| e.to_string())?;
                let payment_mode: String = row.try_get(4).map_err(|e| e.to_string())?;
                let upi_id: String = row.try_get(5).map_err(|e| e.to_string())?;
                let razorpay_account_id: String = row.try_get(6).map_err(|e| e.to_string())?;
                let razorpay_key_id: String = row.try_get(7).map_err(|e| e.to_string())?;
                let razorpay_key_secret: String = row.try_get(8).map_err(|e| e.to_string())?;

                let opt_rows = sqlx::query(
                    "SELECT id, name, description, single_price, double_price, sort_order
                     FROM print_options WHERE shop_slug = $1 ORDER BY sort_order ASC",
                )
                .bind(&shop_slug)
                .fetch_all(pool)
                .await
                .map_err(|e| e.to_string())?;

                let mut print_options = Vec::with_capacity(opt_rows.len());
                for r in opt_rows {
                    print_options.push(PrintOption {
                        id: r.try_get(0).map_err(|e| e.to_string())?,
                        name: r.try_get(1).map_err(|e| e.to_string())?,
                        description: r.try_get(2).map_err(|e| e.to_string())?,
                        single_price: r.try_get(3).map_err(|e| e.to_string())?,
                        double_price: r.try_get(4).map_err(|e| e.to_string())?,
                        sort_order: r.try_get(5).map_err(|e| e.to_string())?,
                    });
                }

                let addon_rows = sqlx::query(
                    "SELECT id, name, price, sort_order
                     FROM addons WHERE shop_slug = $1 ORDER BY sort_order ASC",
                )
                .bind(&shop_slug)
                .fetch_all(pool)
                .await
                .map_err(|e| e.to_string())?;

                let mut addons = Vec::with_capacity(addon_rows.len());
                for r in addon_rows {
                    addons.push(Addon {
                        id: r.try_get(0).map_err(|e| e.to_string())?,
                        name: r.try_get(1).map_err(|e| e.to_string())?,
                        price: r.try_get(2).map_err(|e| e.to_string())?,
                        sort_order: r.try_get(3).map_err(|e| e.to_string())?,
                    });
                }

                Ok(Some(ShopConfig {
                    slug: shop_slug,
                    name,
                    location,
                    is_online: is_online_num != 0,
                    payment_mode: normalize_payment_mode(&payment_mode),
                    upi_id,
                    razorpay_account_id,
                    online_payment_ready: is_online_payment_ready(&razorpay_key_id, &razorpay_key_secret),
                    has_key_secret: !razorpay_key_secret.trim().is_empty(),
                    razorpay_key_id,
                    print_options,
                    addons,
                }))
            }
        }
    }

    pub async fn upsert_shop(&self, slug: &str, payload: UpdateShopPayload) -> Result<ShopConfig, String> {
        let now = Utc::now().to_rfc3339();
        let is_online_int: i64 = if payload.is_online { 1 } else { 0 };
        let payment_mode = normalize_payment_mode(&payload.payment_mode);
        let upi_id = payload.upi_id.trim().to_string();
        let rzp_account_id = payload.razorpay_account_id.trim().to_string();
        let rzp_key_id = payload.razorpay_key_id.trim().to_string();
        let next_secret = payload
            .razorpay_key_secret
            .as_deref()
            .map(str::trim)
            .unwrap_or("");

        match self {
            Self::Sqlite(arc_conn) => {
                {
                    let mut conn = arc_conn.lock().unwrap();
                    let tx = conn.transaction().map_err(|e| e.to_string())?;

                    let existing_secret: String = tx
                        .query_row(
                            "SELECT razorpay_key_secret FROM shops WHERE slug = ?1",
                            params![slug],
                            |r| r.get(0),
                        )
                        .optional()
                        .map_err(|e| e.to_string())?
                        .unwrap_or_default();

                    let resolved_secret = if payload.clear_key_secret {
                        String::new()
                    } else if !next_secret.is_empty() {
                        next_secret.to_string()
                    } else {
                        existing_secret
                    };

                    tx.execute(
                        "INSERT INTO shops (
                            slug, name, location, is_online, next_token_seq,
                            payment_mode, upi_id, razorpay_account_id, razorpay_key_id, razorpay_key_secret,
                            updated_at
                         )
                         VALUES (?1, ?2, ?3, ?4, 101, ?5, ?6, ?7, ?8, ?9, ?10)
                         ON CONFLICT(slug) DO UPDATE SET
                           name = excluded.name,
                           location = excluded.location,
                           is_online = excluded.is_online,
                           payment_mode = excluded.payment_mode,
                           upi_id = excluded.upi_id,
                           razorpay_account_id = excluded.razorpay_account_id,
                           razorpay_key_id = excluded.razorpay_key_id,
                           razorpay_key_secret = excluded.razorpay_key_secret,
                           updated_at = excluded.updated_at",
                        params![
                            slug,
                            payload.name.trim(),
                            payload.location.trim(),
                            is_online_int,
                            payment_mode,
                            upi_id,
                            rzp_account_id,
                            rzp_key_id,
                            resolved_secret,
                            now
                        ],
                    )
                    .map_err(|e| e.to_string())?;

                    tx.execute("DELETE FROM print_options WHERE shop_slug = ?1", params![slug])
                        .map_err(|e| e.to_string())?;
                    for (idx, opt) in payload.print_options.iter().enumerate() {
                        let opt_id = opt
                            .id
                            .clone()
                            .filter(|s| !s.trim().is_empty())
                            .unwrap_or_else(|| format!("opt-{}", Uuid::new_v4().simple()));
                        tx.execute(
                            "INSERT INTO print_options (id, shop_slug, name, description, single_price, double_price, sort_order)
                             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                            params![
                                opt_id,
                                slug,
                                opt.name.trim(),
                                opt.description.trim(),
                                opt.single_price.max(0.0),
                                opt.double_price.max(0.0),
                                idx as i64
                            ],
                        )
                        .map_err(|e| e.to_string())?;
                    }

                    tx.execute("DELETE FROM addons WHERE shop_slug = ?1", params![slug])
                        .map_err(|e| e.to_string())?;
                    for (idx, addon) in payload.addons.iter().enumerate() {
                        let addon_id = addon
                            .id
                            .clone()
                            .filter(|s| !s.trim().is_empty())
                            .unwrap_or_else(|| format!("add-{}", Uuid::new_v4().simple()));
                        tx.execute(
                            "INSERT INTO addons (id, shop_slug, name, price, sort_order)
                             VALUES (?1, ?2, ?3, ?4, ?5)",
                            params![
                                addon_id,
                                slug,
                                addon.name.trim(),
                                addon.price.max(0.0),
                                idx as i64
                            ],
                        )
                        .map_err(|e| e.to_string())?;
                    }

                    tx.commit().map_err(|e| e.to_string())?;
                }
                Ok(self.get_shop(slug).await?.expect("shop just upserted"))
            }
            Self::Postgres(pool) => {
                let mut tx = pool.begin().await.map_err(|e| e.to_string())?;

                let existing_secret: String = sqlx::query_scalar(
                    "SELECT razorpay_key_secret FROM shops WHERE slug = $1",
                )
                .bind(slug)
                .fetch_optional(&mut *tx)
                .await
                .map_err(|e| e.to_string())?
                .unwrap_or_default();

                let resolved_secret = if payload.clear_key_secret {
                    String::new()
                } else if !next_secret.is_empty() {
                    next_secret.to_string()
                } else {
                    existing_secret
                };

                sqlx::query(
                    "INSERT INTO shops (
                        slug, name, location, is_online, next_token_seq,
                        payment_mode, upi_id, razorpay_account_id, razorpay_key_id, razorpay_key_secret,
                        updated_at
                     )
                     VALUES ($1, $2, $3, $4, 101, $5, $6, $7, $8, $9, $10)
                     ON CONFLICT(slug) DO UPDATE SET
                       name = EXCLUDED.name,
                       location = EXCLUDED.location,
                       is_online = EXCLUDED.is_online,
                       payment_mode = EXCLUDED.payment_mode,
                       upi_id = EXCLUDED.upi_id,
                       razorpay_account_id = EXCLUDED.razorpay_account_id,
                       razorpay_key_id = EXCLUDED.razorpay_key_id,
                       razorpay_key_secret = EXCLUDED.razorpay_key_secret,
                       updated_at = EXCLUDED.updated_at",
                )
                .bind(slug)
                .bind(payload.name.trim())
                .bind(payload.location.trim())
                .bind(is_online_int)
                .bind(&payment_mode)
                .bind(&upi_id)
                .bind(&rzp_account_id)
                .bind(&rzp_key_id)
                .bind(&resolved_secret)
                .bind(&now)
                .execute(&mut *tx)
                .await
                .map_err(|e| e.to_string())?;

                sqlx::query("DELETE FROM print_options WHERE shop_slug = $1")
                    .bind(slug)
                    .execute(&mut *tx)
                    .await
                    .map_err(|e| e.to_string())?;

                for (idx, opt) in payload.print_options.iter().enumerate() {
                    let opt_id = opt
                        .id
                        .clone()
                        .filter(|s| !s.trim().is_empty())
                        .unwrap_or_else(|| format!("opt-{}", Uuid::new_v4().simple()));
                    sqlx::query(
                        "INSERT INTO print_options (id, shop_slug, name, description, single_price, double_price, sort_order)
                         VALUES ($1, $2, $3, $4, $5, $6, $7)",
                    )
                    .bind(&opt_id)
                    .bind(slug)
                    .bind(opt.name.trim())
                    .bind(opt.description.trim())
                    .bind(opt.single_price.max(0.0))
                    .bind(opt.double_price.max(0.0))
                    .bind(idx as i64)
                    .execute(&mut *tx)
                    .await
                    .map_err(|e| e.to_string())?;
                }

                sqlx::query("DELETE FROM addons WHERE shop_slug = $1")
                    .bind(slug)
                    .execute(&mut *tx)
                    .await
                    .map_err(|e| e.to_string())?;

                for (idx, addon) in payload.addons.iter().enumerate() {
                    let addon_id = addon
                        .id
                        .clone()
                        .filter(|s| !s.trim().is_empty())
                        .unwrap_or_else(|| format!("add-{}", Uuid::new_v4().simple()));
                    sqlx::query(
                        "INSERT INTO addons (id, shop_slug, name, price, sort_order)
                         VALUES ($1, $2, $3, $4, $5)",
                    )
                    .bind(&addon_id)
                    .bind(slug)
                    .bind(addon.name.trim())
                    .bind(addon.price.max(0.0))
                    .bind(idx as i64)
                    .execute(&mut *tx)
                    .await
                    .map_err(|e| e.to_string())?;
                }

                tx.commit().await.map_err(|e| e.to_string())?;
                Ok(self.get_shop(slug).await?.expect("shop just upserted"))
            }
        }
    }

    pub async fn create_order(&self, input: NewOrderInput) -> Result<Result<OrderRecord, String>, String> {
        match self {
            Self::Sqlite(arc_conn) => {
                let mut conn = arc_conn.lock().unwrap();
                let tx = conn.transaction().map_err(|e| e.to_string())?;

                let shop_row: Option<(i64, i64, String)> = tx
                    .query_row(
                        "SELECT is_online, next_token_seq, payment_mode FROM shops WHERE slug = ?1",
                        params![input.shop_slug],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                    )
                    .optional()
                    .map_err(|e| e.to_string())?;

                let Some((is_online, next_seq, shop_payment_mode)) = shop_row else {
                    return Ok(Err("Shop not found".to_string()));
                };

                if is_online == 0 {
                    return Ok(Err(
                        "This shop is currently offline and not accepting print orders."
                            .to_string(),
                    ));
                }

                let method = if input.payment_method == "online" {
                    "online".to_string()
                } else {
                    "counter".to_string()
                };
                if shop_payment_mode == "online_razorpay" && method != "online" {
                    return Ok(Err(
                        "This shop accepts online payment before queueing your print."
                            .to_string(),
                    ));
                }
                let initial_payment_status = if method == "online" {
                    "awaiting_payment".to_string()
                } else {
                    "counter_pending".to_string()
                };
                let initial_settled_to = if method == "online" {
                    String::new()
                } else {
                    "counter".to_string()
                };

                let opt_row: Option<(String, f64, f64)> = tx
                    .query_row(
                        "SELECT name, single_price, double_price FROM print_options WHERE id = ?1 AND shop_slug = ?2",
                        params![input.print_option_id, input.shop_slug],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                    )
                    .optional()
                    .map_err(|e| e.to_string())?;

                let Some((opt_name, single_price, double_price)) = opt_row else {
                    return Ok(Err(
                        "Selected print option is no longer available. Please refresh."
                            .to_string(),
                    ));
                };

                let unit_price = if input.sides == "double" {
                    double_price
                } else {
                    single_price
                };

                let mut selected_addons: Vec<OrderAddon> = Vec::new();
                let mut addons_total = 0.0_f64;
                for addon_id in &input.addon_ids {
                    if let Some((name, price)) = tx
                        .query_row(
                            "SELECT name, price FROM addons WHERE id = ?1 AND shop_slug = ?2",
                            params![addon_id, input.shop_slug],
                            |r| Ok((r.get::<_, String>(0)?, r.get::<_, f64>(1)?)),
                        )
                        .optional()
                        .map_err(|e| e.to_string())?
                    {
                        addons_total += price;
                        selected_addons.push(OrderAddon { name, price });
                    }
                }

                let pages = input.page_count.max(1);
                let copies = input.copies.clamp(1, 500);
                let total_amount = ((pages as f64) * unit_price * (copies as f64)) + addons_total;
                let total_rounded = (total_amount * 100.0).round() / 100.0;

                let token = format!("#A-{}", next_seq);
                tx.execute(
                    "UPDATE shops SET next_token_seq = ?1 WHERE slug = ?2",
                    params![next_seq + 1, input.shop_slug],
                )
                .map_err(|e| e.to_string())?;

                let order_id = format!("ord-{}", Uuid::new_v4().simple());
                let now = Utc::now().to_rfc3339();
                let addons_json =
                    serde_json::to_string(&selected_addons).unwrap_or_else(|_| "[]".to_string());
                let customer_name = if input.customer_name.trim().is_empty() {
                    "Student".to_string()
                } else {
                    input.customer_name.trim().to_string()
                };

                tx.execute(
                    "INSERT INTO orders (
                        id, shop_slug, token, customer_name, file_name, file_ext, stored_file_path,
                        file_size_bytes, page_count, print_option_name, sides, copies, addons_json,
                        total_amount, status, payment_method, payment_status, razorpay_order_id,
                        razorpay_payment_id, settled_to, created_at, updated_at
                    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, 'placed', ?15, ?16, '', '', ?17, ?18, ?18)",
                    params![
                        order_id,
                        input.shop_slug,
                        token,
                        customer_name,
                        input.file_name,
                        input.file_ext,
                        input.stored_file_path,
                        input.file_size_bytes,
                        pages,
                        opt_name,
                        input.sides,
                        copies,
                        addons_json,
                        total_rounded,
                        method,
                        initial_payment_status,
                        initial_settled_to,
                        now
                    ],
                )
                .map_err(|e| e.to_string())?;

                tx.commit().map_err(|e| e.to_string())?;

                Ok(Ok(OrderRecord {
                    id: order_id,
                    shop_slug: input.shop_slug,
                    token,
                    customer_name,
                    file_name: input.file_name,
                    file_ext: input.file_ext,
                    has_file: true,
                    file_size_bytes: input.file_size_bytes,
                    page_count: pages,
                    print_option_name: opt_name,
                    sides: input.sides,
                    copies,
                    addons: selected_addons,
                    total_amount: total_rounded,
                    status: "placed".to_string(),
                    payment_method: method,
                    payment_status: initial_payment_status,
                    razorpay_order_id: String::new(),
                    razorpay_payment_id: String::new(),
                    settled_to: initial_settled_to,
                    created_at: now.clone(),
                    updated_at: now,
                }))
            }
            Self::Postgres(pool) => {
                let mut tx = pool.begin().await.map_err(|e| e.to_string())?;

                let shop_row = sqlx::query(
                    "SELECT is_online, next_token_seq, payment_mode FROM shops WHERE slug = $1 FOR UPDATE",
                )
                .bind(&input.shop_slug)
                .fetch_optional(&mut *tx)
                .await
                .map_err(|e| e.to_string())?;

                let Some(s_row) = shop_row else {
                    return Ok(Err("Shop not found".to_string()));
                };
                let is_online: i64 = s_row.try_get(0).map_err(|e| e.to_string())?;
                let next_seq: i64 = s_row.try_get(1).map_err(|e| e.to_string())?;
                let shop_payment_mode: String = s_row.try_get(2).map_err(|e| e.to_string())?;

                if is_online == 0 {
                    return Ok(Err(
                        "This shop is currently offline and not accepting print orders."
                            .to_string(),
                    ));
                }

                let method = if input.payment_method == "online" {
                    "online".to_string()
                } else {
                    "counter".to_string()
                };
                if shop_payment_mode == "online_razorpay" && method != "online" {
                    return Ok(Err(
                        "This shop accepts online payment before queueing your print."
                            .to_string(),
                    ));
                }
                let initial_payment_status = if method == "online" {
                    "awaiting_payment".to_string()
                } else {
                    "counter_pending".to_string()
                };
                let initial_settled_to = if method == "online" {
                    String::new()
                } else {
                    "counter".to_string()
                };

                let opt_row = sqlx::query(
                    "SELECT name, single_price, double_price FROM print_options WHERE id = $1 AND shop_slug = $2",
                )
                .bind(&input.print_option_id)
                .bind(&input.shop_slug)
                .fetch_optional(&mut *tx)
                .await
                .map_err(|e| e.to_string())?;

                let Some(o_row) = opt_row else {
                    return Ok(Err(
                        "Selected print option is no longer available. Please refresh."
                            .to_string(),
                    ));
                };
                let opt_name: String = o_row.try_get(0).map_err(|e| e.to_string())?;
                let single_price: f64 = o_row.try_get(1).map_err(|e| e.to_string())?;
                let double_price: f64 = o_row.try_get(2).map_err(|e| e.to_string())?;

                let unit_price = if input.sides == "double" {
                    double_price
                } else {
                    single_price
                };

                let mut selected_addons: Vec<OrderAddon> = Vec::new();
                let mut addons_total = 0.0_f64;
                for addon_id in &input.addon_ids {
                    if let Some(a_row) = sqlx::query(
                        "SELECT name, price FROM addons WHERE id = $1 AND shop_slug = $2",
                    )
                    .bind(addon_id)
                    .bind(&input.shop_slug)
                    .fetch_optional(&mut *tx)
                    .await
                    .map_err(|e| e.to_string())?
                    {
                        let name: String = a_row.try_get(0).map_err(|e| e.to_string())?;
                        let price: f64 = a_row.try_get(1).map_err(|e| e.to_string())?;
                        addons_total += price;
                        selected_addons.push(OrderAddon { name, price });
                    }
                }

                let pages = input.page_count.max(1);
                let copies = input.copies.clamp(1, 500);
                let total_amount = ((pages as f64) * unit_price * (copies as f64)) + addons_total;
                let total_rounded = (total_amount * 100.0).round() / 100.0;

                let token = format!("#A-{}", next_seq);
                sqlx::query("UPDATE shops SET next_token_seq = $1 WHERE slug = $2")
                    .bind(next_seq + 1)
                    .bind(&input.shop_slug)
                    .execute(&mut *tx)
                    .await
                    .map_err(|e| e.to_string())?;

                let order_id = format!("ord-{}", Uuid::new_v4().simple());
                let now = Utc::now().to_rfc3339();
                let addons_json =
                    serde_json::to_string(&selected_addons).unwrap_or_else(|_| "[]".to_string());
                let customer_name = if input.customer_name.trim().is_empty() {
                    "Student".to_string()
                } else {
                    input.customer_name.trim().to_string()
                };

                sqlx::query(
                    "INSERT INTO orders (
                        id, shop_slug, token, customer_name, file_name, file_ext, stored_file_path,
                        file_size_bytes, page_count, print_option_name, sides, copies, addons_json,
                        total_amount, status, payment_method, payment_status, razorpay_order_id,
                        razorpay_payment_id, settled_to, created_at, updated_at
                    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'placed', $15, $16, '', '', $17, $18, $18)",
                )
                .bind(&order_id)
                .bind(&input.shop_slug)
                .bind(&token)
                .bind(&customer_name)
                .bind(&input.file_name)
                .bind(&input.file_ext)
                .bind(&input.stored_file_path)
                .bind(input.file_size_bytes)
                .bind(pages)
                .bind(&opt_name)
                .bind(&input.sides)
                .bind(copies)
                .bind(&addons_json)
                .bind(total_rounded)
                .bind(&method)
                .bind(&initial_payment_status)
                .bind(&initial_settled_to)
                .bind(&now)
                .execute(&mut *tx)
                .await
                .map_err(|e| e.to_string())?;

                tx.commit().await.map_err(|e| e.to_string())?;

                Ok(Ok(OrderRecord {
                    id: order_id,
                    shop_slug: input.shop_slug,
                    token,
                    customer_name,
                    file_name: input.file_name,
                    file_ext: input.file_ext,
                    has_file: true,
                    file_size_bytes: input.file_size_bytes,
                    page_count: pages,
                    print_option_name: opt_name,
                    sides: input.sides,
                    copies,
                    addons: selected_addons,
                    total_amount: total_rounded,
                    status: "placed".to_string(),
                    payment_method: method,
                    payment_status: initial_payment_status,
                    razorpay_order_id: String::new(),
                    razorpay_payment_id: String::new(),
                    settled_to: initial_settled_to,
                    created_at: now.clone(),
                    updated_at: now,
                }))
            }
        }
    }

    pub async fn list_orders(&self, shop_slug: &str) -> Result<Vec<OrderRecord>, String> {
        match self {
            Self::Sqlite(arc_conn) => {
                let conn = arc_conn.lock().unwrap();
                let mut stmt = conn
                    .prepare(
                        "SELECT id, shop_slug, token, customer_name, file_name, file_ext, stored_file_path,
                                file_size_bytes, page_count, print_option_name, sides, copies, addons_json,
                                total_amount, status, created_at, updated_at,
                                payment_method, payment_status, razorpay_order_id, razorpay_payment_id, settled_to
                         FROM orders
                         WHERE shop_slug = ?1 AND payment_status != 'awaiting_payment'
                         ORDER BY created_at DESC",
                    )
                    .map_err(|e| e.to_string())?;
                let rows = stmt
                    .query_map(params![shop_slug], Self::map_sqlite_order)
                    .map_err(|e| e.to_string())?
                    .collect::<Result<Vec<_>, _>>()
                    .map_err(|e| e.to_string())?;
                Ok(rows)
            }
            Self::Postgres(pool) => {
                let rows = sqlx::query(
                    "SELECT id, shop_slug, token, customer_name, file_name, file_ext, stored_file_path,
                            file_size_bytes, page_count, print_option_name, sides, copies, addons_json,
                            total_amount, status, created_at, updated_at,
                            payment_method, payment_status, razorpay_order_id, razorpay_payment_id, settled_to
                     FROM orders
                     WHERE shop_slug = $1 AND payment_status != 'awaiting_payment'
                     ORDER BY created_at DESC",
                )
                .bind(shop_slug)
                .fetch_all(pool)
                .await
                .map_err(|e| e.to_string())?;

                rows.iter().map(Self::map_pg_order).collect()
            }
        }
    }

    pub async fn get_order(&self, order_id: &str) -> Result<Option<OrderRecord>, String> {
        match self {
            Self::Sqlite(arc_conn) => {
                let conn = arc_conn.lock().unwrap();
                conn.query_row(
                    "SELECT id, shop_slug, token, customer_name, file_name, file_ext, stored_file_path,
                            file_size_bytes, page_count, print_option_name, sides, copies, addons_json,
                            total_amount, status, created_at, updated_at,
                            payment_method, payment_status, razorpay_order_id, razorpay_payment_id, settled_to
                     FROM orders WHERE id = ?1",
                    params![order_id],
                    Self::map_sqlite_order,
                )
                .optional()
                .map_err(|e| e.to_string())
            }
            Self::Postgres(pool) => {
                let row_opt = sqlx::query(
                    "SELECT id, shop_slug, token, customer_name, file_name, file_ext, stored_file_path,
                            file_size_bytes, page_count, print_option_name, sides, copies, addons_json,
                            total_amount, status, created_at, updated_at,
                            payment_method, payment_status, razorpay_order_id, razorpay_payment_id, settled_to
                     FROM orders WHERE id = $1",
                )
                .bind(order_id)
                .fetch_optional(pool)
                .await
                .map_err(|e| e.to_string())?;
                row_opt.as_ref().map(Self::map_pg_order).transpose()
            }
        }
    }

    pub async fn get_order_file(
        &self,
        order_id: &str,
    ) -> Result<Option<(String, String, Option<String>)>, String> {
        match self {
            Self::Sqlite(arc_conn) => {
                let conn = arc_conn.lock().unwrap();
                conn.query_row(
                    "SELECT file_name, file_ext, stored_file_path FROM orders WHERE id = ?1",
                    params![order_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()
                .map_err(|e| e.to_string())
            }
            Self::Postgres(pool) => {
                let row_opt = sqlx::query(
                    "SELECT file_name, file_ext, stored_file_path FROM orders WHERE id = $1",
                )
                .bind(order_id)
                .fetch_optional(pool)
                .await
                .map_err(|e| e.to_string())?;
                match row_opt {
                    Some(r) => Ok(Some((
                        r.try_get(0).map_err(|e| e.to_string())?,
                        r.try_get(1).map_err(|e| e.to_string())?,
                        r.try_get(2).map_err(|e| e.to_string())?,
                    ))),
                    None => Ok(None),
                }
            }
        }
    }

    pub async fn update_order_status(
        &self,
        order_id: &str,
        new_status: &str,
    ) -> Result<Option<(OrderRecord, Option<String>)>, String> {
        let now = Utc::now().to_rfc3339();
        match self {
            Self::Sqlite(arc_conn) => {
                let file_to_delete = {
                    let mut conn = arc_conn.lock().unwrap();
                    let tx = conn.transaction().map_err(|e| e.to_string())?;
                    let existing_path: Option<Option<String>> = tx
                        .query_row(
                            "SELECT stored_file_path FROM orders WHERE id = ?1",
                            params![order_id],
                            |r| r.get(0),
                        )
                        .optional()
                        .map_err(|e| e.to_string())?;

                    let Some(stored_path_opt) = existing_path else {
                        return Ok(None);
                    };

                    let deleted = if new_status == "ready" {
                        tx.execute(
                            "UPDATE orders
                             SET status = ?1,
                                 stored_file_path = NULL,
                                 payment_status = CASE WHEN payment_status = 'counter_pending' THEN 'counter_paid' ELSE payment_status END,
                                 updated_at = ?2
                             WHERE id = ?3",
                            params![new_status, now, order_id],
                        )
                        .map_err(|e| e.to_string())?;
                        stored_path_opt
                    } else {
                        tx.execute(
                            "UPDATE orders SET status = ?1, updated_at = ?2 WHERE id = ?3",
                            params![new_status, now, order_id],
                        )
                        .map_err(|e| e.to_string())?;
                        None
                    };

                    tx.commit().map_err(|e| e.to_string())?;
                    deleted
                };

                let updated = self.get_order(order_id).await?;
                Ok(updated.map(|order| (order, file_to_delete)))
            }
            Self::Postgres(pool) => {
                let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
                let existing_row = sqlx::query(
                    "SELECT stored_file_path FROM orders WHERE id = $1 FOR UPDATE",
                )
                .bind(order_id)
                .fetch_optional(&mut *tx)
                .await
                .map_err(|e| e.to_string())?;

                let Some(row) = existing_row else {
                    return Ok(None);
                };
                let stored_path_opt: Option<String> =
                    row.try_get(0).map_err(|e| e.to_string())?;

                let file_to_delete = if new_status == "ready" {
                    sqlx::query(
                        "UPDATE orders
                         SET status = $1,
                             stored_file_path = NULL,
                             payment_status = CASE WHEN payment_status = 'counter_pending' THEN 'counter_paid' ELSE payment_status END,
                             updated_at = $2
                         WHERE id = $3",
                    )
                    .bind(new_status)
                    .bind(&now)
                    .bind(order_id)
                    .execute(&mut *tx)
                    .await
                    .map_err(|e| e.to_string())?;
                    stored_path_opt
                } else {
                    sqlx::query("UPDATE orders SET status = $1, updated_at = $2 WHERE id = $3")
                        .bind(new_status)
                        .bind(&now)
                        .bind(order_id)
                        .execute(&mut *tx)
                        .await
                        .map_err(|e| e.to_string())?;
                    None
                };

                tx.commit().await.map_err(|e| e.to_string())?;
                let updated = self.get_order(order_id).await?;
                Ok(updated.map(|order| (order, file_to_delete)))
            }
        }
    }

    fn map_sqlite_order(row: &rusqlite::Row<'_>) -> Result<OrderRecord, rusqlite::Error> {
        let stored_file_path: Option<String> = row.get(6)?;
        let addons_json: String = row.get(12)?;
        let addons: Vec<OrderAddon> = serde_json::from_str(&addons_json).unwrap_or_default();

        Ok(OrderRecord {
            id: row.get(0)?,
            shop_slug: row.get(1)?,
            token: row.get(2)?,
            customer_name: row.get(3)?,
            file_name: row.get(4)?,
            file_ext: row.get(5)?,
            has_file: stored_file_path.is_some(),
            file_size_bytes: row.get(7)?,
            page_count: row.get(8)?,
            print_option_name: row.get(9)?,
            sides: row.get(10)?,
            copies: row.get(11)?,
            addons,
            total_amount: row.get(13)?,
            status: row.get(14)?,
            created_at: row.get(15)?,
            updated_at: row.get(16)?,
            payment_method: row.get(17)?,
            payment_status: row.get(18)?,
            razorpay_order_id: row.get(19)?,
            razorpay_payment_id: row.get(20)?,
            settled_to: row.get(21)?,
        })
    }

    fn map_pg_order(row: &PgRow) -> Result<OrderRecord, String> {
        let stored_file_path: Option<String> = row.try_get(6).map_err(|e| e.to_string())?;
        let addons_json: String = row.try_get(12).map_err(|e| e.to_string())?;
        let addons: Vec<OrderAddon> = serde_json::from_str(&addons_json).unwrap_or_default();

        Ok(OrderRecord {
            id: row.try_get(0).map_err(|e| e.to_string())?,
            shop_slug: row.try_get(1).map_err(|e| e.to_string())?,
            token: row.try_get(2).map_err(|e| e.to_string())?,
            customer_name: row.try_get(3).map_err(|e| e.to_string())?,
            file_name: row.try_get(4).map_err(|e| e.to_string())?,
            file_ext: row.try_get(5).map_err(|e| e.to_string())?,
            has_file: stored_file_path.is_some(),
            file_size_bytes: row.try_get(7).map_err(|e| e.to_string())?,
            page_count: row.try_get(8).map_err(|e| e.to_string())?,
            print_option_name: row.try_get(9).map_err(|e| e.to_string())?,
            sides: row.try_get(10).map_err(|e| e.to_string())?,
            copies: row.try_get(11).map_err(|e| e.to_string())?,
            addons,
            total_amount: row.try_get(13).map_err(|e| e.to_string())?,
            status: row.try_get(14).map_err(|e| e.to_string())?,
            created_at: row.try_get(15).map_err(|e| e.to_string())?,
            updated_at: row.try_get(16).map_err(|e| e.to_string())?,
            payment_method: row.try_get(17).map_err(|e| e.to_string())?,
            payment_status: row.try_get(18).map_err(|e| e.to_string())?,
            razorpay_order_id: row.try_get(19).map_err(|e| e.to_string())?,
            razorpay_payment_id: row.try_get(20).map_err(|e| e.to_string())?,
            settled_to: row.try_get(21).map_err(|e| e.to_string())?,
        })
    }

    pub async fn get_shop_payment_credentials(
        &self,
        slug: &str,
    ) -> Result<Option<ShopPaymentCredentials>, String> {
        match self {
            Self::Sqlite(arc_conn) => {
                let conn = arc_conn.lock().unwrap();
                conn.query_row(
                    "SELECT payment_mode, upi_id, razorpay_account_id, razorpay_key_id, razorpay_key_secret
                     FROM shops WHERE slug = ?1",
                    params![slug],
                    |r| {
                        Ok(ShopPaymentCredentials {
                            payment_mode: r.get(0)?,
                            upi_id: r.get(1)?,
                            razorpay_account_id: r.get(2)?,
                            razorpay_key_id: r.get(3)?,
                            razorpay_key_secret: r.get(4)?,
                        })
                    },
                )
                .optional()
                .map_err(|e| e.to_string())
            }
            Self::Postgres(pool) => {
                let row_opt = sqlx::query(
                    "SELECT payment_mode, upi_id, razorpay_account_id, razorpay_key_id, razorpay_key_secret
                     FROM shops WHERE slug = $1",
                )
                .bind(slug)
                .fetch_optional(pool)
                .await
                .map_err(|e| e.to_string())?;
                match row_opt {
                    Some(r) => Ok(Some(ShopPaymentCredentials {
                        payment_mode: r.try_get(0).map_err(|e| e.to_string())?,
                        upi_id: r.try_get(1).map_err(|e| e.to_string())?,
                        razorpay_account_id: r.try_get(2).map_err(|e| e.to_string())?,
                        razorpay_key_id: r.try_get(3).map_err(|e| e.to_string())?,
                        razorpay_key_secret: r.try_get(4).map_err(|e| e.to_string())?,
                    })),
                    None => Ok(None),
                }
            }
        }
    }

    pub async fn set_order_razorpay_order_id(
        &self,
        order_id: &str,
        razorpay_order_id: &str,
        settled_to: &str,
    ) -> Result<(), String> {
        let now = Utc::now().to_rfc3339();
        match self {
            Self::Sqlite(arc_conn) => {
                let conn = arc_conn.lock().unwrap();
                conn.execute(
                    "UPDATE orders SET razorpay_order_id = ?1, settled_to = ?2, updated_at = ?3 WHERE id = ?4",
                    params![razorpay_order_id, settled_to, now, order_id],
                )
                .map_err(|e| e.to_string())?;
                Ok(())
            }
            Self::Postgres(pool) => {
                sqlx::query(
                    "UPDATE orders SET razorpay_order_id = $1, settled_to = $2, updated_at = $3 WHERE id = $4",
                )
                .bind(razorpay_order_id)
                .bind(settled_to)
                .bind(&now)
                .bind(order_id)
                .execute(pool)
                .await
                .map_err(|e| e.to_string())?;
                Ok(())
            }
        }
    }

    pub async fn mark_order_paid(
        &self,
        order_id: &str,
        payment_status: &str,
        razorpay_payment_id: Option<&str>,
    ) -> Result<Option<(OrderRecord, bool)>, String> {
        let now = Utc::now().to_rfc3339();
        match self {
            Self::Sqlite(arc_conn) => {
                let was_newly_paid = {
                    let conn = arc_conn.lock().unwrap();
                    let prev_status: Option<String> = conn
                        .query_row(
                            "SELECT payment_status FROM orders WHERE id = ?1",
                            params![order_id],
                            |r| r.get(0),
                        )
                        .optional()
                        .map_err(|e| e.to_string())?;
                    let Some(prev) = prev_status else {
                        return Ok(None);
                    };
                    let newly_paid = prev != "paid";
                    if let Some(pid) = razorpay_payment_id {
                        conn.execute(
                            "UPDATE orders SET payment_status = ?1, razorpay_payment_id = ?2, updated_at = ?3 WHERE id = ?4",
                            params![payment_status, pid, now, order_id],
                        )
                        .map_err(|e| e.to_string())?;
                    } else {
                        conn.execute(
                            "UPDATE orders SET payment_status = ?1, updated_at = ?2 WHERE id = ?3",
                            params![payment_status, now, order_id],
                        )
                        .map_err(|e| e.to_string())?;
                    }
                    newly_paid
                };
                let order = self.get_order(order_id).await?;
                Ok(order.map(|o| (o, was_newly_paid)))
            }
            Self::Postgres(pool) => {
                let prev_opt: Option<String> = sqlx::query_scalar(
                    "SELECT payment_status FROM orders WHERE id = $1",
                )
                .bind(order_id)
                .fetch_optional(pool)
                .await
                .map_err(|e| e.to_string())?;

                let Some(prev) = prev_opt else {
                    return Ok(None);
                };
                let newly_paid = prev != "paid";
                if let Some(pid) = razorpay_payment_id {
                    sqlx::query(
                        "UPDATE orders SET payment_status = $1, razorpay_payment_id = $2, updated_at = $3 WHERE id = $4",
                    )
                    .bind(payment_status)
                    .bind(pid)
                    .bind(&now)
                    .bind(order_id)
                    .execute(pool)
                    .await
                    .map_err(|e| e.to_string())?;
                } else {
                    sqlx::query(
                        "UPDATE orders SET payment_status = $1, updated_at = $2 WHERE id = $3",
                    )
                    .bind(payment_status)
                    .bind(&now)
                    .bind(order_id)
                    .execute(pool)
                    .await
                    .map_err(|e| e.to_string())?;
                }
                let order = self.get_order(order_id).await?;
                Ok(order.map(|o| (o, newly_paid)))
            }
        }
    }

    pub async fn find_order_id_by_razorpay_order_id(
        &self,
        razorpay_order_id: &str,
    ) -> Result<Option<String>, String> {
        match self {
            Self::Sqlite(arc_conn) => {
                let conn = arc_conn.lock().unwrap();
                conn.query_row(
                    "SELECT id FROM orders WHERE razorpay_order_id = ?1 LIMIT 1",
                    params![razorpay_order_id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())
            }
            Self::Postgres(pool) => {
                sqlx::query_scalar("SELECT id FROM orders WHERE razorpay_order_id = $1 LIMIT 1")
                    .bind(razorpay_order_id)
                    .fetch_optional(pool)
                    .await
                    .map_err(|e| e.to_string())
            }
        }
    }
}
