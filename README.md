# Print & Pickup (FastPrint)

> **Turn any print shop counter into a zero-wait QR workflow.**  
> Students scan your permanent counter QR, unlock password-protected PDFs directly on their phone, trim pages, and send print orders straight to your Windows counter app — powered by a lightweight native Rust engine and an interactive 3D product portal.

**Website & Windows Installer:** [fastprints.vercel.app](https://fastprints.vercel.app)  
**Cloud API Service:** `https://fastprint-gdgg.onrender.com`

`#PrintAndPickup` `#FastPrint` `#SmartPrintShop` `#QRPrintQueue` `#WindowsDesktopApp` `#TauriV2` `#RustLang` `#Axum` `#ThreeJS` `#ReactThreeFiber` `#Supabase` `#Vercel` `#Render` `#CampusTech`

---

## What Print & Pickup Solves
Busy campus photocopy and print counters lose minutes on every customer juggling WhatsApp transfers, locked admit-card PDFs, unwanted blank pages, and repetitive Windows print dialogs. **Print & Pickup (FastPrint)** replaces that chaos with a clean two-sided workflow:

* **For Customers (Mobile QR Browser):** Scan one permanent counter QR, unlock password-protected PDFs right on the phone browser, delete unwanted pages, pick single/double-sided + binding add-ons, pay online (UPI / Cards / Netbanking) or at the counter, and receive a live queue token (`#A-101`).
* **For Shop Owners (Windows Counter App):** Configure shop rates & payment payouts once inside the dashboard, manage live incoming print queues, print straight to connected USB/network printers with saved presets (`SumatraPDF` direct spooling), track online/counter settlements, and receive one-click in-app updates.

---

## Core Features
* **One-Time Payment & Checkout Setup:** Configure shop settlement once inside the counter app (`Pay at Counter` or online Razorpay UPI/Cards/Netbanking checkout with HMAC-SHA256 verification) — automatically linked to your existing permanent counter QR without reprinting.
* **Permanent Counter QR Standee:** Print the desk QR once. Rate cards, open/closed shop status, payment options, and binding add-ons sync live without reprinting QR codes.
* **Client-Side PDF Password Unlock & Page Trimmer:** Protected PDFs unlock on the customer's device before upload; large study notes trim and rotate smoothly inside an off-main-thread Web Worker (`pdfjs-dist` + `pdf-lib` + `docx-preview`).
* **Direct Windows Multi-Printer Control:** Discovers Windows printers automatically and dispatches Single/Double-Sided, B&W/Color, Copies, Paper Size, and Page Range jobs without tedious popups.
* **Low-RAM Native Rust Engine (`backend/`):** Fast `Axum` + `Tokio` + `lopdf` server packaged into a lightweight ~16.7 MB Windows `.msi` via `Tauri v2` — smooth even on everyday 4 GB shop PCs.
* **Air-Update & Release Hub (`website/`):** Interactive 3D product showcase (`Three.js` + `@react-three/fiber`), direct `.msi` distribution backed by Supabase Storage, and automated update checks inside the desktop app.
* **Free-Tier Cloud Keep-Alive:** Scheduled Vercel daily cron (`/api/keepalive`) and backend keep-alive checks keep cloud infrastructure responsive without manual intervention.

---

## Repository Structure
* **`website/`** — Public 3D product website, interactive workflow & print configurator scenes, `.msi` download hub, release/feature management portal, and `/api/keepalive` Vercel serverless cron.
* **`frontend/`** — React 19 + TypeScript + Tailwind CSS v4 shopkeeper counter UI and QR-isolated mobile ordering flow.
* **`backend/`** — Rust (`axum` + `tokio` + `rusqlite` / `sqlx` + `lopdf`) API, PDF page verification, Windows print dispatcher, and `.msi` Air-Update verifier (`SHA-256`).
* **`src-tauri/`** — Tauri v2 desktop wrapper + WiX `.msi` packaging with clean upgrade/uninstall process handling (`close_on_uninstall.wxs`).
* **`Dockerfile`** — Multi-stage Rust release container powering the Render backend deployment.

---

## Deployment Overview

### 1. Supabase (Releases Database & `.msi` Storage)
* Create a Supabase project and run `website/supabase-schema.sql` in **SQL Editor** to provision `app_releases` and `product_features` with read-only `anon`/`authenticated` RLS policies.
* Create a **Public** Storage bucket named `installers` and upload the compiled Windows `.msi` package.

### 2. Website (`website/` on Vercel)
* Deploy with **Root Directory: `website`**.
* Configure Environment Variables in Vercel Project Settings *(never commit secrets to git)*:
  * `VITE_SUPABASE_URL`
  * `VITE_SUPABASE_ANON_KEY`
  * `VITE_SUPABASE_INSTALLERS_BUCKET=installers`
  * `VITE_ADMIN_PASSCODE`
  * `BACKEND_HEALTH_URL` *(optional Render `/api/health` ping target)*

### 3. Backend Container (`backend/` on Render)
* Deploy from repository root using `Dockerfile` (**Runtime: Docker**).
* Configure Environment Variables in Render Dashboard (`PORT=8080`, `ALLOWED_ORIGINS`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `UPDATE_MANIFEST_URL`, plus optional `DATABASE_URL` and private storage key for cloud persistence).

---

## Building the Windows `.msi` Installer
```bash
node ./frontend/node_modules/@tauri-apps/cli/tauri.js build --bundles msi
```
Output package: `src-tauri/target/release/bundle/msi/Print and Pickup_0.2.0_x64_en-US.msi`
