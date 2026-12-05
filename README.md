# Print & Pickup (FastPrint)

Campus QR-based print micro-logistics platform and shop POS.

## Architecture
- **Frontend (`frontend/`)**: React, TypeScript, Vite, Tailwind CSS, `lucide-react`, `qrcode.react`, `docx-preview`, and an independent **MuPDF WASM Web Worker** for lag-free PDF thumbnails, page deletion/range filtering, and rotation.
- **Backend (`backend/`)**: Low-RAM **Rust (`axum` + `tokio` + `lopdf`)** server with real-time SSE sync, server-side PDF page verification, and automatic file cleanup when orders are marked Ready.
- **Cloud Storage & DB**: Supports **Supabase PostgreSQL** (via port `6543` transaction pooler) + **Supabase Storage** in production (with automatic local SQLite + disk fallback for zero-config local runs).

---

## Deploy Live (Supabase + Render + Vercel)

### 1. Supabase Setup
1. Create a project at [supabase.com](https://supabase.com).
2. Go to **Project Settings → Database → Connection Pooling** and copy the **Transaction Pooler** URI (port `6543`).
3. *(Recommended)* Go to **Storage → New Bucket**, create a private bucket named `print-files`, and grab your `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from **Project Settings → API**.

### 2. Deploy Backend to Render
1. Create a **New Web Service** on [render.com](https://render.com) from this GitHub repo.
2. Set **Root Directory** to `backend` and **Runtime** to **Docker**.
3. Add Environment Variables:
   - `PORT` = `8080`
   - `DATABASE_URL` = your Supabase Transaction Pooler URL (port `6543`)
   - `SUPABASE_URL` = `https://<ref>.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY` = your service role key
   - `SUPABASE_STORAGE_BUCKET` = `print-files`
   - `ALLOWED_ORIGINS` = `https://<your-vercel-app>.vercel.app`
4. Deploy and copy your live Render URL (e.g. `https://fastprint-api.onrender.com`).

### 3. Deploy Frontend to Vercel
1. Import this repo on [vercel.com](https://vercel.com).
2. Set **Root Directory** to `frontend` and **Framework Preset** to **Vite**.
3. Add Environment Variable:
   - `VITE_API_BASE_URL` = `https://<your-render-url>.onrender.com`
4. Deploy. Update `ALLOWED_ORIGINS` on Render with your final Vercel URL if needed.

---

## Local Development (Zero Cloud Setup Needed)
1. Build frontend: `cd frontend && npm install && npm run build`
2. Run Rust backend (uses local SQLite + `./uploads/` automatically when `DATABASE_URL` is unset):
   `cd backend && cargo run --release`
3. Open `http://localhost:8080`
