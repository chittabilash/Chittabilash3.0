import React, { useEffect, useState } from 'react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import { Lock, LogIn, ShieldCheck, UserCheck, Cloud, RefreshCw } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { createOrUpdateStaffUser, getStaffUser } from '../services/firestoreService';
import type { OperatorSession } from '../types';

const LOGO_SRC = `${import.meta.env.BASE_URL}assets/aistudio/file_00000000bb248211a708437527936097_e7f0e2c8.png`;

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) return null;
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

interface AuthGateScreenProps {
  firebaseUser: User | null;
  authLoading: boolean;
  shopAccess: { checked: boolean; authorized: boolean; isOwner: boolean; adminClaimed: boolean };
  onOperatorLogin: (session: OperatorSession) => void;
  onRefreshAccess: () => Promise<void>;
}

export const AuthGateScreen: React.FC<AuthGateScreenProps> = ({
  firebaseUser,
  authLoading,
  shopAccess,
  onOperatorLogin,
  onRefreshAccess,
}) => {
  const [hasEnvAdmin, setHasEnvAdmin] = useState(false);
  const [defaultAdminId, setDefaultAdminId] = useState('champak');
  const [setupUsername, setSetupUsername] = useState('champak');
  const [setupDisplayName, setSetupDisplayName] = useState('Champak (Admin)');
  const [setupPassword, setSetupPassword] = useState('');
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [ownerResetOpen, setOwnerResetOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/auth/env-admin-status')
      .then((r) => parseJsonSafe<{ hasEnvAdmin?: boolean; defaultAdminUsername?: string }>(r))
      .then((d) => {
        if (!d) return;
        setHasEnvAdmin(Boolean(d.hasEnvAdmin));
        if (d.defaultAdminUsername) {
          setDefaultAdminId(d.defaultAdminUsername);
          setSetupUsername(d.defaultAdminUsername);
        }
      })
      .catch(() => {});
  }, []);

  const handleGoogleSignIn = async () => {
    setError('');
    setBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('unauthorized-domain')) {
        setError(
          `এই ডোমেইনটি (${window.location.hostname}) Firebase-এ অনুমোদিত নয়। Firebase Console → Authentication → Settings → Authorized domains-এ ডোমেইনটি যোগ করুন।`
        );
      } else {
        setError(msg || 'Google সাইন-ইন করতে সমস্যা হয়েছে।');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleClaimFirstAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!setupUsername.trim() || setupPassword.length < 4) {
      setError('অ্যাডমিন আইডি এবং কমপক্ষে ৪ অক্ষরের পাসওয়ার্ড দিন।');
      return;
    }
    setBusy(true);
    try {
      const hashRes = await fetch('/api/auth/hash-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: setupPassword, isFirstRunSetup: true }),
      });
      const hashData = await parseJsonSafe<{ passwordHash?: string; error?: string }>(hashRes);
      if (!hashData) {
        throw new Error(
          'এই সাইটটি স্ট্যাটিক হোস্টিংয়ে (যেমন GitHub Pages) চলছে, তাই ব্যাকএন্ড লগইন API পাওয়া যায়নি। সম্পূর্ণ ফিচারসহ চালাতে AI Studio Publish বা Node সার্ভার ব্যবহার করুন।'
        );
      }
      if (!hashRes.ok || !hashData.passwordHash) {
        throw new Error(hashData.error || 'পাসওয়ার্ড সেট করতে সমস্যা হয়েছে।');
      }

      await createOrUpdateStaffUser({
        username: setupUsername.trim().toLowerCase(),
        displayName: setupDisplayName.trim() || setupUsername.trim(),
        role: 'admin',
        passwordHash: hashData.passwordHash,
        active: true,
        isFirstAdminClaim: true,
      });

      const storedUser = await getStaffUser(setupUsername.trim().toLowerCase());
      const loginRes = await fetch('/api/auth/verify-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: setupUsername.trim().toLowerCase(),
          password: setupPassword,
          storedUser,
        }),
      });
      const loginData = await parseJsonSafe<{
        user?: { username: string; displayName: string; role: 'admin' | 'staff' };
        token?: string;
        error?: string;
      }>(loginRes);
      if (!loginRes.ok || !loginData?.user || !loginData.token) {
        throw new Error(loginData?.error || 'লগইন সম্পন্ন হয়নি।');
      }
      await onRefreshAccess();
      onOperatorLogin({
        username: loginData.user.username,
        displayName: loginData.user.displayName,
        role: loginData.user.role,
        token: loginData.token,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সেটআপ ব্যর্থ হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleOperatorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanUser = loginUsername.trim().toLowerCase();
    if (!cleanUser || !loginPassword) {
      setError('ইউজার আইডি ও পাসওয়ার্ড লিখুন।');
      return;
    }
    setBusy(true);
    try {
      const storedUser = await getStaffUser(cleanUser);
      const res = await fetch('/api/auth/verify-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cleanUser,
          password: loginPassword,
          storedUser,
        }),
      });
      const data = await parseJsonSafe<{
        user?: { username: string; displayName: string; role: 'admin' | 'staff' };
        token?: string;
        error?: string;
      }>(res);
      if (!data) {
        throw new Error(
          'এই লিঙ্কটি স্ট্যাটিক হোস্টিংয়ে (GitHub Pages) চলছে, যেখানে ব্যাকএন্ড সার্ভার সক্রিয় নয়। পুরো অ্যাপ চালাতে Node সার্ভার বা AI Studio Publish লিঙ্ক ব্যবহার করুন।'
        );
      }
      if (!res.ok || !data.user || !data.token) {
        throw new Error(data.error || 'ভুল আইডি অথবা পাসওয়ার্ড।');
      }
      onOperatorLogin({
        username: data.user.username,
        displayName: data.user.displayName,
        role: data.user.role,
        token: data.token,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'লগইন করা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FCF9F2] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl border border-[#EBDDCF] bg-white p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col items-center text-center mb-6">
          <img
            src={LOGO_SRC}
            alt="চিত্তবিলাস লোগো"
            className="w-24 h-24 rounded-2xl object-cover border border-[#EBDDCF] shadow-sm mb-3"
          />
          <h1 className="text-2xl font-bold text-[#6E0D42]">চিত্তবিলাস</h1>
          <p className="text-sm font-medium text-[#A46B11] mt-0.5">
            চিত্ত ছুঁয়ে যাক প্রতিটি পছন্দ
          </p>
        </div>

        {authLoading || (firebaseUser && !shopAccess.checked) ? (
          <div className="py-10 text-center space-y-3">
            <div className="w-8 h-8 border-2 border-[#6E0D42] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm text-[#6E5462]">ক্লাউড স্টোর সংযোগ যাচাই হচ্ছে...</p>
          </div>
        ) : !firebaseUser ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#FAF3E8] border border-[#EBDDCF] p-4 text-sm text-[#4D3442]">
              <div className="flex items-center gap-2 font-semibold text-[#6E0D42] mb-1">
                <Cloud className="w-4 h-4" />
                <span>সুরক্ষিত ক্লাউড সিঙ্ক</span>
              </div>
              <p className="text-xs leading-relaxed">
                সমস্ত দোকানের ডেটা স্থায়ীভাবে সেভ রাখতে ও সব ইউজারের মধ্যে রিয়েল-টাইম সিঙ্ক চালু করতে প্রথমে আপনার Google অ্যাকাউন্ট দিয়ে সংযুক্ত হোন।
              </p>
            </div>

            {error && (
              <div className="rounded-xl bg-[#FDECEF] border border-[#F5C2C7] px-3.5 py-2.5 text-xs text-[#991B1B]">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleSignIn}
              className="w-full flex items-center justify-center gap-2.5 rounded-xl bg-[#6E0D42] px-4 py-3 text-sm font-semibold text-white hover:bg-[#550932] disabled:opacity-60 transition-colors min-h-[48px]"
            >
              <LogIn className="w-4 h-4" />
              <span>{busy ? 'সংযুক্ত হচ্ছে...' : 'Google দিয়ে ক্লাউড সিঙ্ক চালু করুন'}</span>
            </button>
          </div>
        ) : !shopAccess.authorized ? (
          <div className="space-y-4 text-center">
            <div className="rounded-2xl bg-[#FEF3C7] border border-[#FDE68A] p-4 text-xs text-[#92400E] leading-relaxed">
              আপনার অ্যাকাউন্ট (<strong>{firebaseUser.email}</strong>) এখনো এই দোকানের অনুমোদিত তালিকায় নেই। দোকানের অ্যাডমিনকে বলুন Admin Panel থেকে আপনার ইমেইলটি যোগ করতে।
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onRefreshAccess}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#EBDDCF] bg-white px-3 py-2.5 text-xs font-semibold text-[#6E0D42] hover:bg-[#FAF3E8]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>পুনরায় যাচাই</span>
              </button>
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="flex-1 rounded-xl bg-[#6E0D42] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#550932]"
              >
                অন্য অ্যাকাউন্ট
              </button>
            </div>
          </div>
        ) : (!shopAccess.adminClaimed && !hasEnvAdmin && shopAccess.isOwner) || (ownerResetOpen && shopAccess.isOwner) ? (
          <form onSubmit={handleClaimFirstAdmin} className="space-y-4">
            <div className="rounded-2xl bg-[#FAF3E8] border border-[#EBDDCF] p-3.5 text-xs text-[#4D3442]">
              <div className="flex items-center justify-between gap-2 font-semibold text-[#6E0D42] mb-1">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#C78E20]" />
                  <span>{ownerResetOpen ? 'অ্যাডমিন আইডি/পাসওয়ার্ড সেট বা রিসেট' : 'প্রথমবার অ্যাডমিন সেটআপ'}</span>
                </span>
                {ownerResetOpen && (
                  <button
                    type="button"
                    onClick={() => {
                      setOwnerResetOpen(false);
                      setError('');
                    }}
                    className="text-[11px] text-[#C91264] hover:underline"
                  >
                    ফিরে যান
                  </button>
                )}
              </div>
              <p>
                আপনার অ্যাডমিন আইডি (যেমন: <strong>{defaultAdminId}</strong>) এবং আপনার পছন্দের পাসওয়ার্ড সেট করুন।
              </p>
            </div>

            {error && (
              <div className="rounded-xl bg-[#FDECEF] border border-[#F5C2C7] px-3.5 py-2.5 text-xs text-[#991B1B]">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#4D3442] mb-1">অ্যাডমিন আইডি</label>
              <input
                type="text"
                value={setupUsername}
                onChange={(e) => setSetupUsername(e.target.value)}
                placeholder="champak"
                required
                className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3.5 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4D3442] mb-1">দোকানে প্রদর্শিত নাম</label>
              <input
                type="text"
                value={setupDisplayName}
                onChange={(e) => setSetupDisplayName(e.target.value)}
                placeholder="Champak"
                required
                className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3.5 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4D3442] mb-1">অ্যাডমিন পাসওয়ার্ড সেট করুন</label>
              <input
                type="password"
                value={setupPassword}
                onChange={(e) => setSetupPassword(e.target.value)}
                placeholder="নতুন পাসওয়ার্ড লিখুন"
                required
                minLength={4}
                className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3.5 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#6E0D42] py-3 text-sm font-semibold text-white hover:bg-[#550932] disabled:opacity-60 transition-colors min-h-[48px]"
            >
              {busy ? 'সংরক্ষণ হচ্ছে...' : 'অ্যাডমিন সেভ করে প্রবেশ করুন'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleOperatorSubmit} className="space-y-4">
            <div className="flex items-center justify-between text-xs text-[#6E5462] bg-[#FAF3E8] px-3 py-2 rounded-xl border border-[#EBDDCF]">
              <span className="truncate">ক্লাউড: {firebaseUser.email}</span>
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="text-[#C91264] font-semibold hover:underline shrink-0 ml-2"
              >
                পরিবর্তন
              </button>
            </div>

            {error && (
              <div className="rounded-xl bg-[#FDECEF] border border-[#F5C2C7] px-3.5 py-2.5 text-xs text-[#991B1B] space-y-2">
                <p>{error}</p>
                {shopAccess.isOwner && !hasEnvAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      if (loginUsername.trim()) {
                        setSetupUsername(loginUsername.trim().toLowerCase());
                      }
                      setOwnerResetOpen(true);
                      setError('');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#6E0D42] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#550932]"
                  >
                    নতুন পাসওয়ার্ড সেট / রিসেট করুন
                  </button>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#4D3442] mb-1">ইউজার আইডি</label>
              <div className="relative">
                <UserCheck className="w-4 h-4 text-[#6E5462] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="আপনার আইডি লিখুন (যেমন: champak)"
                  required
                  className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] pl-10 pr-3.5 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4D3442] mb-1">পাসওয়ার্ড</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#6E5462] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="পাসওয়ার্ড লিখুন"
                  required
                  className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] pl-10 pr-3.5 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#6E0D42] py-3 text-sm font-semibold text-white hover:bg-[#550932] disabled:opacity-60 transition-colors min-h-[48px]"
            >
              {busy ? 'যাচাই হচ্ছে...' : 'দোকানে প্রবেশ করুন'}
            </button>

            {shopAccess.isOwner && !hasEnvAdmin && (
              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setOwnerResetOpen(true);
                    setError('');
                  }}
                  className="text-xs font-semibold text-[#6E0D42] hover:underline"
                >
                  প্রথমবার অ্যাডমিন সেট / পাসওয়ার্ড রিসেট করুন
                </button>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
