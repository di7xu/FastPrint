import { useState } from 'react';
import { CheckCircle2, Gauge, Layers, Shield, Trash2 } from 'lucide-react';
import { ARCHITECTURE_LAYERS } from '../data/architecture';
import { StudioCanvas } from '../components/3d/StudioCanvas';
import { ArchitectureStack3D } from '../components/3d/ArchitectureStack3D';
import type { ProductFeature } from '../types';

interface AnalyzerViewProps {
  features: ProductFeature[];
}

export function AnalyzerView({ features }: AnalyzerViewProps) {
  const [activeLayerId, setActiveLayerId] = useState(ARCHITECTURE_LAYERS[2].id);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const activeLayer =
    ARCHITECTURE_LAYERS.find((l) => l.id === activeLayerId) ||
    ARCHITECTURE_LAYERS[0];

  const categories = ['all', 'desktop', 'mobile-qr', 'security', 'printing', 'updates'];
  const filteredFeatures =
    categoryFilter === 'all'
      ? features
      : features.filter((f) => f.category === categoryFilter);

  return (
    <div className="mx-auto max-w-6xl space-y-12 px-4 py-8">
      <div className="max-w-3xl space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0D6E6E]">
          Project Tour &amp; System Breakdown
        </p>
        <h1 className="font-display text-4xl text-[#141518] sm:text-5xl">
          See how every part of Print &amp; Pickup works together
        </h1>
        <p className="text-base leading-relaxed text-[#525760]">
          Tap any layer in the 3D diagram below to explore how customer QR uploads,
          password PDF unlocking, direct printing, and auto-cleanup work smoothly in your
          shop.
        </p>
      </div>

      {/* 3D Interactive Product Stack */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="overflow-hidden rounded-2xl border border-black/15 bg-[#12151C] lg:col-span-6">
          <div className="border-b border-white/10 px-4 py-2.5 text-xs font-medium text-teal-300">
            5-Part Print Counter System • Tap a Layer or Drag to Rotate
          </div>
          <StudioCanvas
            cameraPosition={[3.2, 2.2, 4.4]}
            fov={38}
            className="h-[360px] w-full sm:h-[440px]"
            fallbackTitle="3D System Overview"
          >
            <ArchitectureStack3D
              layers={ARCHITECTURE_LAYERS}
              activeLayerId={activeLayerId}
              onSelectLayer={setActiveLayerId}
            />
          </StudioCanvas>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-6">
          {/* Layer Selector Pills */}
          <div className="flex flex-wrap gap-2">
            {ARCHITECTURE_LAYERS.map((layer) => (
              <button
                key={layer.id}
                type="button"
                onClick={() => setActiveLayerId(layer.id)}
                className={`min-h-[40px] rounded-xl px-3.5 text-xs font-semibold transition ${
                  layer.id === activeLayerId
                    ? 'bg-[#141518] text-white shadow-xs'
                    : 'border border-black/12 bg-white text-[#3E434D] hover:bg-[#FAF9F5]'
                }`}
              >
                {layer.order}. {layer.title}
              </button>
            ))}
          </div>

          {/* Selected Layer Inspection Card */}
          <div className="flex-1 rounded-2xl border border-black/12 bg-white p-6 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className="rounded-full px-3 py-1 text-xs font-semibold text-white"
                style={{ backgroundColor: activeLayer.accentHex }}
              >
                {activeLayer.highlightTag}
              </span>
              <span className="text-xs font-medium text-[#5B606A]">
                {activeLayer.subtitle}
              </span>
            </div>

            <h2 className="mt-4 text-xl font-bold text-[#141518]">
              {activeLayer.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#4B515C]">
              {activeLayer.summary}
            </p>

            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#141518]">
                  <Layers className="h-3.5 w-3.5 text-[#0D6E6E]" />
                  What It Handles
                </h3>
                <ul className="mt-2.5 space-y-2 text-xs text-[#3E434D]">
                  {activeLayer.capabilities.map((cap) => (
                    <li
                      key={cap}
                      className="rounded-lg bg-[#F6F4EE] px-2.5 py-2 leading-relaxed"
                    >
                      {cap}
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#141518]">
                  <Shield className="h-3.5 w-3.5 text-[#0D6E6E]" />
                  Built-In Safeguards
                </h3>
                <ul className="mt-2.5 space-y-2 text-xs text-[#4B515C]">
                  {activeLayer.guarantees.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0D6E6E]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Shopkeeper Reliability Pillars */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-black/10 bg-white p-5">
          <Gauge className="h-5 w-5 text-[#0D6E6E]" />
          <h3 className="mt-3 text-base font-semibold text-[#141518]">
            Runs Smoothly on Standard Shop PCs
          </h3>
          <p className="mt-1.5 text-sm text-[#525760]">
            Built to stay light and responsive all day without slowing down billing counters,
            browser tabs, or printer queues.
          </p>
        </div>

        <div className="rounded-2xl border border-black/10 bg-white p-5">
          <Shield className="h-5 w-5 text-[#0D6E6E]" />
          <h3 className="mt-3 text-base font-semibold text-[#141518]">
            Customers Only See Upload Controls
          </h3>
          <p className="mt-1.5 text-sm text-[#525760]">
            Scanning your shop QR opens only the mobile ordering screen. Pricing rules,
            other people’s files, and shop controls stay completely separate.
          </p>
        </div>

        <div className="rounded-2xl border border-black/10 bg-white p-5">
          <Trash2 className="h-5 w-5 text-[#0D6E6E]" />
          <h3 className="mt-3 text-base font-semibold text-[#141518]">
            Automatic Privacy Cleanup
          </h3>
          <p className="mt-1.5 text-sm text-[#525760]">
            Customer PDF and Word files are cleaned out once marked Ready for Pickup,
            keeping your computer tidy through busy exam weeks.
          </p>
        </div>
      </div>

      {/* Filterable Full Feature List */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-3xl text-[#141518]">
            All Product Features ({filteredFeatures.length})
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[38px] rounded-full px-3.5 text-xs font-medium capitalize transition ${
                  categoryFilter === cat
                    ? 'bg-[#0D6E6E] text-white'
                    : 'border border-black/12 bg-white text-[#4B515C] hover:bg-[#FAF9F5]'
                }`}
              >
                {cat === 'mobile-qr' ? 'Mobile QR' : cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {filteredFeatures.map((feat) => (
            <div
              key={feat.id}
              className="rounded-2xl border border-black/10 bg-white p-5 shadow-2xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#0D6E6E]">
                  {feat.category === 'mobile-qr' ? 'Mobile QR' : feat.category}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                    feat.status === 'live'
                      ? 'bg-emerald-50 text-emerald-700'
                      : feat.status === 'beta'
                      ? 'bg-amber-50 text-amber-700'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {feat.status}
                </span>
              </div>
              <h3 className="mt-2 text-base font-semibold text-[#141518]">
                {feat.title}
              </h3>
              <p className="mt-1 text-sm text-[#525760]">{feat.summary}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {feat.specs.map((spec) => (
                  <span
                    key={spec}
                    className="rounded-lg bg-[#F6F4EE] px-2.5 py-1 text-xs text-[#3E434D]"
                  >
                    {spec}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
