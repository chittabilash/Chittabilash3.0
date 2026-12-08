import React, { useMemo, useState } from 'react';
import { Barcode, Edit2, Minus, Plus, Search, Trash2, Calendar, X } from 'lucide-react';
import type { CategoryDoc, ProductDoc, SortOption } from '../types';
import {
  adjustProductStock,
  assignProductBarcode,
  deleteProduct,
} from '../services/firestoreService';
import {
  calculateMargin,
  formatINR,
  generateProductBarcode,
  getExpiryStatus,
} from '../utils/shopHelpers';
import { BarcodeLabelCard } from './BarcodeLabelCard';

interface StockTabProps {
  products: ProductDoc[];
  categories: CategoryDoc[];
  onEditProduct: (product: ProductDoc) => void;
  onAddProduct: () => void;
}

export const StockTab: React.FC<StockTabProps> = ({
  products,
  categories,
  onEditProduct,
  onAddProduct,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('az');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [barcodeProduct, setBarcodeProduct] = useState<ProductDoc | null>(null);
  const [activeBarcode, setActiveBarcode] = useState('');

  const sortedCategoryNames = useMemo(() => {
    const names = new Set<string>(categories.map((c) => c.name));
    products.forEach((p) => names.add(p.category));
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [categories, products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'ALL' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.productName.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.barcode ? p.barcode.toLowerCase().includes(q) : false)
      );
    });
  }, [products, searchQuery, selectedCategory]);

  const groupedCategories = useMemo(() => {
    const map = new Map<string, ProductDoc[]>();
    for (const p of filteredProducts) {
      const list = map.get(p.category) || [];
      list.push(p);
      map.set(p.category, list);
    }

    const entries = Array.from(map.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    );

    return entries.map(([catName, items]) => {
      const sortedItems = [...items].sort((a, b) => {
        if (sortBy === 'az') return a.productName.localeCompare(b.productName);
        if (sortBy === 'top_price') return b.sellingPrice - a.sellingPrice;
        if (sortBy === 'top_margin') {
          return (
            calculateMargin(b.buyingPrice, b.sellingPrice).marginPercent -
            calculateMargin(a.buyingPrice, a.sellingPrice).marginPercent
          );
        }
        if (sortBy === 'low_stock') return a.stock - b.stock;
        return b.buyingPrice * b.stock - a.buyingPrice * a.stock;
      });

      const totalCatInvestment = sortedItems.reduce(
        (sum, p) => sum + p.buyingPrice * p.stock,
        0
      );

      return {
        catName,
        items: sortedItems,
        totalCatInvestment,
      };
    });
  }, [filteredProducts, sortBy]);

  const handleStockStep = async (product: ProductDoc, delta: number) => {
    setBusyId(product.id);
    try {
      await adjustProductStock(product.id, product.stock + delta);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (product: ProductDoc) => {
    setBusyId(product.id);
    try {
      await deleteProduct(product.id);
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenBarcodeModal = async (product: ProductDoc) => {
    if (product.barcode) {
      setActiveBarcode(product.barcode);
      setBarcodeProduct(product);
      return;
    }
    const generated = generateProductBarcode();
    setActiveBarcode(generated);
    setBarcodeProduct(product);
    try {
      await assignProductBarcode(product.id, generated);
    } catch {
      // Non-fatal if offline; still displayed for immediate print/download
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Search + Filter Bar (Required right above product list) */}
      <div className="rounded-2xl border border-[#EBDDCF] bg-white p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#6E5462] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="নাম, ব্র্যান্ড, ক্যাটাগরি বা বারকোড দিয়ে খুঁজুন..."
            className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] pl-10 pr-4 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none min-h-[44px]"
          />
        </div>

        <div className="flex flex-wrap sm:flex-nowrap gap-2.5">
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none min-h-[44px]"
          >
            <option value="ALL">All Categories (A-Z)</option>
            {sortedCategoryNames.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none min-h-[44px]"
          >
            <option value="az">সাজান: A to Z</option>
            <option value="top_price">সর্বোচ্চ বিক্রয় মূল্য</option>
            <option value="top_margin">সর্বোচ্চ গ্রস মার্জিন %</option>
            <option value="low_stock">কম স্টক আগে</option>
            <option value="most_invested">সর্বোচ্চ বিনিয়োগ</option>
          </select>
        </div>
      </div>

      {/* Category Grouped List */}
      {groupedCategories.length === 0 ? (
        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-10 text-center">
          <p className="text-sm font-medium text-[#6E5462]">
            {products.length === 0
              ? 'এখনো কোনো পণ্য যোগ করা হয়নি।'
              : 'আপনার সার্চের সাথে মিলে এমন কোনো পণ্য পাওয়া যায়নি।'}
          </p>
          {products.length === 0 && (
            <button
              type="button"
              onClick={onAddProduct}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#6E0D42] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#550932] transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>প্রথম পণ্য যোগ করুন</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {groupedCategories.map((group) => (
            <section
              key={group.catName}
              className="rounded-2xl border border-[#EBDDCF] bg-white overflow-hidden"
            >
              <div className="px-4 sm:px-5 py-3.5 bg-[#FAF3E8] border-b border-[#EBDDCF] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-[#6E0D42]">
                    {group.catName}
                  </h3>
                  <p className="text-xs text-[#6E5462] tabular-nums">
                    {group.items.length} টি আইটেম · ক্যাটাগরি বিনিয়োগ:{' '}
                    <strong className="text-[#26071A]">
                      {formatINR(group.totalCatInvestment)}
                    </strong>
                  </p>
                </div>
              </div>

              <div className="divide-y divide-[#F3E9DD]">
                {group.items.map((product) => {
                  const { profitPerPc, marginPercent } = calculateMargin(
                    product.buyingPrice,
                    product.sellingPrice
                  );
                  const expiry = getExpiryStatus(product.expiryDate);
                  const isLow = product.stock <= product.reorderThreshold;

                  return (
                    <div
                      key={product.id}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FCF9F2]/60 transition-colors"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <h4 className="text-sm font-bold text-[#26071A]">
                            {product.productName}
                          </h4>
                          <span className="text-xs font-medium text-[#8C0E4E]">
                            · {product.brand}
                          </span>
                          {product.lastSoldBy && (
                            <span className="text-[11px] text-[#6E5462]">
                              ({product.lastSoldBy})
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6E5462] tabular-nums">
                          <span>কেনা: {formatINR(product.buyingPrice)}</span>
                          <span>·</span>
                          <span className="font-semibold text-[#26071A]">
                            বিক্রি: {formatINR(product.sellingPrice)}
                          </span>
                          <span>·</span>
                          <span className="font-semibold text-[#15803D]">
                            মার্জিন: {formatINR(profitPerPc)} ({marginPercent}%)
                          </span>
                          {product.barcode && (
                            <>
                              <span>·</span>
                              <span className="font-mono text-[11px] text-[#4D3442]">
                                কোড: {product.barcode}
                              </span>
                            </>
                          )}
                          {expiry.status !== 'none' && (
                            <>
                              <span>·</span>
                              <span
                                className={`inline-flex items-center gap-1 font-medium ${
                                  expiry.status === 'expired'
                                    ? 'text-[#B91C1C]'
                                    : expiry.status === 'near_expiry'
                                    ? 'text-[#B45309]'
                                    : 'text-[#6E5462]'
                                }`}
                              >
                                <Calendar className="w-3 h-3" />
                                {expiry.status === 'expired'
                                  ? `মেয়াদ উত্তীর্ণ (${expiry.formattedDate})`
                                  : `মেয়াদ: ${expiry.formattedDate}`}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                        <div className="flex items-center border border-[#EBDDCF] rounded-xl bg-[#FCF9F2]">
                          <button
                            type="button"
                            disabled={busyId === product.id || product.stock <= 0}
                            onClick={() => handleStockStep(product, -1)}
                            aria-label="স্টক কমান"
                            className="w-10 h-10 flex items-center justify-center text-[#6E0D42] hover:bg-[#FAF3E8] disabled:opacity-40 rounded-l-xl"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span
                            className={`px-3 text-sm font-bold tabular-nums ${
                              isLow ? 'text-[#B91C1C]' : 'text-[#26071A]'
                            }`}
                          >
                            {product.stock} পিস
                          </span>
                          <button
                            type="button"
                            disabled={busyId === product.id}
                            onClick={() => handleStockStep(product, 1)}
                            aria-label="স্টক বাড়ান"
                            className="w-10 h-10 flex items-center justify-center text-[#6E0D42] hover:bg-[#FAF3E8] disabled:opacity-40 rounded-r-xl"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleOpenBarcodeModal(product)}
                          aria-label="বারকোড স্টিকার প্রিন্ট বা ডাউনলোড"
                          title="বারকোড স্টিকার প্রিন্ট / ডাউনলোড"
                          className="w-10 h-10 rounded-xl border border-[#EBDDCF] bg-white flex items-center justify-center text-[#6E0D42] hover:bg-[#FAF3E8]"
                        >
                          <Barcode className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onEditProduct(product)}
                          aria-label="এডিট করুন"
                          className="w-10 h-10 rounded-xl border border-[#EBDDCF] bg-white flex items-center justify-center text-[#4D3442] hover:bg-[#FAF3E8]"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          disabled={busyId === product.id}
                          onClick={() => handleDelete(product)}
                          aria-label="মুছে ফেলুন"
                          className="w-10 h-10 rounded-xl border border-[#F5C2C7] bg-[#FFF5F6] flex items-center justify-center text-[#B91C1C] hover:bg-[#FDECEF]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {barcodeProduct && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4 backdrop-blur-sm">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-[#EBDDCF] bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#EBDDCF]">
              <div>
                <h3 className="text-sm font-bold text-[#6E0D42]">
                  প্রোডাক্ট বারকোড স্টিকার
                </h3>
                <p className="text-xs text-[#6E5462] truncate max-w-[260px]">
                  {barcodeProduct.productName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBarcodeProduct(null)}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-[#6E5462] hover:bg-[#FAF3E8]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4">
              <BarcodeLabelCard
                barcode={activeBarcode}
                productName={barcodeProduct.productName}
                brand={barcodeProduct.brand}
                sellingPrice={barcodeProduct.sellingPrice}
                onRegenerate={async () => {
                  const next = generateProductBarcode();
                  setActiveBarcode(next);
                  await assignProductBarcode(barcodeProduct.id, next).catch(() => {});
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
