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
  latestVersion: '0.1.0',
  channel: 'stable',
  generatedAt: new Date().toISOString(),
  announcement: {
    enabled: true,
    badge: 'Windows 64-bit',
    text: 'Print & Pickup v0.1.0 Windows MSI is ready for local counter setup.',
  },
  releases: [
    {
      version: '0.1.0',
      title: 'Counter Launch + Direct Printing + Password PDF Unlock',
      channel: 'stable',
      summary:
        'Full Windows desktop counter app with permanent QR intake, direct Windows printing, and password PDF unlock.',
      highlights: [],
      installerFilename: 'Print and Pickup_0.1.0_x64_en-US.msi',
      downloadUrl: '/downloads/Print%20and%20Pickup_0.1.0_x64_en-US.msi',
      fileSizeBytes: 16773120,
      sha256: '530CFDD1C52C826AACE5128531DBEEA4D2A576202C5969CEF82275C60F83D5B3',
      mandatory: false,
      isPublished: true,
      publishedAt: new Date().toISOString(),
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
      {/* Top Bar */}
      <header className="sticky top-0 z-40 border-b border-black/10 bg-[#F6F4EE]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <button
            type="button"
            onClick={() => navigate('overview')}
            className="flex min-h-[40px] items-center gap-2.5 text-left"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0D6E6E] text-white shadow-xs">
              <Printer className="h-4.5 w-4.5" />
            </span>
            <span>
              <span className="block text-sm font-bold tracking-tight text-[#141518]">
                Print & Pickup
              </span>
              <span className="block font-mono-tech text-[10px] text-[#525760]">
                FastPrint Suite • v{latestRelease.version}
              </span>
            </span>
          </button>

          <nav
            aria-label="Primary Navigation"
            className="flex flex-wrap items-center gap-1 sm:gap-1.5"
          >
            {(
              [
                ['overview', '3D Showcase'],
                ['analyzer', 'How It Works'],
                ['updates', 'Updates & Download'],
                ['manage', 'Manage'],
              ] as const
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                onClick={() => navigate(tab)}
                className={`min-h-[40px] rounded-xl px-3 text-xs font-semibold transition sm:px-3.5 ${
                  activeTab === tab
                    ? 'bg-[#141518] text-white'
                    : 'text-[#4B515C] hover:bg-black/5 hover:text-[#141518]'
                }`}
              >
                {label}
              </button>
            ))}

            <a
              href={primaryDownloadUrl}
              download={localMsi.fileName || latestRelease.installerFilename}
              className="ml-1 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0D6E6E] px-3.5 text-xs font-semibold text-white shadow-xs hover:bg-[#095454]"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Installer</span>
            </a>
          </nav>
        </div>
      </header>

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

      <footer className="mt-16 border-t border-black/10 bg-white/80">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-[#525760]">
          <div>
            <strong className="text-[#141518]">Print & Pickup</strong> — Fast QR Ordering &amp;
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
