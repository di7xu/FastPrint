import type { NetworkInfo, OrderRecord, OrderStatus, ShopConfig } from '../types';

export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export interface UpdateShopInput {
  name: string;
  location: string;
  isOnline: boolean;
  printOptions: Array<{
    id?: string;
    name: string;
    description: string;
    singlePrice: number;
    doublePrice: number;
  }>;
  addons: Array<{
    id?: string;
    name: string;
    price: number;
  }>;
}

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error) message = errBody.error;
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export async function fetchNetworkInfo(): Promise<NetworkInfo> {
  const res = await fetch(apiUrl('/api/network-info'));
  return handleJson<NetworkInfo>(res);
}

export async function fetchShops(): Promise<ShopConfig[]> {
  const res = await fetch(apiUrl('/api/shops'));
  return handleJson<ShopConfig[]>(res);
}

export async function fetchShop(slug: string): Promise<ShopConfig> {
  const res = await fetch(apiUrl(`/api/shops/${encodeURIComponent(slug)}`));
  return handleJson<ShopConfig>(res);
}

export async function updateShop(slug: string, payload: UpdateShopInput): Promise<ShopConfig> {
  const res = await fetch(apiUrl(`/api/shops/${encodeURIComponent(slug)}`), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<ShopConfig>(res);
}

export async function fetchOrders(slug: string): Promise<OrderRecord[]> {
  const res = await fetch(apiUrl(`/api/shops/${encodeURIComponent(slug)}/orders`));
  return handleJson<OrderRecord[]>(res);
}

export async function fetchOrder(orderId: string): Promise<OrderRecord> {
  const res = await fetch(apiUrl(`/api/orders/${encodeURIComponent(orderId)}`));
  return handleJson<OrderRecord>(res);
}

export async function createOrderWithFile(params: {
  shopSlug: string;
  file: File;
  customerName: string;
  printOptionId: string;
  sides: 'single' | 'double';
  copies: number;
  pageCount: number;
  addonIds: string[];
}): Promise<OrderRecord> {
  const form = new FormData();
  form.append('file', params.file);
  form.append('customerName', params.customerName);
  form.append('printOptionId', params.printOptionId);
  form.append('sides', params.sides);
  form.append('copies', String(params.copies));
  form.append('pageCount', String(params.pageCount));
  form.append('addonIds', JSON.stringify(params.addonIds));

  const res = await fetch(apiUrl(`/api/shops/${encodeURIComponent(params.shopSlug)}/orders`), {
    method: 'POST',
    body: form,
  });
  return handleJson<OrderRecord>(res);
}

export async function updateOrderStatus(
  orderId: string,
  status: OrderStatus
): Promise<OrderRecord> {
  const res = await fetch(apiUrl(`/api/orders/${encodeURIComponent(orderId)}/status`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  return handleJson<OrderRecord>(res);
}

export function getOrderFileUrl(orderId: string): string {
  return apiUrl(`/api/files/${encodeURIComponent(orderId)}`);
}
