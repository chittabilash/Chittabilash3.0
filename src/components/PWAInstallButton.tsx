import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-2 rounded-xl border border-[#D49B27]/50 bg-[#FFF8E7] px-3.5 py-2 text-xs font-semibold text-[#6E0D42] hover:bg-[#FCEEC9] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
      >
        <Download className="w-4 h-4 text-[#C78E20]" />
        <span>অ্যাপ ইনস্টল করুন</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#EBDDCF] bg-white px-3 py-2 text-xs font-semibold text-[#6E0D42] hover:bg-[#FAF3E8] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
        >
          <Smartphone className="w-4 h-4 text-[#C91264]" />
          <span>ফোনে ইনস্টল</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-[#EBDDCF] bg-white p-6 shadow-xl">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-bold text-[#26071A]">iPhone / iPad-এ ইনস্টল করুন</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-lg text-[#6E5462] hover:bg-[#FAF3E8]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-[#4D3442] leading-relaxed">
                ১. Safari ব্রাউজারের নিচে থাকা <strong>Share</strong> বাটনে ট্যাপ করুন।<br />
                ২. নিচে স্ক্রল করে <strong>Add to Home Screen</strong> সিলেক্ট করুন।<br />
                ৩. সমস্ত ডেটা ক্লাউডে সেভ থাকবে, তাই অ্যাপ আনইনস্টল করলেও কিছু হারাবে না।
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-xl bg-[#6E0D42] py-2.5 text-sm font-semibold text-white hover:bg-[#550932] transition-colors"
              >
                বুঝেছি
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
