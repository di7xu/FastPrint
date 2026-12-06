import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Download,
  Layers,
  LockOpen,
  Printer,
  QrCode,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import type {
  AppRelease,
  LocalMsiInfo,
  ProductFeature,
  ReleaseManifest,
} from '../types';
import { formatBytes } from '../services/releaseStore';
import { StudioCanvas } from '../components/3d/StudioCanvas';
import { HeroCounterScene, type HeroHotspot } from '../components/3d/HeroCounterScene';
import { WorkflowPipeline3D } from '../components/3d/WorkflowPipeline3D';
import { PrintConfigPreview3D } from '../components/3d/PrintConfigPreview3D';

export type NavTab = 'overview' | 'analyzer' | 'updates' | 'manage';

interface HomeViewProps {
  manifest: ReleaseManifest;
  latestRelease: AppRelease;
  localMsi: LocalMsiInfo;
  features: ProductFeature[];
  onNavigate: (tab: NavTab) => void;
}

const HOTSPOT_DETAILS: Record<
  HeroHotspot,
  { badge: string; title: string; copy: string }
> = {
  monitor: {
    badge: 'Shop Counter App',
    title: 'Live Counter Queue',
    copy: 'Every phone upload arrives straight on your Windows screen with ordered Token IDs (#A-101) and accurate page-verified prices.',
  },
  qr: {
    badge: 'Customer Intake',
    title: 'One Permanent Counter QR',
    copy: 'Place the QR standee once on your desk. Customers scan from any phone browser with zero app install and never see shop controls.',
  },
  printer: {
    badge: 'Direct Windows Print',
    title: 'Zero-Hassle Multi-Printer Output',
    copy: 'Pick your Canon, HP, Epson, or Brother printer once and print straight from the queue with Duplex, Color/B&W, and Copy settings.',
  },
  paper: {
    badge: 'Auto-Clean Privacy',
    title: 'Printed & Auto-Cleared',
    copy: 'Clicking Ready for Pickup cleans out customer PDF and Word files from your computer so your shop storage stays fast and private.',
  },
};

const WORKFLOW_STAGES: Array<{
  stage: 0 | 1 | 2;
  label: string;
  title: string;
  desc: string;
}> = [
  {
    stage: 0,
    label: '01 • Scan & Unlock',
    title: 'Phone QR Intake & Locked PDF Unlock',
    desc: 'Customer scans your desk QR, unlocks password-protected PDFs right on their phone, deletes unwanted pages, and submits.',
  },
  {
    stage: 1,
    label: '02 • Count & Queue',
    title: 'Instant Page Counting & Rate Card Total',
    desc: 'Your counter app counts real document pages automatically, applies your shop pricing, and creates an ordered token.',
  },
  {
    stage: 2,
    label: '03 • Print & Pickup',
    title: 'One-Tap Direct Print & Ready Alert',
    desc: 'Print directly to your selected Windows printer with exact paper settings and mark Ready so old files clear cleanly.',
  },
];

export function HomeView({
  manifest,
  latestRelease,
  localMsi,
  features,
  onNavigate,
}: HomeViewProps) {
  const [selectedHotspot, setSelectedHotspot] = useState<HeroHotspot>('monitor');
  const [workflowStage, setWorkflowStage] = useState<0 | 1 | 2>(0);

  // Interactive 3D Print Configurator state
  const [sides, setSides] = useState<'single' | 'double'>('double');
  const [colorMode, setColorMode] = useState<'bw' | 'color'>('color');
  const [pagesPerSheet, setPagesPerSheet] = useState<1 | 2>(1);
  const [pdfUnlocked, setPdfUnlocked] = useState(true);

  const activeDownloadUrl =
    localMsi.available && localMsi.downloadPath
      ? localMsi.downloadPath
      : latestRelease.downloadUrl;

  const activeSize =
    localMsi.sizeBytes > 0 ? localMsi.sizeBytes : latestRelease.fileSizeBytes;
  const activeFilename = localMsi.fileName || latestRelease.installerFilename;

  const hotspot = HOTSPOT_DETAILS[selectedHotspot];
  const liveFeatures = features.filter((f) => f.status === 'live').slice(0, 6);

  return (
    <div className="space-y-16 pb-16">
      {/* Announcement Strip */}
      {manifest.announcement.enabled && (
        <div className="border-b border-black/8 bg-white/80 backdrop-blur-sm">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2.5">
              <span className="rounded-full bg-[#0D6E6E]/10 px-2.5 py-0.5 font-medium text-[#0D6E6E]">
                {manifest.announcement.badge}
              </span>
              <span className="text-[#3E434D]">{manifest.announcement.text}</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('updates')}
              className="inline-flex min-h-[32px] items-center gap-1 font-medium text-[#0D6E6E] hover:underline"
            >
              View Updates &amp; Setup <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Hero Section + 3D Counter Studio */}
      <section className="mx-auto max-w-6xl px-4 pt-6 sm:pt-10">
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-black/10 bg-white px-3 py-1.5 text-xs font-medium text-[#3E434D] shadow-2xs">
              <span className="h-2 w-2 rounded-full bg-[#0D6E6E]" />
              <span>v{latestRelease.version} Windows Installer Ready</span>
              <span className="font-mono-tech text-[#0D6E6E]">
                • {formatBytes(activeSize)}
              </span>
            </div>

            <h1 className="font-display text-4xl leading-[1.06] tracking-tight text-[#141518] sm:text-5xl lg:text-[3.4rem]">
              Turn any print shop counter into a{' '}
              <span className="italic text-[#0D6E6E]">zero-wait QR workflow</span>.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#4B515C]">
              Customers scan your permanent desk QR, unlock password PDFs, trim extra
              pages, and send jobs straight to your Windows counter app—fast, simple,
              and ready in minutes.
            </p>

            {/* Primary Download & Explorer Actions */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <a
                href={activeDownloadUrl}
                download={activeFilename}
                className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-xl bg-[#0D6E6E] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#095454]"
              >
                <Download className="h-4 w-4" />
                <span>Download for Windows</span>
              </a>

              <button
                type="button"
                onClick={() => onNavigate('analyzer')}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-black/15 bg-white px-5 py-3 text-sm font-semibold text-[#141518] transition hover:border-black/30 hover:bg-[#FAF9F5]"
              >
                <Layers className="h-4 w-4 text-[#0D6E6E]" />
                <span>Explore How It Works</span>
              </button>
            </div>

            {/* Clean Installer Info Card */}
            <div className="rounded-xl border border-black/10 bg-white/90 px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-[#141518]">{activeFilename}</span>
                <span className="rounded bg-[#0D6E6E]/10 px-2 py-0.5 font-medium text-[#0D6E6E]">
                  Windows 10 &amp; 11 (64-bit)
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-[#5B606A]">
                Installs cleanly in Windows Settings &gt; Apps with 1-click uninstall and
                in-app updates.
              </p>
            </div>
          </div>

          {/* Interactive 3D Counter Hardware Studio */}
          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-black/15 bg-[#12151C] shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 text-xs text-slate-300">
                <span className="text-[11px] font-medium uppercase tracking-wider text-teal-300">
                  Interactive 3D Counter View • Drag to Rotate
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(['monitor', 'qr', 'printer', 'paper'] as HeroHotspot[]).map((spot) => (
                    <button
                      key={spot}
                      type="button"
                      onClick={() => setSelectedHotspot(spot)}
                      className={`min-h-[32px] rounded-lg px-2.5 text-xs font-medium capitalize transition ${
                        selectedHotspot === spot
                          ? 'bg-[#0D6E6E] text-white'
                          : 'bg-white/6 text-slate-300 hover:bg-white/12'
                      }`}
                    >
                      {spot}
                    </button>
                  ))}
                </div>
              </div>

              <StudioCanvas
                cameraPosition={[0, 2.35, 5.1]}
                fov={37}
                className="h-[340px] w-full sm:h-[420px]"
                fallbackTitle="Print & Pickup 3D Counter Studio"
              >
                <HeroCounterScene
                  selectedHotspot={selectedHotspot}
                  onSelectHotspot={setSelectedHotspot}
                />
              </StudioCanvas>

              <div className="border-t border-white/10 bg-[#161B24] px-4 py-3.5 text-white">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-[#0D6E6E]/25 px-2 py-0.5 text-[11px] font-medium text-teal-300">
                    {hotspot.badge}
                  </span>
                  <h2 className="text-sm font-semibold">{hotspot.title}</h2>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{hotspot.copy}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Shopkeeper Value Strip */}
      <section className="mx-auto max-w-6xl px-4">
        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-black/10 bg-white p-4 sm:grid-cols-4 sm:p-6">
          <div>
            <p className="font-mono-tech text-2xl font-semibold text-[#141518] sm:text-3xl">
              {formatBytes(activeSize)}
            </p>
            <p className="mt-1 text-xs text-[#525760]">Lightweight Windows setup</p>
          </div>
          <div>
            <p className="font-mono-tech text-2xl font-semibold text-[#0D6E6E] sm:text-3xl">
              2 Min Setup
            </p>
            <p className="mt-1 text-xs text-[#525760]">Runs smoothly on any shop PC</p>
          </div>
          <div>
            <p className="font-mono-tech text-2xl font-semibold text-[#141518] sm:text-3xl">
              Zero App
            </p>
            <p className="mt-1 text-xs text-[#525760]">Students scan QR in browser</p>
          </div>
          <div>
            <p className="font-mono-tech text-2xl font-semibold text-[#C26A18] sm:text-3xl">
              1-Click Update
            </p>
            <p className="mt-1 text-xs text-[#525760]">Safe in-app Windows upgrades</p>
          </div>
        </div>
      </section>

      {/* 3D Interactive Print Workflow Pipeline */}
      <section className="mx-auto max-w-6xl px-4">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0D6E6E]">
              3D Workflow Simulator
            </p>
            <h2 className="font-display mt-1 text-3xl text-[#141518] sm:text-4xl">
              Watch every file move from student phone to printer tray
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('updates')}
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#0D6E6E] hover:underline"
          >
            Explore Latest Updates <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="overflow-hidden rounded-2xl border border-black/15 bg-[#12151C] lg:col-span-7">
            <StudioCanvas
              cameraPosition={[0, 2.25, 5.3]}
              fov={38}
              className="h-[320px] w-full sm:h-[380px]"
              fallbackTitle="3-Stage 3D Logistics Pipeline"
            >
              <WorkflowPipeline3D
                activeStage={workflowStage}
                onSelectStage={setWorkflowStage}
              />
            </StudioCanvas>
          </div>

          <div className="flex flex-col justify-between gap-3 lg:col-span-5">
            {WORKFLOW_STAGES.map((item) => {
              const active = workflowStage === item.stage;
              return (
                <button
                  key={item.stage}
                  type="button"
                  onClick={() => setWorkflowStage(item.stage)}
                  className={`min-h-[44px] rounded-2xl border p-4 text-left transition ${
                    active
                      ? 'border-[#0D6E6E] bg-white shadow-sm'
                      : 'border-black/10 bg-white/60 hover:bg-white'
                  }`}
                >
                  <span
                    className={`font-mono-tech text-xs font-semibold ${
                      active ? 'text-[#0D6E6E]' : 'text-[#5B606A]'
                    }`}
                  >
                    {item.label}
                  </span>
                  <h3 className="mt-1 text-base font-semibold text-[#141518]">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#525760]">{item.desc}</p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Interactive 3D Print Configurator & PDF Unlock Playground */}
      <section className="mx-auto max-w-6xl px-4">
        <div className="overflow-hidden rounded-3xl border border-black/15 bg-[#14161D] text-white shadow-xl">
          <div className="grid items-center lg:grid-cols-12">
            <div className="space-y-6 p-6 sm:p-10 lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/8 px-3 py-1 text-xs font-medium text-teal-300">
                <Sparkles className="h-3.5 w-3.5" />
                Live 3D Print &amp; Unlock Preview
              </div>
              <h2 className="font-display text-3xl leading-tight sm:text-4xl">
                Test double-sided flips, 2-up sheets &amp; locked PDF unlocks in 3D.
              </h2>
              <p className="text-sm leading-relaxed text-slate-300">
                Students verify their exact print layout before submitting, while shop
                owners print directly with saved printer presets.
              </p>

              {/* Interactive Controls */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Print Sides
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['single', 'double'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setSides(mode)}
                        className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold capitalize transition ${
                          sides === mode
                            ? 'bg-[#0D6E6E] text-white'
                            : 'bg-white/8 text-slate-300 hover:bg-white/14'
                        }`}
                      >
                        {mode}-Sided
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Ink Mode
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['bw', 'color'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setColorMode(mode)}
                        className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold transition ${
                          colorMode === mode
                            ? 'bg-[#0D6E6E] text-white'
                            : 'bg-white/8 text-slate-300 hover:bg-white/14'
                        }`}
                      >
                        {mode === 'bw' ? 'B&W Crisp' : 'Full Color'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Pages Per Sheet
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {([1, 2] as const).map((nUp) => (
                      <button
                        key={nUp}
                        type="button"
                        onClick={() => setPagesPerSheet(nUp)}
                        className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold transition ${
                          pagesPerSheet === nUp
                            ? 'bg-[#0D6E6E] text-white'
                            : 'bg-white/8 text-slate-300 hover:bg-white/14'
                        }`}
                      >
                        {nUp === 1 ? '1-Up Full' : '2-Up Sheet'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Protected PDF
                  </label>
                  <button
                    type="button"
                    onClick={() => setPdfUnlocked((v) => !v)}
                    className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold transition ${
                      pdfUnlocked
                        ? 'bg-emerald-600/25 text-emerald-300 ring-1 ring-emerald-500/40'
                        : 'bg-amber-600/25 text-amber-300 ring-1 ring-amber-500/40'
                    }`}
                  >
                    <LockOpen className="h-4 w-4" />
                    {pdfUnlocked ? 'Unlocked on Phone' : 'Locked • Tap to Unlock'}
                  </button>
                </div>
              </div>
            </div>

            <div className="border-t border-white/10 bg-[#0E1117] lg:col-span-6 lg:border-l lg:border-t-0">
              <StudioCanvas
                cameraPosition={[0.4, 1.3, 4.1]}
                fov={38}
                className="h-[340px] w-full sm:h-[430px]"
                fallbackTitle="3D Paper & Lock Shield Simulator"
              >
                <PrintConfigPreview3D
                  sides={sides}
                  colorMode={colorMode}
                  pagesPerSheet={pagesPerSheet}
                  pdfUnlocked={pdfUnlocked}
                />
              </StudioCanvas>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Grid */}
      <section className="mx-auto max-w-6xl px-4">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0D6E6E]">
              Included Features
            </p>
            <h2 className="font-display mt-1 text-3xl text-[#141518] sm:text-4xl">
              Everything inside Print &amp; Pickup v{latestRelease.version}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('manage')}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-black/15 bg-white px-4 text-xs font-semibold text-[#141518] hover:bg-[#FAF9F5]"
          >
            Manage Features &amp; Updates <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {liveFeatures.map((feat) => {
            const Icon =
              feat.category === 'mobile-qr'
                ? QrCode
                : feat.category === 'printing'
                ? Printer
                : feat.category === 'security'
                ? ShieldCheck
                : feat.category === 'updates'
                ? Zap
                : Layers;
            return (
              <article
                key={feat.id}
                className="flex flex-col justify-between rounded-2xl border border-black/10 bg-white p-5 shadow-2xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0D6E6E]/10 text-[#0D6E6E]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-emerald-700">
                      {feat.status}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-[#141518]">
                    {feat.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#525760]">
                    {feat.summary}
                  </p>
                </div>

                <ul className="mt-4 space-y-1.5 border-t border-black/6 pt-3 text-xs text-[#3E434D]">
                  {feat.specs.map((spec) => (
                    <li key={spec} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0D6E6E]" />
                      <span>{spec}</span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
