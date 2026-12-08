import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { CategoryDoc, OperatorSession, ProductDoc } from '../types';
import { addCategory, saveProduct } from '../services/firestoreService';
import { calculateMargin, formatINR, generateProductBarcode } from '../utils/shopHelpers';
import { BarcodeLabelCard } from './BarcodeLabelCard';

interface ProductModalProps {
  open: boolean;
  onClose: () => void;
  editingProduct: ProductDoc | null;
  categories: CategoryDoc[];
  operator: OperatorSession;
  initialOpenScanner?: boolean;
}

export const ProductModal: React.FC<ProductModalProps> = ({
  open,
  onClose,
  editingProduct,
  categories,
  operator,
  initialOpenScanner,
}) => {
  const sortedCategories = useMemo(() => {
    const set = new Set<string>(categories.map((c) => c.name));
    if (editingProduct?.category) set.add(editingProduct.category);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [categories, editingProduct]);

  const [category, setCategory] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showNewCat, setShowNewCat] = useState(false);
  const [brand, setBrand] = useState('');
  const [productName, setProductName] = useState('');
  const [buyingPrice, setBuyingPrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [stock, setStock] = useState('10');
  const [reorderThreshold, setReorderThreshold] = useState('5');
  const [expiryDate, setExpiryDate] = useState('');
  const [barcode, setBarcode] = useState('');
  const [savedProductReceipt, setSavedProductReceipt] = useState<{
    productName: string;
    brand: string;
    sellingPrice: number;
    barcode: string;
  } | null>(null);

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [priceChecking, setPriceChecking] = useState(false);
  const [priceAnalysis, setPriceAnalysis] = useState('');
  const [priceItems, setPriceItems] = useState<
    Array<{
      title: string;
      store: string;
      price: number;
      mrp: number;
      rating: number | null;
      storeUrl: string;
      buyhatkeUrl: string;
    }>
  >([]);
  const [priceSources, setPriceSources] = useState<Array<{ uri: string; title: string }>>([]);
  const [priceError, setPriceError] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setScanError('');
    setPriceError('');
    setPriceAnalysis('');
    setPriceItems([]);
    setPriceSources([]);
    setFormError('');
    setShowNewCat(false);
    setNewCategoryName('');
    setSavedProductReceipt(null);

    if (editingProduct) {
      setCategory(editingProduct.category);
      setBrand(editingProduct.brand);
      setProductName(editingProduct.productName);
      setBuyingPrice(String(editingProduct.buyingPrice));
      setSellingPrice(String(editingProduct.sellingPrice));
      setStock(String(editingProduct.stock));
      setReorderThreshold(String(editingProduct.reorderThreshold));
      setExpiryDate(editingProduct.expiryDate || '');
      setBarcode(editingProduct.barcode || generateProductBarcode());
    } else {
      setCategory(sortedCategories[0] || 'Lipsticks');
      setBrand('');
      setProductName('');
      setBuyingPrice('');
      setSellingPrice('');
      setStock('10');
      setReorderThreshold('5');
      setExpiryDate('');
      setBarcode(generateProductBarcode());
    }
  }, [open, editingProduct, sortedCategories]);

  if (!open) return null;

  const { profitPerPc, marginPercent } = calculateMargin(
    Number(buyingPrice) || 0,
    Number(sellingPrice) || 0
  );

  const handleImageSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setScanError('');
    setScanning(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = () => reject(new Error('ছবি পড়া যায়নি।'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/ai/scan-product', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${operator.token}`,
        },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: file.type || 'image/jpeg',
          existingCategories: sortedCategories,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'স্ক্যান ব্যর্থ হয়েছে।');

      if (data.category) setCategory(data.category);
      if (data.brand) setBrand(data.brand);
      if (data.productName) setProductName(data.productName);
      if (data.estimatedSellingPrice > 0) {
        setSellingPrice(String(data.estimatedSellingPrice));
      }
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'ছবি স্ক্যান করা যায়নি।');
    } finally {
      setScanning(false);
    }
  };

  const handleCheckEcommercePrice = async () => {
    if (!productName.trim()) {
      setPriceError('দাম যাচাই করতে আগে পণ্যের নাম লিখুন।');
      return;
    }
    setPriceError('');
    setPriceChecking(true);
    try {
      const res = await fetch('/api/market-price/buyhatke', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${operator.token}`,
        },
        body: JSON.stringify({
          productName: productName.trim(),
          brand: brand.trim(),
          category: category.trim(),
          sellingPrice: Number(sellingPrice) || 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'BuyHatke থেকে দাম যাচাই করা যায়নি।');
      setPriceAnalysis(data.analysis || '');
      setPriceItems(Array.isArray(data.items) ? data.items : []);
      setPriceSources(Array.isArray(data.sources) ? data.sources : []);
    } catch (err) {
      setPriceError(err instanceof Error ? err.message : 'BuyHatke থেকে মূল্য যাচাই ব্যর্থ হয়েছে।');
    } finally {
      setPriceChecking(false);
    }
  };

  const handleAddInlineCategory = async () => {
    const clean = newCategoryName.trim();
    if (!clean) return;
    await addCategory(clean, operator.username);
    setCategory(clean);
    setNewCategoryName('');
    setShowNewCat(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!category.trim() || !brand.trim() || !productName.trim()) {
      setFormError('ক্যাটাগরি, ব্র্যান্ড ও পণ্যের নাম পূরণ করুন।');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveProduct(
        {
          id: editingProduct?.id,
          category: category.trim(),
          brand: brand.trim(),
          productName: productName.trim(),
          buyingPrice: Number(buyingPrice) || 0,
          sellingPrice: Number(sellingPrice) || 0,
          stock: Number(stock) || 0,
          reorderThreshold: Number(reorderThreshold) || 0,
          expiryDate: expiryDate.trim(),
          barcode,
        },
        operator.username
      );
      if (editingProduct) {
        onClose();
      } else {
        setSavedProductReceipt({
          productName: productName.trim(),
          brand: brand.trim(),
          sellingPrice: Number(sellingPrice) || 0,
          barcode: saved.barcode,
        });
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'সেভ করতে সমস্যা হয়েছে।');
    } finally {
      setSaving(false);
    }
  };

  const handleResetForNextProduct = () => {
    setSavedProductReceipt(null);
    setBrand('');
    setProductName('');
    setBuyingPrice('');
    setSellingPrice('');
    setStock('10');
    setReorderThreshold('5');
    setExpiryDate('');
    setPriceAnalysis('');
    setPriceItems([]);
    setPriceSources([]);
    setPriceError('');
    setFormError('');
    setBarcode(generateProductBarcode());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4 backdrop-blur-sm">
      <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[#EBDDCF] bg-white shadow-2xl">
        {/* Sticky Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-white border-b border-[#EBDDCF]">
          <div>
            <h2 className="text-base font-bold text-[#6E0D42]">
              {editingProduct
                ? 'পণ্য আপডেট করুন'
                : initialOpenScanner
                ? 'ফটো স্ক্যান (AI) ও নতুন পণ্য'
                : 'নতুন পণ্য যোগ করুন'}
            </h2>
            <p className="text-xs text-[#6E5462]">
              ক্যাটাগরি ও পণ্যের নাম ইংরেজিতে A-to-Z সাজানো থাকবে
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#6E5462] hover:bg-[#FAF3E8]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {savedProductReceipt ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] p-4 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold text-[#166534]">
                    পণ্য সফলভাবে সংরক্ষিত ও বারকোড তৈরি হয়েছে!
                  </h3>
                  <p className="text-xs text-[#15803D] mt-0.5">
                    {savedProductReceipt.productName} ({savedProductReceipt.brand}) — এখনই স্টিকার প্রিন্ট বা PNG ডাউনলোড করতে পারেন।
                  </p>
                </div>
              </div>

              <BarcodeLabelCard
                barcode={savedProductReceipt.barcode}
                productName={savedProductReceipt.productName}
                brand={savedProductReceipt.brand}
                sellingPrice={savedProductReceipt.sellingPrice}
              />

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleResetForNextProduct}
                  className="flex-1 rounded-xl border border-[#6E0D42]/30 bg-white py-3 text-sm font-semibold text-[#6E0D42] hover:bg-[#FFF5F8]"
                >
                  + আরেকটি পণ্য যোগ করুন
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 rounded-xl bg-[#6E0D42] py-3 text-sm font-semibold text-white hover:bg-[#550932]"
                >
                  সম্পন্ন
                </button>
              </div>
            </div>
          ) : (
            <>
          {/* AI Photo Scanner Section */}
          <div className="rounded-2xl border border-[#D49B27]/50 bg-[#FAF3E8] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-[#6E0D42]">
                <Sparkles className="w-4 h-4 text-[#C78E20]" />
                <span>AI প্রোডাক্ট ফটো স্ক্যানার (ক্যামেরা বা গ্যালারি)</span>
              </div>
              {scanning && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C91264]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>স্ক্যান হচ্ছে...</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleImageSelected}
                className="hidden"
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageSelected}
                className="hidden"
              />
              <button
                type="button"
                disabled={scanning}
                onClick={() => cameraInputRef.current?.click()}
                className="flex items-center justify-center gap-2 rounded-xl bg-[#6E0D42] py-2.5 px-4 text-xs font-semibold text-white hover:bg-[#550932] disabled:opacity-50 min-h-[44px]"
              >
                <Camera className="w-4 h-4" />
                <span>ক্যামেরা</span>
              </button>
              <button
                type="button"
                disabled={scanning}
                onClick={() => galleryInputRef.current?.click()}
                className="flex items-center justify-center gap-2 rounded-xl border border-[#6E0D42]/30 bg-white py-2.5 px-4 text-xs font-semibold text-[#6E0D42] hover:bg-[#FFF5F8] disabled:opacity-50 min-h-[44px]"
              >
                <ImageIcon className="w-4 h-4" />
                <span>গ্যালারি</span>
              </button>
            </div>

            {scanError && (
              <p className="text-xs text-[#B91C1C] font-medium">{scanError}</p>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {formError && (
              <div className="rounded-xl bg-[#FDECEF] border border-[#F5C2C7] px-3.5 py-2.5 text-xs text-[#991B1B]">
                {formError}
              </div>
            )}

            {/* Category + New Category */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-[#4D3442]">
                  Category (English A-Z) *
                </label>
                <button
                  type="button"
                  onClick={() => setShowNewCat((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#C91264] hover:underline"
                >
                  <Plus className="w-3 h-3" />
                  <span>নতুন ক্যাটাগরি</span>
                </button>
              </div>

              {showNewCat && (
                <div className="flex gap-2 mb-2">
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="New English Category (e.g. Hair Accessories)"
                    className="flex-1 rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3 py-2 text-xs text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddInlineCategory}
                    className="rounded-xl bg-[#6E0D42] px-3.5 py-2 text-xs font-semibold text-white"
                  >
                    যোগ করুন
                  </button>
                </div>
              )}

              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                required
                className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3.5 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none min-h-[44px]"
              >
                {sortedCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                {category && !sortedCategories.includes(category) && (
                  <option value={category}>{category}</option>
                )}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#4D3442] mb-1">
                  Brand / Company Name *
                </label>
                <input
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="e.g. Lakme, Classmate, Fogg"
                  required
                  className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3.5 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4D3442] mb-1">
                  Product Name (English) *
                </label>
                <input
                  type="text"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="e.g. Matte Lipstick Red Coat"
                  required
                  className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3.5 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
                />
              </div>
            </div>

            {/* E-Commerce Market Price Checker via BuyHatke */}
            <div className="rounded-2xl border border-[#EBDDCF] bg-[#FCF9F2] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#4D3442]">
                  BuyHatke-তে অনলাইন রেট যাচাই করুন (Amazon / Flipkart / Myntra / Nykaa)
                </span>
                <button
                  type="button"
                  disabled={priceChecking}
                  onClick={handleCheckEcommercePrice}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#6E0D42] bg-white px-3 py-1.5 text-xs font-semibold text-[#6E0D42] hover:bg-[#FAF3E8] disabled:opacity-50"
                >
                  {priceChecking ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>{priceChecking ? 'খোঁজা হচ্ছে...' : 'BuyHatke-তে দাম দেখুন'}</span>
                </button>
              </div>

              {priceError && (
                <p className="text-xs text-[#B91C1C]">{priceError}</p>
              )}

              {priceAnalysis && (
                <div className="rounded-xl bg-white border border-[#EBDDCF] p-3 text-xs text-[#26071A] space-y-2.5">
                  <div className="whitespace-pre-line leading-relaxed font-medium">
                    {priceAnalysis}
                  </div>

                  {priceItems.length > 0 && (
                    <div className="divide-y divide-[#F3E9DD] border-t border-[#F3E9DD] pt-1">
                      {priceItems.slice(0, 6).map((item, idx) => (
                        <div
                          key={idx}
                          className="py-2 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-[#26071A] truncate">
                              {item.title}
                            </p>
                            <p className="text-[11px] text-[#6E5462] tabular-nums">
                              {item.store}
                              {item.mrp > item.price && ` · MRP ${formatINR(item.mrp)}`}
                              {item.rating ? ` · ★ ${item.rating}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="font-bold text-[#6E0D42] tabular-nums">
                              {formatINR(item.price)}
                            </span>
                            <a
                              href={item.buyhatkeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="BuyHatke প্রাইস হিস্ট্রি দেখুন"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C91264] hover:underline"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>BuyHatke</span>
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {priceSources.length > 0 && (
                    <div className="pt-2 border-t border-[#F3E9DD] flex flex-wrap gap-3">
                      {priceSources.slice(0, 2).map((src, idx) => (
                        <a
                          key={idx}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6E0D42] hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span className="truncate max-w-[200px]">{src.title}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#4D3442] mb-1">
                  কেনা দাম (₹) *
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={buyingPrice}
                  onChange={(e) => setBuyingPrice(e.target.value)}
                  placeholder="0"
                  required
                  className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3.5 py-2.5 text-sm font-bold text-[#26071A] tabular-nums focus:border-[#6E0D42] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4D3442] mb-1">
                  বিক্রি দাম (₹) *
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  placeholder="0"
                  required
                  className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3.5 py-2.5 text-sm font-bold text-[#26071A] tabular-nums focus:border-[#6E0D42] focus:outline-none"
                />
              </div>
            </div>

            {/* Live Gross Margin Indicator (replaces removed manual monthly sales velocity) */}
            <div className="rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] px-4 py-2.5 flex items-center justify-between text-xs tabular-nums">
              <span className="font-medium text-[#166534]">
                প্রতি পিসে লাভ: <strong>{formatINR(profitPerPc)}</strong>
              </span>
              <span className="font-bold text-[#15803D]">
                গ্রস মার্জিন: {marginPercent}%
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#4D3442] mb-1">
                  বর্তমান স্টক (পিস) *
                </label>
                <input
                  type="number"
                  min={0}
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  required
                  className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3.5 py-2.5 text-sm font-bold text-[#26071A] tabular-nums focus:border-[#6E0D42] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4D3442] mb-1">
                  সর্বনিম্ন স্টক সীমা *
                </label>
                <input
                  type="number"
                  min={0}
                  value={reorderThreshold}
                  onChange={(e) => setReorderThreshold(e.target.value)}
                  required
                  className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3.5 py-2.5 text-sm font-bold text-[#26071A] tabular-nums focus:border-[#6E0D42] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4D3442] mb-1">
                  এক্সপায়ারি ডেট (ঐচ্ছিক)
                </label>
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full rounded-xl border border-[#EBDDCF] bg-[#FCF9F2] px-3 py-2.5 text-sm text-[#26071A] focus:border-[#6E0D42] focus:outline-none"
                />
              </div>
            </div>

            <BarcodeLabelCard
              barcode={barcode}
              productName={productName}
              brand={brand}
              sellingPrice={Number(sellingPrice) || 0}
              onRegenerate={() => setBarcode(generateProductBarcode())}
              compact
            />

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-xl border border-[#EBDDCF] py-3 text-sm font-semibold text-[#6E5462] hover:bg-[#FAF3E8]"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 rounded-xl bg-[#6E0D42] py-3 text-sm font-semibold text-white hover:bg-[#550932] disabled:opacity-50"
              >
                {saving
                  ? 'সংরক্ষণ হচ্ছে...'
                  : editingProduct
                  ? 'আপডেট সেভ করুন'
                  : 'পণ্য যোগ করুন'}
              </button>
            </div>
          </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
