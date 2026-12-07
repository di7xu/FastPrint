export const config = {
  runtime: 'nodejs',
};

interface VercelRequest {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
}

interface VercelResponse {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');

  const supabaseKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!supabaseUrl || !supabaseKey) {
    res.status(200).json({
      ok: true,
      skipped: true,
      reason: 'Supabase environment variables not configured yet.',
      checkedAt: new Date().toISOString(),
    });
    return;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    const releasePing = await fetch(
      `${supabaseUrl}/rest/v1/app_releases?select=version&limit=1`,
      {
        method: 'GET',
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
        signal: controller.signal,
      }
    );

    clearTimeout(timer);

    if (!releasePing.ok) {
      const detail = await releasePing.text().catch(() => '');
      res.status(502).json({
        ok: false,
        status: releasePing.status,
        error: detail || 'Supabase keep-alive query failed',
        checkedAt: new Date().toISOString(),
      });
      return;
    }

    res.status(200).json({
      ok: true,
      supabaseStatus: releasePing.status,
      backendStatus: await pingOptionalBackend(),
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Keep-alive request failed',
      checkedAt: new Date().toISOString(),
    });
  }
}

async function pingOptionalBackend(): Promise<number | null> {
  const healthUrl = (process.env.BACKEND_HEALTH_URL || '').trim();
  if (!healthUrl) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch(healthUrl, { signal: controller.signal });
    clearTimeout(timer);
    return resp.status;
  } catch {
    return null;
  }
}
