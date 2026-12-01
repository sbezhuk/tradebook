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
  Crosshair,
  Gauge,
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

type CalcMode = 'margin_rr' | 'from_sl';
type RiskBasis = 'balance' | 'margin';

const RISK_PRESETS = [0.5, 1, 1.5, 2, 3, 5];
const RR_PRESETS = [1.5, 2, 2.5, 3, 4, 5];
const LEVERAGE_PRESETS = [1, 5, 10, 15, 20, 30, 40];
const MARGIN_BALANCE_PCTS = [5, 10, 25, 50, 100];

export const PositionCalculatorView: React.FC<PositionCalculatorViewProps> = ({
  currentBalance,
  accounts = [],
  activeAccountId = null,
  onCreateTradeFromCalc,
}) => {
  const activeAccount = accounts.find((a) => a.id === activeAccountId) ?? null;

  const [calcMode, setCalcMode] = useState<CalcMode>('margin_rr');
  const [symbol, setSymbol] = useState('BTC/USDT');
  const [market, setMarket] = useState<MarketType>('CRYPTO');
  const [direction, setDirection] = useState<DirectionType>('LONG');

  const [balanceInput, setBalanceInput] = useState<string>(() =>
    currentBalance > 0 ? currentBalance.toFixed(2) : '10000'
  );
  const [balanceTouched, setBalanceTouched] = useState(false);

  // Margin & Leverage (1-40x)
  const [marginInput, setMarginInput] = useState<string>(() => {
    const base = currentBalance > 0 ? currentBalance : 10000;
    return (base * 0.1).toFixed(2);
  });
  const [marginTouched, setMarginTouched] = useState(false);
  const [leverage, setLeverage] = useState<number>(10);

  // Risk (%)
  const [riskBasis, setRiskBasis] = useState<RiskBasis>('balance');
  const [riskPercent, setRiskPercent] = useState<string>('1');

  // Target R:R (for margin_rr mode)
  const [targetRR, setTargetRR] = useState<string>('3');

  // Prices
  const [entryPrice, setEntryPrice] = useState<string>('');
  const [manualStopLoss, setManualStopLoss] = useState<string>('');
  const [manualTakeProfit, setManualTakeProfit] = useState<string>('');
  const [feePercent, setFeePercent] = useState<string>('0.05');

  const [copiedField, setCopiedField] = useState<'qty' | 'sl' | 'tp' | 'notional' | null>(null);

  // Sync balance & default 10% margin from active account until manually edited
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
  const numManualSL = Math.max(0, parseFloat(manualStopLoss) || 0);
  const numManualTP = Math.max(0, parseFloat(manualTakeProfit) || 0);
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

  // ==================== CORE CALCULATIONS ====================
  const calc = useMemo(() => {
    const feeRate = numFeePct / 100;

    if (calcMode === 'margin_rr') {
      const notionalValue = numMargin * leverage;
      const riskBaseAmount = riskBasis === 'balance' ? numBalance : numMargin;
      const riskAmount = (riskBaseAmount * numRiskPct) / 100;
      const effectiveRiskBalancePct = numBalance > 0 ? (riskAmount / numBalance) * 100 : 0;

      // Estimated round-trip fees on notional
      const estimatedFees = notionalValue * feeRate * 2;
      // Net price move allowed for SL so total loss (price move + fees) <= riskAmount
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
        // Approx isolated liquidation price (1 / leverage)
        if (leverage > 1) {
          liqPrice =
            direction === 'LONG'
              ? numEntry * (1 - 1 / leverage)
              : numEntry * (1 + 1 / leverage);
        }
      }

      const marginExceedsBalance = numBalance > 0 && numMargin > numBalance;
      const riskExceedsMargin = numMargin > 0 && riskAmount > numMargin;

      let warning: string | null = null;
      if (marginExceedsBalance) {
        warning = 'Вказана маржа перевищує поточний баланс рахунку.';
      } else if (riskExceedsMargin) {
        warning =
          'Сума ризику більша за виділену маржу — при ізольованій маржі позицію ліквідує раніше, ніж спрацює Stop Loss.';
      } else if (numMargin > 0 && riskAmount > 0 && estimatedFees >= riskAmount) {
        warning = 'Комісія перевищує суму ризику. Збільште ризик або зменшіть плече/маржу.';
      }

      return {
        valid: numMargin > 0 && riskAmount > 0 && notionalValue > 0,
        error: null as string | null,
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
    }

    // ==================== MODE 2: FROM STOP LOSS ====================
    const riskAmount = (numBalance * numRiskPct) / 100;
    if (numEntry <= 0 || numManualSL <= 0 || riskAmount <= 0) {
      return {
        valid: false,
        error: null as string | null,
        warning: null as string | null,
        margin: 0,
        notionalValue: 0,
        quantity: 0,
        riskAmount,
        effectiveRiskBalancePct: numRiskPct,
        slMovePct: 0,
        tpMovePct: 0,
        slPrice: numManualSL > 0 ? numManualSL : null,
        tpPrice: numManualTP > 0 ? numManualTP : null,
        liqPrice: null,
        potentialProfit: 0,
        plannedRR: null as number | null,
        roePct: 0,
        roiBalancePct: 0,
        estimatedFees: 0,
      };
    }

    if (direction === 'LONG' && numManualSL >= numEntry) {
      return {
        valid: false,
        error: 'Для LONG-позиції Stop Loss має бути нижчим за ціну входу.',
        warning: null,
        margin: 0,
        notionalValue: 0,
        quantity: 0,
        riskAmount,
        effectiveRiskBalancePct: numRiskPct,
        slMovePct: 0,
        tpMovePct: 0,
        slPrice: null,
        tpPrice: null,
        liqPrice: null,
        potentialProfit: 0,
        plannedRR: null,
        roePct: 0,
        roiBalancePct: 0,
        estimatedFees: 0,
      };
    }
    if (direction === 'SHORT' && numManualSL <= numEntry) {
      return {
        valid: false,
        error: 'Для SHORT-позиції Stop Loss має бути вищим за ціну входу.',
        warning: null,
        margin: 0,
        notionalValue: 0,
        quantity: 0,
        riskAmount,
        effectiveRiskBalancePct: numRiskPct,
        slMovePct: 0,
        tpMovePct: 0,
        slPrice: null,
        tpPrice: null,
        liqPrice: null,
        potentialProfit: 0,
        plannedRR: null,
        roePct: 0,
        roiBalancePct: 0,
        estimatedFees: 0,
      };
    }

    const stopDiff = Math.abs(numEntry - numManualSL);
    const slMovePct = (stopDiff / numEntry) * 100;
    const riskPerUnit = stopDiff + (numEntry + numManualSL) * feeRate;
    const quantity = riskPerUnit > 0 ? riskAmount / riskPerUnit : 0;
    const notionalValue = quantity * numEntry;
    const requiredMargin = leverage > 0 ? notionalValue / leverage : notionalValue;
    const estimatedFees = quantity * (numEntry + numManualSL) * feeRate;

    let potentialProfit = 0;
    let plannedRR: number | null = null;
    let tpMovePct = 0;
    let error: string | null = null;

    if (numManualTP > 0) {
      if (direction === 'LONG' && numManualTP <= numEntry) {
        error = 'Для LONG-позиції Take Profit має бути вищим за ціну входу.';
      } else if (direction === 'SHORT' && numManualTP >= numEntry) {
        error = 'Для SHORT-позиції Take Profit має бути нижчим за ціну входу.';
      } else {
        const tpDiff = Math.abs(numManualTP - numEntry);
        tpMovePct = (tpDiff / numEntry) * 100;
        const tpFees = quantity * (numEntry + numManualTP) * feeRate;
        potentialProfit = quantity * tpDiff - tpFees;
        plannedRR = riskAmount > 0 ? potentialProfit / riskAmount : null;
      }
    }

    const roePct = requiredMargin > 0 ? (potentialProfit / requiredMargin) * 100 : 0;
    const roiBalancePct = numBalance > 0 ? (potentialProfit / numBalance) * 100 : 0;
    const liqPrice =
      leverage > 1
        ? direction === 'LONG'
          ? numEntry * (1 - 1 / leverage)
          : numEntry * (1 + 1 / leverage)
        : null;

    const warning =
      numBalance > 0 && requiredMargin > numBalance
        ? `Необхідна маржа ($${requiredMargin.toFixed(2)}) перевищує баланс при плечі ${leverage}x.`
        : null;

    return {
      valid: true,
      error,
      warning,
      margin: requiredMargin,
      notionalValue,
      quantity,
      riskAmount,
      effectiveRiskBalancePct: numRiskPct,
      slMovePct,
      tpMovePct,
      slPrice: numManualSL,
      tpPrice: numManualTP > 0 ? numManualTP : null,
      liqPrice,
      potentialProfit,
      plannedRR,
      roePct,
      roiBalancePct,
      estimatedFees,
    };
  }, [
    calcMode,
    numBalance,
    numMargin,
    leverage,
    riskBasis,
    numRiskPct,
    numRR,
    numEntry,
    numManualSL,
    numManualTP,
    numFeePct,
    direction,
  ]);

  const baseTicker = symbol.includes('/') ? symbol.split('/')[0].trim() : symbol.trim() || 'UNIT';

  const handleCopy = async (field: 'qty' | 'sl' | 'tp' | 'notional', text: string) => {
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
      stop_loss: calc.slPrice ? Number(formatPrice(calc.slPrice)) : undefined,
      take_profit: calc.tpPrice ? Number(formatPrice(calc.tpPrice)) : undefined,
    });
  };

  // Visual R:R ratio bar proportions
  const rrRatio = calc.plannedRR && calc.plannedRR > 0 ? calc.plannedRR : 0;
  const slBarPct = rrRatio > 0 ? Math.max(12, Math.min(50, (1 / (1 + rrRatio)) * 100)) : 35;
  const tpBarPct = 100 - slBarPct;

  return (
    <div className="space-y-6">
      {/* Header + Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-[#c49bff]/15 border border-[#c49bff]/30 flex items-center justify-center text-[#c49bff]">
              <Calculator className="w-5 h-5" />
            </span>
            <span>Калькулятор позиції</span>
          </h1>
          <p className="text-sm text-purple-200/50 mt-1">
            Розрахунок об’єму, рівнів Stop Loss / Take Profit та прибутковості за маржею, плечем (1–40x) і R:R.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {activeAccount && (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white/[0.04] border border-white/[0.08] text-xs text-purple-200/80">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: activeAccount.color || '#c49bff' }}
              />
              <span className="font-semibold text-white">{activeAccount.name}</span>
            </div>
          )}

          {/* Mode Toggle */}
          <div className="inline-flex items-center p-1 rounded-2xl bg-white/[0.04] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setCalcMode('margin_rr')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                calcMode === 'margin_rr'
                  ? 'bg-[#c49bff] text-[#110820] shadow-sm'
                  : 'text-purple-200/65 hover:text-white'
              }`}
            >
              Від маржі та R:R
            </button>
            <button
              type="button"
              onClick={() => setCalcMode('from_sl')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                calcMode === 'from_sl'
                  ? 'bg-[#c49bff] text-[#110820] shadow-sm'
                  : 'text-purple-200/65 hover:text-white'
              }`}
            >
              Від Stop Loss
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Inputs Panel */}
        <div className="lg:col-span-7 glass-card rounded-3xl p-5 sm:p-6 space-y-5">
          {/* Row 1: Direction, Symbol, Market */}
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

          {/* Row 2: Balance & Margin */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Balance */}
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
                    <span>${currentBalance.toLocaleString('en-US', { maximumFractionDigits: 2 })}</span>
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
                  onChange={(e) => {
                    setBalanceTouched(true);
                    setBalanceInput(e.target.value);
                  }}
                  placeholder="10000"
                  className="glass-input w-full rounded-xl pl-9 pr-3 py-2.5 text-sm text-white font-mono font-semibold"
                />
              </div>
            </div>

            {/* Margin Input (active in margin_rr mode) */}
            {calcMode === 'margin_rr' ? (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-purple-200/70">Маржа в угоду ($)</label>
                  {numBalance > 0 && (
                    <span className="text-[11px] font-mono text-purple-200/50">
                      {((numMargin / numBalance) * 100).toFixed(1)}% балансу
                    </span>
                  )}
                </div>
                <div className="relative">
                  <DollarSign className="w-4 h-4 text-[#c49bff] absolute left-3 top-1/2 -translate-y-1/2" />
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
                    className="glass-input w-full rounded-xl pl-9 pr-3 py-2.5 text-sm text-white font-mono font-bold border-[#c49bff]/35"
                  />
                </div>
                {/* Quick % of Balance Pills for Margin */}
                <div className="flex flex-wrap items-center gap-1 mt-2">
                  {MARGIN_BALANCE_PCTS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setMarginTouched(true);
                        setMarginInput(((numBalance * pct) / 100).toFixed(2));
                      }}
                      className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-white/[0.04] text-purple-200/65 hover:text-white hover:bg-[#c49bff]/20 border border-white/[0.06] transition-colors cursor-pointer"
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-purple-200/70 mb-1.5">
                  Комісія біржі (%)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={feePercent}
                    onChange={(e) => setFeePercent(e.target.value)}
                    placeholder="0.05"
                    className="glass-input w-full rounded-xl pl-3 pr-8 py-2.5 text-sm text-white font-mono"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-purple-200/50 font-mono">%</span>
                </div>
              </div>
            )}
          </div>

          {/* Row 3: Leverage Slider 1x - 40x */}
          <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.06] space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-purple-200/80 flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-[#c49bff]" />
                <span>Кредитне плече (1x – 40x)</span>
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={leverage}
                  onChange={(e) => handleLeverageChange(Number(e.target.value) || 1)}
                  className="glass-input w-16 rounded-lg px-2 py-1 text-xs text-center font-mono font-bold text-[#c49bff]"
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
              className="w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-[#c49bff] bg-white/[0.1]"
            />

            <div className="flex flex-wrap items-center justify-between gap-1.5">
              {LEVERAGE_PRESETS.map((lev) => (
                <button
                  key={lev}
                  type="button"
                  onClick={() => setLeverage(lev)}
                  className={`flex-1 min-w-[40px] py-1.5 rounded-lg text-[11px] font-mono font-bold transition-all cursor-pointer ${
                    leverage === lev
                      ? 'bg-[#c49bff] text-[#110820] shadow-sm'
                      : 'bg-white/[0.04] text-purple-200/65 hover:text-white border border-white/[0.06]'
                  }`}
                >
                  {lev}x
                </button>
              ))}
            </div>
          </div>

          {/* Row 4: Risk % & Target R:R */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Risk % Box */}
            <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.06] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-purple-200/80 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-rose-400" />
                  <span>Ризик (%)</span>
                </label>

                {calcMode === 'margin_rr' && (
                  <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-lg border border-white/[0.07]">
                    <button
                      type="button"
                      onClick={() => setRiskBasis('balance')}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-all cursor-pointer ${
                        riskBasis === 'balance'
                          ? 'bg-[#c49bff] text-[#110820]'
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
                          ? 'bg-[#c49bff] text-[#110820]'
                          : 'text-purple-200/60 hover:text-white'
                      }`}
                    >
                      Маржі
                    </button>
                  </div>
                )}
              </div>

              <div className="relative">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={riskPercent}
                  onChange={(e) => setRiskPercent(e.target.value)}
                  placeholder="1"
                  className="glass-input w-full rounded-xl pl-3 pr-16 py-2.5 text-sm font-mono font-bold text-rose-300"
                />
                <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-xs font-mono">
                  <Percent className="w-3 h-3 text-purple-200/45" />
                  <span className="text-purple-200/50">
                    (${calc.riskAmount.toFixed(0)})
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {RISK_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRiskPercent(String(preset))}
                    className={`px-2 py-1 rounded-lg text-[11px] font-mono font-semibold transition-all cursor-pointer ${
                      parseFloat(riskPercent) === preset
                        ? 'bg-rose-500/25 text-rose-300 border border-rose-500/40'
                        : 'bg-white/[0.04] text-purple-200/60 hover:text-white border border-white/[0.06]'
                    }`}
                  >
                    {preset}%
                  </button>
                ))}
              </div>
            </div>

            {/* Target R:R Box (margin_rr mode) or SL/TP (from_sl mode) */}
            {calcMode === 'margin_rr' ? (
              <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.06] space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-purple-200/80 flex items-center gap-1.5">
                    <Scale className="w-3.5 h-3.5 text-[#c49bff]" />
                    <span>Цільовий R:R</span>
                  </label>
                  <span className="text-[11px] font-mono text-emerald-400 font-semibold">
                    +${calc.potentialProfit.toFixed(2)}
                  </span>
                </div>

                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-purple-200/50 font-bold">
                    1 :
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={targetRR}
                    onChange={(e) => setTargetRR(e.target.value)}
                    placeholder="3"
                    className="glass-input w-full rounded-xl pl-9 pr-3 py-2.5 text-sm font-mono font-bold text-[#c49bff]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {RR_PRESETS.map((rr) => (
                    <button
                      key={rr}
                      type="button"
                      onClick={() => setTargetRR(String(rr))}
                      className={`px-2 py-1 rounded-lg text-[11px] font-mono font-semibold transition-all cursor-pointer ${
                        parseFloat(targetRR) === rr
                          ? 'bg-[#c49bff]/25 text-[#c49bff] border border-[#c49bff]/40'
                          : 'bg-white/[0.04] text-purple-200/60 hover:text-white border border-white/[0.06]'
                      }`}
                    >
                      1:{rr}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.06] space-y-3">
                <label className="text-xs font-medium text-purple-200/80 flex items-center gap-1.5">
                  <Crosshair className="w-3.5 h-3.5 text-[#c49bff]" />
                  <span>Рівні Stop Loss / Take Profit</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={manualStopLoss}
                    onChange={(e) => setManualStopLoss(e.target.value)}
                    placeholder={direction === 'LONG' ? 'SL (напр. 63500)' : 'SL (напр. 66500)'}
                    className="glass-input w-full rounded-xl px-2.5 py-2 text-xs text-rose-300 font-mono"
                  />
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={manualTakeProfit}
                    onChange={(e) => setManualTakeProfit(e.target.value)}
                    placeholder={direction === 'LONG' ? 'TP (опц.)' : 'TP (опц.)'}
                    className="glass-input w-full rounded-xl px-2.5 py-2 text-xs text-emerald-300 font-mono"
                  />
                </div>
                <p className="text-[10px] text-purple-200/45">
                  Вкажіть ціну входу нижче, щоб отримати точний розмір позиції.
                </p>
              </div>
            )}
          </div>

          {/* Row 5: Entry Price & Fee % */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className={calcMode === 'margin_rr' ? 'sm:col-span-8' : 'sm:col-span-12'}>
              <label className="block text-xs font-medium text-purple-200/70 mb-1.5">
                Ціна входу {calcMode === 'from_sl' ? '*' : '(для розрахунку точних SL / TP цін)'}
              </label>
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

            {calcMode === 'margin_rr' && (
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
                  className="glass-input w-full rounded-xl px-3 py-2.5 text-sm text-white font-mono"
                />
              </div>
            )}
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
                План позиції
              </span>
              {calc.valid && (
                <div className="flex items-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-[#c49bff]/15 text-[#c49bff] border border-[#c49bff]/30">
                    {leverage}x
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/25">
                    -{calc.effectiveRiskBalancePct.toFixed(2)}% депо
                  </span>
                </div>
              )}
            </div>

            {/* Hero Card: Position Size ($) & Quantity */}
            <div className="p-4 rounded-2xl bg-[#c49bff]/10 border border-[#c49bff]/30 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-purple-100/75">Об’єм позиції (з плечем {leverage}x)</span>
                {calc.valid && (
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        calc.quantity > 0 ? 'qty' : 'notional',
                        calc.quantity > 0 ? formatQty(calc.quantity) : calc.notionalValue.toFixed(2)
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] text-[#c49bff] hover:text-white transition-colors cursor-pointer"
                  >
                    {copiedField === 'qty' || copiedField === 'notional' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedField === 'qty' || copiedField === 'notional' ? 'Скопійовано' : 'Копіювати'}</span>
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

              <div className="flex items-center justify-between text-[11px] text-purple-200/60 pt-1 border-t border-white/[0.08] font-mono">
                <span>Маржа: ${calc.margin.toFixed(2)}</span>
                <span>Комісія (~): ${calc.estimatedFees.toFixed(2)}</span>
              </div>
            </div>

            {/* Visual Risk vs Reward Bar */}
            {calc.valid && calc.plannedRR !== null && calc.plannedRR > 0 && (
              <div className="p-3.5 rounded-2xl bg-white/[0.025] border border-white/[0.06] space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-rose-400 font-semibold">
                    Ризик -${calc.riskAmount.toFixed(2)} ({calc.slMovePct.toFixed(2)}%)
                  </span>
                  <span className="text-emerald-400 font-semibold">
                    Ціль +${calc.potentialProfit.toFixed(2)} ({calc.tpMovePct.toFixed(2)}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-white/[0.06]">
                  <div
                    className="bg-rose-500/80 transition-all duration-300"
                    style={{ width: `${slBarPct}%` }}
                  />
                  <div
                    className="bg-emerald-400/85 transition-all duration-300"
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

            {/* SL / TP / Liq Price Cards */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-2xl bg-rose-500/[0.06] border border-rose-500/20">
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

              <div className="p-3.5 rounded-2xl bg-emerald-500/[0.06] border border-emerald-500/20">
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
              <div className="px-3.5 py-2.5 rounded-xl bg-white/[0.025] border border-white/[0.06] flex items-center justify-between text-xs font-mono">
                <span className="text-purple-200/55 font-sans">Орієнтовна ліквідація ({leverage}x):</span>
                <span className="text-amber-300 font-semibold">${formatPrice(calc.liqPrice)}</span>
              </div>
            )}

            {calc.warning && (
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs flex items-start gap-2">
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
