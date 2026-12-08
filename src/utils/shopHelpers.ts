import type { ProductDoc, SaleDoc } from '../types';

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(safe));
}

export function formatINRDecimal(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(safe);
}

export function calculateMargin(buyingPrice: number, sellingPrice: number): {
  profitPerPc: number;
  marginPercent: number;
} {
  const buy = Math.max(0, Number(buyingPrice) || 0);
  const sell = Math.max(0, Number(sellingPrice) || 0);
  const profitPerPc = sell - buy;
  const marginPercent = sell > 0 ? (profitPerPc / sell) * 100 : 0;
  return {
    profitPerPc,
    marginPercent: Number(marginPercent.toFixed(1)),
  };
}

export type ExpiryStatus = 'none' | 'expired' | 'near_expiry' | 'safe';

export function getExpiryStatus(expiryDate?: string): {
  status: ExpiryStatus;
  daysLeft: number | null;
  formattedDate: string;
} {
  if (!expiryDate || !expiryDate.trim()) {
    return { status: 'none', daysLeft: null, formattedDate: '' };
  }
  const parsed = new Date(`${expiryDate.trim()}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return { status: 'none', daysLeft: null, formattedDate: expiryDate };
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffMs = parsed.getTime() - today.getTime();
  const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  const formattedDate = parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  if (daysLeft < 0) {
    return { status: 'expired', daysLeft, formattedDate };
  }
  if (daysLeft <= 183) {
    return { status: 'near_expiry', daysLeft, formattedDate };
  }
  return { status: 'safe', daysLeft, formattedDate };
}

export function estimateAiMonthlyVelocity(
  product: ProductDoc,
  sales: SaleDoc[]
): {
  estimatedMonthlyUnits: number;
  actualSoldUnits: number;
  isActualData: boolean;
} {
  const productSales = sales.filter((s) => s.productId === product.id);
  const actualSoldUnits = productSales.reduce((acc, s) => acc + (s.quantity || 0), 0);

  if (actualSoldUnits > 0) {
    // Scale based on recorded sales with gentle floor so AI projections stay realistic
    const projected = Math.max(actualSoldUnits, Math.round(actualSoldUnits * 1.15));
    return {
      estimatedMonthlyUnits: projected,
      actualSoldUnits,
      isActualData: true,
    };
  }

  // Category-driven intelligent baseline estimate when no recorded sales exist yet
  const cat = product.category.toLowerCase();
  let base = 10;
  if (cat.includes('pen') || cat.includes('pencil') || cat.includes('notebook')) base = 24;
  else if (cat.includes('lipstick') || cat.includes('kajal') || cat.includes('eyeliner')) base = 14;
  else if (cat.includes('cream') || cat.includes('facewash')) base = 16;
  else if (cat.includes('perfume')) base = 8;
  else if (cat.includes('earring') || cat.includes('bangle')) base = 12;

  const priceFactor = product.sellingPrice > 400 ? 0.7 : product.sellingPrice < 100 ? 1.4 : 1.0;
  return {
    estimatedMonthlyUnits: Math.max(3, Math.round(base * priceFactor)),
    actualSoldUnits: 0,
    isActualData: false,
  };
}

export function sanitizeDocId(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 110);
  return cleaned || `id_${Date.now()}`;
}

export function makeRandomId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function addDaysISO(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

export function formatTimestampBN(ts: unknown): string {
  try {
    if (!ts) return '';
    if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
      return (ts as { toDate: () => Date }).toDate().toLocaleDateString('bn-IN', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    if (typeof ts === 'string' || typeof ts === 'number') {
      return new Date(ts).toLocaleDateString('bn-IN', {
        day: 'numeric',
        month: 'short',
      });
    }
  } catch {
    return '';
  }
  return '';
}

export function generateProductBarcode(): string {
  // Compact 12-digit numeric Code128 barcode (Subset C) for fast camera & USB scanner reading
  const timePart = Date.now().toString().slice(-6);
  const randPart = Math.floor(1000 + Math.random() * 9000).toString();
  return `89${timePart}${randPart}`;
}

