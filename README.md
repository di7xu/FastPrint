# Print & Pickup (FastPrint)

Campus QR-based print micro-logistics platform, **Windows Desktop Counter App**, and **3D Product Showcase & Installer Hub**.

## Live Links
- **Website, 3D Showcase & Windows Installer:** [fastprints.vercel.app](https://fastprints.vercel.app)
- **QR Ordering & Web Counter App:** [ourprint.vercel.app](https://ourprint.vercel.app)
- **Cloud API Server:** `https://fastprint-gdgg.onrender.com` (`/api/health`)

---

## Repository Structure
- **`website/`** — Public business website, interactive 3D hardware/workflow scenes (`Three.js` + `@react-three/fiber` + `@react-three/drei`), `.msi` installer download hub, release/feature manager, and daily Vercel `/api/keepalive` cron (`vercel.json`) to keep free-tier cloud services active.
- **`frontend/`** — React 19 + TypeScript + Vite + Tailwind CSS v4 mobile QR intake (`/s/:slug`) and shop counter UI with `qrcode.react`, `docx-preview`, client-side password-protected PDF unlocking, and Web Worker PDF page trimming/rotation (`pdfjs-dist` + `pdf-lib`).
- **`backend/`** — Low-RAM **Rust (`axum` + `tokio` + `lopdf`)** server with SQLite WAL / Supabase PostgreSQL support, server-side PDF page verification, automatic file cleanup on `ready`, Windows printer discovery & `SumatraPDF` direct spooling, and in-app Air-Update verification (`SHA-256`).
- **`src-tauri/`** — **Tauri v2** native Windows desktop shell packaging `backend/` + `frontend/dist/` + `SumatraPDF.exe` into an official Windows `.msi` installer with automatic process-close cleanup on upgrade/uninstall (`close_on_uninstall.wxs`).
- **`Dockerfile`** — Multi-stage Rust release container used to deploy `backend/` to Render.

---

## Deployment Setup

### 1. Supabase (Installer Storage + Releases + Optional Cloud DB)
1. Create a project at [supabase.com](https://supabase.com).
2. Run `website/supabase-schema.sql` in **SQL Editor** to create `app_releases` and `product_features` with read-only `anon`/`authenticated` RLS policies.
3. Create a **Public** Storage bucket named `installers` for `.msi` releases.
4. *(Optional for cloud Render DB/Storage persistence)* Copy your Transaction Pooler `DATABASE_URL` (port `6543`) and private service key from **Project Settings**.

### 2. Render (`backend/` API via Root `Dockerfile`)
1. Create a **Web Service** from this GitHub repository with **Runtime: Docker** and default root `Dockerfile`.
2. Configure Environment Variables in Render Dashboard *(never commit secrets to git)*:
   - `PORT` = `8080`
   - `ALLOWED_ORIGINS` = `*` (or your Vercel domains)
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_ANON_KEY` = your Supabase publishable key
   - `UPDATE_MANIFEST_URL` = `https://fastprints.vercel.app/releases.json`
   - *(Optional)* `DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`

### 3. Vercel (`website/` Showcase & `frontend/` QR App)
- **Website (`Root Directory: website`):** Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPABASE_INSTALLERS_BUCKET=installers`, `VITE_ADMIN_PASSCODE`, and optional `BACKEND_HEALTH_URL=https://fastprint-gdgg.onrender.com/api/health` for `/api/keepalive`.
- **QR & Counter Web App (`Root Directory: frontend`):** Set `VITE_API_BASE_URL=https://fastprint-gdgg.onrender.com`.

---

## Local Development & Desktop `.msi` Build

### Local Website (`website/`)
```bash
cd website
npm install
npm run dev
```

### Local Backend + Counter App
```bash
cd frontend
npm install
npm run build
cd ..
cargo run --manifest-path backend/Cargo.toml
```

### Build Windows `.msi` Installer (`src-tauri/`)
```bash
node ./frontend/node_modules/@tauri-apps/cli/tauri.js build --bundles msi
```
Output installer: `src-tauri/target/release/bundle/msi/Print and Pickup_0.1.0_x64_en-US.msi`
