import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { ARCHITECTURE_LAYERS } from '../data/architecture';
import { StudioCanvas } from '../components/3d/StudioCanvas';
import { ArchitectureStack3D } from '../components/3d/ArchitectureStack3D';
import type { ProductFeature } from '../types';

interface AnalyzerViewProps {
  features: ProductFeature[];
}

export function AnalyzerView({ features }: AnalyzerViewProps) {
  const [activeLayerId, setActiveLayerId] = useState(ARCHITECTURE_LAYERS[0].id);

  const activeLayer =
    ARCHITECTURE_LAYERS.find((l) => l.id === activeLayerId) ||
    ARCHITECTURE_LAYERS[0];

  return (
    <div className="mx-auto max-w-6xl space-y-14 px-4 py-8">
      <div className="max-w-2xl space-y-2">
        <h1 className="font-display text-4xl text-[#141518] sm:text-5xl">
          Built for daily counter speed
        </h1>
        <p className="text-base text-[#525760]">
          Tap any layer in the 3D diagram to see how each part helps your shop run smoothly.
        </p>
      </div>

      {/* 3D Interactive Stack + Clean Card */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="overflow-hidden rounded-2xl border border-black/15 bg-[#12151C] lg:col-span-6">
          <div className="border-b border-white/10 px-4 py-2.5 text-xs font-medium text-teal-300">
            Tap a 3D layer to inspect
          </div>
          <StudioCanvas
            cameraPosition={[3.2, 2.2, 4.4]}
            fov={38}
            className="h-[340px] w-full sm:h-[400px]"
            fallbackTitle="3D System Stack"
          >
            <ArchitectureStack3D
              layers={ARCHITECTURE_LAYERS}
              activeLayerId={activeLayerId}
              onSelectLayer={setActiveLayerId}
            />
          </StudioCanvas>
        </div>

        <div className="space-y-4 lg:col-span-6">
          <div className="flex flex-wrap gap-2">
            {ARCHITECTURE_LAYERS.map((layer) => (
              <button
                key={layer.id}
                type="button"
                onClick={() => setActiveLayerId(layer.id)}
                className={`min-h-[38px] rounded-xl px-3 text-xs font-semibold transition ${
                  layer.id === activeLayerId
                    ? 'bg-[#141518] text-white'
                    : 'border border-black/12 bg-white text-[#3E434D] hover:bg-[#FAF9F5]'
                }`}
              >
                {layer.order}. {layer.title}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-black/12 bg-white p-6">
            <h2 className="text-xl font-bold text-[#141518]">{activeLayer.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#525760]">
              {activeLayer.summary}
            </p>

            <ul className="mt-5 space-y-2 border-t border-black/8 pt-4 text-xs text-[#3E434D]">
              {activeLayer.capabilities.slice(0, 3).map((cap) => (
                <li key={cap} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0D6E6E]" />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Simple Features Grid */}
      <section className="space-y-5">
        <h2 className="font-display text-3xl text-[#141518]">Included Features</h2>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feat) => (
            <div
              key={feat.id}
              className="rounded-2xl border border-black/10 bg-white p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[#141518]">
                  {feat.title}
                </h3>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                    feat.status === 'live'
                      ? 'bg-emerald-50 text-emerald-700'
                      : feat.status === 'beta'
                      ? 'bg-amber-50 text-amber-700'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {feat.status}
                </span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[#525760]">
                {feat.summary}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
