import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Loader2,
  Printer,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { OrderRecord, PrintJobPayload, WindowsPrinter } from '../types';
import {
  fetchPrinters,
  getOrderFileUrl,
  sendOrderToPrinter,
} from '../services/api';

interface PrintSettingsModalProps {
  order: OrderRecord | null;
  defaultPrinterName: string;
  onDefaultPrinterChange: (name: string) => void;
  onClose: () => void;
  onPrinted: (order: OrderRecord, message: string) => void;
}

export function PrintSettingsModal({
  order,
  defaultPrinterName,
  onDefaultPrinterChange,
  onClose,
  onPrinted,
}: PrintSettingsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [printers, setPrinters] = useState<WindowsPrinter[]>([]);
  const [loadingPrinters, setLoadingPrinters] = useState(false);
  const [printerName, setPrinterName] = useState(defaultPrinterName);
  const [copies, setCopies] = useState(1);
  const [sides, setSides] = useState<'single' | 'double'>('single');
  const [colorMode, setColorMode] = useState<'bw' | 'color'>('bw');
  const [paperSize, setPaperSize] = useState<'A4' | 'Letter' | 'Legal'>('A4');
  const [fitToPage, setFitToPage] = useState(true);
  const [pageRange, setPageRange] = useState('');

  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPrinters = async () => {
    setLoadingPrinters(true);
    setError(null);
    try {
      const list = await fetchPrinters();
      setPrinters(list);
      if (list.length > 0) {
        const preferred =
          list.find((p) => p.name === defaultPrinterName)?.name ||
          list.find((p) => p.isDefault)?.name ||
          list[0].name;
        setPrinterName((cur) =>
          cur && list.some((p) => p.name === cur) ? cur : preferred
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load Windows printers.'
      );
    } finally {
      setLoadingPrinters(false);
    }
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (order) {
      setCopies(Math.max(1, order.copies));
      setSides(order.sides === 'double' ? 'double' : 'single');
      setColorMode(
        order.printOptionName.toLowerCase().includes('color') ? 'color' : 'bw'
      );
      setPaperSize('A4');
      setFitToPage(true);
      setPageRange('');
      setError(null);
      void loadPrinters();
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [order]);

  // Safari fallback for light-dismiss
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
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
      pressedOutside = false;
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const handlePrint = async (useSystemDialog: boolean) => {
    if (!order) return;
    setError(null);

    if (!useSystemDialog && !printerName.trim()) {
      setError('Please select a printer.');
      return;
    }

    const payload: PrintJobPayload = {
      printerName: printerName.trim(),
      copies: Math.max(1, copies),
      sides,
      colorMode,
      paperSize,
      fitToPage,
      pageRange: pageRange.trim() || undefined,
      useSystemDialog,
    };

    setPrinting(true);
    try {
      if (printerName.trim()) {
        onDefaultPrinterChange(printerName.trim());
      }
      const res = await sendOrderToPrinter(order.id, payload);
      dialogRef.current?.close();
      onPrinted(res.order, res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to print document.');
    } finally {
      setPrinting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="print-settings-title"
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = '';
        }
        onClose();
      }}
      className="m-auto w-[min(94vw,34rem)] max-h-[90dvh] rounded-2xl border border-gray-200 bg-white p-0 shadow-xl"
    >
      {order && (
        <div className="flex flex-col max-h-[90dvh]">
          <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-5 py-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white">
                <Printer className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="print-settings-title"
                  className="text-base font-semibold text-gray-900"
                >
                  Print Settings ({order.token})
                </h2>
                <p className="text-xs text-gray-500 truncate">
                  {order.fileName} • {order.pageCount} pages
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close print settings"
              className="rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-auto p-5 space-y-4">
            {/* Printer Dropdown */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="printer-select"
                  className="text-xs font-semibold text-gray-700"
                >
                  Select Printer
                </label>
                <button
                  type="button"
                  onClick={() => void loadPrinters()}
                  disabled={loadingPrinters}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 min-h-0"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingPrinters ? 'animate-spin' : ''}`}
                  />
                  <span>Refresh</span>
                </button>
              </div>
              <select
                id="printer-select"
                value={printerName}
                onChange={(e) => setPrinterName(e.target.value)}
                className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-900 focus:border-blue-700 focus:bg-white focus:outline-none"
              >
                {printers.length === 0 ? (
                  <option value="">
                    {loadingPrinters ? 'Searching printers...' : 'No printers detected'}
                  </option>
                ) : (
                  printers.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name}
                      {p.isDefault ? ' (Default)' : ''}
                      {p.isOffline ? ' (Offline)' : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Customer Requested Preset Summary */}
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700 flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-gray-500" />
              <span>
                Customer requested: <strong>{order.printOptionName}</strong> •{' '}
                <strong>
                  {order.sides === 'double' ? 'Double-Sided' : 'Single-Sided'}
                </strong>{' '}
                • <strong>{order.copies} copies</strong>
              </span>
            </div>

            {/* Copies & Paper Size */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="print-copies"
                  className="block text-xs font-semibold text-gray-700 mb-1"
                >
                  Copies
                </label>
                <input
                  id="print-copies"
                  type="number"
                  min={1}
                  max={500}
                  value={copies}
                  onChange={(e) =>
                    setCopies(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2 text-sm text-gray-900 tabular-nums focus:border-blue-700 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="print-paper"
                  className="block text-xs font-semibold text-gray-700 mb-1"
                >
                  Paper Size
                </label>
                <select
                  id="print-paper"
                  value={paperSize}
                  onChange={(e) =>
                    setPaperSize(e.target.value as 'A4' | 'Letter' | 'Legal')
                  }
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2 text-sm text-gray-900 focus:border-blue-700 focus:bg-white focus:outline-none"
                >
                  <option value="A4">A4</option>
                  <option value="Letter">Letter</option>
                  <option value="Legal">Legal</option>
                </select>
              </div>
            </div>

            {/* Sides & Color */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="block text-xs font-semibold text-gray-700 mb-1">
                  Sides
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSides('single')}
                    className={`rounded-lg border py-2 text-xs font-semibold ${
                      sides === 'single'
                        ? 'border-blue-700 bg-blue-50 text-blue-900'
                        : 'border-gray-200 bg-white text-gray-700'
                    }`}
                  >
                    Single-Sided
                  </button>
                  <button
                    type="button"
                    onClick={() => setSides('double')}
                    className={`rounded-lg border py-2 text-xs font-semibold ${
                      sides === 'double'
                        ? 'border-blue-700 bg-blue-50 text-blue-900'
                        : 'border-gray-200 bg-white text-gray-700'
                    }`}
                  >
                    Double-Sided
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-gray-700 mb-1">
                  Color Mode
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setColorMode('bw')}
                    className={`rounded-lg border py-2 text-xs font-semibold ${
                      colorMode === 'bw'
                        ? 'border-blue-700 bg-blue-50 text-blue-900'
                        : 'border-gray-200 bg-white text-gray-700'
                    }`}
                  >
                    Black &amp; White
                  </button>
                  <button
                    type="button"
                    onClick={() => setColorMode('color')}
                    className={`rounded-lg border py-2 text-xs font-semibold ${
                      colorMode === 'color'
                        ? 'border-blue-700 bg-blue-50 text-blue-900'
                        : 'border-gray-200 bg-white text-gray-700'
                    }`}
                  >
                    Color
                  </button>
                </div>
              </div>
            </div>

            {/* Page Range & Fit */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <label
                  htmlFor="print-range"
                  className="block text-xs font-semibold text-gray-700 mb-1"
                >
                  Pages (leave blank for all)
                </label>
                <input
                  id="print-range"
                  type="text"
                  value={pageRange}
                  onChange={(e) => setPageRange(e.target.value)}
                  placeholder={`e.g. 1-${order.pageCount}`}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2 text-sm text-gray-900 focus:border-blue-700 focus:bg-white focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-xs font-medium text-gray-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fitToPage}
                  onChange={(e) => setFitToPage(e.target.checked)}
                  className="h-4 w-4 accent-blue-700"
                />
                <span>Fit pages to paper</span>
              </label>
            </div>

            {error && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {error}
              </p>
            )}
          </div>

          <div className="border-t border-gray-200 bg-gray-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2.5">
            {order.hasFile ? (
              <a
                href={getOrderFileUrl(order.id)}
                download={order.fileName}
                className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Save Copy</span>
              </a>
            ) : (
              <span />
            )}

            <div className="flex flex-wrap items-center gap-2">
              {order.fileExt === 'pdf' && (
                <button
                  type="button"
                  disabled={printing || !order.hasFile}
                  onClick={() => void handlePrint(true)}
                  className="rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-gray-800 hover:bg-gray-100 disabled:opacity-50"
                >
                  System Print Dialog
                </button>
              )}

              <button
                type="button"
                disabled={printing || !order.hasFile}
                onClick={() => void handlePrint(false)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {printing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <Printer className="h-4 w-4" />
                    <span>Send to Printer</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
