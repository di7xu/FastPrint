import { useState } from 'react';
import { ArrowRight, Download, LockOpen } from 'lucide-react';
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

const HOTSPOT_LABELS: Record<HeroHotspot, string> = {
  monitor: 'Live Counter Queue — Orders & tokens update automatically on your PC.',
  qr: 'Desk QR Standee — Customers scan and upload from any phone browser.',
  printer: 'Direct Print — Prints straight to your connected Windows printer.',
  paper: 'Auto Cleanup — Finished customer files clear after pickup.',
};

const WORKFLOW_STAGES: Array<{
  stage: 0 | 1 | 2;
  title: string;
  desc: string;
}> = [
  {
    stage: 0,
    title: '1. Scan QR & Unlock PDF',
    desc: 'Customer scans your desk QR, unlocks locked PDFs on their phone, and sends files.',
  },
  {
    stage: 1,
    title: '2. Auto Count & Queue',
    desc: 'Counter app verifies pages, calculates total price, and assigns a pickup token.',
  },
  {
    stage: 2,
    title: '3. Direct Print & Ready',
    desc: 'Print directly with saved settings and mark Ready when picked up.',
  },
];

export function HomeView({
  latestRelease,
  localMsi,
  onNavigate,
}: HomeViewProps) {
  const [selectedHotspot, setSelectedHotspot] = useState<HeroHotspot>('monitor');
  const [workflowStage, setWorkflowStage] = useState<0 | 1 | 2>(0);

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
  const exeDownloadUrl = latestRelease.exeDownloadUrl;
  const exeFilename = latestRelease.exeInstallerFilename;

  return (
    <div className="space-y-20 pb-16">
      {/* Hero Section */}
      <section className="mx-auto max-w-6xl px-4 pt-8 sm:pt-12">
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <span className="glass-menu inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-[#3E434D]">
              <span className="h-2 w-2 rounded-full bg-[#0D6E6E]" />
              Windows App v{latestRelease.version} • {formatBytes(activeSize)}
            </span>

            <h1 className="font-display text-4xl leading-[1.06] tracking-tight text-[#141518] sm:text-5xl">
              Print shop orders,{' '}
              <span className="italic text-[#0D6E6E]">without the wait.</span>
            </h1>

            <p className="max-w-md text-base leading-relaxed text-[#525760]">
              Customers scan your desk QR and upload files from their phone. You print
              straight from your Windows counter.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <a
                href={activeDownloadUrl}
                download={activeFilename}
                className="glass-btn-primary inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold"
              >
                <Download className="h-4 w-4" />
                <span>Download for Windows</span>
              </a>

              {exeDownloadUrl && (
                <a
                  href={exeDownloadUrl}
                  download={exeFilename}
                  className="glass-btn inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-[#141518]"
                >
                  <Download className="h-4 w-4 text-[#0D6E6E]" />
                  <span>.EXE Setup</span>
                </a>
              )}

              <button
                type="button"
                onClick={() => onNavigate('analyzer')}
                className="glass-btn inline-flex min-h-[48px] items-center gap-1.5 rounded-xl px-5 py-3 text-sm font-semibold text-[#141518]"
              >
                <span>Explore Features</span>
                <ArrowRight className="h-4 w-4 text-[#0D6E6E]" />
              </button>
            </div>
          </div>

          {/* Interactive 3D Counter Studio */}
          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-black/15 bg-[#12151C] shadow-xl">
              <div className="glass-bar-dark flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                <span className="text-[11px] font-medium text-teal-300">
                  3D Counter View • Drag to rotate
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(['monitor', 'qr', 'printer', 'paper'] as HeroHotspot[]).map((spot) => (
                    <button
                      key={spot}
                      type="button"
                      onClick={() => setSelectedHotspot(spot)}
                      aria-pressed={selectedHotspot === spot}
                      className={`min-h-[32px] rounded-lg px-3 text-xs font-medium capitalize ${
                        selectedHotspot === spot ? 'glass-btn-primary' : 'glass-btn-dark'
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
                className="h-[340px] w-full sm:h-[400px]"
                fallbackTitle="Print & Pickup 3D Counter"
              >
                <HeroCounterScene
                  selectedHotspot={selectedHotspot}
                  onSelectHotspot={setSelectedHotspot}
                />
              </StudioCanvas>

              <p className="border-t border-white/10 bg-[#161B24] px-4 py-3 text-xs text-slate-300">
                {HOTSPOT_LABELS[selectedHotspot]}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Simple 3-Step 3D Workflow */}
      <section className="mx-auto max-w-6xl px-4">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <h2 className="font-display text-3xl text-[#141518] sm:text-4xl">
            How it works
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('updates')}
            className="glass-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-[#0D6E6E]"
          >
            Release Notes <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid items-center gap-6 lg:grid-cols-12">
          <div className="overflow-hidden rounded-2xl border border-black/15 bg-[#12151C] lg:col-span-7">
            <StudioCanvas
              cameraPosition={[0, 2.25, 5.3]}
              fov={38}
              className="h-[310px] w-full sm:h-[360px]"
              fallbackTitle="3-Step Print Workflow"
            >
              <WorkflowPipeline3D
                activeStage={workflowStage}
                onSelectStage={setWorkflowStage}
              />
            </StudioCanvas>
          </div>

          <div className="glass-menu flex flex-col gap-2.5 rounded-2xl p-2.5 lg:col-span-5">
            {WORKFLOW_STAGES.map((item) => {
              const active = workflowStage === item.stage;
              return (
                <button
                  key={item.stage}
                  type="button"
                  onClick={() => setWorkflowStage(item.stage)}
                  aria-pressed={active}
                  className={`min-h-[44px] rounded-xl p-4 text-left ${
                    active ? 'glass-btn ring-1 ring-[#0D6E6E]/45' : 'glass-nav-item'
                  }`}
                >
                  <h3 className="text-sm font-semibold text-[#141518]">{item.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#525760]">
                    {item.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Interactive 3D Print Configurator */}
      <section className="mx-auto max-w-6xl px-4">
        <div className="overflow-hidden rounded-3xl border border-black/15 bg-[#14161D] text-white shadow-xl">
          <div className="grid items-center lg:grid-cols-12">
            <div className="space-y-6 p-6 sm:p-10 lg:col-span-6">
              <h2 className="font-display text-3xl leading-tight sm:text-4xl">
                Preview print settings in 3D.
              </h2>
              <p className="text-sm text-slate-300">
                Test double-sided flips, color mode, 2-up sheets, and phone PDF unlock.
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid grid-cols-2 gap-2">
                  {(['single', 'double'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setSides(mode)}
                      aria-pressed={sides === mode}
                      className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold capitalize ${
                        sides === mode ? 'glass-btn-primary' : 'glass-btn-dark'
                      }`}
                    >
                      {mode}-Sided
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {(['bw', 'color'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setColorMode(mode)}
                      aria-pressed={colorMode === mode}
                      className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold ${
                        colorMode === mode ? 'glass-btn-primary' : 'glass-btn-dark'
                      }`}
                    >
                      {mode === 'bw' ? 'B&W' : 'Color'}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {([1, 2] as const).map((nUp) => (
                    <button
                      key={nUp}
                      type="button"
                      onClick={() => setPagesPerSheet(nUp)}
                      aria-pressed={pagesPerSheet === nUp}
                      className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold ${
                        pagesPerSheet === nUp ? 'glass-btn-primary' : 'glass-btn-dark'
                      }`}
                    >
                      {nUp}-Up Sheet
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setPdfUnlocked((v) => !v)}
                  aria-pressed={pdfUnlocked}
                  className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold ${
                    pdfUnlocked ? 'glass-btn-primary' : 'glass-btn-dark text-amber-300'
                  }`}
                >
                  <LockOpen className="h-4 w-4" />
                  {pdfUnlocked ? 'PDF Unlocked' : 'Unlock PDF'}
                </button>
              </div>
            </div>

            <div className="border-t border-white/10 bg-[#0E1117] lg:col-span-6 lg:border-l lg:border-t-0">
              <StudioCanvas
                cameraPosition={[0.4, 1.3, 4.1]}
                fov={38}
                className="h-[320px] w-full sm:h-[400px]"
                fallbackTitle="3D Paper Preview"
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

      {/* Clean Bottom Download Callout */}
      <section className="mx-auto max-w-6xl px-4">
        <div className="glass-bar flex flex-wrap items-center justify-between gap-4 rounded-2xl p-6 sm:p-8">
          <div>
            <h2 className="font-display text-2xl text-[#141518] sm:text-3xl">
              Ready to set up your shop counter?
            </h2>
            <p className="mt-1 text-sm text-[#525760]">
              Windows 10 &amp; 11 (64-bit) • Simple installer with in-app updates.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={activeDownloadUrl}
              download={activeFilename}
              className="glass-btn-primary inline-flex min-h-[48px] items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold"
            >
              <Download className="h-4 w-4" />
              Download Windows App
            </a>
            {exeDownloadUrl && (
              <a
                href={exeDownloadUrl}
                download={exeFilename}
                className="glass-btn inline-flex min-h-[48px] items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-[#141518]"
              >
                <Download className="h-4 w-4 text-[#0D6E6E]" />
                Setup (.exe)
              </a>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
