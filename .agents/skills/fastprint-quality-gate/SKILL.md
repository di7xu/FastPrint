---
name: fastprint-quality-gate
description: Audit and debugging gate for Print & Pickup Windows Desktop & Mobile QR web app. Verifies zero dummy data, zero technical jargon in UI, strict student/owner isolation, clean first-time shop setup, and successful Tauri v2 Windows .exe build and runtime verification.
---

# FastPrint Quality & Windows Build Gate

Run this gate iteratively after every major change until **every check passes with zero issues**:

## 1. Zero Dummy / Seed Data Audit
Search `backend/src/` and `frontend/src/` for any hardcoded placeholder data:
- Banned strings in app code: `Engineering_Maths`, `DBMS_Unit3`, `OS_Lab_Manual`, `Aarav`, `Priya Verma`, `Rohan Gupta`, `Central Library Xerox`, `Academic Block B`, `samplePdf`, `sample campus`, `seed_orders`.
- On a fresh database (`data/` deleted), `GET /api/shops` must return `[]` (no pre-seeded shop or orders).
- Student view must never show fake/sample file buttons—only real file upload from the user's device.

## 2. Zero Technical / Developer Jargon Audit
Inspect all JSX text in `frontend/src/` and ensure **no** technical terms leak to customers or shopkeepers:
- Remove/replace terms such as: `PDF Page Engine`, `QR Session`, `LAN IP`, `Domain`, `Razorpay`, `POS`, `Student View`, `Shop Owner POS`, `Test Student`, `cleaned`, `Server`, `Rust`, `localhost` (in visible UI copy), `API`, `URL` (use plain shop language like *Shop Link*, *Counter QR*, *Edit Pages*, *Confirming Payment*, *Ready for Pickup*).
- Remove the top `Student View / Shop Owner` switcher completely.

## 3. Route & Access Isolation Audit
- Opening `/s/<shopSlug>` (from QR scan) must render ONLY the Student ordering experience with zero links, buttons, or navigation to `/owner` or shop settings.
- Opening the Windows Desktop App (`Print & Pickup.exe`) must land directly on the Shop Owner app (first-time setup wizard if no shop exists yet, otherwise Shop Owner orders & counter QR dashboard).

## 4. Windows Desktop Build & Debug Loop
1. Run `cd frontend && npm run build` — must pass with zero TypeScript or Vite errors.
2. Run Tauri v2 Windows build (`cargo +stable-x86_64-pc-windows-msvc tauri build` or `npx tauri build`) — must produce a working Windows `.exe` (`Print & Pickup.exe` / installer) with zero compile or bundling errors.
3. Run runtime end-to-end verification on a fresh DB:
   - Start backend/desktop server -> `GET /api/shops` is `[]` (empty).
   - Complete first-time Shop Setup (`PUT /api/shops/<slug>`) -> verify shop + dynamic print options + add-ons saved.
   - Verify `/s/<slug>` loads Student page (`200 OK`) and uploading a real `.pdf` calculates pages & creates Token `#A-101`.
   - Verify `Print Now` (`printing`) and `Mark as Ready` (`ready` + file deleted from storage).
   - Verify memory footprint and zero panics/errors in logs.
