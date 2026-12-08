import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  FileText,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  NetworkInfo,
  OrderRecord,
  ShopConfig,
  ShopPaymentMode,
  UpdateCheckResult,
  WindowsPrinter,
} from '../types';
import {
  checkAppUpdate,
  fetchPrinters,
  getOrderFileUrl,
  markOrderCounterPaid,
  updateOrderStatus,
  updateShop,
} from '../services/api';
import { formatInr, formatTimeAgo } from '../utils/formatters';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { PaymentSetupFields } from './PaymentSetupFields';
import { PrintSettingsModal } from './PrintSettingsModal';
import { UpdateModal } from './UpdateModal';

interface ShopOwnerViewProps {
  shop: ShopConfig;
  orders: OrderRecord[];
  networkInfo: NetworkInfo | null;
  onShopUpdated: (next: ShopConfig) => void;
  onOrderUpdated: (next: OrderRecord) => void;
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
}: ShopOwnerViewProps) {
  const [activeTab, setActiveTab] = useState<'orders' | 'setup'>('orders');
  const [queueFilter, setQueueFilter] = useState<'active' | 'completed'>('active');

  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [previewOrder, setPreviewOrder] = useState<OrderRecord | null>(null);
  const [printOrderTarget, setPrintOrderTarget] = useState<OrderRecord | null>(null);
  const [printers, setPrinters] = useState<WindowsPrinter[]>([]);
  const [defaultPrinter, setDefaultPrinter] = useState<string>(
    () => localStorage.getItem('fp_default_printer') || ''
  );
  const [updateStatus, setUpdateStatus] = useState<UpdateCheckResult | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);

  useEffect(() => {
    checkAppUpdate()
      .then((res) => setUpdateStatus(res))
      .catch(() => {});
  }, []);

  const [draftName, setDraftName] = useState(shop.name);
  const [draftLocation, setDraftLocation] = useState(shop.location);
  const [draftPaymentMode, setDraftPaymentMode] = useState<ShopPaymentMode>(shop.paymentMode);
  const [draftUpiId, setDraftUpiId] = useState(shop.upiId);
  const [draftAccountId, setDraftAccountId] = useState(shop.razorpayAccountId);
  const [draftKeyId, setDraftKeyId] = useState(shop.razorpayKeyId);
  const [draftKeySecret, setDraftKeySecret] = useState('');
  const [draftOptions, setDraftOptions] = useState<DraftPrintOption[]>([]);
  const [draftAddons, setDraftAddons] = useState<DraftAddon[]>([]);
  const [savingShop, setSavingShop] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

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

  useEffect(() => {
    setDraftName(shop.name);
    setDraftLocation(shop.location);
    setDraftPaymentMode(shop.paymentMode);
    setDraftUpiId(shop.upiId);
    setDraftAccountId(shop.razorpayAccountId);
    setDraftKeyId(shop.razorpayKeyId);
    setDraftKeySecret('');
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

  const refreshPrinters = async () => {
    try {
      const list = await fetchPrinters();
      setPrinters(list);
      if (!defaultPrinter && list.length > 0) {
        const osDef = list.find((p) => p.isDefault)?.name || list[0].name;
        setDefaultPrinter(osDef);
        localStorage.setItem('fp_default_printer', osDef);
      }
    } catch {
      // ignore if printer discovery unavailable
    }
  };

  useEffect(() => {
    void refreshPrinters();
  }, []);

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
    const paidOnlineRevenue = orders
      .filter((o) => o.paymentStatus === 'paid')
      .reduce((s, o) => s + o.totalAmount, 0);
    return { placed, printing, ready, revenue, paidOnlineRevenue };
  }, [orders]);

  const permanentQrUrl = `${qrBaseUrl.replace(/\/+$/, '')}/s/${shop.slug}`;

  const toggleOnlineStatus = async () => {
    try {
      const updated = await updateShop(shop.slug, {
        name: shop.name,
        location: shop.location,
        isOnline: !shop.isOnline,
        paymentMode: shop.paymentMode,
        upiId: shop.upiId,
        razorpayAccountId: shop.razorpayAccountId,
        razorpayKeyId: shop.razorpayKeyId,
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
          ? 'Shop is now OPEN for orders'
          : 'Shop is now CLOSED'
      );
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Unable to update shop status');
    }
  };

  const handlePrintNow = (order: OrderRecord) => {
    if (!order.hasFile) {
      setToast('Document is no longer stored for this order.');
      return;
    }
    setPrintOrderTarget(order);
  };

  const handleMarkReady = async (order: OrderRecord) => {
    setBusyOrderId(order.id);
    try {
      const updated = await updateOrderStatus(order.id, 'ready');
      onOrderUpdated(updated);
      setToast(`${order.token} is Ready for Pickup`);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Unable to update order');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleMarkPaid = async (order: OrderRecord) => {
    setBusyOrderId(order.id);
    try {
      const updated = await markOrderCounterPaid(order.id);
      onOrderUpdated(updated);
      setToast(`Payment marked collected for ${order.token}`);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Unable to mark payment collected');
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

    if (draftKeyId.trim() && !draftKeySecret.trim() && !shop.hasKeySecret) {
      setSaveError('Please enter both your Merchant Key ID and Key Secret.');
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
      setSaveError('Please keep at least one print option.');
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
        paymentMode: draftPaymentMode,
        upiId: draftUpiId.trim(),
        razorpayAccountId: draftAccountId.trim(),
        razorpayKeyId: draftKeyId.trim(),
        ...(draftKeySecret.trim() ? { razorpayKeySecret: draftKeySecret.trim() } : {}),
        printOptions: cleanOptions,
        addons: cleanAddons,
      });
      onShopUpdated(updated);
      setDraftKeySecret('');
      setToast('Shop payment, rates and details saved');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save changes');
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
      setToast('Copy failed — please copy the address manually');
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-5 space-y-5">
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-40 rounded-xl border border-gray-800 bg-gray-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}

      {/* Header */}
      <header className="glass-bar sticky top-3 z-30 flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="glass-btn-dark flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
            <Printer className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold text-gray-900">
                Print &amp; Pickup
              </h1>
              <span className="rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs font-medium text-gray-600">
                {shop.name}
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">{shop.location}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowUpdateModal(true)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${
              updateStatus?.updateAvailable
                ? 'glass-btn border-amber-300/70 text-amber-900'
                : 'glass-btn text-gray-800'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-teal-700" />
            <span>
              {updateStatus?.updateAvailable
                ? `Update Ready (v${updateStatus.latestVersion})`
                : `v${updateStatus?.currentVersion || '0.1.0'}`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void toggleOnlineStatus()}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold ${
              shop.isOnline
                ? 'glass-btn-emerald text-emerald-900'
                : 'glass-btn-danger text-red-900'
            }`}
          >
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                shop.isOnline ? 'bg-emerald-600' : 'bg-red-600'
              }`}
            />
            <span>Shop Status: {shop.isOnline ? 'OPEN' : 'CLOSED'}</span>
          </button>

          <div className="glass-menu inline-flex rounded-xl p-1">
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                activeTab === 'orders' ? 'glass-btn text-gray-900' : 'glass-nav-item'
              }`}
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Orders ({activeOrders.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('setup')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                activeTab === 'setup' ? 'glass-btn text-gray-900' : 'glass-nav-item'
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>Counter QR &amp; Rates</span>
            </button>
          </div>
        </div>
      </header>

      {/* Metrics */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-gray-200 bg-white p-3.5">
          <p className="text-xs text-gray-500">Waiting</p>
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
          <p className="text-xs text-gray-500">Ready for Pickup</p>
          <p className="mt-1 text-2xl font-semibold text-emerald-700 tabular-nums">
            {stats.ready}
          </p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-gray-500">Total Collected</p>
            <button
              type="button"
              onClick={() => setActiveTab('setup')}
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors min-h-0 ${
                shop.onlinePaymentReady
                  ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              {shop.onlinePaymentReady ? 'Online Pay On' : 'Setup Online Pay'}
            </button>
          </div>
          <p className="mt-1 text-2xl font-semibold text-gray-900 tabular-nums">
            {formatInr(stats.revenue)}
          </p>
          {stats.paidOnlineRevenue > 0 && (
            <p className="mt-0.5 text-[11px] text-emerald-700 tabular-nums">
              {formatInr(stats.paidOnlineRevenue)} received online
            </p>
          )}
        </div>
      </section>

      {activeTab === 'orders' ? (
        <section className="rounded-2xl border border-gray-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3.5">
            <div>
              <h2 id="orders-heading" className="text-base font-semibold text-gray-900">
                {queueFilter === 'active' ? 'Incoming Print Orders' : 'Completed Orders'}
              </h2>
              <p className="text-xs text-gray-500">
                {queueFilter === 'active'
                  ? 'Click any document name to preview, Print Now to download, and Mark as Ready when finished'
                  : 'Completed documents are removed automatically after pickup'}
              </p>
            </div>

            <div className="glass-menu inline-flex rounded-xl p-1">
              <button
                type="button"
                onClick={() => setQueueFilter('active')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  queueFilter === 'active' ? 'glass-btn text-gray-900' : 'glass-nav-item'
                }`}
              >
                Active ({activeOrders.length})
              </button>
              <button
                type="button"
                onClick={() => setQueueFilter('completed')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  queueFilter === 'completed' ? 'glass-btn text-gray-900' : 'glass-nav-item'
                }`}
              >
                Completed ({completedOrders.length})
              </button>
            </div>
          </div>

          {displayedOrders.length === 0 ? (
            <div className="px-4 py-14 text-center space-y-3">
              <p className="text-sm font-medium text-gray-700">
                {queueFilter === 'active'
                  ? 'No active print orders yet.'
                  : 'No completed orders yet.'}
              </p>
              {queueFilter === 'active' && (
                <div>
                  <p className="text-xs text-gray-500 mb-3">
                    Customers can scan your counter QR code to upload documents directly here.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('setup')}
                    className="glass-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-gray-800"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>Show Counter QR Code</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="orders-heading"
              className="pos-table-wrapper p-3 sm:p-0"
            >
              <table className="pos-responsive-table w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50 text-xs font-semibold text-gray-600">
                    <th className="py-3 pl-5 pr-3">Token</th>
                    <th className="py-3 px-3">Document</th>
                    <th className="py-3 px-3">Print Details</th>
                    <th className="py-3 px-3">Amount</th>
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
                            {!order.hasFile && ' • Printed'}
                          </div>
                        </td>

                        <td className="py-3.5 sm:px-3 align-top text-xs text-gray-700 max-w-xs">
                          {instructions}
                        </td>

                        <td className="py-3.5 sm:px-3 align-top font-semibold text-gray-900 tabular-nums">
                          <div>{formatInr(order.totalAmount)}</div>
                          <div className="mt-1">
                            {order.paymentStatus === 'paid' ? (
                              <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                Paid Online
                              </span>
                            ) : order.paymentStatus === 'counter_paid' ? (
                              <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                                Paid at Counter
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                                Collect at Counter
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 sm:px-3 align-top">
                          {order.status === 'placed' && (
                            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                              New Order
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
                          <div className="flex flex-wrap sm:justify-end gap-2">
                            {order.paymentStatus === 'counter_pending' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleMarkPaid(order)}
                                className="glass-btn inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-semibold text-gray-800 disabled:opacity-50"
                              >
                                <CreditCard className="h-3.5 w-3.5" />
                                <span>Mark Paid</span>
                              </button>
                            )}

                            {order.status !== 'ready' ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handlePrintNow(order)}
                                  className="glass-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50"
                                >
                                  <Printer className="h-3.5 w-3.5" />
                                  <span>Print Now</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleMarkReady(order)}
                                  className="glass-btn-emerald inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-emerald-900 disabled:opacity-50"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>Mark as Ready</span>
                                </button>
                              </>
                            ) : (
                              <span className="inline-flex items-center text-xs text-gray-500 py-2">
                                Ready for pickup
                              </span>
                            )}
                          </div>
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
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <div className="lg:col-span-2 space-y-5">
            <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-gray-700" />
                <h2 className="text-base font-semibold text-gray-900">
                  Shop Details &amp; Pricing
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
                    Shop Location
                  </label>
                  <input
                    type="text"
                    value={draftLocation}
                    onChange={(e) => setDraftLocation(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-900 focus:border-blue-700 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-gray-100">
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="default-printer-select"
                    className="text-xs font-medium text-gray-700"
                  >
                    Default Shop Printer
                  </label>
                  <button
                    type="button"
                    onClick={() => void refreshPrinters()}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 min-h-0"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Refresh</span>
                  </button>
                </div>
                <select
                  id="default-printer-select"
                  value={defaultPrinter}
                  onChange={(e) => {
                    setDefaultPrinter(e.target.value);
                    localStorage.setItem('fp_default_printer', e.target.value);
                    setToast(`Default printer set to ${e.target.value}`);
                  }}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-900 focus:border-blue-700 focus:bg-white focus:outline-none"
                >
                  {printers.length === 0 ? (
                    <option value="">No printers detected</option>
                  ) : (
                    printers.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.name}
                        {p.isDefault ? ' (System Default)' : ''}
                        {p.isOffline ? ' (Offline)' : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </section>

            <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-gray-700" />
                  <div>
                    <h2 className="text-base font-semibold text-gray-900">
                      Payment &amp; Bank Payout
                    </h2>
                    <p className="text-xs text-gray-500">
                      Linked directly to your single Counter QR — set up once
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                    shop.onlinePaymentReady
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {shop.onlinePaymentReady ? 'Online Checkout Active' : 'Counter Pay Only'}
                </span>
              </div>

              <PaymentSetupFields
                paymentMode={draftPaymentMode}
                upiId={draftUpiId}
                linkedAccountId={draftAccountId}
                merchantKeyId={draftKeyId}
                merchantSecret={draftKeySecret}
                hasSavedSecret={shop.hasKeySecret}
                onlineReady={shop.onlinePaymentReady}
                onPaymentModeChange={setDraftPaymentMode}
                onUpiIdChange={setDraftUpiId}
                onLinkedAccountIdChange={setDraftAccountId}
                onMerchantKeyIdChange={setDraftKeyId}
                onMerchantSecretChange={setDraftKeySecret}
              />
            </section>

            <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">
                    Print Options &amp; Rates (₹)
                  </h3>
                  <p className="text-xs text-gray-500">
                    Add, edit, or remove print types — customers see updates immediately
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
                        singlePrice: '',
                        doublePrice: '',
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
                          placeholder="Enter print type"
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
                          Paper Note
                        </label>
                        <input
                          type="text"
                          value={opt.description}
                          placeholder="Short description"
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

            <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">
                    Finishing &amp; Extras (₹)
                  </h3>
                  <p className="text-xs text-gray-500">
                    Add or remove binding, stapling, lamination, or folders
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDraftAddons((prev) => [...prev, { name: '', price: '' }])
                  }
                  className="glass-btn inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-gray-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Extra</span>
                </button>
              </div>

              {draftAddons.length === 0 ? (
                <p className="text-xs text-gray-500 py-2">
                  No extras added. Click &quot;Add Extra&quot; to add services like binding or lamination.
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
                        placeholder="Service name"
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
                        aria-label={`Remove ${addon.name || 'extra'}`}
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
                className="glass-btn-primary inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>{savingShop ? 'Saving...' : 'Save Settings & Update QR'}</span>
              </button>
            </section>
          </div>

          <aside className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
            <div>
              <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                Counter QR Code
              </span>
              <h3 className="mt-2 text-base font-semibold text-gray-900">
                {shop.name}
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Customers scan this same QR code every time. Price changes update automatically.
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
                Shop Address
              </label>
              <input
                type="text"
                value={qrBaseUrl}
                onChange={(e) => setQrBaseUrl(e.target.value)}
                className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-800 focus:border-blue-700 focus:bg-white focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-gray-500 break-all">
                {permanentQrUrl}
              </p>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={downloadQrPng}
                className="glass-btn-dark flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold"
              >
                <Download className="h-4 w-4" />
                <span>Download QR Poster (PNG)</span>
              </button>

              <button
                type="button"
                onClick={() => void copyQrLink()}
                className="glass-btn flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold text-gray-700"
              >
                <Copy className="h-4 w-4" />
                <span>{copiedLink ? 'Copied' : 'Copy Shop Link'}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {previewOrder && (
        <DocumentPreviewModal
          open={Boolean(previewOrder)}
          onClose={() => setPreviewOrder(null)}
          title={previewOrder.fileName}
          subtitle={`${previewOrder.token} • ${previewOrder.pageCount} pages • ${previewOrder.customerName}`}
          fileExt={previewOrder.fileExt}
          source={previewOrder.hasFile ? getOrderFileUrl(previewOrder.id) : null}
          downloadName={previewOrder.fileName}
          printButtonLabel="Print Now"
          onPrintAction={
            previewOrder.status !== 'ready' && previewOrder.hasFile
              ? () => {
                  const target = previewOrder;
                  setPreviewOrder(null);
                  handlePrintNow(target);
                }
              : undefined
          }
        />
      )}

      <PrintSettingsModal
        order={printOrderTarget}
        defaultPrinterName={defaultPrinter}
        onDefaultPrinterChange={(name) => {
          setDefaultPrinter(name);
          localStorage.setItem('fp_default_printer', name);
        }}
        onClose={() => setPrintOrderTarget(null)}
        onPrinted={(updatedOrder, msg) => {
          onOrderUpdated(updatedOrder);
          setToast(msg);
        }}
      />

      {showUpdateModal && (
        <UpdateModal
          initialStatus={updateStatus}
          onStatusChange={setUpdateStatus}
          onClose={() => setShowUpdateModal(false)}
        />
      )}
    </div>
  );
}
