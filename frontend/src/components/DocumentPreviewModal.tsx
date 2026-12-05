import { useEffect, useRef } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { DocxPreviewBox } from './DocxPreviewBox';

interface DocumentPreviewModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  fileExt: 'pdf' | 'docx';
  source: File | string | null;
  downloadName?: string;
  onPrintAction?: () => void;
  printButtonLabel?: string;
}

export function DocumentPreviewModal({
  open,
  onClose,
  title,
  subtitle,
  fileExt,
  source,
  downloadName,
  onPrintAction,
  printButtonLabel = 'Print / Download',
}: DocumentPreviewModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Safari fallback for closedby="any" light dismiss using pointer coordinates
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const fileUrl =
    typeof source === 'string'
      ? source
      : source
        ? URL.createObjectURL(source)
        : null;

  useEffect(() => {
    return () => {
      if (typeof source !== 'string' && fileUrl) {
        URL.revokeObjectURL(fileUrl);
      }
    };
  }, [source, fileUrl]);

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="doc-preview-title"
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = '';
        }
        onClose();
      }}
      className="m-auto w-[min(94vw,52rem)] max-h-[90dvh] rounded-2xl border border-gray-200 bg-white p-0 shadow-xl"
    >
      <div className="flex flex-col max-h-[90dvh]">
        <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2
              id="doc-preview-title"
              className="text-base font-semibold text-gray-900 break-words"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {fileUrl && (
              <a
                href={fileUrl}
                download={downloadName || title}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                <Download className="h-4 w-4" />
                <span className="hidden sm:inline">Download</span>
              </a>
            )}
            {onPrintAction && (
              <button
                type="button"
                onClick={onPrintAction}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-medium text-white hover:bg-blue-800"
              >
                <Printer className="h-4 w-4" />
                <span>{printButtonLabel}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close document preview"
              className="inline-flex items-center justify-center rounded-lg border border-gray-200 p-2 text-gray-600 hover:bg-gray-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-4 bg-gray-50">
          {!source && (
            <div className="py-16 text-center text-sm text-gray-500">
              This order is complete and the document was removed for customer privacy.
            </div>
          )}

          {source && fileExt === 'docx' && <DocxPreviewBox source={source} />}

          {source && fileExt === 'pdf' && fileUrl && (
            <iframe
              src={fileUrl}
              title={title}
              className="h-[68dvh] w-full rounded-xl border border-gray-200 bg-white"
            />
          )}
        </div>
      </div>
    </dialog>
  );
}
