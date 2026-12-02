import React, { useState, useEffect, useMemo } from 'react';
import type { DirectionType, MarketType, TradingAccount } from '../types';
import { GlassSelect } from './GlassSelect';
import {
  normalizeSymbolPair,
  changeSymbolQuote,
  isValidPair,
  detectQuoteCurrency,
} from '../utils/symbol';
import {
  Calculator,
  Copy,
  Check,
  RefreshCw,
  ArrowRight,
  AlertTriangle,
  ShieldCheck,
  Scale,
  Gauge,
  Wallet,
} from 'lucide-react';

export interface TradePrefillData {
  symbol?: string;
  market?: MarketType;
  direction?: DirectionType;
  entry_price?: number;
  quantity?: number;
  stop_loss?: number;
  take_profit?: number;
}

interface PositionCalculatorViewProps {
  currentBalance: number;
  accounts?: TradingAccount[];
  activeAccountId?: number | null;
  onCreateTradeFromCalc: (prefill: TradePrefillData) => void;
}

type RiskBasis = 'balance' | 'margin';

const QUICK_SYMBOLS: Record<MarketType, string[]> = {
  CRYPTO: ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BTC/USDC'],
  FOREX: ['EUR/USD', 'GBP/USD', 'USD/JPY'],
  STOCKS: ['NVDA/USDT', 'NVDA/USDT (IO)', 'AAPL/USDT', 'TSLA/USDT'],
  FUTURES: ['NQ/USD', 'ES/USD'],
  COMMODITIES: ['XAU/USD', 'WTI/USD'],
  OTHER: [],
};
const MARGIN_BALANCE_PCTS = [5, 10, 25, 50, 100];
const LEVERAGE_PRESETS = [1, 5, 10, 15, 20, 30, 40];
const RISK_PRESETS = [0.5, 1, 1.5, 2, 3, 5];
const RR_PRESETS = [1.5, 2, 2.5, 3, 4, 5];
const FEE_PRESETS = [
  { label: '0%', value: '0' },
  { label: '0.02%', value: '0.02' },
  { label: '0.05%', value: '0.05' },
];

export const PositionCalculatorView: React.FC<PositionCalculatorViewProps> = ({
  currentBalance,
  accounts = [],
  activeAccountId = null,
  onCreateTradeFromCalc,
}) => {
  const activeAccount = accounts.find((a) => a.id === activeAccountId) ?? null;

  const [symbol, setSymbol] = useState('BTC/USDT');
  const [market, setMarket] = useState<MarketType>('CRYPTO');
  const [direction, setDirection] = useState<DirectionType>('LONG');

  const [balanceInput, setBalanceInput] = useState<string>(() =>
    currentBalance > 0 ? currentBalance.toFixed(2) : '10000'
  );
  const [balanceTouched, setBalanceTouched] = useState(false);

  const [marginInput, setMarginInput] = useState<string>(() => {
    const base = currentBalance > 0 ? currentBalance : 10000;
    return (base * 0.1).toFixed(2);
  });
  const [marginTouched, setMarginTouched] = useState(false);
  const [leverage, setLeverage] = useState<number>(10);

  const [riskBasis, setRiskBasis] = useState<RiskBasis>('balance');
  const [riskPercent, setRiskPercent] = useState<string>('1');
  const [targetRR, setTargetRR] = useState<string>('3');

  const [entryPrice, setEntryPrice] = useState<string>('');
  const [feePercent, setFeePercent] = useState<string>('0.05');

  const [copiedField, setCopiedField] = useState<'qty' | 'sl' | 'tp' | 'notional' | null>(null);

  useEffect(() => {
    if (!balanceTouched && currentBalance > 0) {
      setBalanceInput(currentBalance.toFixed(2));
      if (!marginTouched) {
        setMarginInput((currentBalance * 0.1).toFixed(2));
      }
    }
  }, [currentBalance, balanceTouched, marginTouched]);

  const numBalance = Math.max(0, parseFloat(balanceInput) || 0);
  const numMargin = Math.max(0, parseFloat(marginInput) || 0);
  const numRiskPct = Math.max(0, parseFloat(riskPercent) || 0);
  const numRR = Math.max(0, parseFloat(targetRR) || 0);
  const numEntry = Math.max(0, parseFloat(entryPrice) || 0);
  const numFeePct = Math.max(0, parseFloat(feePercent) || 0);

  const handleSyncBalance = () => {
    const target = currentBalance > 0 ? currentBalance : 10000;
    setBalanceTouched(false);
    setBalanceInput(target.toFixed(2));
  };

  const handleLeverageChange = (val: number) => {
    const clamped = Math.min(40, Math.max(1, Math.round(val)));
    setLeverage(clamped);
  };

  const formatPrice = (p: number) => {
    if (p <= 0) return '—';
    if (p >= 1000) return p.toFixed(2);
    if (p >= 1) return p.toFixed(4);
    if (p >= 0.01) return p.toFixed(5);
    return p.toFixed(6);
  };

  const formatQty = (q: number) => {
    if (q <= 0) return '0';
    if (q >= 1000) return q.toFixed(2);
    if (q >= 1) return q.toFixed(4);
    if (q >= 0.01) return q.toFixed(5);
    return q.toFixed(6);
  };

  const calc = useMemo(() => {
    const feeRate = numFeePct / 100;
    const notionalValue = numMargin * leverage;
    const riskBaseAmount = riskBasis === 'balance' ? numBalance : numMargin;
    const riskAmount = (riskBaseAmount * numRiskPct) / 100;
    const effectiveRiskBalancePct = numBalance > 0 ? (riskAmount / numBalance) * 100 : 0;

    const estimatedFees = notionalValue * feeRate * 2;
    const netLossForMove = Math.max(0, riskAmount - estimatedFees);
    const slMovePct = notionalValue > 0 ? (netLossForMove / notionalValue) * 100 : 0;
    const tpMovePct = slMovePct * numRR;

    const potentialProfit = riskAmount * numRR;
    const roePct = numMargin > 0 ? (potentialProfit / numMargin) * 100 : 0;
    const roiBalancePct = numBalance > 0 ? (potentialProfit / numBalance) * 100 : 0;

    const quantity = numEntry > 0 && notionalValue > 0 ? notionalValue / numEntry : 0;

    let slPrice: number | null = null;
    let tpPrice: number | null = null;
    let liqPrice: number | null = null;

    if (numEntry > 0) {
      if (slMovePct > 0) {
        if (direction === 'LONG') {
          const rawSl = numEntry * (1 - slMovePct / 100);
          slPrice = rawSl > 0 ? rawSl : null;
          tpPrice = numEntry * (1 + tpMovePct / 100);
        } else {
          slPrice = numEntry * (1 + slMovePct / 100);
          const rawTp = numEntry * (1 - tpMovePct / 100);
          tpPrice = rawTp > 0 ? rawTp : null;
        }
      }
      if (leverage > 1) {
        liqPrice =
          direction === 'LONG'
            ? numEntry * (1 - 1 / leverage)
            : numEntry * (1 + 1 / leverage);
      }
    }

    let warning: string | null = null;
    if (numBalance > 0 && numMargin > numBalance) {
      warning = 'Вказана маржа перевищує поточний баланс рахунку.';
    } else if (numMargin > 0 && riskAmount > numMargin) {
      warning =
        'Сума ризику більша за виділену маржу — при ізольованій маржі позицію ліквідує раніше, ніж спрацює Stop Loss.';
    } else if (numMargin > 0 && riskAmount > 0 && estimatedFees >= riskAmount) {
      warning = 'Комісія перевищує суму ризику. Збільште ризик або зменшіть плече/маржу.';
    }

    return {
      valid: numMargin > 0 && riskAmount > 0 && notionalValue > 0,
      warning,
      margin: numMargin,
      notionalValue,
      quantity,
      riskAmount,
      effectiveRiskBalancePct,
      slMovePct,
      tpMovePct,
      slPrice,
      tpPrice,
      liqPrice,
      potentialProfit,
      plannedRR: numRR,
      roePct,
      roiBalancePct,
      estimatedFees,
    };
  }, [numBalance, numMargin, leverage, riskBasis, numRiskPct, numRR, numEntry, numFeePct, direction]);

  const baseTicker = symbol.includes('/') ? symbol.split('/')[0].trim() : symbol.trim() || 'UNIT';
  const marginPctOfBalance = numBalance > 0 ? (numMargin / numBalance) * 100 : 0;
  const activeQuote = detectQuoteCurrency(symbol);

  const handleQuoteClick = (quote: 'USDT' | 'USDC') => {
    if (!symbol.trim()) {
      setSymbol(`BTC/${quote}`);
      return;
    }
    const currentQuote = detectQuoteCurrency(symbol);
    if (currentQuote) {
      setSymbol(changeSymbolQuote(symbol, quote));
    } else {
      setSymbol(normalizeSymbolPair(symbol, quote));
    }
  };

  const handleCopy = async (field: 'qty' | 'sl' | 'tp' | 'notional', text: string) => {
    let copied = false;
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        // fall through to textarea fallback
      }
    }

    if (!copied) {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '0';
      document.body.appendChild(textarea);
      textarea.select();
      textarea.setSelectionRange(0, text.length);
      try {
        copied = document.execCommand('copy');
      } finally {
        document.body.removeChild(textarea);
      }
    }

    if (copied) {
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1500);
    }
  };

  const buildTradePlanClipboardText = () => {
    const normalized = symbol.trim() ? normalizeSymbolPair(symbol.trim(), 'USDT') : 'BTC/USDT';
    const pairLabel = isValidPair(normalized) ? normalized : symbol.trim().toUpperCase() || 'PAIR';
    const lines: string[] = [`${pairLabel} • ${direction} (${leverage}x)`];

    if (numEntry > 0) {
      lines.push(`Entry: $${formatPrice(numEntry)}`);
    }

    const tpPart = calc.tpPrice
      ? `$${formatPrice(calc.tpPrice)} (+${calc.tpMovePct.toFixed(2)}% | +$${calc.potentialProfit.toFixed(2)})`
      : `+${calc.tpMovePct.toFixed(2)}% (+$${calc.potentialProfit.toFixed(2)})`;
    const slPart = calc.slPrice
      ? `$${formatPrice(calc.slPrice)} (-${calc.slMovePct.toFixed(2)}% | -$${calc.riskAmount.toFixed(2)})`
      : `-${calc.slMovePct.toFixed(2)}% (-$${calc.riskAmount.toFixed(2)})`;

    lines.push(`TP: ${tpPart}`);
    lines.push(`SL: ${slPart}`);
    lines.push(`R:R: 1 : ${calc.plannedRR}`);

    const qtySuffix = calc.quantity > 0 ? ` (${formatQty(calc.quantity)} ${baseTicker})` : '';
    lines.push(`Маржа: $${calc.margin.toFixed(2)} | Об'єм: $${calc.notionalValue.toFixed(2)}${qtySuffix}`);
    lines.push(
      `Ризик: ${numRiskPct}% (-$${calc.riskAmount.toFixed(2)}) | ROE: +${calc.roePct.toFixed(1)}%`
    );

    if (calc.liqPrice) {
      lines.push(`Ліквідація (~): $${formatPrice(calc.liqPrice)}`);
    }

    return lines.join('\n');
  };

  const handleOpenTrade = () => {
    const normalized = symbol.trim() ? normalizeSymbolPair(symbol.trim(), 'USDT') : 'BTC/USDT';
    onCreateTradeFromCalc({
      symbol: isValidPair(normalized) ? normalized : 'BTC/USDT',
      market,
      direction,
      entry_price: numEntry > 0 ? numEntry : undefined,
      quantity: calc.valid && calc.quantity > 0 ? Number(formatQty(calc.quantity)) : undefined,
      stop_loss: calc.slPrice ? Number(formatPrice(calc.slPrice)) : undefined,
      take_profit: calc.tpPrice ? Number(formatPrice(calc.tpPrice)) : undefined,
    });
  };

  const rrRatio = calc.plannedRR > 0 ? calc.plannedRR : 0;
  const slBarPct = rrRatio > 0 ? Math.max(12, Math.min(50, (1 / (1 + rrRatio)) * 100)) : 35;
  const tpBarPct = 100 - slBarPct;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-violet-600/10 border border-violet-600/25 dark:bg-[#c49bff]/15 dark:border-[#c49bff]/30 flex items-center justify-center text-[#c49bff]">
              <Calculator className="w-5 h-5" />
            </span>
            <span>Калькулятор позиції</span>
          </h1>
          <p className="text-sm text-purple-200/50 mt-1">
            Вкажіть маржу, плече (1–40x), ризик у % та цільовий R:R — і отримайте готовий план угоди.
          </p>
        </div>

        {activeAccount && (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl glass-panel text-xs text-purple-200/80 self-start sm:self-auto">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: activeAccount.color || '#c49bff' }}
            />
            <span className="text-purple-200/55">Акаунт:</span>
            <span className="font-semibold text-white">{activeAccount.name}</span>
          </div>
        )}
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Inputs */}
        <div className="lg:col-span-7 glass-panel rounded-3xl p-5 sm:p-6 space-y-5">
          {/* 1. Market & Direction */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-purple-200/70 mb-1.5">Ринок</label>
              <GlassSelect
                variant="field"
                value={market}
                onChange={(val) => setMarket(val as MarketType)}
                options={[
                  { value: 'CRYPTO', label: 'Crypto' },
                  { value: 'FOREX', label: 'Forex' },
                  { value: 'STOCKS', label: 'Stocks' },
                  { value: 'FUTURES', label: 'Futures' },
                  { value: 'COMMODITIES', label: 'Commodities' },
                  { value: 'OTHER', label: 'Інше' },
                ]}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-purple-200/70 mb-1.5">Сторона</label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-purple-900/[0.06] border border-purple-500/15 dark:bg-white/[0.04] dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setDirection('LONG')}
                  className={`py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer focus:outline-none ${
                    direction === 'LONG'
                      ? 'accent-pill'
                      : 'text-purple-200/55 hover:text-white'
                  }`}
                >
                  LONG
                </button>
                <button
                  type="button"
                  onClick={() => setDirection('SHORT')}
                  className={`py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer focus:outline-none ${
                    direction === 'SHORT'
                      ? 'bg-rose-500 text-white shadow-sm'
                      : 'text-purple-200/55 hover:text-white'
                  }`}
                >
                  SHORT
                </button>
              </div>
            </div>
          </div>

          {/* 1b. Symbol + Quick Suggestions (same as TradeModal) */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-1.5">
                <label className="text-xs font-medium text-purple-200/70">Торгова пара</label>
                {isValidPair(symbol) && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.2 rounded-full font-mono">
                    <Check className="w-2.5 h-2.5" /> пара
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {QUICK_SYMBOLS[market]?.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => setSymbol(sym)}
                    className={`inline-flex items-center justify-center h-5 text-[10px] px-2 rounded-full border transition-colors leading-none cursor-pointer ${
                      symbol === sym
                        ? 'bg-violet-600/15 text-violet-700 border-violet-600/35 dark:bg-[#c49bff]/20 dark:text-[#c49bff] dark:border-[#c49bff]/40 font-semibold'
                        : 'bg-white/70 hover:bg-violet-600/10 text-purple-900/70 hover:text-violet-700 border-purple-500/15 dark:bg-white/[0.04] dark:hover:bg-[#c49bff]/20 dark:text-purple-200/65 dark:hover:text-[#c49bff] dark:border-white/[0.06]'
                    }`}
                  >
                    {sym}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative flex items-center">
              <input
                type="text"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                onBlur={() => {
                  if (symbol.trim()) {
                    setSymbol(normalizeSymbolPair(symbol.trim(), 'USDT'));
                  }
                }}
                placeholder="Напр. BTC/USDT, BTC/USDC, NVDA/USDT (IO)"
                className="glass-input w-full rounded-xl pl-3.5 pr-28 py-2.5 text-sm text-white placeholder-purple-200/35 uppercase font-mono font-bold"
              />
              <div className="absolute right-1.5 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleQuoteClick('USDT')}
                  title="Котирування в /USDT"
                  className={`inline-flex items-center justify-center h-6 px-2 rounded-lg text-[11px] font-mono font-semibold leading-none pt-[3px] transition-all cursor-pointer ${
                    activeQuote === 'USDT'
                      ? 'bg-violet-600/15 text-violet-700 border border-violet-600/35 dark:bg-[#c49bff]/25 dark:text-[#c49bff] dark:border-[#c49bff]/40 shadow-sm'
                      : 'bg-purple-900/[0.05] text-purple-900/65 hover:text-purple-950 hover:bg-purple-900/[0.1] border border-purple-500/15 dark:bg-white/[0.05] dark:text-purple-200/60 dark:hover:text-white dark:hover:bg-white/[0.1] dark:border-white/[0.08]'
                  }`}
                >
                  /USDT
                </button>
                <button
                  type="button"
                  onClick={() => handleQuoteClick('USDC')}
                  title="Котирування в /USDC"
                  className={`inline-flex items-center justify-center h-6 px-2 rounded-lg text-[11px] font-mono font-semibold leading-none pt-[3px] transition-all cursor-pointer ${
                    activeQuote === 'USDC'
                      ? 'bg-violet-600/15 text-violet-700 border border-violet-600/35 dark:bg-[#c49bff]/25 dark:text-[#c49bff] dark:border-[#c49bff]/40 shadow-sm'
                      : 'bg-purple-900/[0.05] text-purple-900/65 hover:text-purple-950 hover:bg-purple-900/[0.1] border border-purple-500/15 dark:bg-white/[0.05] dark:text-purple-200/60 dark:hover:text-white dark:hover:bg-white/[0.1] dark:border-white/[0.08]'
                  }`}
                >
                  /USDC
                </button>
              </div>
            </div>
          </div>

          {/* 2. Balance & Margin */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl glass-card-subtle space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-purple-200/80 flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-purple-200/60" />
                  <span>Баланс ($)</span>
                </label>
                {currentBalance > 0 && (
                  <button
                    type="button"
                    onClick={handleSyncBalance}
                    className="inline-flex items-center gap-1 text-[11px] text-[#c49bff] hover:text-white transition-colors cursor-pointer"
                    title="Синхронізувати з поточним балансом"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>${currentBalance.toLocaleString('en-US', { maximumFractionDigits: 2 })}</span>
                  </button>
                )}
              </div>
              <input
                type="number"
                step="any"
                min="0"
                value={balanceInput}
                onChange={(e) => {
                  setBalanceTouched(true);
                  setBalanceInput(e.target.value);
                }}
                placeholder="10000"
                className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm text-white font-mono font-semibold"
              />
              <p className="text-[11px] text-purple-200/45">
                Використовується для розрахунку ризику % від депозиту.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-violet-600/[0.06] border border-violet-600/20 dark:bg-[#c49bff]/[0.05] dark:border-[#c49bff]/25 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-white whitespace-nowrap shrink-0">
                  Маржа ($)
                </label>
                {numBalance > 0 && (
                  <span className="text-[11px] font-mono text-[#c49bff] whitespace-nowrap shrink-0">
                    {marginPctOfBalance.toFixed(1)}% депо
                  </span>
                )}
              </div>
              <input
                type="number"
                step="any"
                min="0"
                value={marginInput}
                onChange={(e) => {
                  setMarginTouched(true);
                  setMarginInput(e.target.value);
                }}
                placeholder="500"
                className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm text-white font-mono font-bold"
              />
              <div className="grid grid-cols-5 gap-1.5">
                {MARGIN_BALANCE_PCTS.map((pct) => {
                  const isActive = numBalance > 0 && Math.abs(marginPctOfBalance - pct) < 0.1;
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setMarginTouched(true);
                        setMarginInput(((numBalance * pct) / 100).toFixed(2));
                      }}
                      className={`py-1 rounded-lg text-[10px] font-mono font-semibold transition-all cursor-pointer focus:outline-none ${
                        isActive
                          ? 'accent-pill'
                          : 'bg-white/75 hover:bg-white text-purple-900/75 border border-purple-500/15 dark:bg-white/[0.05] dark:text-purple-200/70 dark:hover:text-white dark:border-white/[0.06]'
                      }`}
                    >
                      {pct}%
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 3. Leverage Slider 1x - 40x */}
          <div className="p-4 rounded-2xl glass-card-subtle space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Gauge className="w-4 h-4 text-[#c49bff]" />
                <span className="text-xs font-medium text-purple-200/85">Плече</span>
                <span className="text-[11px] font-mono text-purple-200/45">
                  → Позиція{' '}
                  <strong className="text-white">
                    ${calc.notionalValue.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                  </strong>
                </span>
              </div>

              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={leverage}
                  onChange={(e) => handleLeverageChange(Number(e.target.value) || 1)}
                  className="glass-input w-14 rounded-lg px-2 py-1 text-xs text-center font-mono font-bold text-[#c49bff]"
                />
                <span className="text-xs font-mono font-bold text-purple-200/60">x</span>
              </div>
            </div>

            <input
              type="range"
              min={1}
              max={40}
              step={1}
              value={leverage}
              onChange={(e) => handleLeverageChange(Number(e.target.value))}
              className="w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-[#7c3aed] dark:accent-[#c49bff] bg-purple-900/15 dark:bg-white/[0.1]"
            />

            <div className="grid grid-cols-7 gap-1.5">
              {LEVERAGE_PRESETS.map((lev) => (
                <button
                  key={lev}
                  type="button"
                  onClick={() => setLeverage(lev)}
                  className={`py-1.5 rounded-lg text-[11px] font-mono font-bold transition-all cursor-pointer ${
                    leverage === lev
                      ? 'accent-pill'
                      : 'bg-white/75 hover:bg-white text-purple-900/75 border border-purple-500/15 dark:bg-white/[0.04] dark:text-purple-200/65 dark:hover:text-white dark:border-white/[0.06]'
                  }`}
                >
                  {lev}x
                </button>
              ))}
            </div>
          </div>

          {/* 4. Risk % & Target R:R */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Risk % */}
            <div className="p-4 rounded-2xl glass-card-subtle space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-purple-200/85 flex items-center gap-1.5 whitespace-nowrap shrink-0">
                  <ShieldCheck className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>Ризик (%)</span>
                </label>
                <span className="text-xs font-mono text-rose-400 font-semibold">
                  -${calc.riskAmount.toFixed(2)}
                </span>
              </div>

              <input
                type="number"
                step="any"
                min="0"
                value={riskPercent}
                onChange={(e) => setRiskPercent(e.target.value)}
                placeholder="1"
                className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-rose-300"
              />

              <div className="grid grid-cols-3 gap-2">
                {RISK_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRiskPercent(String(preset))}
                    className={`py-1.5 px-2 rounded-xl text-xs font-mono font-semibold transition-all cursor-pointer ${
                      parseFloat(riskPercent) === preset
                        ? 'bg-rose-500/15 text-rose-700 border border-rose-500/35 dark:bg-rose-500/25 dark:text-rose-300 dark:border-rose-500/40'
                        : 'bg-white/75 hover:bg-white text-purple-900/75 border border-purple-500/15 dark:bg-white/[0.04] dark:text-purple-200/65 dark:hover:text-white dark:border-white/[0.06]'
                    }`}
                  >
                    {preset}%
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-purple-500/15 dark:border-white/[0.06]">
                <span className="text-[11px] text-purple-200/50">Рахувати від:</span>
                <div className="flex items-center gap-0.5 bg-purple-900/[0.06] p-0.5 rounded-lg border border-purple-500/15 dark:bg-white/[0.04] dark:border-white/[0.07]">
                  <button
                    type="button"
                    onClick={() => setRiskBasis('balance')}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-all cursor-pointer ${
                      riskBasis === 'balance'
                        ? 'accent-pill'
                        : 'text-purple-200/60 hover:text-white'
                    }`}
                  >
                    Балансу
                  </button>
                  <button
                    type="button"
                    onClick={() => setRiskBasis('margin')}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-all cursor-pointer ${
                      riskBasis === 'margin'
                        ? 'accent-pill'
                        : 'text-purple-200/60 hover:text-white'
                    }`}
                  >
                    Маржі
                  </button>
                </div>
              </div>
            </div>

            {/* Target R:R */}
            <div className="p-4 rounded-2xl glass-card-subtle space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-purple-200/85 flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-[#c49bff]" />
                  <span>Цільовий R:R</span>
                </label>
                <span className="text-xs font-mono text-emerald-400 font-semibold">
                  +${calc.potentialProfit.toFixed(2)}
                </span>
              </div>

              <input
                type="number"
                step="0.1"
                min="0.1"
                value={targetRR}
                onChange={(e) => setTargetRR(e.target.value)}
                placeholder="3"
                className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-[#c49bff]"
              />

              <div className="grid grid-cols-3 gap-2">
                {RR_PRESETS.map((rr) => (
                  <button
                    key={rr}
                    type="button"
                    onClick={() => setTargetRR(String(rr))}
                    className={`py-1.5 px-2 rounded-xl text-xs font-mono font-semibold transition-all cursor-pointer ${
                      parseFloat(targetRR) === rr
                        ? 'accent-pill'
                        : 'bg-white/75 hover:bg-white text-purple-900/75 border border-purple-500/15 dark:bg-white/[0.04] dark:text-purple-200/65 dark:hover:text-white dark:border-white/[0.06]'
                    }`}
                  >
                    1:{rr}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 5. Entry Price & Fee % */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-purple-200/70">
                  Ціна входу <span className="text-purple-200/40">(опц.)</span>
                </label>
                <span className="text-[11px] text-purple-200/40">для точних SL/TP</span>
              </div>
              <input
                type="number"
                step="any"
                min="0"
                value={entryPrice}
                onChange={(e) => setEntryPrice(e.target.value)}
                placeholder="Напр. 65000"
                className="glass-input w-full rounded-xl px-3 py-2.5 text-sm text-white font-mono"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-purple-200/70">Комісія (%)</label>
                <div className="flex items-center gap-1">
                  {FEE_PRESETS.map((fp) => (
                    <button
                      key={fp.value}
                      type="button"
                      onClick={() => setFeePercent(fp.value)}
                      className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono transition-colors cursor-pointer ${
                        feePercent === fp.value
                          ? 'bg-violet-600/15 text-violet-700 font-semibold dark:bg-[#c49bff]/25 dark:text-[#c49bff]'
                          : 'text-purple-200/50 hover:text-white'
                      }`}
                    >
                      {fp.label}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="number"
                step="0.01"
                min="0"
                value={feePercent}
                onChange={(e) => setFeePercent(e.target.value)}
                placeholder="0.05"
                className="glass-input w-full rounded-xl px-3 py-2.5 text-sm text-white font-mono"
              />
            </div>
          </div>
        </div>

        {/* Right: Results Card */}
        <div className="lg:col-span-5 glass-panel rounded-3xl p-5 sm:p-6 flex flex-col justify-between space-y-5 lg:sticky lg:top-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-purple-200/50">
                План позиції
              </span>
              {calc.valid && (
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center justify-center h-5 px-2.5 rounded-full text-[11px] font-mono font-semibold leading-none pt-[3px] bg-violet-600/12 text-violet-700 border border-violet-600/25 dark:bg-[#c49bff]/15 dark:text-[#c49bff] dark:border-[#c49bff]/30">
                    {leverage}x
                  </span>
                  <span className="inline-flex items-center justify-center h-5 px-2.5 rounded-full text-[11px] font-mono font-semibold leading-none pt-[3px] bg-rose-500/12 text-rose-700 border border-rose-500/25 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/25">
                    -{calc.effectiveRiskBalancePct.toFixed(2)}% депо
                  </span>
                </div>
              )}
            </div>

            {/* Hero Card */}
            <div className="p-4 rounded-2xl bg-violet-600/[0.07] border border-violet-600/20 dark:bg-[#c49bff]/10 dark:border-[#c49bff]/30 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-purple-100/75">Об’єм позиції</span>
                {calc.valid && (
                  <button
                    type="button"
                    onClick={() => handleCopy('notional', buildTradePlanClipboardText())}
                    className="inline-flex items-center gap-1 text-[11px] text-[#c49bff] hover:text-white transition-colors cursor-pointer"
                    title="Скопіювати повний план угоди (Entry, TP, SL, R:R, Маржа, Об'єм)"
                  >
                    {copiedField === 'notional' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedField === 'notional' ? 'Скопійовано' : 'Копіювати'}</span>
                  </button>
                )}
              </div>

              <div className="flex items-baseline justify-between gap-2 flex-wrap">
                <div className="text-2xl sm:text-3xl font-bold font-mono text-white tracking-tight">
                  {calc.valid
                    ? `$${calc.notionalValue.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`
                    : '—'}
                </div>
                {calc.valid && calc.quantity > 0 && (
                  <div className="text-sm font-mono font-semibold text-[#c49bff]">
                    {formatQty(calc.quantity)} {baseTicker}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between text-[11px] text-purple-200/60 pt-1.5 border-t border-purple-500/15 dark:border-white/[0.08] font-mono">
                <span>Маржа: ${calc.margin.toFixed(2)}</span>
                <span>Комісія (~): ${calc.estimatedFees.toFixed(2)}</span>
              </div>
            </div>

            {/* Visual R:R Bar */}
            {calc.valid && calc.plannedRR > 0 && (
              <div className="p-3.5 rounded-2xl glass-card-subtle space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-rose-400 font-semibold">
                    -${calc.riskAmount.toFixed(2)} ({calc.slMovePct.toFixed(2)}%)
                  </span>
                  <span className="text-emerald-400 font-semibold">
                    +${calc.potentialProfit.toFixed(2)} ({calc.tpMovePct.toFixed(2)}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-purple-900/10 dark:bg-white/[0.06]">
                  <div
                    className="bg-rose-500/85 transition-all duration-300"
                    style={{ width: `${slBarPct}%` }}
                  />
                  <div
                    className="bg-emerald-500/85 dark:bg-emerald-400/85 transition-all duration-300"
                    style={{ width: `${tpBarPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-purple-200/50 font-mono">
                  <span>R:R 1 : {calc.plannedRR.toFixed(2)}</span>
                  <span>
                    ROE на маржу: <strong className="text-emerald-400">+{calc.roePct.toFixed(1)}%</strong>
                    {calc.roiBalancePct > 0 && ` (+${calc.roiBalancePct.toFixed(2)}% депо)`}
                  </span>
                </div>
              </div>
            )}

            {/* SL & TP Cards */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-2xl bg-rose-500/[0.08] border border-rose-500/25 dark:bg-rose-500/[0.06] dark:border-rose-500/20">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-rose-300/80">Stop Loss</span>
                  {calc.slPrice && (
                    <button
                      type="button"
                      onClick={() => handleCopy('sl', formatPrice(calc.slPrice!))}
                      className="text-rose-300/60 hover:text-rose-200 cursor-pointer"
                    >
                      {copiedField === 'sl' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    </button>
                  )}
                </div>
                <div className="text-sm font-bold font-mono text-rose-300 mt-1">
                  {calc.slPrice ? `$${formatPrice(calc.slPrice)}` : `${calc.slMovePct.toFixed(2)}% хід`}
                </div>
                <div className="text-[10px] text-rose-300/60 mt-0.5 font-mono">
                  Збиток: -${calc.riskAmount.toFixed(2)}
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/25 dark:bg-emerald-500/[0.06] dark:border-emerald-500/20">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-emerald-300/80">Take Profit</span>
                  {calc.tpPrice && (
                    <button
                      type="button"
                      onClick={() => handleCopy('tp', formatPrice(calc.tpPrice!))}
                      className="text-emerald-300/60 hover:text-emerald-200 cursor-pointer"
                    >
                      {copiedField === 'tp' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    </button>
                  )}
                </div>
                <div className="text-sm font-bold font-mono text-emerald-300 mt-1">
                  {calc.tpPrice
                    ? `$${formatPrice(calc.tpPrice)}`
                    : calc.tpMovePct > 0
                    ? `${calc.tpMovePct.toFixed(2)}% хід`
                    : '—'}
                </div>
                <div className="text-[10px] text-emerald-300/60 mt-0.5 font-mono">
                  Профіт: +${calc.potentialProfit.toFixed(2)}
                </div>
              </div>
            </div>

            {calc.liqPrice && (
              <div className="px-3.5 py-2.5 rounded-xl glass-card-subtle flex items-center justify-between text-xs font-mono">
                <span className="text-purple-200/55 font-sans">Орієнтовна ліквідація ({leverage}x):</span>
                <span className="text-amber-300 font-semibold">${formatPrice(calc.liqPrice)}</span>
              </div>
            )}

            {calc.warning && (
              <div className="p-3 rounded-2xl bg-amber-500/12 border border-amber-500/30 dark:bg-amber-500/10 dark:border-amber-500/25 text-amber-300 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{calc.warning}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!calc.valid}
            onClick={handleOpenTrade}
            className="w-full py-3 px-4 rounded-2xl accent-pill font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <span>Відкрити угоду з цими параметрами</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
