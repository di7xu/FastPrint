import { useState } from 'react';
import { CheckCircle2, Download, RefreshCw } from 'lucide-react';
import type {
  AppRelease,
  LocalMsiInfo,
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
  const [refreshing, setRefreshing] = useState(false);

  const visibleReleases = manifest.releases.filter((rel) => rel.isPublished);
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
    <div className="mx-auto max-w-4xl space-y-10 px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl text-[#141518] sm:text-5xl">
            Download &amp; Updates
          </h1>
          <p className="mt-2 text-sm text-[#525760] sm:text-base">
            Latest Windows installer and version history.
          </p>
        </div>

        <button
          type="button"
          onClick={triggerRefresh}
          disabled={refreshing}
          className="glass-btn inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 text-xs font-semibold text-[#141518] disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Latest Release Hero Card */}
      {latest && (
        <section className="rounded-3xl border border-black/15 bg-[#14161D] p-6 text-white shadow-xl sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full bg-[#0D6E6E]/30 px-3 py-1 text-xs font-semibold text-teal-300">
              Latest • v{latest.version}
            </span>
            <span className="font-mono-tech text-xs text-slate-400">
              {formatBytes(resolveSize(latest))} • Windows 10/11 (64-bit)
            </span>
          </div>

          <h2 className="font-display mt-4 text-3xl sm:text-4xl">{latest.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            {latest.summary}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a
              href={resolveDownloadUrl(latest)}
              download={latest.installerFilename}
              className="glass-btn-primary inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold"
            >
              <Download className="h-4 w-4" />
              Download Installer
            </a>
            {latest.exeDownloadUrl && (
              <a
                href={latest.exeDownloadUrl}
                download={latest.exeInstallerFilename}
                className="glass-btn inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-[#141518]"
              >
                <Download className="h-4 w-4 text-[#0D6E6E]" />
                Download .EXE Setup
                {latest.exeFileSizeBytes ? ` (${formatBytes(latest.exeFileSizeBytes)})` : ''}
              </a>
            )}
            <span className="text-xs text-slate-400">
              Future updates install automatically inside the desktop app.
            </span>
          </div>
        </section>
      )}

      {/* Release Notes List */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl text-[#141518]">What&apos;s Included</h2>

        {visibleReleases.map((rel) => (
          <article
            key={rel.version}
            className="glass-bar rounded-2xl p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="font-mono-tech text-base font-bold text-[#141518]">
                  v{rel.version}
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-emerald-700">
                  {rel.channel}
                </span>
              </div>

              <a
                href={resolveDownloadUrl(rel)}
                download={rel.installerFilename}
                className="glass-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-[#0D6E6E]"
              >
                <Download className="h-3.5 w-3.5" />
                {formatBytes(resolveSize(rel))}
              </a>
            </div>

            <h3 className="mt-3 text-base font-semibold text-[#141518]">{rel.title}</h3>
            {rel.highlights.length > 0 && (
              <ul className="mt-3 space-y-2 text-xs text-[#3E434D]">
                {rel.highlights.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0D6E6E]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </section>
    </div>
  );
}
