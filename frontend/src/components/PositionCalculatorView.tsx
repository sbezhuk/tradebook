import React, { useState, useEffect, useMemo } from 'react';
import type { DirectionType, MarketType, TradingAccount } from '../types';
import { GlassSelect } from './GlassSelect';
import { normalizeSymbolPair, isValidPair } from '../utils/symbol';
import {
  Calculator,
  Copy,
  Check,
  RefreshCw,
  ArrowRight,
  AlertTriangle,
  ShieldCheck,
  TrendingUp,
  TrendingDown,
  Percent,
  DollarSign,
  Scale,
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

const RISK_PRESETS = [0.25, 0.5, 1, 1.5, 2, 3];
const LEVERAGE_PRESETS = [1, 2, 5, 10, 20, 50];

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

  const [riskMode, setRiskMode] = useState<'percent' | 'usd'>('percent');
  const [riskPercent, setRiskPercent] = useState<string>('1');
  const [riskUsd, setRiskUsd] = useState<string>(() => {
    const base = currentBalance > 0 ? currentBalance : 10000;
    return (base * 0.01).toFixed(2);
  });

  const [entryPrice, setEntryPrice] = useState<string>('');
  const [stopLoss, setStopLoss] = useState<string>('');
  const [takeProfit, setTakeProfit] = useState<string>('');
  const [feePercent, setFeePercent] = useState<string>('0.05');
  const [leverage, setLeverage] = useState<number>(10);

  const [copiedField, setCopiedField] = useState<'qty' | 'notional' | null>(null);

  // Sync balance from active account / analytics until user manually edits it
  useEffect(() => {
    if (!balanceTouched && currentBalance > 0) {
      setBalanceInput(currentBalance.toFixed(2));
      if (riskMode === 'percent') {
        const pct = parseFloat(riskPercent) || 0;
        setRiskUsd(((currentBalance * pct) / 100).toFixed(2));
      }
    }
  }, [currentBalance, balanceTouched, riskMode, riskPercent]);

  const numBalance = parseFloat(balanceInput) || 0;
  const numEntry = parseFloat(entryPrice) || 0;
  const numSL = parseFloat(stopLoss) || 0;
  const numTP = parseFloat(takeProfit) || 0;
  const numFeePct = Math.max(0, parseFloat(feePercent) || 0);

  const handleBalanceChange = (val: string) => {
    setBalanceTouched(true);
    setBalanceInput(val);
    const b = parseFloat(val) || 0;
    if (riskMode === 'percent') {
      const pct = parseFloat(riskPercent) || 0;
      setRiskUsd(b > 0 ? ((b * pct) / 100).toFixed(2) : '0');
    } else {
      const usd = parseFloat(riskUsd) || 0;
      setRiskPercent(b > 0 ? ((usd / b) * 100).toFixed(2) : '0');
    }
  };

  const handleSyncBalance = () => {
    const target = currentBalance > 0 ? currentBalance : 10000;
    setBalanceTouched(false);
    setBalanceInput(target.toFixed(2));
    if (riskMode === 'percent') {
      const pct = parseFloat(riskPercent) || 0;
      setRiskUsd(((target * pct) / 100).toFixed(2));
    } else {
      const usd = parseFloat(riskUsd) || 0;
      setRiskPercent(target > 0 ? ((usd / target) * 100).toFixed(2) : '0');
    }
  };

  const handleRiskPercentChange = (val: string) => {
    setRiskMode('percent');
    setRiskPercent(val);
    const pct = parseFloat(val) || 0;
    setRiskUsd(numBalance > 0 ? ((numBalance * pct) / 100).toFixed(2) : '0');
  };

  const handleRiskUsdChange = (val: string) => {
    setRiskMode('usd');
    setRiskUsd(val);
    const usd = parseFloat(val) || 0;
    setRiskPercent(numBalance > 0 ? ((usd / numBalance) * 100).toFixed(2) : '0');
  };

  const calc = useMemo(() => {
    const riskAmount =
      riskMode === 'percent'
        ? (numBalance * (parseFloat(riskPercent) || 0)) / 100
        : parseFloat(riskUsd) || 0;
    const effectiveRiskPct = numBalance > 0 ? (riskAmount / numBalance) * 100 : 0;

    if (numEntry <= 0 || numSL <= 0 || riskAmount <= 0) {
      return {
        valid: false,
        error: null as string | null,
        riskAmount,
        effectiveRiskPct,
        quantity: 0,
        notionalValue: 0,
        stopDistancePct: 0,
        stopDistanceUsd: 0,
        effectiveLeverage: 0,
        requiredMargin: 0,
        marginExceedsBalance: false,
        estimatedFees: 0,
        potentialProfit: null as number | null,
        plannedRR: null as number | null,
        roiOnBalancePct: null as number | null,
      };
    }

    // Direction vs SL validation
    if (direction === 'LONG' && numSL >= numEntry) {
      return {
        valid: false,
        error: 'Для LONG-позиції Stop Loss має бути нижчим за ціну входу.',
        riskAmount,
        effectiveRiskPct,
        quantity: 0,
        notionalValue: 0,
        stopDistancePct: 0,
        stopDistanceUsd: 0,
        effectiveLeverage: 0,
        requiredMargin: 0,
        marginExceedsBalance: false,
        estimatedFees: 0,
        potentialProfit: null,
        plannedRR: null,
        roiOnBalancePct: null,
      };
    }
    if (direction === 'SHORT' && numSL <= numEntry) {
      return {
        valid: false,
        error: 'Для SHORT-позиції Stop Loss має бути вищим за ціну входу.',
        riskAmount,
        effectiveRiskPct,
        quantity: 0,
        notionalValue: 0,
        stopDistancePct: 0,
        stopDistanceUsd: 0,
        effectiveLeverage: 0,
        requiredMargin: 0,
        marginExceedsBalance: false,
        estimatedFees: 0,
        potentialProfit: null,
        plannedRR: null,
        roiOnBalancePct: null,
      };
    }

    const stopDiff = Math.abs(numEntry - numSL);
    const stopDistancePct = (stopDiff / numEntry) * 100;

    // Account for round-trip fees (entry + exit at SL) if feePercent > 0:
    // riskAmount = qty * stopDiff + qty * (numEntry + numSL) * (feePct / 100)
    const feeRate = numFeePct / 100;
    const riskPerUnit = stopDiff + (numEntry + numSL) * feeRate;
    const quantity = riskPerUnit > 0 ? riskAmount / riskPerUnit : 0;
    const notionalValue = quantity * numEntry;
    const estimatedFees = quantity * (numEntry + numSL) * feeRate;
    const effectiveLeverage = numBalance > 0 ? notionalValue / numBalance : 0;
    const requiredMargin = leverage > 0 ? notionalValue / leverage : notionalValue;
    const marginExceedsBalance = numBalance > 0 && requiredMargin > numBalance;

    let potentialProfit: number | null = null;
    let plannedRR: number | null = null;
    let roiOnBalancePct: number | null = null;
    let tpError: string | null = null;

    if (numTP > 0) {
      if (direction === 'LONG' && numTP <= numEntry) {
        tpError = 'Для LONG-позиції Take Profit має бути вищим за ціну входу.';
      } else if (direction === 'SHORT' && numTP >= numEntry) {
        tpError = 'Для SHORT-позиції Take Profit має бути нижчим за ціну входу.';
      } else {
        const tpDiff = Math.abs(numTP - numEntry);
        const grossProfit = quantity * tpDiff;
        const tpFees = quantity * (numEntry + numTP) * feeRate;
        potentialProfit = grossProfit - tpFees;
        plannedRR = riskAmount > 0 ? potentialProfit / riskAmount : null;
        roiOnBalancePct = numBalance > 0 ? (potentialProfit / numBalance) * 100 : null;
      }
    }

    return {
      valid: true,
      error: tpError,
      riskAmount,
      effectiveRiskPct,
      quantity,
      notionalValue,
      stopDistancePct,
      stopDistanceUsd: stopDiff,
      effectiveLeverage,
      requiredMargin,
      marginExceedsBalance,
      estimatedFees,
      potentialProfit,
      plannedRR,
      roiOnBalancePct,
    };
  }, [numBalance, numEntry, numSL, numTP, numFeePct, riskMode, riskPercent, riskUsd, direction, leverage]);

  const formatQty = (q: number) => {
    if (q === 0) return '0';
    if (q >= 1000) return q.toFixed(2);
    if (q >= 1) return q.toFixed(4);
    if (q >= 0.01) return q.toFixed(5);
    return q.toFixed(6);
  };

  const baseTicker = symbol.includes('/') ? symbol.split('/')[0].trim() : symbol.trim() || 'UNIT';

  const handleCopy = async (field: 'qty' | 'notional', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleOpenTrade = () => {
    const normalized = symbol.trim() ? normalizeSymbolPair(symbol.trim(), 'USDT') : 'BTC/USDT';
    onCreateTradeFromCalc({
      symbol: isValidPair(normalized) ? normalized : 'BTC/USDT',
      market,
      direction,
      entry_price: numEntry > 0 ? numEntry : undefined,
      quantity: calc.valid && calc.quantity > 0 ? Number(formatQty(calc.quantity)) : undefined,
      stop_loss: numSL > 0 ? numSL : undefined,
      take_profit: numTP > 0 ? numTP : undefined,
    });
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-[#c49bff]/15 border border-[#c49bff]/30 flex items-center justify-center text-[#c49bff]">
              <Calculator className="w-5 h-5" />
            </span>
            <span>Калькулятор позиції</span>
          </h1>
          <p className="text-sm text-purple-200/50 mt-1">
            Точний розрахунок об’єму позиції, маржі та ризик-менеджменту перед входом в угоду.
          </p>
        </div>

        {activeAccount && (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white/[0.04] border border-white/[0.08] text-xs text-purple-200/80">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: activeAccount.color || '#c49bff' }}
            />
            <span>Акаунт:</span>
            <span className="font-semibold text-white">{activeAccount.name}</span>
          </div>
        )}
      </div>

      {/* Main 2-column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Inputs Card */}
        <div className="lg:col-span-7 glass-card rounded-3xl p-5 sm:p-6 space-y-5">
          {/* Direction & Symbol */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-purple-200/70 mb-1.5">Напрямок</label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setDirection('LONG')}
                  className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    direction === 'LONG'
                      ? 'bg-[#c49bff] text-[#110820] shadow-sm'
                      : 'text-purple-200/60 hover:text-white'
                  }`}
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>LONG</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDirection('SHORT')}
                  className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    direction === 'SHORT'
                      ? 'bg-rose-500 text-white shadow-sm'
                      : 'text-purple-200/60 hover:text-white'
                  }`}
                >
                  <TrendingDown className="w-3.5 h-3.5" />
                  <span>SHORT</span>
                </button>
              </div>
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-purple-200/70 mb-1.5">Торгова пара</label>
              <input
                type="text"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                onBlur={() => {
                  if (symbol.trim()) {
                    setSymbol(normalizeSymbolPair(symbol.trim(), 'USDT'));
                  }
                }}
                placeholder="BTC/USDT"
                className="glass-input w-full rounded-xl px-3 py-2 text-sm text-white uppercase font-mono font-bold"
              />
            </div>

            <div className="sm:col-span-3">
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
                ]}
              />
            </div>
          </div>

          {/* Account Balance */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-purple-200/70">Баланс рахунку ($)</label>
              {currentBalance > 0 && (
                <button
                  type="button"
                  onClick={handleSyncBalance}
                  className="inline-flex items-center gap-1 text-[11px] text-[#c49bff] hover:text-white transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Поточний: ${currentBalance.toLocaleString('en-US', { maximumFractionDigits: 2 })}</span>
                </button>
              )}
            </div>
            <div className="relative">
              <DollarSign className="w-4 h-4 text-purple-200/40 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="number"
                step="any"
                min="0"
                value={balanceInput}
                onChange={(e) => handleBalanceChange(e.target.value)}
                placeholder="10000"
                className="glass-input w-full rounded-xl pl-9 pr-3 py-2.5 text-sm text-white font-mono font-semibold"
              />
            </div>
          </div>

          {/* Risk on Trade (% or $) */}
          <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.06] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-purple-200/80 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#c49bff]" />
                <span>Ризик на угоду</span>
              </label>

              <div className="flex items-center gap-1 bg-white/[0.04] p-0.5 rounded-lg border border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => setRiskMode('percent')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer flex items-center gap-1 ${
                    riskMode === 'percent'
                      ? 'bg-[#c49bff] text-[#110820]'
                      : 'text-purple-200/60 hover:text-white'
                  }`}
                >
                  <Percent className="w-3 h-3" />
                  <span>Відсоток</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRiskMode('usd')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer flex items-center gap-1 ${
                    riskMode === 'usd'
                      ? 'bg-[#c49bff] text-[#110820]'
                      : 'text-purple-200/60 hover:text-white'
                  }`}
                >
                  <DollarSign className="w-3 h-3" />
                  <span>Сума $</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={riskPercent}
                  onChange={(e) => handleRiskPercentChange(e.target.value)}
                  placeholder="1.0"
                  className={`glass-input w-full rounded-xl pl-3 pr-8 py-2.5 text-sm font-mono font-semibold ${
                    riskMode === 'percent' ? 'text-white border-[#c49bff]/40' : 'text-purple-200/70'
                  }`}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-purple-200/50 font-mono">%</span>
              </div>

              <div className="relative">
                <DollarSign className="w-3.5 h-3.5 text-purple-200/45 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={riskUsd}
                  onChange={(e) => handleRiskUsdChange(e.target.value)}
                  placeholder="100"
                  className={`glass-input w-full rounded-xl pl-8 pr-3 py-2.5 text-sm font-mono font-semibold ${
                    riskMode === 'usd' ? 'text-white border-[#c49bff]/40' : 'text-purple-200/70'
                  }`}
                />
              </div>
            </div>

            {/* Quick Risk Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              {RISK_PRESETS.map((preset) => {
                const isActive = riskMode === 'percent' && parseFloat(riskPercent) === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleRiskPercentChange(String(preset))}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[#c49bff]/25 text-[#c49bff] border border-[#c49bff]/40'
                        : 'bg-white/[0.04] text-purple-200/60 hover:text-white hover:bg-white/[0.08] border border-white/[0.06]'
                    }`}
                  >
                    {preset}%
                  </button>
                );
              })}
            </div>
          </div>

          {/* Entry, Stop Loss, Take Profit */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-purple-200/70 mb-1.5">Ціна входу *</label>
              <input
                type="number"
                step="any"
                min="0"
                value={entryPrice}
                onChange={(e) => setEntryPrice(e.target.value)}
                placeholder="65000"
                className="glass-input w-full rounded-xl px-3 py-2.5 text-sm text-white font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-rose-400/90 mb-1.5">Stop Loss *</label>
              <input
                type="number"
                step="any"
                min="0"
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                placeholder={direction === 'LONG' ? '63500' : '66500'}
                className="glass-input w-full rounded-xl px-3 py-2.5 text-sm text-rose-300 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#c49bff] mb-1.5">Take Profit (опц.)</label>
              <input
                type="number"
                step="any"
                min="0"
                value={takeProfit}
                onChange={(e) => setTakeProfit(e.target.value)}
                placeholder={direction === 'LONG' ? '69500' : '60500'}
                className="glass-input w-full rounded-xl px-3 py-2.5 text-sm text-purple-200 font-mono"
              />
            </div>
          </div>

          {/* Fees & Leverage Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-purple-200/70 mb-1.5">
                Комісія (%)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={feePercent}
                onChange={(e) => setFeePercent(e.target.value)}
                placeholder="0.05"
                className="glass-input w-full rounded-xl px-3 py-2 text-sm text-white font-mono"
              />
            </div>

            <div className="sm:col-span-8">
              <label className="block text-xs font-medium text-purple-200/70 mb-1.5">
                Плече для розрахунку маржі
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {LEVERAGE_PRESETS.map((lev) => (
                  <button
                    key={lev}
                    type="button"
                    onClick={() => setLeverage(lev)}
                    className={`px-3 py-2 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer ${
                      leverage === lev
                        ? 'bg-[#c49bff] text-[#110820]'
                        : 'bg-white/[0.04] text-purple-200/65 hover:text-white border border-white/[0.07]'
                    }`}
                  >
                    {lev}x
                  </button>
                ))}
              </div>
            </div>
          </div>

          {calc.error && (
            <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{calc.error}</span>
            </div>
          )}
        </div>

        {/* Right: Results Card */}
        <div className="lg:col-span-5 glass-card rounded-3xl p-5 sm:p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-purple-200/50">
                Результат розрахунку
              </span>
              {calc.valid && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                  Ризик {calc.effectiveRiskPct.toFixed(2)}%
                </span>
              )}
            </div>

            {/* Primary Output: Position Size (Quantity) */}
            <div className="p-4 rounded-2xl bg-[#c49bff]/10 border border-[#c49bff]/30 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs text-purple-100/75">Рекомендований об’єм (Quantity)</span>
                {calc.valid && (
                  <button
                    type="button"
                    onClick={() => handleCopy('qty', formatQty(calc.quantity))}
                    className="inline-flex items-center gap-1 text-[11px] text-[#c49bff] hover:text-white transition-colors cursor-pointer"
                    title="Копіювати кількість"
                  >
                    {copiedField === 'qty' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedField === 'qty' ? 'Скопійовано' : 'Копіювати'}</span>
                  </button>
                )}
              </div>
              <div className="text-2xl sm:text-3xl font-bold font-mono text-white tracking-tight">
                {calc.valid ? `${formatQty(calc.quantity)} ${baseTicker}` : '—'}
              </div>
            </div>

            {/* Secondary Output: Notional Value */}
            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.07] space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs text-purple-200/60">Номінальний об’єм позиції ($)</span>
                {calc.valid && (
                  <button
                    type="button"
                    onClick={() => handleCopy('notional', calc.notionalValue.toFixed(2))}
                    className="inline-flex items-center gap-1 text-[11px] text-purple-200/60 hover:text-white transition-colors cursor-pointer"
                  >
                    {copiedField === 'notional' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>
              <div className="text-xl font-bold font-mono text-white">
                {calc.valid
                  ? `$${calc.notionalValue.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}`
                  : '—'}
              </div>
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-2xl bg-white/[0.025] border border-white/[0.06]">
                <div className="text-[11px] text-purple-200/50">Макс. збиток</div>
                <div className="text-sm font-bold font-mono text-rose-400 mt-0.5">
                  {calc.riskAmount > 0 ? `-$${calc.riskAmount.toFixed(2)}` : '—'}
                </div>
                {calc.valid && calc.estimatedFees > 0 && (
                  <div className="text-[10px] text-purple-200/40 mt-0.5 font-mono">
                    Комісія: ~${calc.estimatedFees.toFixed(2)}
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-white/[0.025] border border-white/[0.06]">
                <div className="text-[11px] text-purple-200/50">Дистанція до SL</div>
                <div className="text-sm font-bold font-mono text-white mt-0.5">
                  {calc.valid ? `${calc.stopDistancePct.toFixed(2)}%` : '—'}
                </div>
                {calc.valid && (
                  <div className="text-[10px] text-purple-200/40 mt-0.5 font-mono">
                    Δ ${calc.stopDistanceUsd.toLocaleString('en-US', { maximumFractionDigits: 4 })}
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-white/[0.025] border border-white/[0.06]">
                <div className="text-[11px] text-purple-200/50">Необхідна маржа ({leverage}x)</div>
                <div
                  className={`text-sm font-bold font-mono mt-0.5 ${
                    calc.marginExceedsBalance ? 'text-rose-400' : 'text-white'
                  }`}
                >
                  {calc.valid
                    ? `$${calc.requiredMargin.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`
                    : '—'}
                </div>
                {calc.valid && (
                  <div className="text-[10px] text-purple-200/40 mt-0.5 font-mono">
                    Ефективне плече: {calc.effectiveLeverage.toFixed(2)}x
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-white/[0.025] border border-white/[0.06]">
                <div className="text-[11px] text-purple-200/50 flex items-center gap-1">
                  <Scale className="w-3 h-3 text-[#c49bff]" />
                  <span>Плановий R:R</span>
                </div>
                <div className="text-sm font-bold font-mono text-[#c49bff] mt-0.5">
                  {calc.plannedRR !== null ? `1 : ${calc.plannedRR.toFixed(2)}` : '—'}
                </div>
                {calc.potentialProfit !== null && (
                  <div className="text-[10px] text-emerald-400 mt-0.5 font-mono">
                    +${calc.potentialProfit.toFixed(2)}
                    {calc.roiOnBalancePct !== null && ` (+${calc.roiOnBalancePct.toFixed(2)}%)`}
                  </div>
                )}
              </div>
            </div>

            {calc.valid && calc.marginExceedsBalance && (
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Необхідна маржа перевищує поточний баланс при плечі {leverage}x. Збільшіть плече або зменшіть ризик.
                </span>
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
