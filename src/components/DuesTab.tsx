import React, { useMemo, useState } from 'react';
import { CheckCircle2, IndianRupee, Phone, Search, UserCheck } from 'lucide-react';
import type { CustomerDueDoc, OperatorSession } from '../types';
import { receiveDuePayment } from '../services/firestoreService';
import { formatINR, formatTimestampBN } from '../utils/shopHelpers';

interface DuesTabProps {
  dues: CustomerDueDoc[];
  operator: OperatorSession;
}

export const DuesTab: React.FC<DuesTabProps> = ({ dues, operator }) => {
  const [search, setSearch] = useState('');
  const [selectedDue, setSelectedDue] = useState<CustomerDueDoc | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [busy, setBusy] = useState(false);

  const totalPendingDue = useMemo(
    () => dues.reduce((sum, d) => sum + d.totalDue, 0),
    [dues]
  );

  const filteredDues = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...dues]
      .filter((d) => {
        if (!q) return true;
        return (
          d.customerName.toLowerCase().includes(q) ||
          d.customerPhone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.totalDue - a.totalDue);
  }, [dues, search]);

  const handleOpenCollect = (due: CustomerDueDoc) => {
    setSelectedDue(due);
    setPayAmount(String(due.totalDue));
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDue) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setBusy(true);
    try {
      await receiveDuePayment({
        due: selectedDue,
        receivedAmount: amt,
        recordedBy: operator.username,
      });
      setSelectedDue(null);
      setPayAmount('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#EBDDCF] bg-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#6E5462]">মোট ক্রেতার বাকি পাওনা</p>
          <p className="mt-1 text-2xl font-bold text-[#9F1239] tabular-nums">
            {formatINR(totalPendingDue)}
          </p>
          <p className="text-xs text-[#6E5462] mt-0.5 tabular-nums">
            মোট {dues.length} জন ক্রেতার বাকি রয়েছে
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#6E5462] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="নাম বা ফোন নম্বর দিয়ে খুঁজুন..."
            className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] pl-10 pr-4 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none min-h-[44px]"
          />
        </div>
      </div>

      {filteredDues.length === 0 ? (
        <div className="rounded-2xl border border-[#EBDDCF] bg-white p-10 text-center">
          <CheckCircle2 className="w-10 h-10 text-[#15803D] mx-auto mb-2" />
          <p className="text-sm font-semibold text-[#26071A]">
            কোনো বাকি পাওনা নেই।
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-[#EBDDCF] bg-white divide-y divide-[#F3E9DD]">
          {filteredDues.map((due) => (
            <div
              key={due.id}
              className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#6E0D42]" />
                  <h4 className="text-sm font-bold text-[#26071A]">
                    {due.customerName}
                  </h4>
                  <span className="text-[11px] text-[#6E5462]">
                    ({due.lastUpdatedBy})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#6E5462]">
                  {due.customerPhone && (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Phone className="w-3 h-3" />
                      {due.customerPhone}
                    </span>
                  )}
                  {formatTimestampBN(due.updatedAt) && (
                    <span>আপডেট: {formatTimestampBN(due.updatedAt)}</span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4">
                <div className="text-right tabular-nums">
                  <span className="text-[11px] text-[#6E5462] block">বাকি পাওনা</span>
                  <span className="text-lg font-bold text-[#9F1239]">
                    {formatINR(due.totalDue)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => handleOpenCollect(due)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#6E0D42] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#550932] transition-colors min-h-[44px] whitespace-nowrap"
                >
                  <IndianRupee className="w-3.5 h-3.5" />
                  <span>টাকা জমা নিন</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedDue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleConfirmPayment}
            className="w-full max-w-sm rounded-2xl border border-[#EBDDCF] bg-white p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-bold text-[#26071A]">
              বাকি টাকা জমা নিন — {selectedDue.customerName}
            </h3>
            <p className="text-xs text-[#6E5462] tabular-nums">
              মোট বাকি আছে: <strong className="text-[#9F1239]">{formatINR(selectedDue.totalDue)}</strong>
            </p>
            <div>
              <label className="block text-xs font-semibold text-[#4D3442] mb-1">
                জমা টাকার পরিমাণ (₹)
              </label>
              <input
                type="number"
                min={1}
                max={selectedDue.totalDue}
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                required
                className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3.5 py-2.5 text-sm font-bold text-[#26071A] tabular-nums focus:border-[#6E0D42] focus:outline-none"
              />
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setSelectedDue(null)}
                className="flex-1 rounded-xl border border-[#EBDDCF] py-2.5 text-xs font-semibold text-[#6E5462] hover:bg-[#FAF3E8]"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-xl bg-[#6E0D42] py-2.5 text-xs font-semibold text-white hover:bg-[#550932] disabled:opacity-50"
              >
                {busy ? 'জমা হচ্ছে...' : 'জমা নিশ্চিত করুন'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
