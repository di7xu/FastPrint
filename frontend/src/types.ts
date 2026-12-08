export interface PrintOption {
  id: string;
  name: string;
  description: string;
  singlePrice: number;
  doublePrice: number;
  sortOrder: number;
}

export interface Addon {
  id: string;
  name: string;
  price: number;
  sortOrder: number;
}

export type ShopPaymentMode = 'pay_at_counter' | 'online_razorpay' | 'both';

export interface ShopConfig {
  slug: string;
  name: string;
  location: string;
  isOnline: boolean;
  paymentMode: ShopPaymentMode;
  upiId: string;
  razorpayAccountId: string;
  razorpayKeyId: string;
  hasKeySecret: boolean;
  onlinePaymentReady: boolean;
  printOptions: PrintOption[];
  addons: Addon[];
}

export interface OrderAddon {
  name: string;
  price: number;
}

export type OrderStatus = 'placed' | 'printing' | 'ready';

export interface OrderRecord {
  id: string;
  shopSlug: string;
  token: string;
  customerName: string;
  fileName: string;
  fileExt: 'pdf' | 'docx';
  hasFile: boolean;
  fileSizeBytes: number;
  pageCount: number;
  printOptionName: string;
  sides: 'single' | 'double';
  copies: number;
  addons: OrderAddon[];
  totalAmount: number;
  status: OrderStatus;
  paymentMethod: 'counter' | 'online';
  paymentStatus: 'awaiting_payment' | 'paid' | 'counter_pending' | 'counter_paid';
  razorpayOrderId: string;
  razorpayPaymentId: string;
  settledTo: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentSessionResponse {
  orderId: string;
  razorpayOrderId: string;
  keyId: string;
  amountPaise: number;
  currency: string;
  shopName: string;
  customerName: string;
  token: string;
  settledTo: string;
}

export interface NetworkInfo {
  lanIp: string | null;
  port: number;
}

export interface WindowsPrinter {
  name: string;
  driverName: string;
  portName: string;
  isDefault: boolean;
  isOffline: boolean;
}

export interface PrintJobPayload {
  printerName: string;
  copies: number;
  sides: 'single' | 'double';
  colorMode: 'bw' | 'color';
  paperSize: 'A4' | 'Letter' | 'Legal';
  fitToPage: boolean;
  pageRange?: string;
  useSystemDialog?: boolean;
}

export interface ReleaseInfo {
  version: string;
  title: string;
  channel: string;
  summary: string;
  highlights: string[];
  installerFilename: string;
  downloadUrl: string;
  fileSizeBytes: number;
  sha256: string;
  mandatory: boolean;
  publishedAt: string;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  release: ReleaseInfo | null;
  checkedSource: string;
  offlineNotice: string | null;
}

export interface DownloadUpdateResult {
  filePath: string;
  fileName: string;
  sizeBytes: number;
  verifiedSha256: string;
}

