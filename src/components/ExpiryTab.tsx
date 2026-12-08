import React, { useMemo, useState } from 'react';
import { AlertCircle, CalendarClock, Edit2, PackageCheck, Trash2 } from 'lucide-react';
import type { ProductDoc } from '../types';
import { adjustProductStock } from '../services/firestoreService';
import { formatINR, getExpiryStatus } from '../utils/shopHelpers';

interface ExpiryTabProps {
  products: ProductDoc[];
  onEditProduct: (product: ProductDoc) => void;
}

export const ExpiryTab: React.FC<ExpiryTabProps> = ({ products, onEditProduct }) => {
  const [filter, setFilter] = useState<'all' | 'expired' | 'near'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const expiryItems = useMemo(() => {
    const items = products
      .map((p) => {
        const exp = getExpiryStatus(p.expiryDate);
        return { product: p, exp };
      })
      .filter(
        ({ exp }) => exp.status === 'expired' || exp.status === 'near_expiry'
      )
      .sort((a, b) => (a.exp.daysLeft ?? 0) - (b.exp.daysLeft ?? 0));

    return items;
  }, [products]);

  const expiredCount = expiryItems.filter((i) => i.exp.status === 'expired').length;
  const nearCount = expiryItems.filter((i) => i.exp.status === 'near_expiry').length;
  const riskValue = expiryItems.reduce(
    (sum, i) => sum + i.product.buyingPrice * i.product.stock,
    0
  );

  const visibleItems = expiryItems.filter((i) => {
    if (filter === 'expired') return i.exp.status === 'expired';
    if (filter === 'near') return i.exp.status === 'near_expiry';
    return true;
  });

  const handleClearExpiredStock = async (product: ProductDoc) => {
    setBusyId(product.id);
    try {
      await adjustProductStock(product.id, 0);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="rounded-2xl border border-[#F5C2C7] bg-[#FFF5F6] p-4">
          <p className="text-xs font-medium text-[#991B1B]">ইতিমধ্যে মেয়াদ উত্তীর্ণ</p>
          <p className="mt-1.5 text-2xl font-bold text-[#B91C1C] tabular-nums">
            {expiredCount} টি পণ্য
          </p>
        </div>

        <div className="rounded-2xl border border-[#F5DFA6] bg-[#FFF8EB] p-4">
          <p className="text-xs font-medium text-[#92400E]">৬ মাসের মধ্যে মেয়াদ শেষ</p>
          <p className="mt-1.5 text-2xl font-bold text-[#B45309] tabular-nums">
            {nearCount} টি পণ্য
          </p>
        </div>

        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-4">
          <p className="text-xs font-medium text-[#6E5462]">ঝুঁকিপূর্ণ স্টক মূল্য (কেনা)</p>
          <p className="mt-1.5 text-2xl font-bold text-[#26071A] tabular-nums">
            {formatINR(riskValue)}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EBDDCF] bg-white p-4">
        <div className="flex items-center gap-2">
          <CalendarClock className="w-4 h-4 text-[#6E0D42]" />
          <h3 className="text-sm font-bold text-[#26071A]">
            নিয়ারবাই এক্সপায়ারি অ্যালার্ট তালিকা (৬ মাস / ১৮৩ দিন)
          </h3>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#FAF3E8] rounded-xl border border-[#EBDDCF]">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              filter === 'all'
                ? 'bg-[#6E0D42] text-white'
                : 'text-[#6E5462] hover:text-[#26071A]'
            }`}
          >
            সব ({expiryItems.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('expired')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              filter === 'expired'
                ? 'bg-[#B91C1C] text-white'
                : 'text-[#6E5462] hover:text-[#26071A]'
            }`}
          >
            উত্তীর্ণ ({expiredCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('near')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              filter === 'near'
                ? 'bg-[#D97706] text-white'
                : 'text-[#6E5462] hover:text-[#26071A]'
            }`}
          >
            ৬ মাসের মধ্যে ({nearCount})
          </button>
        </div>
      </div>

      {/* List */}
      {visibleItems.length === 0 ? (
        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-10 text-center">
          <PackageCheck className="w-10 h-10 text-[#15803D] mx-auto mb-2" />
          <p className="text-sm font-semibold text-[#26071A]">
            দারুণ! এই মুহূর্তে কোনো পণ্যের মেয়াদ ঝুঁকিপূর্ণ নয়।
          </p>
          <p className="text-xs text-[#6E5462] mt-1">
            নতুন পণ্য যোগ করার সময় মেয়াদ উত্তীর্ণের তারিখ দিলে এখানে স্বয়ংক্রিয় সতর্কতা দেখাবে।
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-[#EBDDCF] bg-white divide-y divide-[#F3E9DD]">
          {visibleItems.map(({ product, exp }) => {
            const isExpired = exp.status === 'expired';
            return (
              <div
                key={product.id}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <AlertCircle
                      className={`w-4 h-4 shrink-0 ${
                        isExpired ? 'text-[#B91C1C]' : 'text-[#D97706]'
                      }`}
                    />
                    <h4 className="text-sm font-bold text-[#26071A] truncate">
                      {product.productName}
                    </h4>
                  </div>
                  <p className="text-xs text-[#6E5462] tabular-nums">
                    {product.category} · {product.brand} · স্টক: {product.stock} পিস ·
                    বিনিয়োগ: {formatINR(product.buyingPrice * product.stock)}
                  </p>
                  <p
                    className={`text-xs font-semibold tabular-nums ${
                      isExpired ? 'text-[#B91C1C]' : 'text-[#B45309]'
                    }`}
                  >
                    {isExpired
                      ? `মেয়াদ শেষ হয়েছে ${Math.abs(exp.daysLeft ?? 0)} দিন আগে (${exp.formattedDate})`
                      : `মেয়াদ শেষ হতে ${exp.daysLeft} দিন বাকি (${exp.formattedDate})`}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onEditProduct(product)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3 py-2 text-xs font-semibold text-[#6E0D42] hover:bg-[#FAF3E8] min-h-[40px]"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>তারিখ আপডেট</span>
                  </button>

                  {product.stock > 0 && (
                    <button
                      type="button"
                      disabled={busyId === product.id}
                      onClick={() => handleClearExpiredStock(product)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#F5C2C7] bg-[#FFF5F6] px-3 py-2 text-xs font-semibold text-[#B91C1C] hover:bg-[#FDECEF] min-h-[40px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>স্টক ০ করুন</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
