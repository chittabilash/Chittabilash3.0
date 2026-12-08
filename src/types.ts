export type TabId =
  | 'dashboard'
  | 'stock'
  | 'expiry'
  | 'ai'
  | 'dues'
  | 'ledger'
  | 'admin';

export type SortOption = 'az' | 'top_price' | 'top_margin' | 'low_stock' | 'most_invested';

export interface OperatorSession {
  username: string;
  displayName: string;
  role: 'admin' | 'staff';
  token: string;
}

export interface StaffUserDoc {
  id: string;
  shopId: string;
  username: string;
  displayName: string;
  role: 'admin' | 'staff';
  passwordHash: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CategoryDoc {
  id: string;
  shopId: string;
  name: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface ProductDoc {
  id: string;
  shopId: string;
  category: string;
  brand: string;
  productName: string;
  buyingPrice: number;
  sellingPrice: number;
  stock: number;
  reorderThreshold: number;
  expiryDate: string; // '' or 'YYYY-MM-DD'
  barcode?: string;
  lastSoldBy: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SaleDoc {
  id: string;
  shopId: string;
  productId: string;
  productName: string;
  category: string;
  brand: string;
  quantity: number;
  buyingPrice: number;
  sellingPrice: number;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  paymentMode: 'cash' | 'due';
  customerName: string;
  customerPhone: string;
  soldBy: string;
  createdAt?: unknown;
}

export interface CustomerDueDoc {
  id: string;
  shopId: string;
  customerName: string;
  customerPhone: string;
  totalDue: number;
  lastUpdatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LedgerEntryDoc {
  id: string;
  shopId: string;
  type: 'sale' | 'due_collection' | 'expense';
  title: string;
  amount: number;
  profitAmount: number;
  recordedBy: string;
  relatedId: string;
  createdAt?: unknown;
}

export interface ApprovedEmailDoc {
  id: string;
  shopId: string;
  email: string;
  addedByUid: string;
  createdAt?: unknown;
}

export const DEFAULT_CATEGORIES_AZ = [
  'Bangles & Bracelets',
  'Creams & Facewash',
  'Earrings & Jewelry',
  'Eyeliner & Kajal',
  'Lipsticks',
  'Notebooks & Diaries',
  'Office & Art Stationery',
  'Pens & Pencils',
  'Perfumes & Deodorants',
];
