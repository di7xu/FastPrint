import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  MonitorCheck,
  Radio,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AppRelease,
  LocalMsiInfo,
  ReleaseChannel,
  ReleaseManifest,
} from '../types';
import { formatBytes } from '../services/releaseStore';

interface UpdatesViewProps {
  manifest: ReleaseManifest;
  localMsi: LocalMsiInfo;
  feedSource: 'supabase' | 'local-override' | 'public-json';
  onRefreshFeed: () => Promise<void>;
}

export function UpdatesView({
  manifest,
  localMsi,
  onRefreshFeed,
}: UpdatesViewProps) {
  const [channelFilter, setChannelFilter] = useState<'all' | ReleaseChannel>('all');
  const [refreshing, setRefreshing] = useState(false);

  const visibleReleases = manifest.releases.filter((rel) => {
    if (!rel.isPublished) return false;
    if (channelFilter === 'all') return true;
    return rel.channel === channelFilter;
  });

  const latest = visibleReleases[0] || manifest.releases[0];

  const resolveDownloadUrl = (rel: AppRelease) => {
    if (
      rel.version === manifest.latestVersion &&
      localMsi.available &&
      localMsi.downloadPath &&
      !rel.downloadUrl.startsWith('http')
    ) {
      return localMsi.downloadPath;
    }
    return rel.downloadUrl;
  };

  const resolveSize = (rel: AppRelease) => {
    if (
      rel.version === manifest.latestVersion &&
      localMsi.available &&
      localMsi.sizeBytes > 0 &&
      !rel.downloadUrl.startsWith('http')
    ) {
      return localMsi.sizeBytes;
    }
    return rel.fileSizeBytes;
  };

  const triggerRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshFeed();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-12 px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0D6E6E]">
            Downloads &amp; New Updates
          </p>
          <h1 className="font-display text-4xl text-[#141518] sm:text-5xl">
            Windows Installer &amp; Release Notes
          </h1>
          <p className="text-sm leading-relaxed text-[#525760] sm:text-base">
            Download the latest Windows counter setup directly or update with one click
            from inside your installed Print &amp; Pickup app.
          </p>
        </div>

        <button
          type="button"
          onClick={triggerRefresh}
          disabled={refreshing}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-black/15 bg-white px-4 text-xs font-semibold text-[#141518] hover:bg-[#FAF9F5] disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          Check for Latest Updates
        </button>
      </div>

      {/* Flagship Installer Card + Install/Uninstall Guide */}
      {latest && (
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-3xl border border-black/15 bg-[#14161D] p-6 text-white shadow-xl sm:p-8 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#0D6E6E]/25 px-3 py-1 text-xs font-semibold text-teal-300">
                <Radio className="h-3.5 w-3.5" />
                Latest {latest.channel.toUpperCase()} • v{latest.version}
              </div>
              <span className="font-mono-tech text-xs text-slate-400">
                {new Date(latest.publishedAt).toLocaleDateString()}
              </span>
            </div>

            <h2 className="font-display mt-4 text-3xl sm:text-4xl">{latest.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              {latest.summary}
            </p>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
              <a
                href={resolveDownloadUrl(latest)}
                download={latest.installerFilename}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#0D6E6E] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#095454]"
              >
                <Download className="h-4 w-4" />
                Download {latest.installerFilename}
              </a>
              <span className="font-mono-tech text-xs text-slate-300">
                {formatBytes(resolveSize(latest))} • Windows 10/11 (64-bit)
              </span>
            </div>

            <div className="mt-5 rounded-xl border border-white/10 bg-black/25 px-4 py-3 text-xs text-slate-300">
              <p className="flex items-center gap-1.5 font-semibold text-white">
                <Sparkles className="h-3.5 w-3.5 text-teal-300" />
                Already installed on your shop PC?
              </p>
              <p className="mt-1 text-slate-300">
                Open Print &amp; Pickup on your counter computer and click the version
                button at the top right to download &amp; install new updates automatically.
              </p>
            </div>
          </div>

          <div className="space-y-4 rounded-3xl border border-black/12 bg-white p-6 lg:col-span-5">
            <h3 className="text-base font-bold text-[#141518]">
              Shopkeeper Install &amp; Clean Uninstall Checklist
            </h3>

            <div className="space-y-3 text-xs leading-relaxed text-[#4B515C]">
              <div className="flex items-start gap-2.5">
                <MonitorCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0D6E6E]" />
                <div>
                  <strong className="text-[#141518]">Official Windows App:</strong>{' '}
                  Installs cleanly and shows up in{' '}
                  <strong>Windows Settings &gt; Apps &gt; Print and Pickup</strong>.
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D6E6E]" />
                <div>
                  <strong className="text-[#141518]">Smooth Upgrade &amp; Uninstall:</strong>{' '}
                  Automatically closes active counter windows during upgrades or removal
                  so you never hit stuck-file errors.
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#C26A18]" />
                <div>
                  <strong className="text-[#141518]">First-Time Setup Tip:</strong>{' '}
                  Allow Private Network Wi-Fi access when Windows asks on first open so
                  customer phones can scan your counter QR smoothly.
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-black/10 bg-[#F6F4EE] p-3.5 text-xs">
              <p className="font-semibold text-[#141518]">
                Automatic Version Protection
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[#5B606A]">
                Every installer update is automatically verified before setup begins, and
                your shop rates, print presets, and desk QR remain intact.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Release Timeline */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-3xl text-[#141518]">
            Version History ({visibleReleases.length})
          </h2>
          <div className="flex gap-2">
            {(['all', 'stable', 'beta'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannelFilter(ch)}
                className={`min-h-[40px] rounded-full px-4 text-xs font-semibold capitalize transition ${
                  channelFilter === ch
                    ? 'bg-[#141518] text-white'
                    : 'border border-black/12 bg-white text-[#4B515C] hover:bg-[#FAF9F5]'
                }`}
              >
                {ch}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          {visibleReleases.map((rel) => (
            <article
              key={rel.version}
              className="rounded-2xl border border-black/10 bg-white p-6 shadow-2xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono-tech text-lg font-bold text-[#141518]">
                    v{rel.version}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                      rel.channel === 'stable'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {rel.channel}
                  </span>
                  {rel.mandatory && (
                    <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                      Recommended Update
                    </span>
                  )}
                </div>

                <a
                  href={resolveDownloadUrl(rel)}
                  download={rel.installerFilename}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#0D6E6E]/30 bg-[#0D6E6E]/8 px-3.5 text-xs font-semibold text-[#0D6E6E] hover:bg-[#0D6E6E]/15"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download ({formatBytes(resolveSize(rel))})
                </a>
              </div>

              <h3 className="mt-3 text-base font-semibold text-[#141518]">{rel.title}</h3>
              <p className="mt-1 text-sm text-[#525760]">{rel.summary}</p>

              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {rel.highlights.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2 rounded-xl bg-[#F6F4EE] px-3 py-2 text-xs text-[#3E434D]"
                  >
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0D6E6E]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
