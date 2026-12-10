import React from 'react';
import { useLanguage } from '../context/LanguageContext';

export type QuoteCurrency = 'USDT' | 'USDC';

interface QuoteSwitcherProps {
  activeQuote: QuoteCurrency | null;
  onSelect: (quote: QuoteCurrency) => void;
  prefix?: string;
  size?: 'sm' | 'md';
  titlePrefix?: string;
  className?: string;
}

const QUOTES: QuoteCurrency[] = ['USDT', 'USDC'];

/**
 * Segmented control for switching between /USDT and /USDC quote currencies.
 * Designed to sit either inside a trading-pair input or as a standalone toolbar pill.
 */
export const QuoteSwitcher: React.FC<QuoteSwitcherProps> = ({
  activeQuote,
  onSelect,
  prefix,
  size = 'sm',
  titlePrefix,
  className = '',
}) => {
  const { tr } = useLanguage();
  const isCompact = size === 'sm';
  const resolvedTitlePrefix = titlePrefix ?? tr('Котирування в', 'Quote in');

  return (
    <div
      role="group"
      aria-label={tr('Валюта котирування', 'Quote currency')}
      className={`inline-flex items-center gap-0.5 p-0.5 rounded-lg border bg-purple-900/[0.04] border-purple-500/15 dark:bg-white/[0.04] dark:border-white/[0.08] ${className}`}
    >
      {prefix && (
        <span className="text-[11px] font-medium text-purple-900/55 dark:text-purple-200/50 pl-2 pr-1 select-none leading-none">
          {prefix}
        </span>
      )}
      {QUOTES.map((quote) => {
        const isActive = activeQuote === quote;
        return (
          <button
            key={quote}
            type="button"
            onClick={() => onSelect(quote)}
            aria-pressed={isActive}
            title={`${resolvedTitlePrefix} /${quote}`}
            className={`inline-flex items-center justify-center font-mono font-semibold leading-none rounded-md transition-all cursor-pointer select-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-violet-500/60 dark:focus-visible:ring-[#c49bff]/60 ${
              isCompact ? 'h-6 px-2 text-[11px]' : 'h-7 px-2.5 text-[11px]'
            } ${
              isActive
                ? 'bg-violet-600/15 text-violet-700 shadow-xs dark:bg-[#c49bff]/22 dark:text-[#c49bff] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                : 'text-purple-900/55 hover:text-purple-950 hover:bg-purple-900/[0.06] dark:text-purple-200/55 dark:hover:text-white dark:hover:bg-white/[0.06]'
            }`}
          >
            /{quote}
          </button>
        );
      })}
    </div>
  );
};
