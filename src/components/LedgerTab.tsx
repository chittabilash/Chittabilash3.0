import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Plus, Receipt } from 'lucide-react';
import type { LedgerEntryDoc, OperatorSession } from '../types';
import { addShopExpense } from '../services/firestoreService';
import { formatINR, formatTimestampBN } from '../utils/shopHelpers';

interface LedgerTabProps {
  ledger: LedgerEntryDoc[];
  operator: OperatorSession;
}

export const LedgerTab: React.FC<LedgerTabProps> = ({ ledger, operator }) => {
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [expenseTitle, setExpenseTitle] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [busy, setBusy] = useState(false);

  const summary = useMemo(() => {
    const cashSales = ledger
      .filter((l) => l.type === 'sale')
      .reduce((s, l) => s + l.amount, 0);
    const dueCollected = ledger
      .filter((l) => l.type === 'due_collection')
      .reduce((s, l) => s + l.amount, 0);
    const expenses = ledger
      .filter((l) => l.type === 'expense')
      .reduce((s, l) => s + l.amount, 0);
    const netProfit = ledger.reduce((s, l) => s + l.profitAmount, 0);

    return { cashSales, dueCollected, expenses, netProfit };
  }, [ledger]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(expenseAmount);
    if (!expenseTitle.trim() || !Number.isFinite(amt) || amt <= 0) return;
    setBusy(true);
    try {
      await addShopExpense({
        title: expenseTitle,
        amount: amt,
        recordedBy: operator.username,
      });
      setExpenseTitle('');
      setExpenseAmount('');
      setShowExpenseForm(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-4">
          <p className="text-xs text-[#6E5462]">নগদ বিক্রি আয়</p>
          <p className="mt-1.5 text-xl font-bold text-[#26071A] tabular-nums">
            {formatINR(summary.cashSales)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-4">
          <p className="text-xs text-[#6E5462]">বাকি আদায় (জমা)</p>
          <p className="mt-1.5 text-xl font-bold text-[#6E0D42] tabular-nums">
            {formatINR(summary.dueCollected)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-4">
          <p className="text-xs text-[#6E5462]">মোট দোকান খরচ</p>
          <p className="mt-1.5 text-xl font-bold text-[#B91C1C] tabular-nums">
            {formatINR(summary.expenses)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#D49B27]/50 bg-[#FFFDF8] p-4">
          <p className="text-xs text-[#6E5462]">নিট বাস্তব লাভ</p>
          <p
            className={`mt-1.5 text-xl font-bold tabular-nums ${
              summary.netProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
            }`}
          >
            {formatINR(summary.netProfit)}
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-[#EBDDCF] bg-white overflow-hidden">
        <div className="p-4 sm:px-5 bg-[#FAF3E8] border-b border-[#EBDDCF] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#6E0D42]" />
            <h3 className="text-sm font-bold text-[#26071A]">সমস্ত লেনদেনের হিসাব খাতা</h3>
          </div>

          <button
            type="button"
            onClick={() => setShowExpenseForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#6E0D42] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#550932] min-h-[40px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>খরচ যোগ করুন</span>
          </button>
        </div>

        {showExpenseForm && (
          <form
            onSubmit={handleAddExpense}
            className="p-4 sm:px-5 bg-[#FCF9F2] border-b border-[#EBDDCF] flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              value={expenseTitle}
              onChange={(e) => setExpenseTitle(e.target.value)}
              placeholder="খরচের বিবরণ (যেমন: বিদ্যুৎ বিল, প্যাকেট, চা)"
              required
              className="flex-1 rounded-xl border border-[#EBDDCF] bg-white px-3.5 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
            />
            <input
              type="number"
              min={1}
              value={expenseAmount}
              onChange={(e) => setExpenseAmount(e.target.value)}
              placeholder="টাকা (₹)"
              required
              className="w-full sm:w-36 rounded-xl border border-[#EBDDCF] bg-white px-3.5 py-2.5 text-sm font-bold text-[#26071A] tabular-nums focus:border-[#6E0D42] focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[#6E0D42] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#550932] disabled:opacity-50 whitespace-nowrap"
            >
              {busy ? 'সংরক্ষণ...' : 'সেভ করুন'}
            </button>
          </form>
        )}

        {ledger.length === 0 ? (
          <p className="p-10 text-center text-xs text-[#6E5462]">
            এখনো কোনো লেনদেন রেকর্ড হয়নি।
          </p>
        ) : (
          <div className="divide-y divide-[#F3E9DD]">
            {ledger.map((entry) => {
              const isExpense = entry.type === 'expense';
              return (
                <div
                  key={entry.id}
                  className="p-4 sm:px-5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isExpense
                          ? 'bg-[#FDECEF] text-[#B91C1C]'
                          : 'bg-[#F0FDF4] text-[#15803D]'
                      }`}
                    >
                      {isExpense ? (
                        <ArrowUpRight className="w-4 h-4" />
                      ) : (
                        <ArrowDownLeft className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#26071A] truncate">
                        {entry.title}{' '}
                        <span className="text-[11px] font-medium text-[#8C0E4E]">
                          ({entry.recordedBy})
                        </span>
                      </p>
                      <p className="text-xs text-[#6E5462]">
                        {entry.type === 'sale'
                          ? 'বিক্রি'
                          : entry.type === 'due_collection'
                          ? 'বাকি আদায়'
                          : 'দোকান খরচ'}{' '}
                        {formatTimestampBN(entry.createdAt) &&
                          `· ${formatTimestampBN(entry.createdAt)}`}
                      </p>
                    </div>
                  </div>

                  <div className="text-right tabular-nums shrink-0">
                    <span
                      className={`text-sm font-bold block ${
                        isExpense ? 'text-[#B91C1C]' : 'text-[#15803D]'
                      }`}
                    >
                      {isExpense ? '-' : '+'}
                      {formatINR(entry.amount)}
                    </span>
                    {!isExpense && (
                      <span className="text-[11px] text-[#6E5462]">
                        লাভ: {formatINR(entry.profitAmount)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
