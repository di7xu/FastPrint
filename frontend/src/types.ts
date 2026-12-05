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

export interface ShopConfig {
  slug: string;
  name: string;
  location: string;
  isOnline: boolean;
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
  createdAt: string;
  updatedAt: string;
}

export interface NetworkInfo {
  lanIp: string | null;
  port: number;
}
