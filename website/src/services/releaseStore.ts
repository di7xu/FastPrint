import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AppRelease,
  LocalMsiInfo,
  ProductFeature,
  ReleaseManifest,
} from '../types';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

let cachedClient: SupabaseClient | null = null;
function getSupabaseClient(): SupabaseClient | null {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  if (!cachedClient) {
    cachedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return cachedClient;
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
      // fall through cleanly to static manifest
    }
  }

  const baseRes = await fetch('/releases.json', { cache: 'no-store' });
  const baseManifest = (await baseRes.json()) as ReleaseManifest;
  return { manifest: baseManifest, source: 'public-json' };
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

  const res = await fetch('/features.json', { cache: 'no-store' });
  return (await res.json()) as ProductFeature[];
}
