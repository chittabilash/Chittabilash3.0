import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BookOpen,
  CalendarClock,
  Camera,
  LayoutDashboard,
  LogOut,
  Package,
  Plus,
  Shield,
  ShoppingBag,
  Sparkles,
  Users,
} from 'lucide-react';
import { auth, testConnection } from './firebase';
import {
  ensureShopMembershipAndInit,
  subscribeShopCollection,
} from './services/firestoreService';
import type {
  ApprovedEmailDoc,
  CategoryDoc,
  CustomerDueDoc,
  LedgerEntryDoc,
  OperatorSession,
  ProductDoc,
  SaleDoc,
  StaffUserDoc,
  TabId,
} from './types';
import { getExpiryStatus } from './utils/shopHelpers';
import { AuthGateScreen } from './components/AuthGateScreen';
import { DashboardTab } from './components/DashboardTab';
import { StockTab } from './components/StockTab';
import { ExpiryTab } from './components/ExpiryTab';
import { AIAnalyzerTab } from './components/AIAnalyzerTab';
import { DuesTab } from './components/DuesTab';
import { LedgerTab } from './components/LedgerTab';
import { AdminPanelTab } from './components/AdminPanelTab';
import { ProductModal } from './components/ProductModal';
import { SaleModal } from './components/SaleModal';
import { PWAInstallButton } from './components/PWAInstallButton';

const LOGO_SRC = `${import.meta.env.BASE_URL}assets/aistudio/file_00000000bb248211a708437527936097_e7f0e2c8.png`;

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [shopAccess, setShopAccess] = useState({
    checked: false,
    authorized: false,
    isOwner: false,
    adminClaimed: false,
  });
  const [operator, setOperator] = useState<OperatorSession | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Real-time synced collections from Firestore
  const [categories, setCategories] = useState<CategoryDoc[]>([]);
  const [products, setProducts] = useState<ProductDoc[]>([]);
  const [sales, setSales] = useState<SaleDoc[]>([]);
  const [dues, setDues] = useState<CustomerDueDoc[]>([]);
  const [ledger, setLedger] = useState<LedgerEntryDoc[]>([]);
  const [staffUsers, setStaffUsers] = useState<StaffUserDoc[]>([]);
  const [approvedEmails, setApprovedEmails] = useState<ApprovedEmailDoc[]>([]);

  // Modals
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [scannerFocus, setScannerFocus] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductDoc | null>(null);
  const [saleModalOpen, setSaleModalOpen] = useState(false);

  useEffect(() => {
    testConnection();
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const verifyMembership = useCallback(async (user: User) => {
    if (!user.email) {
      setShopAccess({ checked: true, authorized: false, isOwner: false, adminClaimed: false });
      return;
    }
    const res = await ensureShopMembershipAndInit(user.uid, user.email);
    setShopAccess({ checked: true, ...res });
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthLoading(false);
      if (user) {
        await verifyMembership(user);
      } else {
        setShopAccess({
          checked: false,
          authorized: false,
          isOwner: false,
          adminClaimed: false,
        });
        setOperator(null);
      }
    });
    return unsub;
  }, [verifyMembership]);

  // Attach real-time Firestore listeners once Cloud Auth & Operator login are ready
  useEffect(() => {
    if (!firebaseUser || !shopAccess.authorized || !operator) return;

    const unsubs = [
      subscribeShopCollection<CategoryDoc>('categories', setCategories),
      subscribeShopCollection<ProductDoc>('products', setProducts, 'updatedAt'),
      subscribeShopCollection<SaleDoc>('sales', setSales, 'createdAt'),
      subscribeShopCollection<CustomerDueDoc>('dues', setDues, 'updatedAt'),
      subscribeShopCollection<LedgerEntryDoc>('ledger', setLedger, 'createdAt'),
    ];

    if (operator.role === 'admin') {
      unsubs.push(
        subscribeShopCollection<StaffUserDoc>('staffUsers', setStaffUsers)
      );
      if (shopAccess.isOwner) {
        unsubs.push(
          subscribeShopCollection<ApprovedEmailDoc>(
            'approvedEmails',
            setApprovedEmails
          )
        );
      }
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [firebaseUser, shopAccess.authorized, shopAccess.isOwner, operator]);

  const expiryAlertCount = useMemo(() => {
    return products.filter((p) => {
      const st = getExpiryStatus(p.expiryDate).status;
      return st === 'expired' || st === 'near_expiry';
    }).length;
  }, [products]);

  const navItems = useMemo(() => {
    const base: Array<{
      id: TabId;
      label: string;
      shortLabel: string;
      icon: React.ReactNode;
      badge?: number;
    }> = [
      { id: 'dashboard', label: 'ড্যাশবোর্ড', shortLabel: 'ড্যাশবোর্ড', icon: <LayoutDashboard className="w-4 h-4" /> },
      { id: 'stock', label: 'ক্যাটাগরি ও স্টক', shortLabel: 'স্টক', icon: <Package className="w-4 h-4" /> },
      {
        id: 'expiry',
        label: 'মেয়াদ অ্যালার্ট',
        shortLabel: 'মেয়াদ',
        icon: <CalendarClock className="w-4 h-4" />,
        badge: expiryAlertCount > 0 ? expiryAlertCount : undefined,
      },
      { id: 'ai', label: 'এআই অ্যানালাইজার', shortLabel: 'AI', icon: <Sparkles className="w-4 h-4" /> },
      { id: 'dues', label: 'বাকি খাতা', shortLabel: 'বাকি', icon: <Users className="w-4 h-4" /> },
      { id: 'ledger', label: 'হিসাব খাতা', shortLabel: 'হিসাব', icon: <BookOpen className="w-4 h-4" /> },
    ];
    if (operator?.role === 'admin') {
      base.push({
        id: 'admin',
        label: 'অ্যাডমিন প্যানেল',
        shortLabel: 'অ্যাডমিন',
        icon: <Shield className="w-4 h-4" />,
      });
    }
    return base;
  }, [operator?.role, expiryAlertCount]);

  if (!firebaseUser || !shopAccess.authorized || !operator) {
    return (
      <AuthGateScreen
        firebaseUser={firebaseUser}
        authLoading={authLoading}
        shopAccess={shopAccess}
        onOperatorLogin={(session) => {
          setOperator(session);
          setActiveTab('dashboard');
        }}
        onRefreshAccess={async () => {
          if (firebaseUser) await verifyMembership(firebaseUser);
        }}
      />
    );
  }

  const currentTabTitle =
    navItems.find((n) => n.id === activeTab)?.label || 'ড্যাশবোর্ড';

  return (
    <div className="min-h-screen bg-[#FCF9F2] text-[#26071A] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#EBDDCF] bg-white z-30">
        <div className="p-5 border-b border-[#F3E9DD] flex items-center gap-3">
          <img
            src={LOGO_SRC}
            alt="চিত্তবিলাস"
            className="w-12 h-12 rounded-xl object-cover border border-[#EBDDCF] shrink-0"
          />
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-[#6E0D42] truncate">চিত্তবিলাস</h1>
            <p className="text-[11px] font-medium text-[#A46B11] truncate">
              চিত্ত ছুঁয়ে যাক প্রতিটি পছন্দ
            </p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#6E0D42] text-white'
                    : 'text-[#4D3442] hover:bg-[#FAF3E8] hover:text-[#6E0D42]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-[#FFF3CD] text-[#92400E]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#F3E9DD] space-y-3">
          <PWAInstallButton />

          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF3E8] px-3 py-2 border border-[#EBDDCF]">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#26071A] truncate">
                {operator.displayName}
              </p>
              <p className="text-[11px] text-[#6E5462] truncate">
                ({operator.username}) · {operator.role === 'admin' ? 'Admin' : 'Staff'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOperator(null)}
              title="লগআউট"
              className="p-2 rounded-lg text-[#B91C1C] hover:bg-[#FDECEF]"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        {/* Compact Top Bar */}
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-[#EBDDCF] px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={LOGO_SRC}
              alt="চিত্তবিলাস"
              className="w-8 h-8 rounded-lg object-cover border border-[#EBDDCF] lg:hidden shrink-0"
            />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[#6E0D42] truncate">
                <span className="lg:hidden">চিত্তবিলাস · </span>
                {currentTabTitle}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditingProduct(null);
                setScannerFocus(true);
                setProductModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D49B27]/60 bg-[#FFF8E7] px-3 py-2 text-xs font-semibold text-[#6E0D42] hover:bg-[#FCEEC9] whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Camera className="w-4 h-4 text-[#C78E20]" />
              <span className="hidden sm:inline">ফটো স্ক্যান (AI)</span>
              <span className="sm:hidden">AI স্ক্যান</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingProduct(null);
                setScannerFocus(false);
                setProductModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#6E0D42] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#550932] whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">নতুন প্রোডাক্ট</span>
              <span className="sm:hidden">পণ্য</span>
            </button>

            <button
              type="button"
              onClick={() => setOperator(null)}
              aria-label="লগআউট"
              className="lg:hidden w-10 h-10 rounded-xl border border-[#EBDDCF] flex items-center justify-center text-[#B91C1C]"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Offline Banner */}
        {!isOnline && (
          <div className="bg-[#FEF3C7] border-b border-[#FDE68A] px-4 py-2 text-xs font-medium text-[#92400E] text-center">
            অফলাইন মোড — লোকাল ক্যাশ থেকে ডেটা দেখাচ্ছে; ইন্টারনেট ফিরলে স্বয়ংক্রিয়ভাবে সিঙ্ক হবে।
          </div>
        )}

        {/* Active Tab Content (extra bottom padding so fixed bottom dock never overlaps content) */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6 pb-36 lg:pb-24">
          {activeTab === 'dashboard' && (
            <DashboardTab
              products={products}
              sales={sales}
              dues={dues}
              ledger={ledger}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'stock' && (
            <StockTab
              products={products}
              categories={categories}
              onEditProduct={(p) => {
                setEditingProduct(p);
                setScannerFocus(false);
                setProductModalOpen(true);
              }}
              onAddProduct={() => {
                setEditingProduct(null);
                setScannerFocus(false);
                setProductModalOpen(true);
              }}
            />
          )}

          {activeTab === 'expiry' && (
            <ExpiryTab
              products={products}
              onEditProduct={(p) => {
                setEditingProduct(p);
                setScannerFocus(false);
                setProductModalOpen(true);
              }}
            />
          )}

          {activeTab === 'ai' && (
            <AIAnalyzerTab
              products={products}
              sales={sales}
              operator={operator}
            />
          )}

          {activeTab === 'dues' && (
            <DuesTab dues={dues} operator={operator} />
          )}

          {activeTab === 'ledger' && (
            <LedgerTab ledger={ledger} operator={operator} />
          )}

          {activeTab === 'admin' && operator.role === 'admin' && (
            <AdminPanelTab
              operator={operator}
              staffUsers={staffUsers}
              approvedEmails={approvedEmails}
              categories={categories}
              products={products}
              sales={sales}
              dues={dues}
              ledger={ledger}
            />
          )}

        </main>

        {/* Fixed Bottom Action + Navigation Dock (Always reachable without scrolling down) */}
        <div className="fixed bottom-0 left-0 lg:left-64 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#EBDDCF] shadow-[0_-4px_20px_rgba(38,7,26,0.06)]">
          <div className="max-w-7xl mx-auto px-2.5 sm:px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] space-y-1.5">
            {/* "বিক্রি যুক্ত করুন" CTA placed directly above the bottom tabs */}
            <button
              type="button"
              onClick={() => setSaleModalOpen(true)}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6E0D42] via-[#8C0E4E] to-[#C91264] py-2.5 px-4 text-sm font-bold text-white shadow-sm hover:opacity-95 active:scale-[0.99] transition-all min-h-[44px]"
            >
              <ShoppingBag className="w-4 h-4 text-[#F2C94C] shrink-0" />
              <span className="whitespace-nowrap">বিক্রি যুক্ত করুন (নতুন বিক্রি এন্ট্রি)</span>
            </button>

            {/* All Tabs moved to the bottom for mobile/tablet so no scrolling is required */}
            <nav
              aria-label="প্রধান নেভিগেশন"
              className="lg:hidden flex items-center gap-1 overflow-x-auto pt-0.5"
            >
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      window.scrollTo({ top: 0 });
                    }}
                    className={`relative flex-1 min-w-[54px] flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 rounded-xl text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
                      active
                        ? 'bg-[#6E0D42] text-white'
                        : 'text-[#4D3442] hover:bg-[#FAF3E8]'
                    }`}
                  >
                    <span className="relative inline-flex items-center justify-center">
                      {item.icon}
                      {item.badge !== undefined && (
                        <span
                          className={`absolute -top-1.5 -right-2.5 text-[9px] font-bold tabular-nums px-1 rounded leading-tight ${
                            active
                              ? 'bg-[#F2C94C] text-[#26071A]'
                              : 'bg-[#C91264] text-white'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </span>
                    <span className="leading-none mt-0.5">{item.shortLabel}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      </div>

      <ProductModal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        editingProduct={editingProduct}
        categories={categories}
        operator={operator}
        initialOpenScanner={scannerFocus}
      />

      <SaleModal
        open={saleModalOpen}
        onClose={() => setSaleModalOpen(false)}
        products={products}
        operator={operator}
      />
    </div>
  );
}
