import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Check,
  CheckCircle2,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import type { OperatorSession, ProductDoc } from '../types';
import { recordSaleTransaction } from '../services/firestoreService';
import { formatINR } from '../utils/shopHelpers';
import { BarcodeScannerBox } from './BarcodeScannerBox';

interface SaleModalProps {
  open: boolean;
  onClose: () => void;
  products: ProductDoc[];
  operator: OperatorSession;
}

export const SaleModal: React.FC<SaleModalProps> = ({
  open,
  onClose,
  products,
  operator,
}) => {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [quantity, setQuantity] = useState('1');
  const [paymentMode, setPaymentMode] = useState<'cash' | 'due'>('cash');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paidNow, setPaidNow] = useState('0');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanNotice, setScanNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // English categories sorted A to Z
  const categoriesAZ = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.stock > 0) set.add(p.category);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [products]);

  // Products grouped by Category A-Z and sorted A-Z inside each category
  const groupedAvailable = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, ProductDoc[]>();

    for (const p of products) {
      if (p.stock <= 0) continue;
      if (selectedCategory !== 'ALL' && p.category !== selectedCategory) continue;
      if (
        q &&
        !p.productName.toLowerCase().includes(q) &&
        !p.brand.toLowerCase().includes(q) &&
        !p.category.toLowerCase().includes(q) &&
        !(p.barcode && p.barcode.toLowerCase().includes(q))
      ) {
        continue;
      }
      const arr = map.get(p.category) || [];
      arr.push(p);
      map.set(p.category, arr);
    }

    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([cat, list]) => ({
        category: cat,
        items: list.sort((a, b) => a.productName.localeCompare(b.productName)),
      }));
  }, [products, selectedCategory, search]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setSelectedCategory('ALL');
    setSelectedProductId('');
    setQuantity('1');
    setPaymentMode('cash');
    setCustomerName('');
    setCustomerPhone('');
    setPaidNow('0');
    setError('');
    setScannerOpen(false);
    setScanNotice(null);
  }, [open]);

  const applyScannedBarcode = (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) return;
    const lower = clean.toLowerCase();

    const match = products.find(
      (p) =>
        (p.barcode && p.barcode.trim().toLowerCase() === lower) ||
        p.id.toLowerCase() === lower
    );

    setScannerOpen(false);
    setError('');

    if (!match) {
      setScanNotice({
        type: 'error',
        text: `"${clean}" বারকোডের কোনো পণ্য স্টকে পাওয়া যায়নি।`,
      });
      return;
    }

    if (match.stock <= 0) {
      setScanNotice({
        type: 'error',
        text: `"${match.productName}" এর স্টক শেষ (0 পিস)। স্টক আপডেট করে বিক্রি করুন।`,
      });
      return;
    }

    setSelectedCategory('ALL');
    setSearch('');
    setSelectedProductId(match.id);
    setQuantity('1');
    setScanNotice({
      type: 'success',
      text: `স্ক্যান সফল: ${match.productName} (${match.brand}) · ${formatINR(match.sellingPrice)} — অটো সিলেক্ট হয়েছে!`,
    });
  };

  if (!open) return null;

  const qtyNum = Math.max(1, Math.round(Number(quantity) || 1));
  const totalAmount = selectedProduct ? selectedProduct.sellingPrice * qtyNum : 0;
  const paidNum =
    paymentMode === 'cash'
      ? totalAmount
      : Math.min(totalAmount, Math.max(0, Math.round(Number(paidNow) || 0)));
  const remainingDue = Math.max(0, totalAmount - paidNum);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!selectedProduct) {
      setError('তালিকা থেকে একটি পণ্য সিলেক্ট করুন।');
      return;
    }
    if (qtyNum > selectedProduct.stock) {
      setError(`স্টকে মাত্র ${selectedProduct.stock} পিস আছে।`);
      return;
    }
    if (paymentMode === 'due' && !customerName.trim()) {
      setError('বাকি এন্ট্রির জন্য ক্রেতার নাম লিখুন।');
      return;
    }

    setSaving(true);
    try {
      await recordSaleTransaction({
        product: selectedProduct,
        quantity: qtyNum,
        paymentMode,
        customerName: customerName.trim() || 'Walk-in Customer',
        customerPhone: customerPhone.trim(),
        paidNow: paidNum,
        soldBy: operator.username,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'বিক্রি সেভ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4 backdrop-blur-sm">
      <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[#EBDDCF] bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-white border-b border-[#EBDDCF]">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#6E0D42]" />
            <div>
              <h2 className="text-base font-bold text-[#6E0D42]">নতুন বিক্রি এন্ট্রি</h2>
              <p className="text-[11px] text-[#6E5462]">
                ক্যাটাগরি ও পণ্যের নাম A-to-Z সাজানো · বিক্রেতা: ({operator.username})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#6E5462] hover:bg-[#FAF3E8]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="rounded-xl bg-[#FDECEF] border border-[#F5C2C7] px-3.5 py-2.5 text-xs text-[#991B1B]">
              {error}
            </div>
          )}

          {/* Category-wise Filter, Search & Barcode Scanner */}
          <div className="space-y-2.5">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#6E5462] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearch(val);
                    const trimmed = val.trim().toLowerCase();
                    if (trimmed.length >= 6) {
                      const exact = products.find(
                        (p) =>
                          p.barcode &&
                          p.barcode.trim().toLowerCase() === trimmed &&
                          p.stock > 0
                      );
                      if (exact) {
                        applyScannedBarcode(val);
                      }
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (search.trim()) {
                        applyScannedBarcode(search);
                      }
                    }
                  }}
                  placeholder="পণ্যের নাম, ব্র্যান্ড বা বারকোড লিখুন/স্ক্যান করুন..."
                  className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] pl-10 pr-4 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none min-h-[44px]"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setScanNotice(null);
                  setScannerOpen((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold whitespace-nowrap shrink-0 transition-colors min-h-[44px] ${
                  scannerOpen
                    ? 'bg-[#C91264] text-white'
                    : 'bg-[#6E0D42] text-white hover:bg-[#550932]'
                }`}
              >
                <Barcode className="w-4 h-4" />
                <span>{scannerOpen ? 'স্ক্যানার বন্ধ' : 'বারকোড স্ক্যান'}</span>
              </button>
            </div>

            {scannerOpen && (
              <BarcodeScannerBox
                onDetected={applyScannedBarcode}
                onClose={() => setScannerOpen(false)}
              />
            )}

            {scanNotice && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium flex items-center gap-2 ${
                  scanNotice.type === 'success'
                    ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                    : 'bg-[#FDECEF] border-[#F5C2C7] text-[#991B1B]'
                }`}
              >
                {scanNotice.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#15803D]" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 text-[#B91C1C]" />
                )}
                <span>{scanNotice.text}</span>
              </div>
            )}

            <div className="flex gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  selectedCategory === 'ALL'
                    ? 'bg-[#6E0D42] text-white'
                    : 'bg-[#FAF3E8] text-[#4D3442] hover:bg-[#F3E5D0]'
                }`}
              >
                All (A-Z)
              </button>
              {categoriesAZ.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    selectedCategory === cat
                      ? 'bg-[#6E0D42] text-white'
                      : 'bg-[#FAF3E8] text-[#4D3442] hover:bg-[#F3E5D0]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Categorized A-Z Product Picker */}
          <div className="max-h-56 overflow-y-auto rounded-2xl border border-[#EBDDCF] divide-y divide-[#F3E9DD]">
            {groupedAvailable.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#6E5462]">
                স্টকে থাকা কোনো পণ্য পাওয়া যায়নি।
              </p>
            ) : (
              groupedAvailable.map((group) => (
                <div key={group.category}>
                  <div className="px-3.5 py-1.5 bg-[#FAF3E8] text-[11px] font-bold text-[#6E0D42]">
                    {group.category}
                  </div>
                  <div className="divide-y divide-[#F8F1E7]">
                    {group.items.map((item) => {
                      const active = item.id === selectedProductId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSelectedProductId(item.id);
                            setQuantity('1');
                          }}
                          className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                            active ? 'bg-[#FFF0F6]' : 'hover:bg-[#FCF9F2]'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#26071A] truncate">
                              {item.productName}
                            </p>
                            <p className="text-[11px] text-[#6E5462] tabular-nums">
                              {item.brand} · স্টক: {item.stock} পিস
                              {item.barcode ? ` · কোড: ${item.barcode}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-sm font-bold text-[#6E0D42] tabular-nums">
                              {formatINR(item.sellingPrice)}
                            </span>
                            {active && <Check className="w-4 h-4 text-[#C91264]" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>

          {selectedProduct && (
            <div className="rounded-2xl border border-[#EBDDCF] bg-[#FCF9F2] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-[#6E5462]">নির্বাচিত পণ্য</p>
                  <p className="text-sm font-bold text-[#26071A]">
                    {selectedProduct.productName}
                  </p>
                  <p className="text-[11px] text-[#6E5462] tabular-nums mt-0.5">
                    {selectedProduct.brand} · দাম: {formatINR(selectedProduct.sellingPrice)} · স্টক: {selectedProduct.stock} পিস
                    {selectedProduct.barcode ? ` · কোড: ${selectedProduct.barcode}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6E5462] mb-0.5">
                      পরিমাণ (পিস)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={selectedProduct.stock}
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="w-20 rounded-xl border border-[#EBDDCF] bg-white px-3 py-1.5 text-sm font-bold text-[#26071A] tabular-nums focus:border-[#6E0D42] focus:outline-none"
                    />
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="block text-[11px] text-[#6E5462]">মোট বিল</span>
                    <span className="text-lg font-bold text-[#6E0D42]">
                      {formatINR(totalAmount)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Payment Mode Toggle */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMode('cash')}
                  className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                    paymentMode === 'cash'
                      ? 'bg-[#6E0D42] text-white border-[#6E0D42]'
                      : 'bg-white text-[#4D3442] border-[#EBDDCF]'
                  }`}
                >
                  নগদ / পুরো টাকা
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMode('due')}
                  className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                    paymentMode === 'due'
                      ? 'bg-[#C91264] text-white border-[#C91264]'
                      : 'bg-white text-[#4D3442] border-[#EBDDCF]'
                  }`}
                >
                  বাকি / আংশিক বাকি
                </button>
              </div>

              {paymentMode === 'due' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-[#4D3442] mb-1">
                      ক্রেতার নাম *
                    </label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="নাম লিখুন"
                      required
                      className="w-full rounded-xl border border-[#EBDDCF] bg-white px-3 py-2 text-xs text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#4D3442] mb-1">
                      ফোন নম্বর
                    </label>
                    <input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="মোবাইল নম্বর"
                      className="w-full rounded-xl border border-[#EBDDCF] bg-white px-3 py-2 text-xs text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#4D3442] mb-1">
                      এখন জমা দিলেন (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={totalAmount}
                      value={paidNow}
                      onChange={(e) => setPaidNow(e.target.value)}
                      className="w-full rounded-xl border border-[#EBDDCF] bg-white px-3 py-2 text-xs font-bold text-[#26071A] tabular-nums focus:border-[#6E0D42] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3 flex items-center justify-between text-xs bg-[#FFF5F6] border border-[#F5C2C7] px-3.5 py-2 rounded-xl tabular-nums">
                    <span className="text-[#991B1B] font-medium">বাকি খাতায় যোগ হবে:</span>
                    <strong className="text-[#B91C1C] text-sm">{formatINR(remainingDue)}</strong>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-[#EBDDCF] py-3 text-sm font-semibold text-[#6E5462] hover:bg-[#FAF3E8]"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={saving || !selectedProduct}
              className="flex-1 rounded-xl bg-[#6E0D42] py-3 text-sm font-semibold text-white hover:bg-[#550932] disabled:opacity-50"
            >
              {saving ? 'হিসাব হচ্ছে...' : 'বিক্রি সম্পন্ন করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
