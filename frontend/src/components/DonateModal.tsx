import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { X, Copy, Check, Heart, ShieldCheck } from 'lucide-react';

export const DONATE_EVM_ADDRESS = '0xdf9740a9b0359c5b69202a3a7108fe7f33bb3871';

const SUPPORTED_NETWORKS = ['Ethereum', 'Base', 'Arbitrum', 'Optimism', 'Polygon', '+60 EVM'];

interface DonateModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const DonateModal: React.FC<DonateModalProps> = ({ isOpen, onClose }) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(DONATE_EVM_ADDRESS);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard error
    }
  };

  const prefix = DONATE_EVM_ADDRESS.slice(0, 8);
  const middle = DONATE_EVM_ADDRESS.slice(8, -6);
  const suffix = DONATE_EVM_ADDRESS.slice(-6);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="glass-card relative w-full max-w-md rounded-3xl p-6 border border-white/[0.12] shadow-[0_24px_80px_rgba(0,0,0,0.65)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Subtle ambient glow */}
        <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-44 rounded-full bg-[#c49bff]/20 blur-3xl" />

        {/* Header */}
        <div className="relative flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#c49bff]/15 border border-[#c49bff]/30 flex items-center justify-center text-[#c49bff] shrink-0">
              <Heart className="w-5 h-5 fill-[#c49bff]/30" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">
                Підтримати TradeBook
              </h2>
              <p className="text-xs text-purple-200/60 mt-0.5">
                Донат на розвиток та підтримку платформи
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити"
            className="p-1.5 rounded-xl text-purple-200/50 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Networks */}
        <div className="relative mt-5 flex flex-wrap items-center justify-center gap-1.5">
          {SUPPORTED_NETWORKS.map((net) => (
            <span
              key={net}
              className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-white/[0.05] border border-white/[0.08] text-purple-100/80"
            >
              {net}
            </span>
          ))}
        </div>

        {/* QR Code */}
        <div className="relative mt-4 flex flex-col items-center">
          <div className="p-4 rounded-2xl bg-white shadow-[0_0_40px_rgba(196,155,255,0.22)] ring-1 ring-[#c49bff]/30">
            <QRCodeSVG
              value={DONATE_EVM_ADDRESS}
              size={184}
              level="M"
              bgColor="#ffffff"
              fgColor="#130b24"
            />
          </div>
          <span className="mt-2.5 text-[11px] text-purple-200/50">
            Скануйте QR-код у будь-якому EVM-гаманці
          </span>
        </div>

        {/* Wallet Address + Copy */}
        <div className="relative mt-4 p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.08] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-purple-200/50">
              EVM-адреса
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400/90 font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>EVM-сумісна</span>
            </span>
          </div>

          <div className="font-mono text-xs sm:text-[13px] leading-relaxed break-all select-all bg-black/25 rounded-xl px-3 py-2.5 border border-white/[0.05]">
            <span className="text-white font-semibold">{prefix}</span>
            <span className="text-purple-200/60">{middle}</span>
            <span className="text-white font-semibold">{suffix}</span>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className={`w-full py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              copied
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                : 'bg-[#c49bff] hover:bg-[#d1b2ff] text-[#130b24] shadow-[0_6px_24px_rgba(196,155,255,0.28)]'
            }`}
          >
            {copied ? (
              <>
                <Check className="w-4 h-4" />
                <span>Адресу скопійовано</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>Копіювати адресу</span>
              </>
            )}
          </button>
        </div>

        <p className="relative mt-4 text-center text-[11px] text-purple-200/45">
          Дякуємо за підтримку TradeBook!
        </p>
      </div>
    </div>
  );
};
