import { useEffect, useMemo, useState } from 'react';
import { Eye, RotateCw, RotateCcw, Trash2, CheckCircle2, FileText } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

export interface PdfEditState {
  totalPages: number;
  keptPages: number[];
  rotations: Record<number, number>;
}

interface PdfPageEditorProps {
  fileBytes: ArrayBuffer | null;
  editState: PdfEditState;
  onChange: (next: PdfEditState) => void;
  onOpenFullPreview: () => void;
}

export function PdfPageEditor({
  fileBytes,
  editState,
  onChange,
  onOpenFullPreview,
}: PdfPageEditorProps) {
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [rangeText, setRangeText] = useState('');
  const [rangeError, setRangeError] = useState<string | null>(null);

  // Lazily render thumbnails in background after PDF page count is already ready
  useEffect(() => {
    if (!fileBytes || editState.totalPages <= 0) return;

    let cancelled = false;
    const createdUrls: string[] = [];
    let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;

    async function renderThumbsLazily() {
      try {
        const bytesCopy = new Uint8Array(fileBytes!.slice(0));
        loadingTask = pdfjsLib.getDocument({ data: bytesCopy });
        const pdfDoc = await loadingTask.promise;
        if (cancelled) return;

        const maxThumbs = Math.min(editState.totalPages, 20);
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        for (let i = 0; i < maxThumbs; i++) {
          if (cancelled) break;
          const page = await pdfDoc.getPage(i + 1);
          if (cancelled) break;
          const viewport = page.getViewport({ scale: 1 });
          const targetScale = 180 / Math.max(1, viewport.width);
          const scaled = page.getViewport({ scale: targetScale });

          canvas.width = Math.max(1, Math.floor(scaled.width));
          canvas.height = Math.max(1, Math.floor(scaled.height));

          await page.render({ canvasContext: ctx, viewport: scaled, canvas }).promise;
          page.cleanup();

          if (cancelled) break;
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, 'image/jpeg', 0.72)
          );
          if (blob && !cancelled) {
            const url = URL.createObjectURL(blob);
            createdUrls.push(url);
            setThumbs((prev) => ({ ...prev, [i]: url }));
          }
        }
        await pdfDoc.cleanup();
      } catch {
        // Thumbnails are progressive enhancement; page cards remain usable even if rendering fails
      }
    }

    setThumbs({});
    void renderThumbsLazily();

    return () => {
      cancelled = true;
      void loadingTask?.destroy();
      for (const u of createdUrls) {
        URL.revokeObjectURL(u);
      }
    };
  }, [fileBytes, editState.totalPages]);

  const keptSet = useMemo(() => new Set(editState.keptPages), [editState.keptPages]);

  const togglePage = (idx: number) => {
    if (keptSet.has(idx)) {
      if (editState.keptPages.length <= 1) return;
      onChange({
        ...editState,
        keptPages: editState.keptPages.filter((p) => p !== idx),
      });
    } else {
      const next = [...editState.keptPages, idx].sort((a, b) => a - b);
      onChange({ ...editState, keptPages: next });
    }
  };

  const rotatePage = (idx: number) => {
    const cur = editState.rotations[idx] || 0;
    onChange({
      ...editState,
      rotations: {
        ...editState.rotations,
        [idx]: (cur + 90) % 360,
      },
    });
  };

  const resetAll = () => {
    setRangeText('');
    setRangeError(null);
    onChange({
      ...editState,
      keptPages: Array.from({ length: editState.totalPages }, (_, i) => i),
      rotations: {},
    });
  };

  const applyRange = () => {
    setRangeError(null);
    const trimmed = rangeText.trim();
    if (!trimmed) {
      resetAll();
      return;
    }

    const picked = new Set<number>();
    const parts = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
    for (const part of parts) {
      if (part.includes('-')) {
        const [startStr, endStr] = part.split('-').map((s) => s.trim());
        const start = Number(startStr);
        const end = Number(endStr);
        if (
          !Number.isInteger(start) ||
          !Number.isInteger(end) ||
          start < 1 ||
          end > editState.totalPages ||
          start > end
        ) {
          setRangeError(`Invalid range "${part}". Use 1-${editState.totalPages}.`);
          return;
        }
        for (let p = start; p <= end; p++) {
          picked.add(p - 1);
        }
      } else {
        const pageNum = Number(part);
        if (!Number.isInteger(pageNum) || pageNum < 1 || pageNum > editState.totalPages) {
          setRangeError(`Page "${part}" is out of range (1-${editState.totalPages}).`);
          return;
        }
        picked.add(pageNum - 1);
      }
    }

    if (picked.size === 0) {
      setRangeError('Select at least 1 page.');
      return;
    }

    onChange({
      ...editState,
      keptPages: Array.from(picked).sort((a, b) => a - b),
    });
  };

  const isModified =
    editState.keptPages.length !== editState.totalPages ||
    Object.values(editState.rotations).some((r) => r % 360 !== 0);

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-gray-900">
            Select Pages{' '}
            <span className="font-normal text-gray-500 tabular-nums">
              ({editState.keptPages.length} of {editState.totalPages} selected)
            </span>
          </p>
          <p className="text-xs text-gray-500">
            Tap pages to remove or rotate before printing
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isModified && (
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenFullPreview}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Preview</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={rangeText}
          onChange={(e) => setRangeText(e.target.value)}
          placeholder="Page range (e.g. 1-5, 8)"
          aria-label="Filter PDF page range"
          className="flex-1 min-w-0 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-base sm:text-sm text-gray-900 placeholder:text-gray-400 focus:border-blue-700 focus:bg-white focus:outline-none"
        />
        <button
          type="button"
          onClick={applyRange}
          className="shrink-0 rounded-lg bg-gray-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-black"
        >
          Apply
        </button>
      </div>
      {rangeError && <p className="text-xs text-red-600">{rangeError}</p>}

      <div className="flex items-start gap-2.5 overflow-x-auto pb-1.5 pt-1">
        {Array.from({ length: Math.min(editState.totalPages, 20) }, (_, idx) => {
          const isKept = keptSet.has(idx);
          const rot = editState.rotations[idx] || 0;
          const thumbUrl = thumbs[idx];

          return (
            <div
              key={idx}
              className={`shrink-0 w-24 rounded-lg border p-1.5 transition-colors ${
                isKept
                  ? 'border-blue-600 bg-blue-50/40'
                  : 'border-gray-200 bg-gray-100 opacity-55'
              }`}
            >
              <button
                type="button"
                onClick={() => togglePage(idx)}
                className="relative block w-full aspect-[3/4] overflow-hidden rounded border border-gray-200 bg-white"
                aria-label={`${isKept ? 'Remove' : 'Include'} page ${idx + 1}`}
              >
                {thumbUrl ? (
                  <img
                    src={thumbUrl}
                    alt={`Page ${idx + 1}`}
                    style={{ transform: `rotate(${rot}deg)` }}
                    className="h-full w-full object-contain transition-transform duration-150"
                  />
                ) : (
                  <div
                    style={{ transform: `rotate(${rot}deg)` }}
                    className="flex h-full flex-col items-center justify-center gap-1 text-gray-400 transition-transform duration-150"
                  >
                    <FileText className="h-5 w-5" />
                    <span className="text-[11px] font-medium tabular-nums">
                      Page {idx + 1}
                    </span>
                  </div>
                )}

                <span
                  className={`absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold ${
                    isKept ? 'bg-blue-700 text-white' : 'bg-gray-700 text-white'
                  }`}
                >
                  {isKept ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <Trash2 className="h-3 w-3" />
                  )}
                </span>
              </button>

              <div className="mt-1.5 flex items-center justify-between px-0.5">
                <span className="text-[11px] font-medium text-gray-700 tabular-nums">
                  Pg {idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => rotatePage(idx)}
                  disabled={!isKept}
                  aria-label={`Rotate page ${idx + 1}`}
                  className="inline-flex h-6 w-6 min-h-0 items-center justify-center rounded text-gray-600 hover:bg-gray-200 disabled:opacity-30"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}

        {editState.totalPages > 20 && (
          <div className="shrink-0 flex h-32 w-24 items-center justify-center rounded-lg border border-dashed border-gray-300 bg-gray-50 px-2 text-center text-xs text-gray-500">
            +{editState.totalPages - 20} more pages (use range filter)
          </div>
        )}
      </div>
    </div>
  );
}
