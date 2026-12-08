import React, { useEffect, useMemo, useRef } from 'react';
import {
  Chart,
  DoughnutController,
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
} from 'chart.js';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  IndianRupee,
  Package,
  TrendingUp,
  Users,
} from 'lucide-react';
import type {
  CustomerDueDoc,
  LedgerEntryDoc,
  ProductDoc,
  SaleDoc,
  TabId,
} from '../types';
import { formatINR, formatTimestampBN, getExpiryStatus } from '../utils/shopHelpers';

Chart.register(
  DoughnutController,
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend
);

interface DashboardTabProps {
  products: ProductDoc[];
  sales: SaleDoc[];
  dues: CustomerDueDoc[];
  ledger: LedgerEntryDoc[];
  onNavigate: (tab: TabId) => void;
}

export const DashboardTab: React.FC<DashboardTabProps> = ({
  products,
  sales,
  dues,
  ledger,
  onNavigate,
}) => {
  const doughnutRef = useRef<HTMLCanvasElement | null>(null);
  const barRef = useRef<HTMLCanvasElement | null>(null);

  const metrics = useMemo(() => {
    const totalInvestment = products.reduce(
      (sum, p) => sum + p.buyingPrice * p.stock,
      0
    );
    const potentialValue = products.reduce(
      (sum, p) => sum + p.sellingPrice * p.stock,
      0
    );
    const potentialProfit = potentialValue - totalInvestment;
    const lowStockItems = products.filter((p) => p.stock <= p.reorderThreshold);
    const totalDues = dues.reduce((sum, d) => sum + d.totalDue, 0);
    const netRealizedProfit = ledger.reduce((sum, l) => sum + l.profitAmount, 0);

    const expiryAlerts = products.filter((p) => {
      const st = getExpiryStatus(p.expiryDate).status;
      return st === 'expired' || st === 'near_expiry';
    });

    return {
      totalInvestment,
      potentialValue,
      potentialProfit,
      lowStockItems,
      totalDues,
      netRealizedProfit,
      expiryAlerts,
    };
  }, [products, dues, ledger]);

  const categoryInvestment = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      const val = p.buyingPrice * p.stock;
      if (val > 0) {
        map.set(p.category, (map.get(p.category) || 0) + val);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [products]);

  const topPriceProducts = useMemo(() => {
    return [...products]
      .sort((a, b) => b.sellingPrice - a.sellingPrice)
      .slice(0, 5);
  }, [products]);

  useEffect(() => {
    if (!doughnutRef.current) return;
    const ctx = doughnutRef.current.getContext('2d');
    if (!ctx) return;

    const labels =
      categoryInvestment.length > 0
        ? categoryInvestment.map(([c]) => c)
        : ['No Stock'];
    const values =
      categoryInvestment.length > 0
        ? categoryInvestment.map(([, v]) => v)
        : [1];

    const chart = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor:
              categoryInvestment.length > 0
                ? [
                    '#6E0D42',
                    '#C91264',
                    '#D49B27',
                    '#9A2B67',
                    '#E07A5F',
                    '#B5838D',
                    '#550932',
                    '#E8B84B',
                    '#8E3B46',
                  ]
                : ['#EDE2D2'],
            borderWidth: 2,
            borderColor: '#FFFFFF',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '64%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 10,
              padding: 12,
              font: { size: 11 },
              color: '#4D3442',
            },
          },
          tooltip: {
            callbacks: {
              label: (item) =>
                categoryInvestment.length > 0
                  ? ` ${item.label}: ${formatINR(Number(item.raw))}`
                  : ' কোনো স্টক নেই',
            },
          },
        },
      },
    });

    return () => chart.destroy();
  }, [categoryInvestment]);

  useEffect(() => {
    if (!barRef.current) return;
    const ctx = barRef.current.getContext('2d');
    if (!ctx) return;

    const chart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels:
          topPriceProducts.length > 0
            ? topPriceProducts.map((p) =>
                p.productName.length > 18
                  ? p.productName.slice(0, 18) + '…'
                  : p.productName
              )
            : ['কোনো পণ্য নেই'],
        datasets: [
          {
            label: 'বিক্রয় মূল্য (₹)',
            data:
              topPriceProducts.length > 0
                ? topPriceProducts.map((p) => p.sellingPrice)
                : [0],
            backgroundColor: '#8C0E4E',
            borderRadius: 8,
            maxBarThickness: 36,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (item) => ` মূল্য: ${formatINR(Number(item.raw))}`,
            },
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: '#F3EAE0' },
            ticks: { color: '#6E5462', font: { size: 11 } },
          },
          x: {
            grid: { display: false },
            ticks: { color: '#4D3442', font: { size: 11 } },
          },
        },
      },
    });

    return () => chart.destroy();
  }, [topPriceProducts]);

  return (
    <div className="space-y-5">
      {/* Compact 5-KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#6E5462]">
            <span>মোট স্টক বিনিয়োগ</span>
            <Package className="w-4 h-4 text-[#6E0D42]" />
          </div>
          <div className="mt-2 text-xl font-bold text-[#26071A] tabular-nums">
            {formatINR(metrics.totalInvestment)}
          </div>
          <p className="mt-0.5 text-[11px] text-[#6E5462] tabular-nums">
            মোট {products.length}টি পণ্য
          </p>
        </div>

        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#6E5462]">
            <span>সম্ভাব্য বিক্রয় ও লাভ</span>
            <TrendingUp className="w-4 h-4 text-[#C78E20]" />
          </div>
          <div className="mt-2 text-xl font-bold text-[#26071A] tabular-nums">
            {formatINR(metrics.potentialValue)}
          </div>
          <p className="mt-0.5 text-[11px] font-medium text-[#15803D] tabular-nums">
            সম্ভাব্য লাভ {formatINR(metrics.potentialProfit)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('ai')}
          className="text-left rounded-2xl border border-[#EBDDCF] bg-white p-4 hover:border-[#C91264]/50 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#6E5462]">
            <span>কম স্টক রিস্টক</span>
            <AlertTriangle className="w-4 h-4 text-[#D97706]" />
          </div>
          <div className="mt-2 text-xl font-bold text-[#B45309] tabular-nums">
            {metrics.lowStockItems.length} টি
          </div>
          <p className="mt-0.5 text-[11px] text-[#6E0D42] inline-flex items-center gap-0.5 font-medium">
            <span>তালিকা দেখুন</span>
            <ArrowUpRight className="w-3 h-3" />
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('dues')}
          className="text-left rounded-2xl border border-[#EBDDCF] bg-white p-4 hover:border-[#C91264]/50 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#6E5462]">
            <span>মোট বাকি পাওনা</span>
            <Users className="w-4 h-4 text-[#C91264]" />
          </div>
          <div className="mt-2 text-xl font-bold text-[#9F1239] tabular-nums">
            {formatINR(metrics.totalDues)}
          </div>
          <p className="mt-0.5 text-[11px] text-[#6E5462] tabular-nums">
            {dues.length} জন ক্রেতা
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ledger')}
          className="col-span-2 md:col-span-1 text-left rounded-2xl border border-[#D49B27]/40 bg-[#FFFDF8] p-4 hover:border-[#6E0D42]/40 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#6E5462]">
            <span>নিট বাস্তব লাভ</span>
            <IndianRupee className="w-4 h-4 text-[#15803D]" />
          </div>
          <div
            className={`mt-2 text-xl font-bold tabular-nums ${
              metrics.netRealizedProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
            }`}
          >
            {formatINR(metrics.netRealizedProfit)}
          </div>
          <p className="mt-0.5 text-[11px] text-[#6E5462]">হিসাব খাতা থেকে</p>
        </button>
      </div>

      {/* Balanced 2-Column Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-[#26071A]">ক্যাটাগরি অনুযায়ী বিনিয়োগ</h3>
            <span className="text-xs text-[#6E5462] tabular-nums">
              {categoryInvestment.length} ক্যাটাগরি
            </span>
          </div>
          <div className="h-60 relative">
            <canvas ref={doughnutRef} />
          </div>
        </div>

        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-[#26071A]">সর্বোচ্চ মূল্যের ৫টি পণ্য</h3>
            <span className="text-xs text-[#6E5462]">খুচরা মূল্য (₹)</span>
          </div>
          <div className="h-60 relative">
            <canvas ref={barRef} />
          </div>
        </div>
      </div>

      {/* Compact 2-Column Activity & Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent Sales with seller attribution in brackets */}
        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-[#26071A]">সাম্প্রতিক বিক্রি</h3>
            <button
              type="button"
              onClick={() => onNavigate('ledger')}
              className="text-xs font-semibold text-[#6E0D42] hover:underline"
            >
              সব দেখুন
            </button>
          </div>
          {sales.length === 0 ? (
            <p className="text-xs text-[#6E5462] py-6 text-center">
              এখনো কোনো বিক্রি এন্ট্রি হয়নি। নিচের "বিক্রি যুক্ত করুন" বাটনে ক্লিক করে শুরু করুন।
            </p>
          ) : (
            <div className="divide-y divide-[#F4EBE0]">
              {sales.slice(0, 5).map((sale) => (
                <div
                  key={sale.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#26071A] truncate">
                      {sale.productName}{' '}
                      <span className="text-[11px] font-medium text-[#8C0E4E]">
                        ({sale.soldBy})
                      </span>
                    </p>
                    <p className="text-xs text-[#6E5462] truncate">
                      {sale.category} · {sale.quantity} পিস ·{' '}
                      {sale.paymentMode === 'due'
                        ? `বাকি ₹${sale.dueAmount}`
                        : 'নগদ'}{' '}
                      {formatTimestampBN(sale.createdAt) &&
                        `· ${formatTimestampBN(sale.createdAt)}`}
                    </p>
                  </div>
                  <span className="text-sm font-bold text-[#26071A] tabular-nums shrink-0">
                    {formatINR(sale.totalAmount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Low Stock & Expiry Quick Alert Box */}
        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-[#26071A]">জরুরি সতর্কতা (স্টক ও মেয়াদ)</h3>
            <button
              type="button"
              onClick={() => onNavigate('expiry')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#C91264] hover:underline"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>মেয়াদ অ্যালার্ট ({metrics.expiryAlerts.length})</span>
            </button>
          </div>

          {metrics.lowStockItems.length === 0 && metrics.expiryAlerts.length === 0 ? (
            <p className="text-xs text-[#15803D] bg-[#F0FDF4] rounded-xl p-4 text-center font-medium">
              সব পণ্যের স্টক এবং মেয়াদ বর্তমানে নিরাপদ অবস্থানে আছে।
            </p>
          ) : (
            <div className="space-y-2">
              {metrics.expiryAlerts.slice(0, 3).map((item) => {
                const exp = getExpiryStatus(item.expiryDate);
                return (
                  <div
                    key={`exp-${item.id}`}
                    className="flex items-center justify-between rounded-xl bg-[#FFF8EB] border border-[#F5DFA6] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 pr-2">
                      <span className="font-semibold text-[#26071A] block truncate">
                        {item.productName}
                      </span>
                      <span className="text-[#92400E]">
                        {exp.status === 'expired'
                          ? 'মেয়াদ উত্তীর্ণ!'
                          : `মেয়াদ শেষ হতে ${exp.daysLeft} দিন বাকি`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('expiry')}
                      className="text-[#6E0D42] font-semibold shrink-0 hover:underline"
                    >
                      দেখুন
                    </button>
                  </div>
                );
              })}

              {metrics.lowStockItems.slice(0, 3).map((item) => (
                <div
                  key={`low-${item.id}`}
                  className="flex items-center justify-between rounded-xl bg-[#FAF3E8] border border-[#EBDDCF] px-3 py-2 text-xs"
                >
                  <div className="min-w-0 pr-2">
                    <span className="font-semibold text-[#26071A] block truncate">
                      {item.productName}
                    </span>
                    <span className="text-[#6E5462]">
                      স্টক আছে মাত্র {item.stock} পিস (সর্বনিম্ন {item.reorderThreshold})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('stock')}
                    className="text-[#6E0D42] font-semibold shrink-0 hover:underline"
                  >
                    আপডেট
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
