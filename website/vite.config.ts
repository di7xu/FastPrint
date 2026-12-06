import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

const REPO_ROOT = path.resolve(__dirname, '..');
const MSI_BUNDLE_DIR = path.join(REPO_ROOT, 'src-tauri', 'target', 'release', 'bundle', 'msi');
const PUBLIC_DIR = path.join(__dirname, 'public');

function findLocalMsi(): {
  fileName: string;
  fullPath: string;
  sizeBytes: number;
  sha256: string;
  mtimeIso: string;
} | null {
  if (!fs.existsSync(MSI_BUNDLE_DIR)) return null;
  const entries = fs
    .readdirSync(MSI_BUNDLE_DIR)
    .filter((name) => name.toLowerCase().endsWith('.msi'))
    .map((name) => {
      const fullPath = path.join(MSI_BUNDLE_DIR, name);
      const stat = fs.statSync(fullPath);
      return { name, fullPath, stat };
    })
    .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);

  if (entries.length === 0) return null;
  const latest = entries[0];
  const hash = crypto.createHash('sha256');
  const fileBuffer = fs.readFileSync(latest.fullPath);
  hash.update(fileBuffer);

  return {
    fileName: latest.name,
    fullPath: latest.fullPath,
    sizeBytes: latest.stat.size,
    sha256: hash.digest('hex').toUpperCase(),
    mtimeIso: latest.stat.mtime.toISOString(),
  };
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function setCorsHeaders(res: ServerResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function localFastPrintBridge(): Plugin {
  return {
    name: 'fastprint-local-msi-and-release-bridge',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const urlPath = (req.url || '').split('?')[0];
        setCorsHeaders(res);

        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }

        // 1. Inspect local Windows MSI binary metadata
        if (urlPath === '/__local-api/msi-info' && req.method === 'GET') {
          const info = findLocalMsi();
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              available: Boolean(info),
              fileName: info?.fileName ?? null,
              sizeBytes: info?.sizeBytes ?? 0,
              sha256: info?.sha256 ?? null,
              mtimeIso: info?.mtimeIso ?? null,
              downloadPath: info ? `/downloads/${encodeURIComponent(info.fileName)}` : null,
            })
          );
          return;
        }

        // 2. Serve the actual built .msi file for instant local download & desktop OTA testing
        if (urlPath.startsWith('/downloads/') && (req.method === 'GET' || req.method === 'HEAD')) {
          const info = findLocalMsi();
          if (!info) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Local MSI installer not found in src-tauri bundle.' }));
            return;
          }

          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/x-msi');
          res.setHeader('Content-Length', String(info.sizeBytes));
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="${info.fileName.replace(/"/g, '')}"`
          );
          res.setHeader('Cache-Control', 'no-store');
          if (req.method === 'HEAD') {
            res.end();
            return;
          }
          fs.createReadStream(info.fullPath).pipe(res);
          return;
        }

        // 3. Persist local catalog changes (releases.json / features.json) from /manage
        if (urlPath === '/__local-api/save-releases' && req.method === 'POST') {
          try {
            const body = await readJsonBody(req);
            fs.mkdirSync(PUBLIC_DIR, { recursive: true });
            fs.writeFileSync(
              path.join(PUBLIC_DIR, 'releases.json'),
              JSON.stringify(body, null, 2),
              'utf8'
            );
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ saved: true }));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: String(err) }));
          }
          return;
        }

        if (urlPath === '/__local-api/save-features' && req.method === 'POST') {
          try {
            const body = await readJsonBody(req);
            fs.mkdirSync(PUBLIC_DIR, { recursive: true });
            fs.writeFileSync(
              path.join(PUBLIC_DIR, 'features.json'),
              JSON.stringify(body, null, 2),
              'utf8'
            );
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ saved: true }));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: String(err) }));
          }
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localFastPrintBridge()],
  build: {
    target: 'esnext',
    rollupOptions: {
      output: {
        manualChunks: {
          'three-core': ['three', '@react-three/fiber', '@react-three/drei'],
        },
      },
    },
  },
  server: {
    port: 5174,
    host: true,
    cors: true,
  },
});
