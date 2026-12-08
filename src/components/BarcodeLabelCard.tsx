import React, { useEffect, useMemo, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { Download, Printer, RefreshCw, Barcode as BarcodeIcon } from 'lucide-react';
import { formatINR } from '../utils/shopHelpers';

interface BarcodeLabelCardProps {
  barcode: string;
  productName: string;
  brand?: string;
  sellingPrice?: number;
  onRegenerate?: () => void;
  compact?: boolean;
}

const COPY_OPTIONS = [1, 2, 4, 8, 12];

export const BarcodeLabelCard: React.FC<BarcodeLabelCardProps> = ({
  barcode,
  productName,
  brand,
  sellingPrice,
  onRegenerate,
  compact = false,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [copyCount, setCopyCount] = useState<number>(2);
  const [printing, setPrinting] = useState(false);

  const safeCode = useMemo(() => {
    const cleaned = (barcode || '').trim().replace(/[^a-zA-Z0-9_\-]/g, '');
    return cleaned || '890000000001';
  }, [barcode]);

  useEffect(() => {
    if (!svgRef.current) return;
    try {
      JsBarcode(svgRef.current, safeCode, {
        format: 'CODE128',
        displayValue: true,
        fontSize: compact ? 12 : 13,
        height: compact ? 44 : 52,
        width: compact ? 1.6 : 1.9,
        margin: 6,
        background: '#ffffff',
        lineColor: '#111827',
      });
    } catch {
      // Ignore transient invalid intermediate values
    }
  }, [safeCode, compact]);

  const buildStickerDataUrl = (): string => {
    const barCanvas = document.createElement('canvas');
    JsBarcode(barCanvas, safeCode, {
      format: 'CODE128',
      displayValue: true,
      fontSize: 22,
      fontOptions: 'bold',
      height: 92,
      width: 3,
      margin: 10,
      background: '#ffffff',
      lineColor: '#111827',
    });

    const width = 580;
    const height = 320;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return barCanvas.toDataURL('image/png');

    // Crisp white sticker canvas
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    // Subtle sticker border
    ctx.strokeStyle = '#D9C8B6';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, width - 16, height - 16);

    // Shop header & price
    ctx.fillStyle = '#6E0D42';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('চিত্তবিলাস', 28, 46);

    if (typeof sellingPrice === 'number' && sellingPrice > 0) {
      ctx.fillStyle = '#111827';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(formatINR(sellingPrice), width - 28, 46);
    }

    // Brand + Product Name
    const labelTitle = [brand?.trim(), productName?.trim() || 'New Product']
      .filter(Boolean)
      .join(' · ');
    ctx.fillStyle = '#26071A';
    ctx.font = '600 20px sans-serif';
    ctx.textAlign = 'left';

    const maxTextWidth = width - 56;
    let displayTitle = labelTitle;
    while (displayTitle.length > 8 && ctx.measureText(displayTitle).width > maxTextWidth) {
      displayTitle = `${displayTitle.slice(0, -2)}…`;
    }
    ctx.fillText(displayTitle, 28, 84);

    // Divider line
    ctx.strokeStyle = '#EFE4D8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(28, 102);
    ctx.lineTo(width - 28, 102);
    ctx.stroke();

    // Draw barcode centered below
    const maxBarWidth = width - 48;
    const scale = Math.min(1, maxBarWidth / Math.max(1, barCanvas.width));
    const drawW = barCanvas.width * scale;
    const drawH = Math.min(176, barCanvas.height * scale);
    const drawX = (width - drawW) / 2;
    const drawY = 118 + (176 - drawH) / 2;
    ctx.drawImage(barCanvas, drawX, drawY, drawW, drawH);

    return canvas.toDataURL('image/png');
  };

  const handleDownloadPng = () => {
    const dataUrl = buildStickerDataUrl();
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `chittabilas_barcode_${safeCode}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handlePrintSticker = () => {
    setPrinting(true);
    try {
      const dataUrl = buildStickerDataUrl();
      const stickersHtml = Array.from({ length: copyCount })
        .map(
          () =>
            `<div class="sticker"><img src="${dataUrl}" alt="Barcode ${safeCode}" /></div>`
        )
        .join('');

      const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Barcode Print - ${safeCode}</title>
    <style>
      @page { margin: 8mm; }
      body {
        margin: 0;
        padding: 8px;
        background: #fff;
        font-family: sans-serif;
      }
      .grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }
      .sticker {
        border: 1px dashed #cbd5e1;
        padding: 4px;
        display: flex;
        align-items: center;
        justify-content: center;
        break-inside: avoid;
      }
      .sticker img {
        width: 100%;
        max-width: 280px;
        height: auto;
        display: block;
      }
    </style>
  </head>
  <body>
    <div class="grid">${stickersHtml}</div>
  </body>
</html>`;

      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';

      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } finally {
          setTimeout(() => {
            iframe.remove();
            setPrinting(false);
          }, 1500);
        }
      };

      iframe.srcdoc = html;
      document.body.appendChild(iframe);
    } catch {
      setPrinting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[#EBDDCF] bg-[#FCF9F2] p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[#6E0D42]">
          <BarcodeIcon className="w-4 h-4 text-[#C78E20]" />
          <span>অটো বারকোড স্টিকার (Code-128)</span>
        </div>

        <div className="flex items-center gap-2">
          {onRegenerate && (
            <button
              type="button"
              onClick={onRegenerate}
              className="inline-flex items-center gap-1 rounded-lg border border-[#EBDDCF] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4D3442] hover:bg-[#FAF3E8]"
            >
              <RefreshCw className="w-3 h-3" />
              <span>নতুন কোড</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Sticker Preview */}
      <div className="rounded-xl border border-[#EBDDCF] bg-white px-3 py-2.5 flex flex-col items-center justify-center text-center">
        <div className="w-full flex items-center justify-between text-[11px] font-semibold text-[#6E5462] px-1 mb-1">
          <span className="truncate text-[#26071A]">
            {productName.trim() || 'নতুন পণ্য'}
            {brand?.trim() ? ` (${brand.trim()})` : ''}
          </span>
          {typeof sellingPrice === 'number' && sellingPrice > 0 && (
            <span className="font-bold text-[#6E0D42] tabular-nums shrink-0 ml-2">
              {formatINR(sellingPrice)}
            </span>
          )}
        </div>
        <svg ref={svgRef} className="max-w-full h-auto" />
      </div>

      {/* Download & Print Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs text-[#4D3442]">
          <label htmlFor={`copies-${safeCode}`} className="font-medium">
            প্রিন্ট কপি:
          </label>
          <select
            id={`copies-${safeCode}`}
            value={copyCount}
            onChange={(e) => setCopyCount(Number(e.target.value))}
            className="rounded-lg border border-[#EBDDCF] bg-white px-2 py-1.5 text-xs font-bold text-[#26071A] focus:border-[#6E0D42] focus:outline-none min-h-[36px]"
          >
            {COPY_OPTIONS.map((count) => (
              <option key={count} value={count}>
                {count} টি
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#6E0D42]/30 bg-white px-3.5 py-2 text-xs font-semibold text-[#6E0D42] hover:bg-[#FFF5F8] min-h-[40px]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>ডাউনলোড (PNG)</span>
          </button>
          <button
            type="button"
            disabled={printing}
            onClick={handlePrintSticker}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#6E0D42] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#550932] disabled:opacity-50 min-h-[40px]"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{printing ? 'প্রস্তুত হচ্ছে...' : 'প্রিন্ট স্টিকার'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
