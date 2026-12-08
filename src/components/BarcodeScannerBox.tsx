import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, Image as ImageIcon, Loader2, X } from 'lucide-react';

interface BarcodeScannerBoxProps {
  onDetected: (code: string) => void;
  onClose: () => void;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.QR_CODE,
];

export const BarcodeScannerBox: React.FC<BarcodeScannerBoxProps> = ({
  onDetected,
  onClose,
}) => {
  const reactId = useId().replace(/:/g, '');
  const cameraContainerId = `chittabilas-cam-${reactId}`;
  const fileContainerId = `chittabilas-file-${reactId}`;

  const cameraScannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const handledRef = useRef(false);
  const onDetectedRef = useRef(onDetected);

  const [cameraStarting, setCameraStarting] = useState(true);
  const [cameraError, setCameraError] = useState('');
  const [fileScanning, setFileScanning] = useState(false);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    let cancelled = false;
    handledRef.current = false;

    const scanner = new Html5Qrcode(cameraContainerId, {
      formatsToSupport: SUPPORTED_FORMATS,
      verbose: false,
    });
    cameraScannerRef.current = scanner;

    const stopAndNotify = async (decodedText: string) => {
      if (handledRef.current) return;
      const clean = decodedText.trim();
      if (!clean) return;
      handledRef.current = true;
      try {
        await scanner.stop();
      } catch {
        // Ignore stop errors
      }
      try {
        scanner.clear();
      } catch {
        // Ignore clear errors
      }
      onDetectedRef.current(clean);
    };

    scanner
      .start(
        { facingMode: 'environment' },
        {
          fps: 12,
          qrbox: { width: 250, height: 110 },
        },
        (decodedText) => {
          void stopAndNotify(decodedText);
        },
        () => {
          // Ignore per-frame miss logs
        }
      )
      .then(() => {
        if (!cancelled) {
          setCameraStarting(false);
          setCameraError('');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCameraStarting(false);
          setCameraError(
            'ক্যামেরা চালু করা যায়নি বা অনুমতি নেই। নিচের বাটন থেকে বারকোড ছবি আপলোড করেও স্ক্যান করতে পারেন।'
          );
        }
      });

    return () => {
      cancelled = true;
      const active = cameraScannerRef.current;
      cameraScannerRef.current = null;
      if (active) {
        active
          .stop()
          .catch(() => {})
          .finally(() => {
            try {
              active.clear();
            } catch {
              // Ignore clear errors
            }
          });
      }
    };
  }, [cameraContainerId]);

  const handleFileScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFileScanning(true);
    setCameraError('');

    const fileScanner = new Html5Qrcode(fileContainerId, {
      formatsToSupport: SUPPORTED_FORMATS,
      verbose: false,
    });

    try {
      const decoded = await fileScanner.scanFile(file, false);
      const clean = decoded.trim();
      if (clean) {
        if (cameraScannerRef.current) {
          await cameraScannerRef.current.stop().catch(() => {});
        }
        onDetectedRef.current(clean);
      } else {
        setCameraError('ছবিতে কোনো স্পষ্ট বারকোড পাওয়া যায়নি।');
      }
    } catch {
      setCameraError('ছবি থেকে বারকোড পড়া যায়নি। পরিষ্কার ছবি বা PNG স্টিকার ব্যবহার করুন।');
    } finally {
      try {
        fileScanner.clear();
      } catch {
        // Ignore
      }
      setFileScanning(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[#D49B27]/60 bg-[#FAF3E8] p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[#6E0D42]">
          <Camera className="w-4 h-4 text-[#C78E20]" />
          <span>বারকোড স্ক্যান করুন (ক্যামেরা বা PNG ছবি)</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 rounded-lg border border-[#EBDDCF] bg-white px-2.5 py-1 text-xs font-semibold text-[#6E5462] hover:bg-[#FFF5F8]"
        >
          <X className="w-3.5 h-3.5" />
          <span>বন্ধ করুন</span>
        </button>
      </div>

      {/* Live camera feed container */}
      <div className="relative overflow-hidden rounded-xl border border-[#EBDDCF] bg-black/90 min-h-[200px] flex items-center justify-center">
        <div id={cameraContainerId} className="w-full" />
        {cameraStarting && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/75 text-white text-xs">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>ক্যামেরা চালু হচ্ছে...</span>
          </div>
        )}
      </div>

      {/* Hidden container dedicated to image file scanning */}
      <div id={fileContainerId} className="hidden" />

      {cameraError && (
        <p className="rounded-xl bg-[#FDECEF] border border-[#F5C2C7] px-3 py-2 text-xs font-medium text-[#991B1B]">
          {cameraError}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-[#6E5462]">
          টিপস: USB বা Bluetooth বারকোড স্ক্যানার দিয়ে সরাসরি উপরের সার্চ বক্সেও স্ক্যান করতে পারবেন।
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileScan}
          className="hidden"
        />
        <button
          type="button"
          disabled={fileScanning}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#6E0D42]/30 bg-white px-3 py-2 text-xs font-semibold text-[#6E0D42] hover:bg-[#FFF5F8] disabled:opacity-50 min-h-[40px]"
        >
          {fileScanning ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <ImageIcon className="w-3.5 h-3.5" />
          )}
          <span>{fileScanning ? 'পড়া হচ্ছে...' : 'ছবি / PNG থেকে স্ক্যান'}</span>
        </button>
      </div>
    </div>
  );
};
