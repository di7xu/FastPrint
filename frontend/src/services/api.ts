import type {
  DownloadUpdateResult,
  NetworkInfo,
  OrderRecord,
  OrderStatus,
  PaymentSessionResponse,
  PrintJobPayload,
  ShopConfig,
  ShopPaymentMode,
  UpdateCheckResult,
  WindowsPrinter,
} from '../types';

export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export interface UpdateShopInput {
  name: string;
  location: string;
  isOnline: boolean;
  paymentMode?: ShopPaymentMode;
  upiId?: string;
  razorpayAccountId?: string;
  razorpayKeyId?: string;
  razorpayKeySecret?: string;
  clearKeySecret?: boolean;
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

export function createOrderWithFile(params: {
  shopSlug: string;
  file: File;
  customerName: string;
  printOptionId: string;
  sides: 'single' | 'double';
  copies: number;
  pageCount: number;
  addonIds: string[];
  paymentMethod?: 'counter' | 'online';
  onProgress?: (percent: number) => void;
}): Promise<OrderRecord> {
  const form = new FormData();
  form.append('file', params.file);
  form.append('customerName', params.customerName);
  form.append('printOptionId', params.printOptionId);
  form.append('sides', params.sides);
  form.append('copies', String(params.copies));
  form.append('pageCount', String(params.pageCount));
  form.append('addonIds', JSON.stringify(params.addonIds));
  form.append('paymentMethod', params.paymentMethod || 'counter');

  return new Promise<OrderRecord>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      'POST',
      apiUrl(`/api/shops/${encodeURIComponent(params.shopSlug)}/orders`)
    );

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && params.onProgress) {
        params.onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(parsed as OrderRecord);
        } else {
          reject(new Error(parsed?.error || `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading document.'));
    xhr.ontimeout = () => reject(new Error('Upload timed out. Please try again.'));
    xhr.send(form);
  });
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

export async function fetchPrinters(): Promise<WindowsPrinter[]> {
  const res = await fetch(apiUrl('/api/printers'));
  return handleJson<WindowsPrinter[]>(res);
}

export async function sendOrderToPrinter(
  orderId: string,
  payload: PrintJobPayload
): Promise<{ order: OrderRecord; message: string }> {
  const res = await fetch(apiUrl(`/api/orders/${encodeURIComponent(orderId)}/print`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ order: OrderRecord; message: string }>(res);
}

export async function checkAppUpdate(): Promise<UpdateCheckResult> {
  const res = await fetch(apiUrl('/api/app/update-check'));
  return handleJson<UpdateCheckResult>(res);
}

export async function downloadAppUpdate(params: {
  downloadUrl: string;
  installerFilename: string;
  sha256: string;
}): Promise<DownloadUpdateResult> {
  const res = await fetch(apiUrl('/api/app/download-update'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return handleJson<DownloadUpdateResult>(res);
}

export async function installAppUpdate(filePath: string): Promise<{ started: boolean; message: string }> {
  const res = await fetch(apiUrl('/api/app/install-update'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filePath }),
  });
  return handleJson<{ started: boolean; message: string }>(res);
}

export async function createOrderPaymentSession(orderId: string): Promise<PaymentSessionResponse> {
  const res = await fetch(apiUrl(`/api/orders/${encodeURIComponent(orderId)}/create-payment`), {
    method: 'POST',
  });
  return handleJson<PaymentSessionResponse>(res);
}

export async function verifyOrderPayment(
  orderId: string,
  payload: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }
): Promise<OrderRecord> {
  const res = await fetch(apiUrl(`/api/orders/${encodeURIComponent(orderId)}/verify-payment`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<OrderRecord>(res);
}

export async function markOrderCounterPaid(orderId: string): Promise<OrderRecord> {
  const res = await fetch(apiUrl(`/api/orders/${encodeURIComponent(orderId)}/mark-paid`), {
    method: 'POST',
  });
  return handleJson<OrderRecord>(res);
}

