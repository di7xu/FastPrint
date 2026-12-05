import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Plus,
  Printer,
  QrCode,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { NetworkInfo, OrderRecord, ShopConfig } from '../types';
import {
  getOrderFileUrl,
  updateOrderStatus,
  updateShop,
} from '../services/api';
import { formatInr, formatTimeAgo } from '../utils/formatters';
import { DocumentPreviewModal } from './DocumentPreviewModal';

interface ShopOwnerViewProps {
  shop: ShopConfig;
  orders: OrderRecord[];
  networkInfo: NetworkInfo | null;
  onShopUpdated: (next: ShopConfig) => void;
  onOrderUpdated: (next: OrderRecord) => void;
  onOpenStudentQrPreview: () => void;
}

interface DraftPrintOption {
  id?: string;
  name: string;
  description: string;
  singlePrice: string;
  doublePrice: string;
}

interface DraftAddon {
  id?: string;
  name: string;
  price: string;
}

export function ShopOwnerView({
  shop,
  orders,
  networkInfo,
  onShopUpdated,
  onOrderUpdated,
  onOpenStudentQrPreview,
}: ShopOwnerViewProps) {
  const [activeTab, setActiveTab] = useState<'pos' | 'setup'>('pos');
  const [queueFilter, setQueueFilter] = useState<'active' | 'completed'>('active');

  // POS action loading & toast feedback
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [previewOrder, setPreviewOrder] = useState<OrderRecord | null>(null);

  // Dynamic Shop Setup & Price List Draft
  const [draftName, setDraftName] = useState(shop.name);
  const [draftLocation, setDraftLocation] = useState(shop.location);
  const [draftOptions, setDraftOptions] = useState<DraftPrintOption[]>([]);
  const [draftAddons, setDraftAddons] = useState<DraftAddon[]>([]);
  const [savingShop, setSavingShop] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Custom QR base URL (auto-uses LAN IP if opened via localhost so phones can scan!)
  const defaultOrigin = useMemo(() => {
    const loc = window.location;
    if (
      (loc.hostname === 'localhost' || loc.hostname === '127.0.0.1') &&
      networkInfo?.lanIp
    ) {
      return `${loc.protocol}//${networkInfo.lanIp}:${loc.port || networkInfo.port}`;
    }
    return loc.origin;
  }, [networkInfo]);

  const [qrBaseUrl, setQrBaseUrl] = useState(defaultOrigin);
  useEffect(() => {
    setQrBaseUrl(defaultOrigin);
  }, [defaultOrigin]);

  const qrCanvasWrapperRef = useRef<HTMLDivElement>(null);

  // Sync draft state whenever shop updates from backend
  useEffect(() => {
    setDraftName(shop.name);
    setDraftLocation(shop.location);
    setDraftOptions(
      shop.printOptions.map((o) => ({
        id: o.id,
        name: o.name,
        description: o.description,
        singlePrice: String(o.singlePrice),
        doublePrice: String(o.doublePrice),
      }))
    );
    setDraftAddons(
      shop.addons.map((a) => ({
        id: a.id,
        name: a.name,
        price: String(a.price),
      }))
    );
  }, [shop]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const activeOrders = useMemo(
    () => orders.filter((o) => o.status !== 'ready'),
    [orders]
  );
  const completedOrders = useMemo(
    () => orders.filter((o) => o.status === 'ready'),
    [orders]
  );

  const displayedOrders =
    queueFilter === 'active' ? activeOrders : completedOrders;

  const stats = useMemo(() => {
    const placed = orders.filter((o) => o.status === 'placed').length;
    const printing = orders.filter((o) => o.status === 'printing').length;
    const ready = orders.filter((o) => o.status === 'ready').length;
    const revenue = orders.reduce((s, o) => s + o.totalAmount, 0);
    return { placed, printing, ready, revenue };
  }, [orders]);

  const permanentQrUrl = `${qrBaseUrl.replace(/\/+$/, '')}/s/${shop.slug}`;

  const toggleOnlineStatus = async () => {
    try {
      const updated = await updateShop(shop.slug, {
        name: shop.name,
        location: shop.location,
        isOnline: !shop.isOnline,
        printOptions: shop.printOptions.map((o) => ({
          id: o.id,
          name: o.name,
          description: o.description,
          singlePrice: o.singlePrice,
          doublePrice: o.doublePrice,
        })),
        addons: shop.addons.map((a) => ({
          id: a.id,
          name: a.name,
          price: a.price,
        })),
      });
      onShopUpdated(updated);
      setToast(
        updated.isOnline
          ? 'Shop is now ONLINE and accepting orders'
          : 'Shop switched OFFLINE'
      );
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to toggle shop status');
    }
  };

  const handlePrintNow = async (order: OrderRecord) => {
    setBusyOrderId(order.id);
    try {
      if (order.hasFile) {
        const link = document.createElement('a');
        link.href = getOrderFileUrl(order.id);
        link.download = order.fileName;
        link.target = '_blank';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }

      if (order.status === 'placed') {
        const updated = await updateOrderStatus(order.id, 'printing');
        onOrderUpdated(updated);
      }

      setToast(
        order.hasFile
          ? `Downloading ${order.fileName} for printing (${order.token})`
          : `Moved ${order.token} to Printing`
      );
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to start printing');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleMarkReady = async (order: OrderRecord) => {
    setBusyOrderId(order.id);
    try {
      const updated = await updateOrderStatus(order.id, 'ready');
      onOrderUpdated(updated);
      setToast(`${order.token} marked Ready — moved to Completed`);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to update order');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleSaveCatalog = async () => {
    setSaveError(null);
    if (!draftName.trim()) {
      setSaveError('Shop name is required.');
      return;
    }

    const cleanOptions = draftOptions
      .filter((o) => o.name.trim().length > 0)
      .map((o) => ({
        id: o.id,
        name: o.name.trim(),
        description: o.description.trim(),
        singlePrice: Math.max(0, Number(o.singlePrice) || 0),
        doublePrice: Math.max(0, Number(o.doublePrice) || 0),
      }));

    if (cleanOptions.length === 0) {
      setSaveError('Keep at least one print option.');
      return;
    }

    const cleanAddons = draftAddons
      .filter((a) => a.name.trim().length > 0)
      .map((a) => ({
        id: a.id,
        name: a.name.trim(),
        price: Math.max(0, Number(a.price) || 0),
      }));

    setSavingShop(true);
    try {
      const updated = await updateShop(shop.slug, {
        name: draftName.trim(),
        location: draftLocation.trim(),
        isOnline: shop.isOnline,
        printOptions: cleanOptions,
        addons: cleanAddons,
      });
      onShopUpdated(updated);
      setToast('Live prices & service list updated for all QR scans');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save changes');
    } finally {
      setSavingShop(false);
    }
  };

  const downloadQrPng = () => {
    const canvas = qrCanvasWrapperRef.current?.querySelector('canvas');
    if (!canvas) return;
    const pngUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = `${shop.slug}-qr.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const copyQrLink = async () => {
    try {
      await navigator.clipboard.writeText(permanentQrUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setToast('Copy failed — copy link from input box');
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-5 space-y-5">
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-40 rounded-xl border border-gray-800 bg-gray-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}

      {/* 1. POS Header */}
      <header className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-900 text-white">
            <Printer className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold text-gray-900">
                Print &amp; Pickup POS
              </h1>
              <span className="rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs font-medium text-gray-600">
                {shop.name}
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">{shop.location}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Shop Online Toggle */}
          <button
            type="button"
            onClick={() => void toggleOnlineStatus()}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
              shop.isOnline
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                : 'border-red-200 bg-red-50 text-red-800 hover:bg-red-100'
            }`}
          >
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                shop.isOnline ? 'bg-emerald-600' : 'bg-red-600'
              }`}
            />
            <span>Shop Status: {shop.isOnline ? 'ONLINE' : 'OFFLINE'}</span>
          </button>

          {/* Navigation Tabs */}
          <div className="inline-flex rounded-xl border border-gray-200 bg-gray-100 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('pos')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'pos'
                  ? 'bg-white text-gray-900 shadow-xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Live Queue ({activeOrders.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('setup')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'setup'
                  ? 'bg-white text-gray-900 shadow-xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>QR &amp; Pricing</span>
            </button>
          </div>
        </div>
      </header>

      {/* Metrics Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-gray-200 bg-white p-3.5">
          <p className="text-xs text-gray-500">Waiting in Queue</p>
          <p className="mt-1 text-2xl font-semibold text-gray-900 tabular-nums">
            {stats.placed}
          </p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-3.5">
          <p className="text-xs text-gray-500">Printing Now</p>
          <p className="mt-1 text-2xl font-semibold text-blue-700 tabular-nums">
            {stats.printing}
          </p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-3.5">
          <p className="text-xs text-gray-500">Ready / Completed</p>
          <p className="mt-1 text-2xl font-semibold text-emerald-700 tabular-nums">
            {stats.ready}
          </p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-3.5">
          <p className="text-xs text-gray-500">Total Collected</p>
          <p className="mt-1 text-2xl font-semibold text-gray-900 tabular-nums">
            {formatInr(stats.revenue)}
          </p>
        </div>
      </section>

      {activeTab === 'pos' ? (
        /* 2. LIVE ORDER TABLE / GRID */
        <section className="rounded-2xl border border-gray-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3.5">
            <div>
              <h2 id="pos-queue-heading" className="text-base font-semibold text-gray-900">
                {queueFilter === 'active' ? 'Incoming Print Orders' : 'Completed Orders'}
              </h2>
              <p className="text-xs text-gray-500">
                {queueFilter === 'active'
                  ? 'Click document to inspect, Print Now to download, Mark as Ready when printed'
                  : 'Files auto-cleaned from disk after marking Ready'}
              </p>
            </div>

            <div className="inline-flex rounded-xl border border-gray-200 bg-gray-50 p-1">
              <button
                type="button"
                onClick={() => setQueueFilter('active')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  queueFilter === 'active'
                    ? 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Active ({activeOrders.length})
              </button>
              <button
                type="button"
                onClick={() => setQueueFilter('completed')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  queueFilter === 'completed'
                    ? 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Completed ({completedOrders.length})
              </button>
            </div>
          </div>

          {displayedOrders.length === 0 ? (
            <div className="px-4 py-14 text-center text-sm text-gray-500">
              {queueFilter === 'active'
                ? 'No pending orders right now. New QR orders appear here automatically.'
                : 'No completed orders yet.'}
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="pos-queue-heading"
              className="pos-table-wrapper p-3 sm:p-0"
            >
              <table className="pos-responsive-table w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50 text-xs font-semibold text-gray-600">
                    <th className="py-3 pl-5 pr-3">Token ID</th>
                    <th className="py-3 px-3">Document Name</th>
                    <th className="py-3 px-3">Instructions</th>
                    <th className="py-3 px-3">Total</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 pl-3 pr-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 text-sm">
                  {displayedOrders.map((order) => {
                    const isBusy = busyOrderId === order.id;
                    const addonText =
                      order.addons.length > 0
                        ? ` • ${order.addons.map((a) => a.name).join(', ')}`
                        : '';
                    const instructions = `${order.pageCount} Pages • ${order.printOptionName} • ${
                      order.sides === 'double' ? 'Double-Sided' : 'Single-Sided'
                    } • ${order.copies} ${order.copies > 1 ? 'Copies' : 'Copy'}${addonText}`;

                    return (
                      <tr key={order.id} className="hover:bg-gray-50/70 transition-colors">
                        <td className="py-3.5 sm:pl-5 sm:pr-3 align-top">
                          <div className="font-bold text-gray-900 tabular-nums">
                            {order.token}
                          </div>
                          <div className="text-xs text-gray-500 mt-0.5">
                            {order.customerName} • {formatTimeAgo(order.createdAt)}
                          </div>
                        </td>

                        <td className="py-3.5 sm:px-3 align-top">
                          <button
                            type="button"
                            onClick={() => setPreviewOrder(order)}
                            className="inline-flex items-center gap-1.5 text-left font-medium text-blue-700 hover:text-blue-800 hover:underline min-h-0"
                          >
                            <FileText className="h-4 w-4 shrink-0" />
                            <span className="break-all">{order.fileName}</span>
                          </button>
                          <div className="text-xs text-gray-500 mt-0.5 uppercase">
                            {order.fileExt}
                            {!order.hasFile && ' • cleaned'}
                          </div>
                        </td>

                        <td className="py-3.5 sm:px-3 align-top text-xs text-gray-700 max-w-xs">
                          {instructions}
                        </td>

                        <td className="py-3.5 sm:px-3 align-top font-semibold text-gray-900 tabular-nums">
                          {formatInr(order.totalAmount)}
                        </td>

                        <td className="py-3.5 sm:px-3 align-top">
                          {order.status === 'placed' && (
                            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                              Order Placed
                            </span>
                          )}
                          {order.status === 'printing' && (
                            <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-800">
                              Printing
                            </span>
                          )}
                          {order.status === 'ready' && (
                            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                              Ready
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 sm:pl-3 sm:pr-5 align-top">
                          {order.status !== 'ready' ? (
                            <div className="flex flex-wrap sm:justify-end gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handlePrintNow(order)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors disabled:opacity-50"
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>Print Now</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleMarkReady(order)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Mark as Ready</span>
                              </button>
                            </div>
                          ) : (
                            <div className="sm:text-right text-xs text-gray-500">
                              Completed
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        /* 3. PERMANENT QR SETUP & DYNAMIC PRICE LIST BUILDER */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          {/* Left 2 cols: Shop Info + Dynamic Print Options + Dynamic Add-ons */}
          <div className="lg:col-span-2 space-y-5">
            {/* Shop Identity */}
            <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-gray-700" />
                <h2 className="text-base font-semibold text-gray-900">
                  Shop Details &amp; Pricing Setup
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Shop Name
                  </label>
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-900 focus:border-blue-700 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Counter / Campus Location
                  </label>
                  <input
                    type="text"
                    value={draftLocation}
                    onChange={(e) => setDraftLocation(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-900 focus:border-blue-700 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </section>

            {/* Dynamic Print Options List */}
            <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">
                    Print Types &amp; Per-Page Rates (₹)
                  </h3>
                  <p className="text-xs text-gray-500">
                    Add, edit, or remove print options — updates Student View live
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDraftOptions((prev) => [
                      ...prev,
                      {
                        name: '',
                        description: '',
                        singlePrice: '5',
                        doublePrice: '4',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 hover:bg-gray-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Print Type</span>
                </button>
              </div>

              <div className="space-y-3">
                {draftOptions.map((opt, idx) => (
                  <div
                    key={opt.id ?? `new-opt-${idx}`}
                    className="rounded-xl border border-gray-200 bg-gray-50 p-3.5 space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-gray-600 mb-1">
                          Option Name
                        </label>
                        <input
                          type="text"
                          value={opt.name}
                          placeholder="e.g. Bond Paper B&W"
                          onChange={(e) => {
                            const next = [...draftOptions];
                            next[idx] = { ...next[idx], name: e.target.value };
                            setDraftOptions(next);
                          }}
                          className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-700 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-gray-600 mb-1">
                          Short Description
                        </label>
                        <input
                          type="text"
                          value={opt.description}
                          placeholder="e.g. 90 GSM executive sheet"
                          onChange={(e) => {
                            const next = [...draftOptions];
                            next[idx] = { ...next[idx], description: e.target.value };
                            setDraftOptions(next);
                          }}
                          className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-700 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-end justify-between gap-2.5">
                      <div className="flex items-center gap-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 mb-1">
                            Single-Sided (₹/pg)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={opt.singlePrice}
                            onChange={(e) => {
                              const next = [...draftOptions];
                              next[idx] = { ...next[idx], singlePrice: e.target.value };
                              setDraftOptions(next);
                            }}
                            className="w-28 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 tabular-nums focus:border-blue-700 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 mb-1">
                            Double-Sided (₹/pg)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={opt.doublePrice}
                            onChange={(e) => {
                              const next = [...draftOptions];
                              next[idx] = { ...next[idx], doublePrice: e.target.value };
                              setDraftOptions(next);
                            }}
                            className="w-28 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 tabular-nums focus:border-blue-700 focus:outline-none"
                          />
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={draftOptions.length <= 1}
                        onClick={() =>
                          setDraftOptions((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Dynamic Add-ons / Extras List */}
            <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">
                    Finishing &amp; Add-on Services (₹)
                  </h3>
                  <p className="text-xs text-gray-500">
                    Add or remove binding, stapling, lamination, folders
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDraftAddons((prev) => [...prev, { name: '', price: '20' }])
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 hover:bg-gray-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Extra</span>
                </button>
              </div>

              {draftAddons.length === 0 ? (
                <p className="text-xs text-gray-500 py-2">
                  No extras configured. Click "Add Extra" to offer binding or folders.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {draftAddons.map((addon, idx) => (
                    <div
                      key={addon.id ?? `new-add-${idx}`}
                      className="flex flex-wrap items-center gap-2.5 rounded-xl border border-gray-200 bg-gray-50 p-3"
                    >
                      <input
                        type="text"
                        value={addon.name}
                        placeholder="e.g. Lamination"
                        onChange={(e) => {
                          const next = [...draftAddons];
                          next[idx] = { ...next[idx], name: e.target.value };
                          setDraftAddons(next);
                        }}
                        className="flex-1 min-w-[10rem] rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-700 focus:outline-none"
                      />
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-gray-500">₹</span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={addon.price}
                          onChange={(e) => {
                            const next = [...draftAddons];
                            next[idx] = { ...next[idx], price: e.target.value };
                            setDraftAddons(next);
                          }}
                          className="w-24 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 tabular-nums focus:border-blue-700 focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftAddons((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Remove ${addon.name || 'add-on'}`}
                        className="inline-flex items-center justify-center rounded-lg border border-gray-200 bg-white p-2 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {saveError && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {saveError}
                </p>
              )}

              <button
                type="button"
                disabled={savingShop}
                onClick={() => void handleSaveCatalog()}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>{savingShop ? 'Saving...' : 'Save Prices & Update Live QR'}</span>
              </button>
            </section>
          </div>

          {/* Right Col: Permanent Single Shop QR Card */}
          <aside className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
            <div>
              <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                Permanent Counter QR
              </span>
              <h3 className="mt-2 text-base font-semibold text-gray-900">
                {shop.name}
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Same QR for all students. Price edits reflect automatically.
              </p>
            </div>

            <div
              ref={qrCanvasWrapperRef}
              className="flex flex-col items-center justify-center rounded-2xl border border-gray-200 bg-gray-50 p-5"
            >
              <div className="rounded-xl bg-white p-3 border border-gray-200 shadow-xs">
                <QRCodeCanvas
                  value={permanentQrUrl}
                  size={196}
                  level="M"
                  includeMargin={false}
                />
              </div>
              <p className="mt-3 text-xs font-medium text-gray-700">
                Scan to Print &amp; Pickup
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-gray-600 mb-1">
                QR Host URL (LAN IP or Domain)
              </label>
              <input
                type="text"
                value={qrBaseUrl}
                onChange={(e) => setQrBaseUrl(e.target.value)}
                className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-800 focus:border-blue-700 focus:bg-white focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-gray-500 break-all">
                Target: <span className="font-mono text-gray-700">{permanentQrUrl}</span>
              </p>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={downloadQrPng}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gray-900 py-2.5 text-xs font-semibold text-white hover:bg-black"
              >
                <Download className="h-4 w-4" />
                <span>Download QR Standee (PNG)</span>
              </button>

              <button
                type="button"
                onClick={() => void copyQrLink()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white py-2.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                <Copy className="h-4 w-4" />
                <span>{copiedLink ? 'Link Copied' : 'Copy Direct QR Link'}</span>
              </button>

              <button
                type="button"
                onClick={onOpenStudentQrPreview}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 py-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              >
                <ExternalLink className="h-4 w-4" />
                <span>Test Student QR Popup View</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Order Document Preview Modal */}
      {previewOrder && (
        <DocumentPreviewModal
          open={Boolean(previewOrder)}
          onClose={() => setPreviewOrder(null)}
          title={previewOrder.fileName}
          subtitle={`${previewOrder.token} • ${previewOrder.pageCount} pages • ${previewOrder.customerName}`}
          fileExt={previewOrder.fileExt}
          source={previewOrder.hasFile ? getOrderFileUrl(previewOrder.id) : null}
          downloadName={previewOrder.fileName}
          printButtonLabel={
            previewOrder.status === 'placed' ? 'Print Now' : 'Download to Print'
          }
          onPrintAction={
            previewOrder.status !== 'ready'
              ? () => {
                  const target = previewOrder;
                  setPreviewOrder(null);
                  void handlePrintNow(target);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
