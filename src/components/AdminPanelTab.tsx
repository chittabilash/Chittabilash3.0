import React, { useRef, useState } from 'react';
import {
  Database,
  Download,
  KeyRound,
  MailPlus,
  RotateCcw,
  Shield,
  Trash2,
  Upload,
  UserPlus,
  Wand2,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  addApprovedGoogleEmail,
  createOrUpdateStaffUser,
  removeApprovedGoogleEmail,
  resetAllShopData,
  restoreFromBackupJson,
  seedMockData,
  updateStaffUserPasswordOrStatus,
} from '../services/firestoreService';
import type {
  ApprovedEmailDoc,
  CategoryDoc,
  CustomerDueDoc,
  LedgerEntryDoc,
  OperatorSession,
  ProductDoc,
  SaleDoc,
  StaffUserDoc,
} from '../types';

interface AdminPanelTabProps {
  operator: OperatorSession;
  staffUsers: StaffUserDoc[];
  approvedEmails: ApprovedEmailDoc[];
  categories: CategoryDoc[];
  products: ProductDoc[];
  sales: SaleDoc[];
  dues: CustomerDueDoc[];
  ledger: LedgerEntryDoc[];
}

export const AdminPanelTab: React.FC<AdminPanelTabProps> = ({
  operator,
  staffUsers,
  approvedEmails,
  categories,
  products,
  sales,
  dues,
  ledger,
}) => {
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'staff' | 'admin'>('staff');
  const [resetTarget, setResetTarget] = useState<string>('');
  const [resetPassword, setResetPassword] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [confirmZeroReset, setConfirmZeroReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const hashPasswordOnServer = async (password: string): Promise<string> => {
    const res = await fetch('/api/auth/hash-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${operator.token}`,
      },
      body: JSON.stringify({ password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'পাসওয়ার্ড হ্যাশ করা যায়নি।');
    return data.passwordHash;
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    setError('');
    const cleanId = newUsername.trim().toLowerCase().replace(/[^a-z0-9_\-]/g, '');
    if (cleanId.length < 2 || newPassword.length < 4) {
      setError('ইউজার আইডি (ইংরেজি অক্ষর/সংখ্যা) এবং কমপক্ষে ৪ অক্ষরের পাসওয়ার্ড দিন।');
      return;
    }

    setBusy(true);
    try {
      const passwordHash = await hashPasswordOnServer(newPassword);
      await createOrUpdateStaffUser({
        username: cleanId,
        displayName: newDisplayName.trim() || cleanId,
        role: newRole,
        passwordHash,
        active: true,
      });
      setNotice(`ইউজার "${cleanId}" সফলভাবে তৈরি হয়েছে।`);
      setNewUsername('');
      setNewDisplayName('');
      setNewPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ইউজার তৈরি করা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || resetPassword.length < 4) {
      setError('ইউজার নির্বাচন করুন এবং কমপক্ষে ৪ অক্ষরের নতুন পাসওয়ার্ড দিন।');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const passwordHash = await hashPasswordOnServer(resetPassword);
      await updateStaffUserPasswordOrStatus(resetTarget, { passwordHash });
      setNotice(`"${resetTarget}"-এর পাসওয়ার্ড পরিবর্তন করা হয়েছে।`);
      setResetTarget('');
      setResetPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'পাসওয়ার্ড পরিবর্তন করা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (user: StaffUserDoc) => {
    setBusy(true);
    try {
      await updateStaffUserPasswordOrStatus(user.username, {
        active: !user.active,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAddApprovedEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim() || !auth.currentUser) return;
    setBusy(true);
    setError('');
    try {
      await addApprovedGoogleEmail(newEmail.trim(), auth.currentUser.uid);
      setNotice(`${newEmail.trim()} ক্লাউড সিঙ্কের জন্য অনুমোদিত হয়েছে।`);
      setNewEmail('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ইমেইল যোগ করা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  const handleSeedMock = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await seedMockData(operator.username);
      setNotice('মক টেস্টের জন্য র‍্যান্ডম পণ্য, বিক্রি ও হিসাব ডেটা যোগ করা হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'মক ডেটা যোগ করা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  const handleResetAllZero = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await resetAllShopData(operator.username);
      setConfirmZeroReset(false);
      setNotice('সব পণ্য, বিক্রি, বাকি ও হিসাব রিসেট করে ০ (জিরো) করা হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ডেটা রিসেট করা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  const handleExportJSON = () => {
    const payload = {
      shop: 'চিত্তবিলাস',
      exportedAt: new Date().toISOString(),
      categories,
      products,
      sales,
      dues,
      ledger,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chittabilas_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCSV = () => {
    const headers = [
      'Category',
      'Brand',
      'Product Name',
      'Buying Price (INR)',
      'Selling Price (INR)',
      'Stock',
      'Reorder Threshold',
      'Expiry Date',
      'Last Sold By',
    ];
    const rows = products.map((p) => [
      `"${p.category.replace(/"/g, '""')}"`,
      `"${p.brand.replace(/"/g, '""')}"`,
      `"${p.productName.replace(/"/g, '""')}"`,
      p.buyingPrice,
      p.sellingPrice,
      p.stock,
      p.reorderThreshold,
      `"${p.expiryDate || ''}"`,
      `"${p.lastSoldBy || ''}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chittabilas_stock_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJSON = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await restoreFromBackupJson(parsed, operator.username);
      setNotice('JSON ব্যাকআপ থেকে পণ্য ও ক্যাটাগরি পুনরুদ্ধার করা হয়েছে।');
    } catch {
      setError('ভুল JSON ফাইল। অনুগ্রহ করে সঠিক ব্যাকআপ ফাইল দিন।');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {notice && (
        <div className="rounded-2xl bg-[#F0FDF4] border border-[#BBF7D0] px-4 py-3 text-xs font-semibold text-[#166534]">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-2xl bg-[#FDECEF] border border-[#F5C2C7] px-4 py-3 text-xs font-semibold text-[#991B1B]">
          {error}
        </div>
      )}

      {/* User ID & Password Creation + Forgotten Password Reset */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          onSubmit={handleCreateUser}
          className="rounded-2xl border border-[#EBDDCF] bg-white p-5 space-y-3.5"
        >
          <h3 className="text-sm font-bold text-[#6E0D42] flex items-center gap-2">
            <UserPlus className="w-4 h-4" />
            <span>নতুন ইউজার আইডি ও পাসওয়ার্ড তৈরি করুন</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#4D3442] mb-1">
                ইউজার আইডি (ইংরেজি)
              </label>
              <input
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="e.g. sumita"
                required
                className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3 py-2 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4D3442] mb-1">
                প্রদর্শিত নাম
              </label>
              <input
                type="text"
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
                placeholder="e.g. Sumita Roy"
                className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3 py-2 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#4D3442] mb-1">
                পাসওয়ার্ড
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="কমপক্ষে ৪ অক্ষর"
                required
                minLength={4}
                className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3 py-2 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4D3442] mb-1">
                ভূমিকা (Role)
              </label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as 'staff' | 'admin')}
                className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3 py-2 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
              >
                <option value="staff">Staff (বিক্রয় ও স্টক)</option>
                <option value="admin">Admin (পূর্ণ নিয়ন্ত্রণ)</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#6E0D42] py-2.5 text-xs font-semibold text-white hover:bg-[#550932] disabled:opacity-50 min-h-[42px]"
          >
            নতুন ইউজার যোগ করুন
          </button>
        </form>

        {/* Change / Reset Forgotten Password */}
        <form
          onSubmit={handleChangePassword}
          className="rounded-2xl border border-[#EBDDCF] bg-white p-5 space-y-3.5"
        >
          <h3 className="text-sm font-bold text-[#6E0D42] flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#C78E20]" />
            <span>পাসওয়ার্ড পরিবর্তন / ভুলে যাওয়া পাসওয়ার্ড রিসেট</span>
          </h3>

          <div>
            <label className="block text-xs font-semibold text-[#4D3442] mb-1">
              ইউজার নির্বাচন করুন
            </label>
            <select
              value={resetTarget}
              onChange={(e) => setResetTarget(e.target.value)}
              required
              className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
            >
              <option value="">-- ইউজার বাছুন --</option>
              {staffUsers.map((u) => (
                <option key={u.id} value={u.username}>
                  {u.username} ({u.displayName}) — {u.role}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4D3442] mb-1">
              নতুন পাসওয়ার্ড
            </label>
            <input
              type="password"
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder="নতুন পাসওয়ার্ড লিখুন"
              required
              minLength={4}
              className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={busy || !resetTarget}
            className="w-full rounded-xl bg-[#C91264] py-2.5 text-xs font-semibold text-white hover:bg-[#A80D52] disabled:opacity-50 min-h-[42px]"
          >
            পাসওয়ার্ড আপডেট করুন
          </button>
        </form>
      </div>

      {/* Active Staff Users List */}
      <section className="rounded-2xl border border-[#EBDDCF] bg-white overflow-hidden">
        <div className="px-5 py-3.5 bg-[#FAF3E8] border-b border-[#EBDDCF] flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#26071A] flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#6E0D42]" />
            <span>নিবন্ধিত ইউজার তালিকা ({staffUsers.length})</span>
          </h3>
        </div>
        <div className="divide-y divide-[#F3E9DD]">
          {staffUsers.map((u) => (
            <div
              key={u.id}
              className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
            >
              <div>
                <p className="font-bold text-[#26071A]">
                  {u.username}{' '}
                  <span className="font-normal text-[#6E5462]">
                    · {u.displayName} · {u.role === 'admin' ? 'Admin' : 'Staff'}
                  </span>
                </p>
                <p className={u.active ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                  {u.active ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
                </p>
              </div>
              {u.username !== operator.username && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleToggleActive(u)}
                  className="rounded-xl border border-[#EBDDCF] px-3 py-1.5 font-semibold text-[#6E0D42] hover:bg-[#FAF3E8]"
                >
                  {u.active ? 'নিষ্ক্রিয় করুন' : 'সক্রিয় করুন'}
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Multi-Device Cloud Sync Emails */}
      <section className="rounded-2xl border border-[#EBDDCF] bg-white p-5 space-y-3">
        <h3 className="text-sm font-bold text-[#26071A] flex items-center gap-2">
          <MailPlus className="w-4 h-4 text-[#6E0D42]" />
          <span>অন্যান্য স্টাফ ডিভাইসের Google সিঙ্ক অনুমতি</span>
        </h3>
        <p className="text-xs text-[#6E5462]">
          অন্য স্টাফের ফোনে এই অ্যাপ চালাতে চাইলে তাদের Google ইমেইলটি এখানে যোগ করুন, যাতে তারা একই দোকানের ক্লাউড ডেটা দেখতে ও বিক্রি করতে পারে।
        </p>

        <form onSubmit={handleAddApprovedEmail} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder="staff@gmail.com"
            required
            className="flex-1 rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3.5 py-2 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-[#6E0D42] px-5 py-2 text-xs font-semibold text-white hover:bg-[#550932] min-h-[42px]"
          >
            ইমেইল অনুমতি দিন
          </button>
        </form>

        {approvedEmails.length > 0 && (
          <div className="divide-y divide-[#F3E9DD] pt-2">
            {approvedEmails.map((em) => (
              <div
                key={em.id}
                className="py-2 flex items-center justify-between text-xs"
              >
                <span className="font-medium text-[#26071A]">{em.email}</span>
                <button
                  type="button"
                  onClick={() => removeApprovedGoogleEmail(em.id)}
                  className="text-[#B91C1C] hover:underline inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>সরান</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Mock Test Tools (Seed Random Data & Reset All to Zero) + Backup/CSV */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-[#D49B27]/50 bg-[#FFFDF8] p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#6E0D42] flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-[#C78E20]" />
            <span>মক টেস্ট টুলস (র‍্যান্ডম ডেটা ও জিরো রিসেট)</span>
          </h3>
          <p className="text-xs text-[#6E5462]">
            টেস্টিংয়ের জন্য নমুনা পণ্য, মেয়াদ, বিক্রি ও বাকি যোগ করুন অথবা সবকিছু রিসেট করে ০ করে দিন।
          </p>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={handleSeedMock}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#6E0D42] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#550932] disabled:opacity-50 min-h-[42px]"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>র‍্যান্ডম মক ডেটা যোগ করুন</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmZeroReset(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#F5C2C7] bg-[#FFF5F6] px-4 py-2.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FDECEF] disabled:opacity-50 min-h-[42px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>সব ডেটা রিসেট (০) করুন</span>
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-[#EBDDCF] bg-white p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#26071A] flex items-center gap-2">
            <Database className="w-4 h-4 text-[#6E0D42]" />
            <span>JSON ব্যাকআপ ও CSV এক্সপোর্ট</span>
          </h3>
          <p className="text-xs text-[#6E5462]">
            সমস্ত ডেটা ক্লাউডে সুরক্ষিত আছে; প্রয়োজনে অফলাইন ব্যাকআপ বা এক্সেল শীট ডাউনলোড করুন।
          </p>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleExportJSON}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3.5 py-2 text-xs font-semibold text-[#26071A] hover:bg-[#FAF3E8] min-h-[40px]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>JSON ব্যাকআপ</span>
            </button>

            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3.5 py-2 text-xs font-semibold text-[#26071A] hover:bg-[#FAF3E8] min-h-[40px]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV এক্সপোর্ট</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImportJSON}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3.5 py-2 text-xs font-semibold text-[#6E0D42] hover:bg-[#FAF3E8] min-h-[40px]"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>JSON রিস্টোর</span>
            </button>
          </div>
        </section>
      </div>

      {confirmZeroReset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="max-w-sm w-full rounded-2xl border border-[#EBDDCF] bg-white p-6 space-y-4 shadow-xl">
            <h4 className="text-base font-bold text-[#B91C1C]">
              সব ডেটা ০ (জিরো) করতে নিশ্চিত?
            </h4>
            <p className="text-xs text-[#6E5462] leading-relaxed">
              এটি সমস্ত পণ্য, বিক্রি, বাকি খাতা ও হিসাব খাতার এন্ট্রি মুছে ০ করে দেবে। ইউজার অ্যাকাউন্টগুলো অক্ষত থাকবে।
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmZeroReset(false)}
                className="flex-1 rounded-xl border border-[#EBDDCF] py-2.5 text-xs font-semibold text-[#6E5462]"
              >
                না, ফিরে যান
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleResetAllZero}
                className="flex-1 rounded-xl bg-[#B91C1C] py-2.5 text-xs font-semibold text-white hover:bg-[#991B1B]"
              >
                {busy ? 'রিসেট হচ্ছে...' : 'হ্যাঁ, ০ করুন'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
