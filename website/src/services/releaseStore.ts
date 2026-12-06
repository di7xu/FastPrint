import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AppRelease,
  LocalMsiInfo,
  ProductFeature,
  ReleaseManifest,
} from '../types';

const RELEASES_STORAGE_KEY = 'fp_web_releases_override_v2';
const FEATURES_STORAGE_KEY = 'fp_web_features_override_v2';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
const SUPABASE_BUCKET = (import.meta.env.VITE_SUPABASE_INSTALLERS_BUCKET || 'installers').trim();

export const ADMIN_PASSCODE = (
  import.meta.env.VITE_ADMIN_PASSCODE || 'fastprint-admin-2026'
).trim();

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

let cachedClient: SupabaseClient | null = null;
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedClient) {
    cachedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return cachedClient;
}

export async function computeSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** idx;
  return `${value.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

export async function fetchLocalMsiInfo(): Promise<LocalMsiInfo> {
  if (!import.meta.env.DEV) {
    return {
      available: false,
      fileName: null,
      sizeBytes: 0,
      sha256: null,
      mtimeIso: null,
      downloadPath: null,
    };
  }
  try {
    const res = await fetch('/__local-api/msi-info', { cache: 'no-store' });
    if (!res.ok) throw new Error('local bridge unavailable');
    return (await res.json()) as LocalMsiInfo;
  } catch {
    return {
      available: false,
      fileName: null,
      sizeBytes: 0,
      sha256: null,
      mtimeIso: null,
      downloadPath: null,
    };
  }
}

export async function loadReleaseManifest(): Promise<{
  manifest: ReleaseManifest;
  source: 'supabase' | 'local-override' | 'public-json';
}> {
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client
        .from('app_releases')
        .select('*')
        .eq('is_published', true)
        .order('published_at', { ascending: false });

      if (!error && data && data.length > 0) {
        const releases: AppRelease[] = data.map((row) => ({
          version: String(row.version),
          title: String(row.title),
          channel: row.channel === 'beta' ? 'beta' : 'stable',
          summary: String(row.summary),
          highlights: Array.isArray(row.highlights) ? row.highlights.map(String) : [],
          installerFilename: String(row.installer_filename),
          downloadUrl: String(row.download_url),
          fileSizeBytes: Number(row.file_size_bytes || 0),
          sha256: String(row.sha256 || ''),
          mandatory: Boolean(row.mandatory),
          isPublished: Boolean(row.is_published),
          publishedAt: String(row.published_at),
        }));
        return {
          manifest: {
            latestVersion: releases[0].version,
            channel: releases[0].channel,
            generatedAt: new Date().toISOString(),
            announcement: {
              enabled: true,
              badge: 'Cloud Release Feed',
              text: `Print & Pickup v${releases[0].version} is live on Supabase Storage.`,
            },
            releases,
          },
          source: 'supabase',
        };
      }
    } catch {
      // fall through cleanly to local manifest
    }
  }

  const baseRes = await fetch('/releases.json', { cache: 'no-store' });
  const baseManifest = (await baseRes.json()) as ReleaseManifest;

  const overrideRaw = localStorage.getItem(RELEASES_STORAGE_KEY);
  if (overrideRaw) {
    try {
      const parsed = JSON.parse(overrideRaw) as ReleaseManifest;
      if (parsed && Array.isArray(parsed.releases) && parsed.releases.length > 0) {
        return { manifest: parsed, source: 'local-override' };
      }
    } catch {
      // ignore corrupted local cache
    }
  }

  return { manifest: baseManifest, source: 'public-json' };
}

export async function saveReleaseManifest(manifest: ReleaseManifest): Promise<{
  persistedTo: 'supabase' | 'local-file' | 'browser-storage';
}> {
  localStorage.setItem(RELEASES_STORAGE_KEY, JSON.stringify(manifest));

  const client = getSupabaseClient();
  if (client && manifest.releases.length > 0) {
    const rows = manifest.releases.map((rel) => ({
      version: rel.version,
      title: rel.title,
      channel: rel.channel,
      summary: rel.summary,
      highlights: rel.highlights,
      installer_filename: rel.installerFilename,
      download_url: rel.downloadUrl,
      file_size_bytes: rel.fileSizeBytes,
      sha256: rel.sha256,
      mandatory: rel.mandatory,
      is_published: rel.isPublished,
      published_at: rel.publishedAt,
    }));
    const { error } = await client.from('app_releases').upsert(rows, { onConflict: 'version' });
    if (!error) {
      return { persistedTo: 'supabase' };
    }
  }

  if (import.meta.env.DEV) {
    try {
      const res = await fetch('/__local-api/save-releases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(manifest),
      });
      if (res.ok) {
        return { persistedTo: 'local-file' };
      }
    } catch {
      // static preview mode fallback
    }
  }

  return { persistedTo: 'browser-storage' };
}

export async function uploadMsiToSupabase(file: File, version: string): Promise<{
  publicUrl: string;
  sha256: string;
  sizeBytes: number;
}> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase keys are not configured yet in website/.env.');
  }
  const sha256 = await computeSha256Hex(file);
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const objectPath = `v${version}/${safeName}`;

  const { error } = await client.storage.from(SUPABASE_BUCKET).upload(objectPath, file, {
    upsert: true,
    contentType: 'application/x-msi',
  });
  if (error) {
    throw new Error(`Supabase Storage upload failed: ${error.message}`);
  }
  const { data } = client.storage.from(SUPABASE_BUCKET).getPublicUrl(objectPath);
  return {
    publicUrl: data.publicUrl,
    sha256,
    sizeBytes: file.size,
  };
}

export async function loadProductFeatures(): Promise<ProductFeature[]> {
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client
        .from('product_features')
        .select('*')
        .order('sort_order', { ascending: true });
      if (!error && data && data.length > 0) {
        return data.map((row) => ({
          id: String(row.id),
          title: String(row.title),
          category: row.category,
          status: row.status,
          summary: String(row.summary),
          specs: Array.isArray(row.specs) ? row.specs.map(String) : [],
          sortOrder: Number(row.sort_order || 0),
        })) as ProductFeature[];
      }
    } catch {
      // fall through cleanly
    }
  }

  const overrideRaw = localStorage.getItem(FEATURES_STORAGE_KEY);
  if (overrideRaw) {
    try {
      const parsed = JSON.parse(overrideRaw) as ProductFeature[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {
      // ignore invalid cache
    }
  }

  const res = await fetch('/features.json', { cache: 'no-store' });
  return (await res.json()) as ProductFeature[];
}

export async function saveProductFeatures(features: ProductFeature[]): Promise<{
  persistedTo: 'supabase' | 'local-file' | 'browser-storage';
}> {
  localStorage.setItem(FEATURES_STORAGE_KEY, JSON.stringify(features));

  const client = getSupabaseClient();
  if (client && features.length > 0) {
    const rows = features.map((f, idx) => ({
      id: f.id,
      title: f.title,
      category: f.category,
      status: f.status,
      summary: f.summary,
      specs: f.specs,
      sort_order: idx + 1,
      updated_at: new Date().toISOString(),
    }));
    const { error } = await client.from('product_features').upsert(rows, { onConflict: 'id' });
    if (!error) {
      return { persistedTo: 'supabase' };
    }
  }

  if (import.meta.env.DEV) {
    try {
      const res = await fetch('/__local-api/save-features', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(features),
      });
      if (res.ok) {
        return { persistedTo: 'local-file' };
      }
    } catch {
      // static mode fallback
    }
  }

  return { persistedTo: 'browser-storage' };
}

export function clearLocalOverrides(): void {
  localStorage.removeItem(RELEASES_STORAGE_KEY);
  localStorage.removeItem(FEATURES_STORAGE_KEY);
}
