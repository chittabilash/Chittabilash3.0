import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Brain,
  Calculator,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { OperatorSession, ProductDoc, SaleDoc } from '../types';
import {
  calculateMargin,
  estimateAiMonthlyVelocity,
  formatINR,
} from '../utils/shopHelpers';

interface AIAnalyzerTabProps {
  products: ProductDoc[];
  sales: SaleDoc[];
  operator: OperatorSession;
}

export const AIAnalyzerTab: React.FC<AIAnalyzerTabProps> = ({
  products,
  sales,
  operator,
}) => {
  const [budgetInput, setBudgetInput] = useState('5000');
  const [aiAdvice, setAiAdvice] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  const enrichedProducts = useMemo(() => {
    return products
      .map((p) => {
        const { profitPerPc, marginPercent } = calculateMargin(
          p.buyingPrice,
          p.sellingPrice
        );
        const velocity = estimateAiMonthlyVelocity(p, sales);
        const productSales = sales.filter((s) => s.productId === p.id);
        const totalRevenue = productSales.reduce((s, r) => s + r.totalAmount, 0);
        const totalRealizedProfit = productSales.reduce(
          (s, r) => s + (r.sellingPrice - r.buyingPrice) * r.quantity,
          0
        );
        const suggestedOrderQty = Math.max(
          0,
          Math.max(p.reorderThreshold * 2, velocity.estimatedMonthlyUnits) - p.stock
        );
        const suggestedOrderCost = suggestedOrderQty * p.buyingPrice;

        return {
          product: p,
          profitPerPc,
          marginPercent,
          velocity,
          totalRevenue,
          totalRealizedProfit,
          suggestedOrderQty,
          suggestedOrderCost,
        };
      })
      .sort((a, b) => a.product.productName.localeCompare(b.product.productName));
  }, [products, sales]);

  const urgentReorders = useMemo(() => {
    return enrichedProducts
      .filter((e) => e.product.stock <= e.product.reorderThreshold)
      .sort((a, b) => a.product.stock - b.product.stock);
  }, [enrichedProducts]);

  const starProducts = useMemo(() => {
    return [...enrichedProducts]
      .sort((a, b) => b.marginPercent - a.marginPercent || b.product.sellingPrice - a.product.sellingPrice)
      .slice(0, 6);
  }, [enrichedProducts]);

  const budgetPlan = useMemo(() => {
    const budget = Math.max(0, Number(budgetInput) || 0);
    if (budget <= 0) return { items: [], spent: 0, expectedProfit: 0 };

    // Prioritize low-stock + high margin + high AI velocity
    const candidates = [...enrichedProducts]
      .filter((e) => e.product.buyingPrice > 0)
      .sort((a, b) => {
        const scoreA =
          (a.product.stock <= a.product.reorderThreshold ? 50 : 0) +
          a.marginPercent +
          a.velocity.estimatedMonthlyUnits * 0.6;
        const scoreB =
          (b.product.stock <= b.product.reorderThreshold ? 50 : 0) +
          b.marginPercent +
          b.velocity.estimatedMonthlyUnits * 0.6;
        return scoreB - scoreA;
      });

    let remaining = budget;
    const planItems: Array<{
      product: ProductDoc;
      qty: number;
      cost: number;
      expectedProfit: number;
      marginPercent: number;
    }> = [];

    for (const c of candidates) {
      if (remaining < c.product.buyingPrice) continue;
      const desired = Math.max(2, Math.min(12, c.suggestedOrderQty || 4));
      const affordable = Math.floor(remaining / c.product.buyingPrice);
      const qty = Math.min(desired, affordable);
      if (qty <= 0) continue;

      const cost = qty * c.product.buyingPrice;
      const expectedProfit = qty * c.profitPerPc;
      remaining -= cost;
      planItems.push({
        product: c.product,
        qty,
        cost,
        expectedProfit,
        marginPercent: c.marginPercent,
      });
    }

    const spent = budget - remaining;
    const expectedProfit = planItems.reduce((s, i) => s + i.expectedProfit, 0);
    return { items: planItems, spent, expectedProfit };
  }, [enrichedProducts, budgetInput]);

  const capitalInsights = useMemo(() => {
    const totalCost = products.reduce((s, p) => s + p.buyingPrice * p.stock, 0);
    const totalRetail = products.reduce((s, p) => s + p.sellingPrice * p.stock, 0);
    const avgMargin =
      enrichedProducts.length > 0
        ? enrichedProducts.reduce((s, e) => s + e.marginPercent, 0) /
          enrichedProducts.length
        : 0;
    const deadStock = enrichedProducts.filter(
      (e) => e.product.stock > 10 && e.velocity.actualSoldUnits === 0
    ).length;

    return {
      totalCost,
      totalRetail,
      avgMargin: avgMargin.toFixed(1),
      deadStock,
    };
  }, [products, enrichedProducts]);

  const handleAskGeminiStrategy = async () => {
    setAiError('');
    setAiLoading(true);
    try {
      const summary = enrichedProducts.slice(0, 30).map((e) => ({
        name: e.product.productName,
        category: e.product.category,
        stock: e.product.stock,
        reorderThreshold: e.product.reorderThreshold,
        buy: e.product.buyingPrice,
        sell: e.product.sellingPrice,
        marginPct: e.marginPercent,
        aiMonthlyUnits: e.velocity.estimatedMonthlyUnits,
        actualSold: e.velocity.actualSoldUnits,
      }));

      const res = await fetch('/api/ai/restock-strategy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${operator.token}`,
        },
        body: JSON.stringify({
          budget: Number(budgetInput) || 5000,
          inventorySummary: summary,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'পরামর্শ তৈরি করা যায়নি।');
      setAiAdvice(data.advice || '');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'সমস্যা হয়েছে।');
    } finally {
      setAiLoading(false);
    }
  };

  const filteredMarginRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return enrichedProducts;
    return enrichedProducts.filter(
      (e) =>
        e.product.productName.toLowerCase().includes(q) ||
        e.product.category.toLowerCase().includes(q) ||
        e.product.brand.toLowerCase().includes(q)
    );
  }, [enrichedProducts, searchTerm]);

  return (
    <div className="space-y-5">
      {/* Capital Insights Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-4">
          <p className="text-xs text-[#6E5462]">গড় গ্রস মার্জিন</p>
          <p className="mt-1.5 text-xl font-bold text-[#6E0D42] tabular-nums">
            {capitalInsights.avgMargin}%
          </p>
        </div>
        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-4">
          <p className="text-xs text-[#6E5462]">বিনিয়োগকৃত মূলধন</p>
          <p className="mt-1.5 text-xl font-bold text-[#26071A] tabular-nums">
            {formatINR(capitalInsights.totalCost)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-4">
          <p className="text-xs text-[#6E5462]">সম্ভাব্য মোট আয়</p>
          <p className="mt-1.5 text-xl font-bold text-[#15803D] tabular-nums">
            {formatINR(capitalInsights.totalRetail)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-4">
          <p className="text-xs text-[#6E5462]">স্লো-মুভিং স্টক</p>
          <p className="mt-1.5 text-xl font-bold text-[#B45309] tabular-nums">
            {capitalInsights.deadStock} টি পণ্য
          </p>
        </div>
      </div>

      {/* NEW Section: Per-Product Profit (₹), Gross Margin (%), and AI Monthly Sales Velocity */}
      <section className="rounded-2xl border border-[#EBDDCF] bg-white overflow-hidden">
        <div className="p-4 sm:px-5 bg-[#FAF3E8] border-b border-[#EBDDCF] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#6E0D42] flex items-center gap-2">
              <TrendingUp className="w-4 h-4" />
              <span>পণ্যের লাভ, গ্রস মার্জিন (%) ও AI মাসিক বিক্রির পূর্বাভাস</span>
            </h3>
            <p className="text-xs text-[#6E5462] mt-0.5">
              ম্যানুয়ালি বিক্রি বসানোর দরকার নেই — AI প্রতিটি পণ্যের প্রকৃত বিক্রি ও ক্যাটাগরি অনুযায়ী মাসিক চাহিদা হিসাব করে।
            </p>
          </div>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="পণ্য খুঁজুন..."
            className="rounded-xl border border-[#EBDDCF] bg-white px-3.5 py-2 text-xs text-[#26071A] focus:border-[#6E0D42] focus:outline-none sm:w-56"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#EBDDCF] text-[11px] font-semibold text-[#6E5462] bg-[#FCF9F2]">
                <th className="py-3 px-4">পণ্য ও ক্যাটাগরি (A-Z)</th>
                <th className="py-3 px-3 text-right">কেনা / বিক্রি</th>
                <th className="py-3 px-3 text-right">প্রতি পিসে লাভ (₹)</th>
                <th className="py-3 px-3 text-right">গ্রস মার্জিন (%)</th>
                <th className="py-3 px-3 text-right">মোট বিক্রি ও আয়</th>
                <th className="py-3 px-4 text-right">AI মাসিক চাহিদা</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3E9DD] text-xs">
              {filteredMarginRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#6E5462]">
                    কোনো পণ্য পাওয়া যায়নি।
                  </td>
                </tr>
              ) : (
                filteredMarginRows.map((row) => (
                  <tr key={row.product.id} className="hover:bg-[#FCF9F2]">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#26071A]">
                        {row.product.productName}
                      </div>
                      <div className="text-[11px] text-[#6E5462]">
                        {row.product.category} · {row.product.brand}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-[#4D3442]">
                      {formatINR(row.product.buyingPrice)} /{' '}
                      <strong className="text-[#26071A]">
                        {formatINR(row.product.sellingPrice)}
                      </strong>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-bold text-[#15803D]">
                      +{formatINR(row.profitPerPc)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-bold text-[#6E0D42]">
                      {row.marginPercent}%
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      <div className="font-semibold text-[#26071A]">
                        {row.velocity.actualSoldUnits} পিস
                      </div>
                      <div className="text-[11px] text-[#15803D]">
                        লাভ {formatINR(row.totalRealizedProfit)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">
                      <span className="font-semibold text-[#26071A]">
                        ~{row.velocity.estimatedMonthlyUnits} পিস/মাস
                      </span>
                      <div className="text-[10px] text-[#6E5462]">
                        {row.velocity.isActualData ? 'বিক্রির ডেটা ভিত্তিক' : 'AI অনুমান'}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Two-Column: Urgent Reorder List & High-Margin Stars */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-5">
          <h3 className="text-sm font-bold text-[#26071A] flex items-center gap-2 mb-3">
            <AlertTriangle className="w-4 h-4 text-[#D97706]" />
            <span>জরুরি রিস্টক তালিকা ({urgentReorders.length})</span>
          </h3>
          {urgentReorders.length === 0 ? (
            <p className="text-xs text-[#15803D] py-6 text-center">
              এই মুহূর্তে কোনো পণ্যের স্টক কম নেই।
            </p>
          ) : (
            <div className="divide-y divide-[#F3E9DD]">
              {urgentReorders.map((e) => (
                <div
                  key={e.product.id}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#26071A] truncate">
                      {e.product.productName}
                    </p>
                    <p className="text-[#6E5462] tabular-nums">
                      বর্তমান স্টক: {e.product.stock} পিস · অর্ডার প্রস্তাব:{' '}
                      <strong>{e.suggestedOrderQty} পিস</strong>
                    </p>
                  </div>
                  <span className="font-bold text-[#6E0D42] tabular-nums shrink-0">
                    {formatINR(e.suggestedOrderCost)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-5">
          <h3 className="text-sm font-bold text-[#26071A] flex items-center gap-2 mb-3">
            <Award className="w-4 h-4 text-[#C78E20]" />
            <span>হাই-মার্জিন স্টার প্রোডাক্ট</span>
          </h3>
          {starProducts.length === 0 ? (
            <p className="text-xs text-[#6E5462] py-6 text-center">কোনো পণ্য নেই।</p>
          ) : (
            <div className="divide-y divide-[#F3E9DD]">
              {starProducts.map((e) => (
                <div
                  key={e.product.id}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#26071A] truncate">
                      {e.product.productName}
                    </p>
                    <p className="text-[#6E5462] tabular-nums">
                      {e.product.category} · বিক্রি: {formatINR(e.product.sellingPrice)}
                    </p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <span className="font-bold text-[#15803D] block">
                      {e.marginPercent}% মার্জিন
                    </span>
                    <span className="text-[11px] text-[#6E5462]">
                      +{formatINR(e.profitPerPc)}/পিস
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Interactive Budget Reorder Planner */}
      <section className="rounded-2xl border border-[#D49B27]/50 bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#6E0D42] flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[#C78E20]" />
              <span>বাজেট অনুযায়ী স্মার্ট রিস্টক প্ল্যানার</span>
            </h3>
            <p className="text-xs text-[#6E5462]">
              আপনার হাতে থাকা বাজেট লিখুন — কোন পণ্যে কত পিস কিনলে সর্বোচ্চ লাভ হবে তা দেখে নিন।
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-[#6E0D42]">
                ₹
              </span>
              <input
                type="number"
                min={0}
                value={budgetInput}
                onChange={(e) => setBudgetInput(e.target.value)}
                className="w-36 rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] pl-7 pr-3 py-2 text-sm font-bold text-[#26071A] tabular-nums focus:border-[#6E0D42] focus:outline-none min-h-[42px]"
              />
            </div>

            <button
              type="button"
              disabled={aiLoading || products.length === 0}
              onClick={handleAskGeminiStrategy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#6E0D42] px-4 py-2 text-xs font-semibold text-white hover:bg-[#550932] disabled:opacity-50 transition-colors min-h-[42px] whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4 text-[#F2C94C]" />
              <span>{aiLoading ? 'বিশ্লেষণ হচ্ছে...' : 'AI পরামর্শ নিন'}</span>
            </button>
          </div>
        </div>

        {aiError && (
          <div className="rounded-xl bg-[#FDECEF] border border-[#F5C2C7] px-3.5 py-2.5 text-xs text-[#991B1B]">
            {aiError}
          </div>
        )}

        {aiAdvice && (
          <div className="rounded-2xl bg-[#FAF3E8] border border-[#D49B27]/50 p-4 text-xs text-[#26071A] space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold text-[#6E0D42]">
              <Brain className="w-4 h-4" />
              <span>Gemini AI রিস্টক কৌশল</span>
            </div>
            <div className="whitespace-pre-line leading-relaxed">{aiAdvice}</div>
          </div>
        )}

        {budgetPlan.items.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-4 text-xs bg-[#FCF9F2] p-3 rounded-xl border border-[#EBDDCF] tabular-nums">
              <span>
                মোট খরচ: <strong className="text-[#26071A]">{formatINR(budgetPlan.spent)}</strong>
              </span>
              <span>
                সম্ভাব্য নিট লাভ:{' '}
                <strong className="text-[#15803D]">{formatINR(budgetPlan.expectedProfit)}</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {budgetPlan.items.map((item) => (
                <div
                  key={item.product.id}
                  className="rounded-xl border border-[#EBDDCF] p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#26071A] truncate">
                      {item.product.productName}
                    </p>
                    <p className="text-[#6E5462] tabular-nums">
                      কিনুন: <strong>{item.qty} পিস</strong> · মার্জিন {item.marginPercent}%
                    </p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <span className="font-bold text-[#6E0D42] block">
                      {formatINR(item.cost)}
                    </span>
                    <span className="text-[11px] text-[#15803D]">
                      লাভ +{formatINR(item.expectedProfit)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
