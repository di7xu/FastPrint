import { useEffect, useState } from 'react';
import { Loader2, Printer, QrCode } from 'lucide-react';
import type { NetworkInfo, OrderRecord, ShopConfig } from './types';
import {
  apiUrl,
  fetchNetworkInfo,
  fetchOrder,
  fetchOrders,
  fetchShop,
  fetchShops,
} from './services/api';
import { StudentView } from './components/StudentView';
import { ShopOwnerView } from './components/ShopOwnerView';
import { ShopSetupWizard } from './components/ShopSetupWizard';

type AppRoute =
  | { kind: 'student'; shopSlug: string }
  | { kind: 'owner'; shopSlug?: string }
  | { kind: 'qr_prompt' };

function isDesktopApp(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function resolveRoute(): AppRoute {
  const path = window.location.pathname;
  if (path.startsWith('/s/')) {
    const slug = decodeURIComponent(path.slice(3).split('/')[0] || '');
    if (slug) {
      return { kind: 'student', shopSlug: slug };
    }
  }
  if (path.startsWith('/owner') || isDesktopApp()) {
    return { kind: 'owner' };
  }
  return { kind: 'qr_prompt' };
}

export default function App() {
  const [route] = useState<AppRoute>(resolveRoute);
  const [shop, setShop] = useState<ShopConfig | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [activeStudentOrder, setActiveStudentOrder] = useState<OrderRecord | null>(null);
  const [loading, setLoading] = useState(route.kind !== 'qr_prompt');
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (route.kind === 'qr_prompt') return;
    let cancelled = false;

    async function loadInitial() {
      setLoading(true);
      setLoadError(null);
      try {
        if (route.kind === 'student') {
          const shopData = await fetchShop(route.shopSlug);
          if (cancelled) return;
          setShop(shopData);

          const savedOrderId = sessionStorage.getItem(
            `pp_active_order_${route.shopSlug}`
          );
          if (savedOrderId) {
            try {
              const ticket = await fetchOrder(savedOrderId);
              if (!cancelled) {
                setActiveStudentOrder(ticket);
              }
            } catch {
              sessionStorage.removeItem(`pp_active_order_${route.shopSlug}`);
            }
          }
        } else {
          const [shopsList, netData] = await Promise.all([
            fetchShops(),
            fetchNetworkInfo().catch(() => null),
          ]);
          if (cancelled) return;
          setNetworkInfo(netData);

          if (shopsList.length === 0) {
            setNeedsSetup(true);
            setShop(null);
          } else {
            const active = shopsList[0];
            setShop(active);
            setNeedsSetup(false);
            const ordersData = await fetchOrders(active.slug);
            if (!cancelled) {
              setOrders(ordersData);
            }
          }
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Unable to connect right now. Please try again.'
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
  }, [route]);

  // Live updates via SSE once active shop is loaded
  useEffect(() => {
    if (!shop?.slug) return;
    const slug = shop.slug;
    const source = new EventSource(apiUrl(`/api/events/${encodeURIComponent(slug)}`));

    source.addEventListener('shop_updated', (ev) => {
      try {
        const updatedShop = JSON.parse((ev as MessageEvent).data) as ShopConfig;
        setShop(updatedShop);
      } catch {
        // ignore malformed payload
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
        // ignore malformed payload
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
        // ignore malformed payload
      }
    });

    return () => {
      source.close();
    };
  }, [shop?.slug]);

  if (route.kind === 'qr_prompt') {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-gray-50 px-4">
        <div className="w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-6 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-700 text-white">
            <QrCode className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold text-gray-900">Print &amp; Pickup</h1>
          <p className="text-sm text-gray-600">
            Scan a print shop&apos;s counter QR code with your phone camera to upload your
            document and get a pickup token.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-3 bg-gray-50 px-4">
        <Loader2 className="h-7 w-7 animate-spin text-blue-700" />
        <p className="text-sm font-medium text-gray-600">Opening Print &amp; Pickup...</p>
      </div>
    );
  }

  if (route.kind === 'owner' && needsSetup) {
    return (
      <ShopSetupWizard
        onCompleted={(createdShop) => {
          setShop(createdShop);
          setNeedsSetup(false);
          setOrders([]);
        }}
      />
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
          Please check the shop QR code and try scanning again.
        </p>
      </div>
    );
  }

  if (route.kind === 'student') {
    return (
      <div className="min-h-dvh bg-gray-50">
        <StudentView
          shop={shop}
          activeOrder={activeStudentOrder}
          qrEntryMode={true}
          onOrderCreated={(order) => {
            sessionStorage.setItem(`pp_active_order_${shop.slug}`, order.id);
            setActiveStudentOrder(order);
          }}
          onResetOrder={() => {
            sessionStorage.removeItem(`pp_active_order_${shop.slug}`);
            setActiveStudentOrder(null);
          }}
        />
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-gray-50">
      <ShopOwnerView
        shop={shop}
        orders={orders}
        networkInfo={networkInfo}
        onShopUpdated={(updated) => setShop(updated)}
        onOrderUpdated={(updated) =>
          setOrders((prev) =>
            prev.map((o) => (o.id === updated.id ? updated : o))
          )
        }
      />
    </div>
  );
}
