import { useEffect, useState } from 'react';
import { Loader2, Printer, QrCode, Smartphone, Store } from 'lucide-react';
import type { NetworkInfo, OrderRecord, ShopConfig } from './types';
import { apiUrl, fetchNetworkInfo, fetchOrder, fetchOrders, fetchShop } from './services/api';
import { StudentView } from './components/StudentView';
import { ShopOwnerView } from './components/ShopOwnerView';

const DEFAULT_SHOP_SLUG = 'central-library-xerox';

function parseRoute(): { mode: 'student' | 'owner'; shopSlug: string; isQrEntry: boolean } {
  const path = window.location.pathname;
  if (path.startsWith('/s/')) {
    const slug = decodeURIComponent(path.slice(3).split('/')[0] || DEFAULT_SHOP_SLUG);
    return { mode: 'student', shopSlug: slug, isQrEntry: true };
  }
  if (path.startsWith('/owner')) {
    return { mode: 'owner', shopSlug: DEFAULT_SHOP_SLUG, isQrEntry: false };
  }
  return { mode: 'student', shopSlug: DEFAULT_SHOP_SLUG, isQrEntry: false };
}

export default function App() {
  const initialRoute = parseRoute();
  const [viewMode, setViewMode] = useState<'student' | 'owner'>(initialRoute.mode);
  const [shopSlug] = useState<string>(initialRoute.shopSlug);
  const [qrEntryFlag, setQrEntryFlag] = useState<boolean>(initialRoute.isQrEntry);

  const [shop, setShop] = useState<ShopConfig | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [activeStudentOrder, setActiveStudentOrder] = useState<OrderRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Load initial shop config, orders, and persisted student ticket
  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      setLoading(true);
      setLoadError(null);
      try {
        const [shopData, ordersData, netData] = await Promise.all([
          fetchShop(shopSlug),
          fetchOrders(shopSlug),
          fetchNetworkInfo().catch(() => null),
        ]);
        if (cancelled) return;
        setShop(shopData);
        setOrders(ordersData);
        setNetworkInfo(netData);

        const savedOrderId = sessionStorage.getItem(`pp_active_order_${shopSlug}`);
        if (savedOrderId) {
          try {
            const ticket = await fetchOrder(savedOrderId);
            if (!cancelled) {
              setActiveStudentOrder(ticket);
            }
          } catch {
            sessionStorage.removeItem(`pp_active_order_${shopSlug}`);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : 'Unable to connect to Print & Pickup server'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [shopSlug]);

  // Real-time SSE sync between Student Phone & Shop Owner POS
  useEffect(() => {
    const source = new EventSource(apiUrl(`/api/events/${encodeURIComponent(shopSlug)}`));

    source.addEventListener('shop_updated', (ev) => {
      try {
        const updatedShop = JSON.parse((ev as MessageEvent).data) as ShopConfig;
        setShop(updatedShop);
      } catch {
        // ignore malformed event
      }
    });

    source.addEventListener('order_created', (ev) => {
      try {
        const created = JSON.parse((ev as MessageEvent).data) as OrderRecord;
        setOrders((prev) => {
          if (prev.some((o) => o.id === created.id)) return prev;
          return [created, ...prev];
        });
      } catch {
        // ignore malformed event
      }
    });

    source.addEventListener('order_updated', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as OrderRecord;
        setOrders((prev) =>
          prev.map((o) => (o.id === updated.id ? updated : o))
        );
        setActiveStudentOrder((prev) =>
          prev && prev.id === updated.id ? updated : prev
        );
      } catch {
        // ignore malformed event
      }
    });

    return () => {
      source.close();
    };
  }, [shopSlug]);

  const switchMode = (nextMode: 'student' | 'owner', triggerQrPopup = false) => {
    setQrEntryFlag(triggerQrPopup);
    setViewMode(nextMode);
    const targetPath =
      nextMode === 'owner'
        ? '/owner'
        : triggerQrPopup
          ? `/s/${encodeURIComponent(shopSlug)}`
          : '/';
    window.history.replaceState(null, '', targetPath);
  };

  if (loading) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-3 bg-gray-50 px-4">
        <Loader2 className="h-7 w-7 animate-spin text-blue-700" />
        <p className="text-sm font-medium text-gray-600">Loading Print &amp; Pickup...</p>
      </div>
    );
  }

  if (loadError || !shop) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-3 bg-gray-50 px-4 text-center">
        <Printer className="h-8 w-8 text-gray-400" />
        <h1 className="text-base font-semibold text-gray-900">
          {loadError || 'Shop not found'}
        </h1>
        <p className="text-xs text-gray-500 max-w-sm">
          Ensure the Print &amp; Pickup Rust backend server is running.
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-gray-50">
      {/* Top Switcher Bar (Hidden when opened via direct QR scan unless user wants to switch) */}
      <nav
        aria-label="View Switcher"
        className="sticky top-0 z-30 border-b border-gray-200 bg-white/95 backdrop-blur-xs"
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:px-4">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-gray-900 truncate">
              Print &amp; Pickup
            </span>
            {qrEntryFlag && viewMode === 'student' && (
              <span className="hidden sm:inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                <QrCode className="h-3 w-3" />
                QR Session
              </span>
            )}
          </div>

          <div className="inline-flex rounded-xl border border-gray-200 bg-gray-100 p-0.5">
            <button
              type="button"
              onClick={() => switchMode('student', false)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'student'
                  ? 'bg-white text-gray-900 shadow-xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>Student View</span>
            </button>
            <button
              type="button"
              onClick={() => switchMode('owner', false)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'owner'
                  ? 'bg-white text-gray-900 shadow-xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Store className="h-3.5 w-3.5" />
              <span>Shop Owner POS</span>
            </button>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      {viewMode === 'student' ? (
        <StudentView
          key={qrEntryFlag ? 'qr-session' : 'std-session'}
          shop={shop}
          activeOrder={activeStudentOrder}
          qrEntryMode={qrEntryFlag}
          onOrderCreated={(order) => {
            sessionStorage.setItem(`pp_active_order_${shopSlug}`, order.id);
            setActiveStudentOrder(order);
            setOrders((prev) =>
              prev.some((o) => o.id === order.id) ? prev : [order, ...prev]
            );
          }}
          onResetOrder={() => {
            sessionStorage.removeItem(`pp_active_order_${shopSlug}`);
            setActiveStudentOrder(null);
          }}
        />
      ) : (
        <ShopOwnerView
          shop={shop}
          orders={orders}
          networkInfo={networkInfo}
          onShopUpdated={(updated) => setShop(updated)}
          onOrderUpdated={(updated) => {
            setOrders((prev) =>
              prev.map((o) => (o.id === updated.id ? updated : o))
            );
            setActiveStudentOrder((prev) =>
              prev && prev.id === updated.id ? updated : prev
            );
          }}
          onOpenStudentQrPreview={() => switchMode('student', true)}
        />
      )}
    </div>
  );
}
