import { useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type {
  AppRelease,
  FeatureCategory,
  FeatureStatus,
  LocalMsiInfo,
  ProductFeature,
  ReleaseChannel,
  ReleaseManifest,
} from '../types';
import {
  ADMIN_PASSCODE,
  clearLocalOverrides,
  computeSha256Hex,
  formatBytes,
  isSupabaseConfigured,
  saveProductFeatures,
  saveReleaseManifest,
  uploadMsiToSupabase,
} from '../services/releaseStore';

interface ManageViewProps {
  manifest: ReleaseManifest;
  features: ProductFeature[];
  localMsi: LocalMsiInfo;
  onManifestSaved: (next: ReleaseManifest) => void;
  onFeaturesSaved: (next: ProductFeature[]) => void;
  onResetAll: () => Promise<void>;
}

const UNLOCK_SESSION_KEY = 'fp_web_admin_unlocked';

export function ManageView({
  manifest,
  features,
  localMsi,
  onManifestSaved,
  onFeaturesSaved,
  onResetAll,
}: ManageViewProps) {
  const [unlocked, setUnlocked] = useState(
    () => sessionStorage.getItem(UNLOCK_SESSION_KEY) === '1'
  );
  const [passInput, setPassInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [manageTab, setManageTab] = useState<'releases' | 'features' | 'banner'>('releases');
  const [notice, setNotice] = useState<string | null>(null);

  // New Release draft state
  const [version, setVersion] = useState('0.2.0');
  const [title, setTitle] = useState('');
  const [channel, setChannel] = useState<ReleaseChannel>('stable');
  const [summary, setSummary] = useState('');
  const [highlightsRaw, setHighlightsRaw] = useState('');
  const [installerFilename, setInstallerFilename] = useState(
    localMsi.fileName || 'Print and Pickup_0.2.0_x64_en-US.msi'
  );
  const [downloadUrl, setDownloadUrl] = useState(
    localMsi.downloadPath || '/downloads/Print%20and%20Pickup_0.1.0_x64_en-US.msi'
  );
  const [sha256, setSha256] = useState(localMsi.sha256 || '');
  const [fileSizeBytes, setFileSizeBytes] = useState<number>(localMsi.sizeBytes || 16773120);
  const [mandatory, setMandatory] = useState(false);
  const [uploadingMsi, setUploadingMsi] = useState(false);
  const [saving, setSaving] = useState(false);

  // Feature Draft state
  const [featTitle, setFeatTitle] = useState('');
  const [featCategory, setFeatCategory] = useState<FeatureCategory>('desktop');
  const [featStatus, setFeatStatus] = useState<FeatureStatus>('live');
  const [featSummary, setFeatSummary] = useState('');
  const [featSpecsRaw, setFeatSpecsRaw] = useState('');

  // Announcement draft state
  const [annEnabled, setAnnEnabled] = useState(manifest.announcement.enabled);
  const [annBadge, setAnnBadge] = useState(manifest.announcement.badge);
  const [annText, setAnnText] = useState(manifest.announcement.text);

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (passInput.trim() === ADMIN_PASSCODE) {
      sessionStorage.setItem(UNLOCK_SESSION_KEY, '1');
      setUnlocked(true);
      setAuthError(null);
      return;
    }
    setAuthError('Incorrect admin passcode.');
  };

  const handleSelectMsiFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMsi(true);
    try {
      const hash = await computeSha256Hex(file);
      setInstallerFilename(file.name);
      setFileSizeBytes(file.size);
      setSha256(hash);

      if (isSupabaseConfigured()) {
        const uploaded = await uploadMsiToSupabase(file, version.trim() || '0.2.0');
        setDownloadUrl(uploaded.publicUrl);
        showToast(
          `Uploaded ${file.name} (${formatBytes(uploaded.sizeBytes)}) to cloud storage.`
        );
      } else {
        setDownloadUrl(`/downloads/${encodeURIComponent(file.name)}`);
        showToast(
          `Attached ${file.name} (${formatBytes(file.size)}) with automatic verification.`
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to process installer file.');
    } finally {
      setUploadingMsi(false);
    }
  };

  const handlePublishRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!version.trim() || !title.trim() || !summary.trim()) {
      showToast('Please enter version number, title, and summary.');
      return;
    }
    setSaving(true);
    try {
      const newRelease: AppRelease = {
        version: version.trim().replace(/^v/i, ''),
        title: title.trim(),
        channel,
        summary: summary.trim(),
        highlights: highlightsRaw
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        installerFilename:
          installerFilename.trim() || `Print and Pickup_${version}_x64_en-US.msi`,
        downloadUrl: downloadUrl.trim(),
        fileSizeBytes: Number(fileSizeBytes) || 0,
        sha256: sha256.trim().toUpperCase(),
        mandatory,
        isPublished: true,
        publishedAt: new Date().toISOString(),
      };

      const filtered = manifest.releases.filter((r) => r.version !== newRelease.version);
      const nextManifest: ReleaseManifest = {
        ...manifest,
        latestVersion: newRelease.version,
        channel: newRelease.channel,
        generatedAt: new Date().toISOString(),
        releases: [newRelease, ...filtered],
      };

      await saveReleaseManifest(nextManifest);
      onManifestSaved(nextManifest);
      setTitle('');
      setSummary('');
      setHighlightsRaw('');
      showToast(`Release v${newRelease.version} published to website & desktop app updates.`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRelease = async (targetVersion: string) => {
    if (manifest.releases.length <= 1) {
      showToast('Keep at least one active release in the list.');
      return;
    }
    const remaining = manifest.releases.filter((r) => r.version !== targetVersion);
    const nextManifest: ReleaseManifest = {
      ...manifest,
      latestVersion: remaining[0].version,
      channel: remaining[0].channel,
      generatedAt: new Date().toISOString(),
      releases: remaining,
    };
    await saveReleaseManifest(nextManifest);
    onManifestSaved(nextManifest);
    showToast(`Removed version v${targetVersion}.`);
  };

  const handleAddFeature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!featTitle.trim() || !featSummary.trim()) return;
    const id = featTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const nextFeature: ProductFeature = {
      id: id || `feat-${Date.now()}`,
      title: featTitle.trim(),
      category: featCategory,
      status: featStatus,
      summary: featSummary.trim(),
      specs: featSpecsRaw
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      sortOrder: features.length + 1,
    };
    const nextList = [...features, nextFeature];
    await saveProductFeatures(nextList);
    onFeaturesSaved(nextList);
    setFeatTitle('');
    setFeatSummary('');
    setFeatSpecsRaw('');
    showToast(`Added "${nextFeature.title}" to features.`);
  };

  const handleCycleFeatureStatus = async (id: string) => {
    const order: FeatureStatus[] = ['live', 'beta', 'planned'];
    const nextList = features.map((f) => {
      if (f.id !== id) return f;
      const nextStatus = order[(order.indexOf(f.status) + 1) % order.length];
      return { ...f, status: nextStatus };
    });
    await saveProductFeatures(nextList);
    onFeaturesSaved(nextList);
    showToast('Updated feature status.');
  };

  const handleDeleteFeature = async (id: string) => {
    const nextList = features.filter((f) => f.id !== id);
    await saveProductFeatures(nextList);
    onFeaturesSaved(nextList);
    showToast('Removed feature card.');
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextManifest: ReleaseManifest = {
      ...manifest,
      generatedAt: new Date().toISOString(),
      announcement: {
        enabled: annEnabled,
        badge: annBadge.trim() || 'Update',
        text: annText.trim(),
      },
    };
    await saveReleaseManifest(nextManifest);
    onManifestSaved(nextManifest);
    showToast('Announcement banner saved.');
  };

  if (!unlocked) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <form
          onSubmit={handleUnlock}
          className="rounded-3xl border border-black/12 bg-white p-6 shadow-sm sm:p-8"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0D6E6E]/10 text-[#0D6E6E]">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="font-display mt-4 text-3xl text-[#141518]">
            Manage Features &amp; Updates
          </h1>
          <p className="mt-1.5 text-sm text-[#525760]">
            Enter your admin passcode to publish new Windows updates, edit announcements,
            or manage feature cards.
          </p>

          <label className="mt-5 block text-xs font-semibold text-[#141518]">
            Admin Passcode
            <input
              type="password"
              autoComplete="current-password"
              value={passInput}
              onChange={(e) => setPassInput(e.target.value)}
              placeholder="Enter passcode..."
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-black/15 bg-[#FAF9F5] px-3.5 text-base outline-none focus:border-[#0D6E6E]"
            />
          </label>

          {authError && <p className="mt-2 text-xs text-rose-600">{authError}</p>}

          <p className="mt-3 rounded-xl bg-[#F6F4EE] px-3 py-2 font-mono-tech text-[11px] text-[#525760]">
            Passcode: <strong>{ADMIN_PASSCODE}</strong>
          </p>

          <button
            type="submit"
            className="mt-5 min-h-[46px] w-full rounded-xl bg-[#0D6E6E] px-4 text-sm font-semibold text-white transition hover:bg-[#095454]"
          >
            Open Manager
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0D6E6E]">
            Product &amp; Update Manager •{' '}
            {isSupabaseConfigured() ? 'Cloud Sync Active' : 'Local Mode'}
          </p>
          <h1 className="font-display mt-1 text-3xl text-[#141518] sm:text-4xl">
            Manage Updates, Installers &amp; Features
          </h1>
        </div>

        <button
          type="button"
          onClick={async () => {
            clearLocalOverrides();
            await onResetAll();
            showToast('Reset to saved base release list.');
          }}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-black/15 bg-white px-3.5 text-xs font-semibold text-[#3E434D] hover:bg-[#FAF9F5]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Changes
        </button>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#0D6E6E]/25 bg-[#0D6E6E]/10 px-4 py-3 text-xs font-medium text-[#095454]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-black/10 pb-3">
        {(
          [
            ['releases', 'Publish New Update'],
            ['features', 'Manage Feature Cards'],
            ['banner', 'Top Announcement'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setManageTab(key)}
            className={`min-h-[42px] rounded-xl px-4 text-xs font-semibold transition ${
              manageTab === key
                ? 'bg-[#141518] text-white'
                : 'border border-black/10 bg-white text-[#4B515C] hover:bg-[#FAF9F5]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {manageTab === 'releases' && (
        <div className="grid gap-8 lg:grid-cols-12">
          <form
            onSubmit={handlePublishRelease}
            className="space-y-4 rounded-2xl border border-black/12 bg-white p-6 lg:col-span-6"
          >
            <h2 className="flex items-center gap-2 text-base font-bold text-[#141518]">
              <CloudUpload className="h-4 w-4 text-[#0D6E6E]" />
              Publish New Windows Update
            </h2>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-[#141518]">
                Version Number
                <input
                  type="text"
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  placeholder="0.2.0"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-black/15 px-3 text-base"
                />
              </label>

              <label className="text-xs font-semibold text-[#141518]">
                Release Type
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as ReleaseChannel)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-black/15 bg-white px-3 text-base"
                >
                  <option value="stable">Stable</option>
                  <option value="beta">Beta</option>
                </select>
              </label>
            </div>

            <label className="block text-xs font-semibold text-[#141518]">
              Update Title
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Faster Duplex Printing + New Order Sound"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-black/15 px-3 text-base"
              />
            </label>

            <label className="block text-xs font-semibold text-[#141518]">
              What&apos;s New Summary
              <textarea
                rows={2}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Describe improvements for shop owners..."
                className="mt-1 w-full rounded-xl border border-black/15 p-3 text-base"
              />
            </label>

            <label className="block text-xs font-semibold text-[#141518]">
              Key Highlights (One line each)
              <textarea
                rows={3}
                value={highlightsRaw}
                onChange={(e) => setHighlightsRaw(e.target.value)}
                placeholder={'Added sound chime when new student orders arrive\nImproved double-sided print alignment'}
                className="mt-1 w-full rounded-xl border border-black/15 p-3 text-sm"
              />
            </label>

            {/* Installer Attachment */}
            <div className="rounded-xl border border-dashed border-[#0D6E6E]/40 bg-[#F6F4EE] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#141518]">
                  Attach Windows Installer (.msi)
                </span>
                <span className="text-[11px] font-medium text-[#0D6E6E]">
                  {isSupabaseConfigured() ? 'Uploads to Cloud' : 'Local Mode Ready'}
                </span>
              </div>
              <label className="mt-2 inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl bg-white px-3.5 text-xs font-semibold text-[#141518] shadow-2xs ring-1 ring-black/10 hover:bg-[#FAF9F5]">
                <UploadCloud className="h-4 w-4 text-[#0D6E6E]" />
                {uploadingMsi ? 'Preparing File...' : 'Choose .msi File'}
                <input
                  type="file"
                  accept=".msi,.exe"
                  onChange={handleSelectMsiFile}
                  className="sr-only"
                />
              </label>
              <p className="mt-2 font-mono-tech text-[11px] text-[#525760]">
                Selected: {installerFilename} ({formatBytes(fileSizeBytes)})
              </p>
            </div>

            <label className="block text-xs font-semibold text-[#141518]">
              Download Link
              <input
                type="text"
                value={downloadUrl}
                onChange={(e) => setDownloadUrl(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-black/15 px-3 text-xs font-mono-tech"
              />
            </label>

            <label className="flex items-center gap-2 text-xs font-medium text-[#141518]">
              <input
                type="checkbox"
                checked={mandatory}
                onChange={(e) => setMandatory(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              Show as recommended update inside shopkeeper desktop app
            </label>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0D6E6E] px-4 text-sm font-semibold text-white hover:bg-[#095454] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Publishing...' : 'Publish Update'}
            </button>
          </form>

          <div className="space-y-3 lg:col-span-6">
            <h2 className="text-base font-bold text-[#141518]">
              Published Versions ({manifest.releases.length})
            </h2>
            {manifest.releases.map((rel) => (
              <div
                key={rel.version}
                className="flex items-start justify-between gap-3 rounded-2xl border border-black/10 bg-white p-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tech text-sm font-bold text-[#141518]">
                      v{rel.version}
                    </span>
                    <span className="rounded bg-[#0D6E6E]/10 px-2 py-0.5 text-[11px] font-semibold uppercase text-[#0D6E6E]">
                      {rel.channel}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-[#141518]">{rel.title}</p>
                  <p className="mt-0.5 font-mono-tech text-[11px] text-[#5B606A]">
                    {rel.installerFilename} • {formatBytes(rel.fileSizeBytes)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleDeleteRelease(rel.version)}
                  aria-label={`Delete v${rel.version}`}
                  className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {manageTab === 'features' && (
        <div className="grid gap-8 lg:grid-cols-12">
          <form
            onSubmit={handleAddFeature}
            className="space-y-4 rounded-2xl border border-black/12 bg-white p-6 lg:col-span-5"
          >
            <h2 className="flex items-center gap-2 text-base font-bold text-[#141518]">
              <Plus className="h-4 w-4 text-[#0D6E6E]" />
              Add Feature Card
            </h2>

            <label className="block text-xs font-semibold text-[#141518]">
              Feature Title
              <input
                type="text"
                value={featTitle}
                onChange={(e) => setFeatTitle(e.target.value)}
                placeholder="e.g., Auto Paper Price Calculator"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-black/15 px-3 text-base"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-[#141518]">
                Category
                <select
                  value={featCategory}
                  onChange={(e) => setFeatCategory(e.target.value as FeatureCategory)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-black/15 bg-white px-3 text-sm"
                >
                  <option value="desktop">Desktop</option>
                  <option value="mobile-qr">Mobile QR</option>
                  <option value="printing">Printing</option>
                  <option value="security">Security</option>
                  <option value="updates">Updates</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-[#141518]">
                Status
                <select
                  value={featStatus}
                  onChange={(e) => setFeatStatus(e.target.value as FeatureStatus)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-black/15 bg-white px-3 text-sm"
                >
                  <option value="live">Live</option>
                  <option value="beta">Beta</option>
                  <option value="planned">Planned</option>
                </select>
              </label>
            </div>

            <label className="block text-xs font-semibold text-[#141518]">
              Description
              <textarea
                rows={3}
                value={featSummary}
                onChange={(e) => setFeatSummary(e.target.value)}
                className="mt-1 w-full rounded-xl border border-black/15 p-3 text-sm"
              />
            </label>

            <label className="block text-xs font-semibold text-[#141518]">
              Bullet Points (One per line)
              <textarea
                rows={3}
                value={featSpecsRaw}
                onChange={(e) => setFeatSpecsRaw(e.target.value)}
                className="mt-1 w-full rounded-xl border border-black/15 p-3 text-sm"
              />
            </label>

            <button
              type="submit"
              className="min-h-[44px] w-full rounded-xl bg-[#0D6E6E] px-4 text-sm font-semibold text-white hover:bg-[#095454]"
            >
              Add Feature
            </button>
          </form>

          <div className="space-y-3 lg:col-span-7">
            <h2 className="text-base font-bold text-[#141518]">
              Active Features ({features.length}) — Tap Status to Switch
            </h2>
            {features.map((feat) => (
              <div
                key={feat.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-black/10 bg-white p-4"
              >
                <div className="max-w-lg">
                  <span className="text-[11px] font-semibold uppercase text-[#0D6E6E]">
                    {feat.category === 'mobile-qr' ? 'Mobile QR' : feat.category}
                  </span>
                  <h3 className="text-sm font-bold text-[#141518]">{feat.title}</h3>
                  <p className="mt-0.5 text-xs text-[#525760]">{feat.summary}</p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCycleFeatureStatus(feat.id)}
                    className={`min-h-[38px] rounded-full px-3 text-xs font-semibold uppercase ${
                      feat.status === 'live'
                        ? 'bg-emerald-50 text-emerald-700'
                        : feat.status === 'beta'
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {feat.status}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteFeature(feat.id)}
                    aria-label={`Remove ${feat.title}`}
                    className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {manageTab === 'banner' && (
        <form
          onSubmit={handleSaveAnnouncement}
          className="max-w-xl space-y-4 rounded-2xl border border-black/12 bg-white p-6"
        >
          <h2 className="text-base font-bold text-[#141518]">
            Top Announcement Ribbon
          </h2>

          <label className="flex items-center gap-2 text-xs font-semibold text-[#141518]">
            <input
              type="checkbox"
              checked={annEnabled}
              onChange={(e) => setAnnEnabled(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            Show announcement ribbon across the website
          </label>

          <label className="block text-xs font-semibold text-[#141518]">
            Badge Text
            <input
              type="text"
              value={annBadge}
              onChange={(e) => setAnnBadge(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-black/15 px-3 text-sm"
            />
          </label>

          <label className="block text-xs font-semibold text-[#141518]">
            Announcement Copy
            <input
              type="text"
              value={annText}
              onChange={(e) => setAnnText(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-black/15 px-3 text-sm"
            />
          </label>

          <button
            type="submit"
            className="min-h-[44px] rounded-xl bg-[#0D6E6E] px-5 text-sm font-semibold text-white hover:bg-[#095454]"
          >
            Save Banner Settings
          </button>
        </form>
      )}
    </div>
  );
}
