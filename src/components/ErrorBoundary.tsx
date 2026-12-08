import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'অ্যাপে একটি অপ্রত্যাশিত সমস্যা হয়েছে।',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Chittabilas ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendlyText = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed && parsed.error) {
          friendlyText = `ডেটাবেস অনুমতি বা সংযোগে সমস্যা: ${parsed.error}`;
        }
      } catch {
        // Keep original message
      }

      return (
        <div className="min-h-screen bg-[#FCF9F2] flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl border border-[#EBDDCF] bg-white p-6 text-center shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-[#FDECEF] text-[#B91C1C] flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-[#26071A]">কিছু একটা সমস্যা হয়েছে</h2>
            <p className="mt-2 text-sm text-[#6E5462] break-words">{friendlyText}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#6E0D42] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#550932] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>পুনরায় লোড করুন</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
