import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  MapPin,
  Minus,
  Plus,
  Printer,
  ShieldCheck,
  Upload,
  User,
  X,
} from 'lucide-react';
import type { OrderRecord, ShopConfig } from '../types';
import { createOrderWithFile, fetchOrder } from '../services/api';
import { pdfEngine } from '../services/pdfEngine';
import { formatBytes, formatInr } from '../utils/formatters';
import { buildSamplePdfFile } from '../utils/samplePdf';
import { DocxPreviewBox } from './DocxPreviewBox';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { PdfPageEditor, type PdfEditState } from './PdfPageEditor';

interface StudentViewProps {
  shop: ShopConfig;
  activeOrder: OrderRecord | null;
  onOrderCreated: (order: OrderRecord) => void;
  onResetOrder: () => void;
  qrEntryMode?: boolean;
}

export function StudentView({
  shop,
  activeOrder,
  onOrderCreated,
  onResetOrder,
  qrEntryMode = false,
}: StudentViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Smooth QR bottom-sheet pop-up animation when arriving from QR scan
  const [showWelcomeSheet, setShowWelcomeSheet] = useState(qrEntryMode);

  // Uploaded file state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileExt, setFileExt] = useState<'pdf' | 'docx' | null>(null);
  const [rawPdfBytes, setRawPdfBytes] = useState<ArrayBuffer | null>(null);
  const [pdfEditState, setPdfEditState] = useState<PdfEditState>({
    totalPages: 1,
    keptPages: [0],
    rotations: {},
  });
  const [docxPageCount, setDocxPageCount] = useState(1);
  const [analyzingFile, setAnalyzingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  // Dynamic print config synced from ShopOwnerView
  const [selectedOptionId, setSelectedOptionId] = useState<string>(
    shop.printOptions[0]?.id ?? ''
  );
  const [sides, setSides] = useState<'single' | 'double'>('single');
  const [copies, setCopies] = useState(1);
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [customerName, setCustomerName] = useState('');

  // Checkout / Razorpay simulation state
  const [paying, setPaying] = useState(false);
  const [paymentStage, setPaymentStage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Document full-screen preview modal
  const [previewOpen, setPreviewOpen] = useState(false);
  const [liveTicket, setLiveTicket] = useState<OrderRecord | null>(activeOrder);

  useEffect(() => {
    setLiveTicket(activeOrder);
  }, [activeOrder]);

  // Keep selected printOptionId & addonIds valid if Shop Owner edits catalog live
  useEffect(() => {
    if (!shop.printOptions.some((o) => o.id === selectedOptionId)) {
      setSelectedOptionId(shop.printOptions[0]?.id ?? '');
    }
    setSelectedAddonIds((prev) =>
      prev.filter((id) => shop.addons.some((a) => a.id === id))
    );
  }, [shop.printOptions, shop.addons, selectedOptionId]);

  // Periodically re-check active ticket status as safety net alongside SSE
  useEffect(() => {
    if (!liveTicket || liveTicket.status === 'ready') return;
    const timer = window.setInterval(async () => {
      try {
        const fresh = await fetchOrder(liveTicket.id);
        setLiveTicket(fresh);
      } catch {
        // ignore transient network check
      }
    }, 6000);
    return () => window.clearInterval(timer);
  }, [liveTicket]);

  const activeOption = useMemo(
    () => shop.printOptions.find((o) => o.id === selectedOptionId) ?? shop.printOptions[0],
    [shop.printOptions, selectedOptionId]
  );

  const effectivePages =
    fileExt === 'pdf' ? pdfEditState.keptPages.length : docxPageCount;

  const unitPagePrice = activeOption
    ? sides === 'double'
      ? activeOption.doublePrice
      : activeOption.singlePrice
    : 0;

  const addonsTotal = useMemo(() => {
    return shop.addons
      .filter((a) => selectedAddonIds.includes(a.id))
      .reduce((sum, a) => sum + a.price, 0);
  }, [shop.addons, selectedAddonIds]);

  const printCost = effectivePages * unitPagePrice * copies;
  const totalAmount = Math.round((printCost + addonsTotal) * 100) / 100;

  const handleFileChosen = async (file: File) => {
    setFileError(null);
    setSubmitError(null);
    const lower = file.name.toLowerCase();
    const isPdf = lower.endsWith('.pdf');
    const isDocx = lower.endsWith('.docx');

    if (!isPdf && !isDocx) {
      setFileError('Please select a .pdf or .docx document.');
      return;
    }

    setAnalyzingFile(true);
    setShowWelcomeSheet(false);

    try {
      if (isPdf) {
        const buffer = await file.arrayBuffer();
        const count = await pdfEngine.loadPdf(buffer);
        setSelectedFile(file);
        setFileExt('pdf');
        setRawPdfBytes(buffer);
        setPdfEditState({
          totalPages: count,
          keptPages: Array.from({ length: count }, (_, i) => i),
          rotations: {},
        });
      } else {
        setSelectedFile(file);
        setFileExt('docx');
        setRawPdfBytes(null);
        setDocxPageCount(1);
      }
    } catch (err) {
      setFileError(
        err instanceof Error ? err.message : 'Unable to read the selected file.'
      );
      setSelectedFile(null);
      setFileExt(null);
      setRawPdfBytes(null);
    } finally {
      setAnalyzingFile(false);
    }
  };

  const handleSamplePick = async (name: string, title: string, pages: number) => {
    const file = buildSamplePdfFile(name, title, pages);
    await handleFileChosen(file);
  };

  const toggleAddon = (id: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handlePayAndPlaceOrder = async () => {
    if (!selectedFile || !fileExt || !activeOption) return;
    if (!shop.isOnline) {
      setSubmitError('This shop is currently offline. Please wait until it reopens.');
      return;
    }

    setPaying(true);
    setSubmitError(null);

    try {
      let fileToUpload = selectedFile;
      let finalPages = effectivePages;

      if (fileExt === 'pdf' && rawPdfBytes) {
        const hasEdits =
          pdfEditState.keptPages.length !== pdfEditState.totalPages ||
          Object.values(pdfEditState.rotations).some((deg) => deg % 360 !== 0);

        if (hasEdits) {
          setPaymentStage('Preparing edited PDF pages...');
          const exported = await pdfEngine.exportEditedPdf(
            rawPdfBytes,
            pdfEditState.keptPages,
            pdfEditState.rotations
          );
          const safeArray = new Uint8Array(exported.bytes);
          fileToUpload = new File([safeArray], selectedFile.name, {
            type: 'application/pdf',
          });
          finalPages = exported.pageCount;
        }
      }

      setPaymentStage('Verifying UPI / Razorpay payment...');
      await new Promise((r) => setTimeout(r, 700));

      setPaymentStage('Sending file to shop printer queue...');
      const created = await createOrderWithFile({
        shopSlug: shop.slug,
        file: fileToUpload,
        customerName: customerName.trim() || 'Student',
        printOptionId: activeOption.id,
        sides,
        copies,
        pageCount: finalPages,
        addonIds: selectedAddonIds,
      });

      setLiveTicket(created);
      onOrderCreated(created);
      setSelectedFile(null);
      setFileExt(null);
      setRawPdfBytes(null);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Order could not be placed. Try again.'
      );
    } finally {
      setPaying(false);
      setPaymentStage(null);
    }
  };

  // --- SUCCESS TICKET VIEW ---
  if (liveTicket) {
    const stepIndex =
      liveTicket.status === 'ready' ? 2 : liveTicket.status === 'printing' ? 1 : 0;

    const steps = [
      { label: 'Order Placed', sub: 'Payment confirmed' },
      { label: 'Printing', sub: 'Shop is printing now' },
      { label: 'Ready for Pickup', sub: 'Collect from counter' },
    ];

    return (
      <div className="mx-auto w-full max-w-md px-4 pb-10 pt-4">
        {/* Header */}
        <header className="flex items-center justify-between border-b border-gray-200 pb-3 mb-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white">
              <Printer className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-gray-900">Print &amp; Pickup</h1>
              <p className="text-xs text-gray-500 truncate">{shop.name}</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            Live Ticket
          </span>
        </header>

        {/* Success Ticket Card */}
        <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-xs space-y-5">
          <div className="text-center border-b border-dashed border-gray-200 pb-5">
            <p className="text-xs font-medium text-gray-500">Your Pickup Token</p>
            <div className="mt-1.5 text-5xl font-bold tracking-tight text-gray-900 tabular-nums">
              {liveTicket.token}
            </div>
            <p className="mt-2 text-xs text-gray-600">
              Show this token at <span className="font-medium text-gray-900">{shop.name}</span>
            </p>
          </div>

          {/* 3-Step Live Progress Tracker */}
          <div className="space-y-3" aria-label="Order progress tracker">
            {steps.map((step, idx) => {
              const completed = idx < stepIndex || (idx === 2 && stepIndex === 2);
              const active = idx === stepIndex && stepIndex < 2;

              return (
                <div key={step.label} className="flex items-start gap-3">
                  <div className="flex flex-col items-center">
                    <div
                      className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold ${
                        completed
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : active
                            ? 'border-blue-700 bg-blue-50 text-blue-700'
                            : 'border-gray-300 bg-white text-gray-400'
                      }`}
                    >
                      {completed ? (
                        <Check className="h-4 w-4" />
                      ) : active ? (
                        <Clock className="h-3.5 w-3.5" />
                      ) : (
                        idx + 1
                      )}
                    </div>
                    {idx < steps.length - 1 && (
                      <div
                        className={`mt-1 h-5 w-0.5 ${
                          idx < stepIndex ? 'bg-emerald-600' : 'bg-gray-200'
                        }`}
                      />
                    )}
                  </div>
                  <div className="pt-0.5">
                    <p
                      className={`text-sm font-medium ${
                        completed || active ? 'text-gray-900' : 'text-gray-400'
                      }`}
                    >
                      {step.label}
                    </p>
                    <p className="text-xs text-gray-500">{step.sub}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Order Summary Box */}
          <div className="rounded-xl border border-gray-200 bg-gray-50 p-3.5 text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-gray-500">Document</span>
              <span className="font-medium text-gray-900 truncate max-w-[13rem]">
                {liveTicket.fileName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-gray-500">Specs</span>
              <span className="font-medium text-gray-900 text-right">
                {liveTicket.pageCount} pg • {liveTicket.printOptionName} •{' '}
                {liveTicket.sides === 'double' ? 'Double' : 'Single'} • {liveTicket.copies}{' '}
                {liveTicket.copies > 1 ? 'copies' : 'copy'}
              </span>
            </div>
            {liveTicket.addons.length > 0 && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-gray-500">Extras</span>
                <span className="font-medium text-gray-900">
                  {liveTicket.addons.map((a) => a.name).join(', ')}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 border-t border-gray-200 pt-2 mt-2">
              <span className="font-medium text-gray-700">Paid via UPI</span>
              <span className="text-sm font-semibold text-gray-900 tabular-nums">
                {formatInr(liveTicket.totalAmount)}
              </span>
            </div>
          </div>

          {liveTicket.status === 'ready' && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Your prints are ready! Pick up at the shop counter.</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setLiveTicket(null);
              onResetOrder();
            }}
            className="w-full rounded-xl border border-gray-300 bg-white py-3 text-sm font-semibold text-gray-900 hover:bg-gray-50 transition-colors"
          >
            Print Another Document
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-md min-h-[calc(100dvh-3.5rem)] flex flex-col bg-gray-50">
      {/* Main Scrollable Content */}
      <div className="flex-1 px-4 pt-3 pb-36 space-y-4">
        {/* 1. Header */}
        <header className="flex items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white">
              <Printer className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-gray-900 leading-tight">
                Print &amp; Pickup
              </h1>
              <div className="flex items-center gap-1.5 text-xs text-gray-500 mt-0.5">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                <span className="truncate">{shop.name}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                shop.isOnline
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  shop.isOnline ? 'bg-emerald-600' : 'bg-red-600'
                }`}
              />
              {shop.isOnline ? 'Open' : 'Closed'}
            </span>
            <button
              type="button"
              onClick={() => setShowWelcomeSheet(true)}
              aria-label="Shop info and profile"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100"
            >
              <User className="h-4 w-4" />
            </button>
          </div>
        </header>

        {!shop.isOnline && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            This shop is currently offline and not accepting new print orders.
          </div>
        )}

        {/* 2. Upload Section */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              void handleFileChosen(file);
            }
            e.target.value = '';
          }}
        />

        {!selectedFile ? (
          <section className="rounded-2xl border border-gray-200 bg-white p-4 space-y-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={analyzingFile}
              className="w-full rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 px-4 py-10 text-center hover:border-blue-600 hover:bg-blue-50/40 transition-colors"
            >
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-gray-200 bg-white text-blue-700">
                {analyzingFile ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : (
                  <Upload className="h-6 w-6" />
                )}
              </div>
              <p className="text-base font-semibold text-gray-900">
                {analyzingFile ? 'Opening Document Engine...' : 'Tap to Upload PDF or DOCX'}
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Instant page detection, page removal &amp; preview on your phone
              </p>
            </button>

            {fileError && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                {fileError}
              </p>
            )}

            {/* Quick Realistic Campus Samples */}
            <div className="pt-1">
              <p className="text-xs font-medium text-gray-500 mb-2">
                Or test instantly with a sample campus file
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleSamplePick(
                      'Engineering_Maths_PYQ.pdf',
                      'Engineering Mathematics III - PYQ',
                      8
                    )
                  }
                  className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-gray-50"
                >
                  <FileText className="h-4 w-4 shrink-0 text-blue-700" />
                  <span className="truncate">Engineering_Maths_PYQ.pdf</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleSamplePick(
                      'DBMS_Unit3_Notes.pdf',
                      'DBMS Unit 3 Normalization Notes',
                      5
                    )
                  }
                  className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-gray-50"
                >
                  <FileText className="h-4 w-4 shrink-0 text-blue-700" />
                  <span className="truncate">DBMS_Unit3_Notes.pdf</span>
                </button>
              </div>
            </div>
          </section>
        ) : (
          <>
            {/* Selected File Summary Card */}
            <section className="rounded-2xl border border-gray-200 bg-white p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                  <FileText className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-900 truncate">
                    {selectedFile.name}
                  </p>
                  <p className="text-xs text-gray-500 tabular-nums">
                    {formatBytes(selectedFile.size)} • {effectivePages}{' '}
                    {effectivePages === 1 ? 'page' : 'pages'} to print
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  setFileExt(null);
                  setRawPdfBytes(null);
                }}
                aria-label="Remove selected file"
                className="inline-flex items-center justify-center rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-100"
              >
                <X className="h-4 w-4" />
              </button>
            </section>

            {/* Independent Document Engine (MuPDF for PDF, docx-preview for Word) */}
            {fileExt === 'pdf' && (
              <PdfPageEditor
                fileBytes={rawPdfBytes}
                editState={pdfEditState}
                onChange={setPdfEditState}
                onOpenFullPreview={() => setPreviewOpen(true)}
              />
            )}

            {fileExt === 'docx' && (
              <section className="rounded-2xl border border-gray-200 bg-white p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-gray-900">Word Preview</p>
                    <p className="text-xs text-gray-500">
                      Confirm page count for accurate billing
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-gray-600">Pages:</span>
                    <button
                      type="button"
                      onClick={() => setDocxPageCount((p) => Math.max(1, p - 1))}
                      aria-label="Decrease Word page count"
                      className="flex h-8 w-8 min-h-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-700"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-8 text-center text-sm font-semibold tabular-nums">
                      {docxPageCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDocxPageCount((p) => p + 1)}
                      aria-label="Increase Word page count"
                      className="flex h-8 w-8 min-h-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <DocxPreviewBox
                  source={selectedFile}
                  onEstimatedPages={(pages) => setDocxPageCount(pages)}
                />
              </section>
            )}

            {/* 3. Dynamic Print Settings Form */}
            <section className="rounded-2xl border border-gray-200 bg-white p-4 space-y-4">
              {/* Dynamic Print Types (From Shop Owner's Live List) */}
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">
                  Print Type
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {shop.printOptions.map((opt) => {
                    const selected = activeOption?.id === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedOptionId(opt.id)}
                        className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                          selected
                            ? 'border-blue-700 bg-blue-50/60'
                            : 'border-gray-200 bg-white hover:bg-gray-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-gray-900">
                            {opt.name}
                          </p>
                          {opt.description && (
                            <p className="text-xs text-gray-500 mt-0.5">
                              {opt.description}
                            </p>
                          )}
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <span className="text-sm font-semibold text-gray-900">
                            {formatInr(
                              sides === 'double' ? opt.doublePrice : opt.singlePrice
                            )}
                          </span>
                          <span className="text-xs text-gray-500">/pg</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Single-Sided vs Double-Sided */}
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">
                  Paper Sides
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSides('single')}
                    className={`rounded-xl border px-3 py-2.5 text-center transition-colors ${
                      sides === 'single'
                        ? 'border-blue-700 bg-blue-50/60 text-blue-900'
                        : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <p className="text-sm font-semibold">Single-Sided</p>
                    <p className="text-xs text-gray-500 tabular-nums mt-0.5">
                      {formatInr(activeOption?.singlePrice ?? 0)}/page
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSides('double')}
                    className={`rounded-xl border px-3 py-2.5 text-center transition-colors ${
                      sides === 'double'
                        ? 'border-blue-700 bg-blue-50/60 text-blue-900'
                        : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <p className="text-sm font-semibold">Double-Sided</p>
                    <p className="text-xs text-gray-500 tabular-nums mt-0.5">
                      {formatInr(activeOption?.doublePrice ?? 0)}/page
                    </p>
                  </button>
                </div>
              </div>

              {/* Number of Copies */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <div>
                  <p className="text-sm font-semibold text-gray-900">Number of Copies</p>
                  <p className="text-xs text-gray-500 tabular-nums">
                    Total {effectivePages * copies} pages printed
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCopies((c) => Math.max(1, c - 1))}
                    aria-label="Decrease copies"
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-8 text-center text-base font-semibold text-gray-900 tabular-nums">
                    {copies}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCopies((c) => Math.min(200, c + 1))}
                    aria-label="Increase copies"
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Dynamic Finishing Add-ons (Hidden if Owner removes all add-ons) */}
              {shop.addons.length > 0 && (
                <div className="pt-1 border-t border-gray-100">
                  <label className="block text-sm font-semibold text-gray-900 mb-2">
                    Finishing &amp; Extras
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {shop.addons.map((addon) => {
                      const active = selectedAddonIds.includes(addon.id);
                      return (
                        <button
                          key={addon.id}
                          type="button"
                          onClick={() => toggleAddon(addon.id)}
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                            active
                              ? 'border-blue-700 bg-blue-700 text-white'
                              : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                          }`}
                        >
                          <span>{addon.name}</span>
                          <span className="tabular-nums opacity-90">
                            +{formatInr(addon.price)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Optional Name for Pickup */}
              <div className="pt-1 border-t border-gray-100">
                <label
                  htmlFor="student-name"
                  className="block text-xs font-medium text-gray-600 mb-1.5"
                >
                  Your Name (optional, shown on counter slip)
                </label>
                <input
                  id="student-name"
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Aarav / Roll 24"
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-base text-gray-900 placeholder:text-gray-400 focus:border-blue-700 focus:bg-white focus:outline-none"
                />
              </div>
            </section>

            {submitError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                {submitError}
              </div>
            )}
          </>
        )}
      </div>

      {/* 4 & 5. Sticky Bottom Live Pricing Card & Payment Action */}
      {selectedFile && (
        <div className="fixed bottom-0 left-0 right-0 z-20 border-t border-gray-200 bg-white/95 backdrop-blur-xs safe-bottom-bar pt-3">
          <div className="mx-auto max-w-md space-y-2.5">
            <div className="flex items-center justify-between text-xs text-gray-600">
              <span>
                {effectivePages} pg × {formatInr(unitPagePrice)} × {copies}{' '}
                {copies > 1 ? 'copies' : 'copy'}
                {addonsTotal > 0 ? ` + ${formatInr(addonsTotal)} extras` : ''}
              </span>
              <span className="text-base font-bold text-gray-900 tabular-nums">
                {formatInr(totalAmount)}
              </span>
            </div>

            <button
              type="button"
              disabled={paying || !shop.isOnline || !activeOption}
              onClick={() => void handlePayAndPlaceOrder()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 py-3.5 text-sm font-semibold text-white hover:bg-blue-800 active:scale-[0.99] transition-[background-color,transform] disabled:opacity-50"
            >
              {paying ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{paymentStage || 'Processing...'}</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  <span>Pay {formatInr(totalAmount)} &amp; Get Token</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Animated Bottom-Sheet Pop-up Entry on QR Scan */}
      {showWelcomeSheet && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-gray-900/45 animate-backdrop-enter">
          <div className="w-full max-w-md rounded-t-3xl border border-gray-200 bg-white p-5 pb-7 shadow-xl animate-sheet-enter">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-gray-300" />
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-700 text-white">
                  <Printer className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-blue-700">QR Verified Counter</p>
                  <h2 className="text-lg font-semibold text-gray-900">{shop.name}</h2>
                  <p className="text-xs text-gray-500">{shop.location}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWelcomeSheet(false)}
                aria-label="Close welcome sheet"
                className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-1.5">
              <p className="text-xs font-medium text-gray-600">Live Shop Rates</p>
              <div className="space-y-1">
                {shop.printOptions.map((opt) => (
                  <div
                    key={opt.id}
                    className="flex items-center justify-between text-xs text-gray-800"
                  >
                    <span className="font-medium">{opt.name}</span>
                    <span className="tabular-nums text-gray-600">
                      Single {formatInr(opt.singlePrice)} • Double {formatInr(opt.doublePrice)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                disabled={!shop.isOnline}
                onClick={() => {
                  setShowWelcomeSheet(false);
                  fileInputRef.current?.click();
                }}
                className="w-full rounded-xl bg-blue-700 py-3.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                Select PDF or DOCX File
              </button>
              <button
                type="button"
                onClick={() => setShowWelcomeSheet(false)}
                className="w-full rounded-xl border border-gray-200 bg-white py-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                Continue to Page
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Document Full-Screen Modal */}
      {selectedFile && fileExt && (
        <DocumentPreviewModal
          open={previewOpen}
          onClose={() => setPreviewOpen(false)}
          title={selectedFile.name}
          subtitle={`${effectivePages} pages selected`}
          fileExt={fileExt}
          source={selectedFile}
        />
      )}
    </div>
  );
}
