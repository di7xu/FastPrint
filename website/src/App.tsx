import { useCallback, useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import type { LocalMsiInfo, ProductFeature, ReleaseManifest } from './types';
import {
  fetchLocalMsiInfo,
  loadProductFeatures,
  loadReleaseManifest,
} from './services/releaseStore';
import { HomeView, type NavTab } from './pages/HomeView';
import { AnalyzerView } from './pages/AnalyzerView';
import { UpdatesView } from './pages/UpdatesView';
import { ManageView } from './pages/ManageView';

const INITIAL_MANIFEST: ReleaseManifest = {
  latestVersion: '0.2.0',
  channel: 'stable',
  generatedAt: new Date().toISOString(),
  announcement: {
    enabled: true,
    badge: 'Windows 64-bit',
    text: 'Print & Pickup v0.2.0 Windows MSI is ready with online UPI/Card payments.',
  },
  releases: [
    {
      version: '0.2.0',
      title: 'Direct Shop Payments (UPI & Cards) + Liquid Glass UI',
      channel: 'stable',
      summary:
        'Configure shop payments once in your dashboard — customers scanning your permanent counter QR can pay online or at counter.',
      highlights: [],
      installerFilename: 'Print and Pickup_0.2.0_x64_en-US.msi',
      downloadUrl:
        'https://irmmcchqedxaifpyvppm.supabase.co/storage/v1/object/public/installers/Print%20and%20Pickup_0.2.0_x64_en-US.msi',
      fileSizeBytes: 17555456,
      sha256: '2990DD708954B7955A438D0E78E7DB81926C617637852C8EDE5754C0B4590F63',
      mandatory: false,
      isPublished: true,
      publishedAt: new Date().toISOString(),
    },
    {
      version: '0.1.0',
      title: 'Counter Launch + Direct Printing + Password PDF Unlock',
      channel: 'stable',
      summary:
        'Full Windows desktop counter app with permanent QR intake, direct Windows printing, and password PDF unlock.',
      highlights: [],
      installerFilename: 'Print and Pickup_0.1.0_x64_en-US.msi',
      downloadUrl:
        'https://irmmcchqedxaifpyvppm.supabase.co/storage/v1/object/public/installers/Print%20and%20Pickup_0.1.0_x64_en-US.msi',
      fileSizeBytes: 17498112,
      sha256: '61C6A4538B48BAA5F9B72B73CBF6DE455CC09610045FA0103BE5B8A2A7A372A5',
      mandatory: false,
      isPublished: true,
      publishedAt: '2026-12-06T06:45:00.000Z',
    },
  ],
};

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [manifest, setManifest] = useState<ReleaseManifest>(INITIAL_MANIFEST);
  const [feedSource, setFeedSource] = useState<
    'supabase' | 'local-override' | 'public-json'
  >('public-json');
  const [features, setFeatures] = useState<ProductFeature[]>([]);
  const [localMsi, setLocalMsi] = useState<LocalMsiInfo>({
    available: false,
    fileName: null,
    sizeBytes: 0,
    sha256: null,
    mtimeIso: null,
    downloadPath: null,
  });

  const hydrateAll = useCallback(async () => {
    const [relRes, featList, msiInfo] = await Promise.all([
      loadReleaseManifest(),
      loadProductFeatures(),
      fetchLocalMsiInfo(),
    ]);
    setManifest(relRes.manifest);
    setFeedSource(relRes.source);
    setFeatures(featList);
    setLocalMsi(msiInfo);
  }, []);

  useEffect(() => {
    hydrateAll();
  }, [hydrateAll]);

  const navigate = (tab: NavTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const latestRelease =
    manifest.releases.find((r) => r.isPublished) || manifest.releases[0];

  const primaryDownloadUrl =
    localMsi.available && localMsi.downloadPath
      ? localMsi.downloadPath
      : latestRelease.downloadUrl;

  return (
    <div className="min-h-screen bg-[#F6F4EE] text-[#141518] blueprint-grid">
      {/* Floating Liquid Glass Navigation Bar */}
      <div className="sticky top-0 z-40 px-3 pt-3 sm:px-4">
        <header className="glass-bar mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5 sm:px-4">
          <button
            type="button"
            onClick={() => navigate('overview')}
            className="flex min-h-[40px] items-center gap-2.5 rounded-xl pr-2 text-left transition active:scale-[0.98]"
          >
            <span className="glass-btn-primary flex h-9 w-9 items-center justify-center rounded-xl">
              <Printer className="h-4.5 w-4.5" />
            </span>
            <span>
              <span className="block text-sm font-bold tracking-tight text-[#141518]">
                Print &amp; Pickup
              </span>
              <span className="block font-mono-tech text-[10px] text-[#525760]">
                v{latestRelease.version}
              </span>
            </span>
          </button>

          <nav
            aria-label="Primary Navigation"
            className="flex flex-wrap items-center gap-2"
          >
            <div className="glass-menu inline-flex flex-wrap items-center gap-1 rounded-xl p-1">
              {(
                [
                  ['overview', 'Overview'],
                  ['analyzer', 'Features'],
                  ['updates', 'Updates'],
                  ['manage', 'Manage'],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => navigate(tab)}
                  aria-current={activeTab === tab ? 'page' : undefined}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold sm:px-3.5 ${
                    activeTab === tab ? 'glass-btn-active' : 'glass-nav-item'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <a
              href={primaryDownloadUrl}
              download={localMsi.fileName || latestRelease.installerFilename}
              className="glass-btn-primary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Download</span>
            </a>
          </nav>
        </header>
      </div>

      <main>
        {activeTab === 'overview' && (
          <HomeView
            manifest={manifest}
            latestRelease={latestRelease}
            localMsi={localMsi}
            features={features}
            onNavigate={navigate}
          />
        )}
        {activeTab === 'analyzer' && <AnalyzerView features={features} />}
        {activeTab === 'updates' && (
          <UpdatesView
            manifest={manifest}
            localMsi={localMsi}
            feedSource={feedSource}
            onRefreshFeed={hydrateAll}
          />
        )}
        {activeTab === 'manage' && (
          <ManageView
            manifest={manifest}
            features={features}
            localMsi={localMsi}
            onManifestSaved={setManifest}
            onFeaturesSaved={setFeatures}
            onResetAll={hydrateAll}
          />
        )}
      </main>

      <footer className="mt-16 px-4 pb-6">
        <div className="glass-bar mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-4 text-xs text-[#525760]">
          <div>
            <strong className="text-[#141518]">Print &amp; Pickup</strong> — Fast QR Ordering &amp;
            Windows Counter Software for Print Shops.
          </div>
          <div className="text-[11px]">
            Windows 10 &amp; 11 Ready • Built for Daily Shop Counters
          </div>
        </div>
      </footer>
    </div>
  );
}
export default App;
