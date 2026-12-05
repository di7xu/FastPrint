import { useEffect, useRef, useState } from 'react';
import { renderAsync } from 'docx-preview';
import { FileText, Loader2 } from 'lucide-react';

interface DocxPreviewBoxProps {
  source: File | string;
  onEstimatedPages?: (pages: number) => void;
}

export function DocxPreviewBox({ source, onEstimatedPages }: DocxPreviewBoxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function renderDocx() {
      if (!containerRef.current) return;
      setLoading(true);
      setError(null);
      containerRef.current.innerHTML = '';

      try {
        let buffer: ArrayBuffer;
        if (typeof source === 'string') {
          const res = await fetch(source);
          if (!res.ok) {
            throw new Error('Could not load DOCX file for preview');
          }
          buffer = await res.arrayBuffer();
        } else {
          buffer = await source.arrayBuffer();
        }

        if (cancelled || !containerRef.current) return;

        await renderAsync(buffer, containerRef.current, undefined, {
          className: 'docx-viewer-content',
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          breakPages: true,
          useBase64URL: true,
        });

        if (cancelled || !containerRef.current) return;
        const sections = containerRef.current.querySelectorAll('section.docx');
        if (sections.length > 0 && onEstimatedPages) {
          onEstimatedPages(sections.length);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to preview DOCX file');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void renderDocx();

    return () => {
      cancelled = true;
    };
  }, [source, onEstimatedPages]);

  return (
    <div className="relative w-full overflow-hidden rounded-xl border border-gray-200 bg-gray-100">
      {loading && (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-gray-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
          <span>Rendering Word document preview</span>
        </div>
      )}
      {error && (
        <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center text-sm text-red-700">
          <FileText className="h-6 w-6" />
          <p>{error}</p>
        </div>
      )}
      <div
        ref={containerRef}
        className="max-h-[420px] overflow-auto p-2 [&_.docx-wrapper]:!bg-transparent [&_.docx-wrapper]:!p-1 [&_section.docx]:!mx-auto [&_section.docx]:!mb-3 [&_section.docx]:!shadow-sm [&_section.docx]:!border [&_section.docx]:!border-gray-200 [&_section.docx]:!max-w-full"
      />
    </div>
  );
}
