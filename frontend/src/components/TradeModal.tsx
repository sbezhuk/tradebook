import React, { useState, useEffect } from 'react';
import type { Trade, TradeFormData, MarketType, DirectionType, StatusType, TradingAccount } from '../types';
import { api } from '../api/client';
import { GlassSelect } from './GlassSelect';
import { GlassDateTimePicker } from './GlassDateTimePicker';
import { QuoteSwitcher } from './QuoteSwitcher';
import { toLocalInputValue, fromLocalInputToUtcIso } from '../utils/date';
import { useLanguage } from '../context/LanguageContext';
import {
  normalizeSymbolPair,
  changeSymbolQuote,
  isValidPair,
  detectQuoteCurrency,
} from '../utils/symbol';
import {
  X,
  Upload,
  Star,
  ShieldCheck,
  ShieldAlert,
  Calculator,
  Clock,
  Tag as TagIcon,
  Image as ImageIcon,
  ArrowRight,
  ArrowLeft,
  Check,
} from 'lucide-react';

interface TradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: TradeFormData, id?: number) => Promise<void>;
  editTrade?: Trade | null;
  initialCloseMode?: boolean;
  currentBalance?: number;
  accounts?: TradingAccount[];
  activeAccountId?: number | null;
}

const QUICK_SYMBOLS: Record<MarketType, string[]> = {
  CRYPTO: ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BTC/USDC'],
  FOREX: ['EUR/USD', 'GBP/USD', 'USD/JPY'],
  STOCKS: ['NVDA/USDT', 'NVDA/USDT (IO)', 'AAPL/USDT', 'TSLA/USDT'],
  FUTURES: ['NQ/USD', 'ES/USD'],
  COMMODITIES: ['XAU/USD', 'WTI/USD'],
  OTHER: [],
};

const QUICK_TAGS = ['Breakout', 'SupportBounce', 'TrendContinuation', 'FVG', 'LondonOpen', 'NYSession'];

export const TradeModal: React.FC<TradeModalProps> = ({
  isOpen,
  onClose,
  onSave,
  editTrade,
  initialCloseMode = false,
  currentBalance = 0,
  accounts = [],
  activeAccountId = null,
}) => {
  const { tr } = useLanguage();
  const isEditing = !!editTrade;

  const [step, setStep] = useState<1 | 2 | 3>(1);

  const defaultAccountId =
    activeAccountId ?? accounts.find((a) => a.is_default)?.id ?? accounts[0]?.id ?? null;

  const [accountId, setAccountId] = useState<number | null>(defaultAccountId);
  const [symbol, setSymbol] = useState('');
  const [market, setMarket] = useState<MarketType>('CRYPTO');
  const [direction, setDirection] = useState<DirectionType>('LONG');
  const [status, setStatus] = useState<StatusType>('OPEN');

  const [entryDate, setEntryDate] = useState('');
  const [exitDate, setExitDate] = useState('');

  const [entryPrice, setEntryPrice] = useState<string>('');
  const [exitPrice, setExitPrice] = useState<string>('');
  const [quantity, setQuantity] = useState<string>('1');
  const [stopLoss, setStopLoss] = useState<string>('');
  const [takeProfit, setTakeProfit] = useState<string>('');
  const [fees, setFees] = useState<string>('0');
  const [funding, setFunding] = useState<string>('0');

  const [tags, setTags] = useState('');
  const [setupNotes, setSetupNotes] = useState('');
  const [postTradeNotes, setPostTradeNotes] = useState('');
  const [disciplineRating, setDisciplineRating] = useState(5);
  const [followedRules, setFollowedRules] = useState(true);
  const [chartUrl, setChartUrl] = useState('');

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Inline position size calculator state
  const [showSizeCalc, setShowSizeCalc] = useState(false);
  const [calcBalance, setCalcBalance] = useState<string>(() =>
    currentBalance > 0 ? currentBalance.toFixed(2) : '10000'
  );
  const [calcRiskPct, setCalcRiskPct] = useState<string>('1');

  useEffect(() => {
    setStep(1);
    setError(null);
    if (editTrade) {
      const nextStatus: StatusType =
        initialCloseMode && editTrade.status === 'OPEN' ? 'CLOSED' : editTrade.status;
      setAccountId(editTrade.account_id ?? defaultAccountId);
      setSymbol(editTrade.symbol);
      setMarket(editTrade.market);
      setDirection(editTrade.direction);
      setStatus(nextStatus);
      setEntryDate(toLocalInputValue(editTrade.entry_date));
      setExitDate(
        editTrade.exit_date
          ? toLocalInputValue(editTrade.exit_date)
          : nextStatus === 'CLOSED'
          ? toLocalInputValue(new Date())
          : ''
      );
      setEntryPrice(String(editTrade.entry_price));
      setExitPrice(
        editTrade.exit_price !== null && editTrade.exit_price !== undefined
          ? String(editTrade.exit_price)
          : ''
      );
      setQuantity(String(editTrade.quantity));
      setStopLoss(editTrade.stop_loss ? String(editTrade.stop_loss) : '');
      setTakeProfit(editTrade.take_profit ? String(editTrade.take_profit) : '');
      setFees(String(editTrade.fees || 0));
      setFunding(
        editTrade.funding !== undefined && editTrade.funding !== null
          ? String(editTrade.funding)
          : '0'
      );
      setTags(editTrade.tags || '');
      setSetupNotes(editTrade.setup_notes || '');
      setPostTradeNotes(editTrade.post_trade_notes || '');
      setDisciplineRating(editTrade.discipline_rating || 5);
      setFollowedRules(editTrade.followed_rules ?? true);
      setChartUrl(editTrade.chart_url || '');
    } else {
      setAccountId(defaultAccountId);
      setSymbol('');
      setMarket('CRYPTO');
      setDirection('LONG');
      setStatus('OPEN');
      const nowStr = toLocalInputValue(new Date());
      setEntryDate(nowStr);
      setExitDate('');
      setEntryPrice('');
      setExitPrice('');
      setQuantity('1');
      setStopLoss('');
      setTakeProfit('');
      setFees('0');
      setFunding('0');
      setTags('');
      setSetupNotes('');
      setPostTradeNotes('');
      setDisciplineRating(5);
      setFollowedRules(true);
      setChartUrl('');
    }
    setShowSizeCalc(false);
    setCalcBalance(currentBalance > 0 ? currentBalance.toFixed(2) : '10000');
  }, [editTrade, initialCloseMode, isOpen, defaultAccountId, currentBalance]);

  const handleStatusChange = (nextStatus: StatusType) => {
    setStatus(nextStatus);
    if (nextStatus === 'CLOSED' && !exitDate) {
      setExitDate(toLocalInputValue(new Date()));
    }
    setError(null);
  };

  if (!isOpen) return null;

  // Live PnL preview
  const numEntry = parseFloat(entryPrice) || 0;
  const numExit = parseFloat(exitPrice) || 0;
  const numQty = parseFloat(quantity) || 0;
  const numFees = parseFloat(fees) || 0;
  const numFunding = parseFloat(funding) || 0;
  const numSL = parseFloat(stopLoss) || 0;

  let livePnl = 0;
  let liveRoi = 0;
  let liveRR: number | null = null;

  if (numEntry > 0 && numExit > 0 && numQty > 0 && status === 'CLOSED') {
    if (direction === 'LONG') {
      livePnl = (numExit - numEntry) * numQty - numFees + numFunding;
      liveRoi = ((numExit - numEntry) / numEntry) * 100;
      if (numSL > 0 && numSL < numEntry) {
        const risk = (numEntry - numSL) * numQty;
        if (risk > 0) liveRR = Number((livePnl / risk).toFixed(2));
      }
    } else {
      livePnl = (numEntry - numExit) * numQty - numFees + numFunding;
      liveRoi = ((numEntry - numExit) / numEntry) * 100;
      if (numSL > 0 && numSL > numEntry) {
        const risk = (numSL - numEntry) * numQty;
        if (risk > 0) liveRR = Number((livePnl / risk).toFixed(2));
      }
    }
  }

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

  const handleSymbolBlur = () => {
    if (symbol.trim()) {
      const normalized = normalizeSymbolPair(symbol.trim(), 'USDT');
      setSymbol(normalized);
    }
  };

  const validateStep1 = () => {
    const rawSym = symbol.trim();
    if (!rawSym) {
      setError(tr('Будь ласка, вкажіть торгову пару', 'Please enter a trading pair'));
      return false;
    }
    const normalized = normalizeSymbolPair(rawSym, 'USDT');
    if (!isValidPair(normalized)) {
      setError(
        tr(
          'Вкажіть коректну торгову пару (напр. BTC/USDT, BTC/USDC або NVDA/USDT (IO))',
          'Enter a valid trading pair (e.g., BTC/USDT, BTC/USDC, or NVDA/USDT (IO))'
        )
      );
      return false;
    }
    if (symbol !== normalized) {
      setSymbol(normalized);
    }
    if (!numEntry || numEntry <= 0) {
      setError(tr('Вкажіть коректну ціну входу', 'Enter a valid entry price'));
      return false;
    }
    if (!numQty || numQty <= 0) {
      setError(tr('Вкажіть коректний об’єм / кількість', 'Enter a valid size / quantity'));
      return false;
    }
    if (status === 'CLOSED' && (!numExit || numExit <= 0)) {
      setError(
        tr(
          'Для закритої угоди вкажіть ціну виходу (або змініть статус на «Відкрита»)',
          'Enter an exit price for a closed trade (or change status to "Open")'
        )
      );
      return false;
    }
    setError(null);
    return true;
  };

  const handleGoToStep = (target: 1 | 2 | 3) => {
    if (target > 1 && !validateStep1()) return;
    setError(null);
    setStep(target);
  };

  const handleNext = () => {
    if (step === 1) {
      if (!validateStep1()) return;
      setStep(2);
    } else if (step === 2) {
      setError(null);
      setStep(3);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setError(null);
    try {
      const res = await api.uploadImage(file);
      setChartUrl(res.url);
    } catch (err: any) {
      setError(err.message || tr('Не вдалося завантажити зображення', 'Failed to upload image'));
    } finally {
      setUploading(false);
    }
  };

  const toggleQuickTag = (tag: string) => {
    const current = tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (current.includes(tag)) {
      setTags(current.filter((t) => t !== tag).join(', '));
    } else {
      setTags([...current, tag].join(', '));
    }
  };

  const handleSaveSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!validateStep1()) return;

    const normalizedSymbol = normalizeSymbolPair(symbol.trim(), 'USDT');
    if (!isValidPair(normalizedSymbol)) {
      setError(
        tr(
          'Вкажіть коректну торгову пару (напр. BTC/USDT, BTC/USDC або NVDA/USDT (IO))',
          'Enter a valid trading pair (e.g., BTC/USDT, BTC/USDC, or NVDA/USDT (IO))'
        )
      );
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const payload: TradeFormData = {
        account_id: accountId,
        symbol: normalizedSymbol,
        market,
        direction,
        status,
        entry_date: fromLocalInputToUtcIso(entryDate),
        exit_date:
          status === 'CLOSED'
            ? fromLocalInputToUtcIso(exitDate)
            : null,
        entry_price: numEntry,
        exit_price: status === 'CLOSED' && numExit > 0 ? numExit : null,
        quantity: numQty,
        stop_loss: numSL > 0 ? numSL : null,
        take_profit: parseFloat(takeProfit) > 0 ? parseFloat(takeProfit) : null,
        fees: numFees,
        funding: numFunding,
        tags: tags.trim(),
        setup_notes: setupNotes.trim() || null,
        post_trade_notes: postTradeNotes.trim() || null,
        discipline_rating: disciplineRating,
        followed_rules: followedRules,
        chart_url: chartUrl.trim() || null,
      };

      await onSave(payload, editTrade?.id);
      onClose();
    } catch (err: any) {
      setError(err.message || tr('Не вдалося зберегти угоду', 'Failed to save trade'));
    } finally {
      setSaving(false);
    }
  };

  const stepsInfo = [
    { num: 1 as const, label: tr('Позиція та ціни', 'Position & Prices') },
    { num: 2 as const, label: tr('Ризик і час', 'Risk & Timing') },
    { num: 3 as const, label: tr('Нотатки та графік', 'Notes & Chart') },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#07040e]/80 backdrop-blur-md overflow-hidden">
      <div className="relative w-full max-w-xl glass-popover rounded-3xl overflow-hidden my-auto max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/[0.07] bg-white/[0.02]">
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">
              {isEditing ? `${tr('Редагувати', 'Edit')} ${editTrade.symbol}` : tr('Нова угода', 'New Trade')}
            </h2>
            <p className="text-[11px] text-purple-200/50 mt-0.5">
              {tr('Крок', 'Step')} {step} {tr('з', 'of')} 3 — {stepsInfo[step - 1].label}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-purple-200/50 hover:text-white hover:bg-white/[0.06] rounded-xl transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clickable Stepper Bar */}
        <div className="shrink-0 px-4 sm:px-6 pt-3 sm:pt-4 pb-2 flex items-center gap-2">
          {stepsInfo.map((s) => {
            const isActive = step === s.num;
            const isDone = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => handleGoToStep(s.num)}
                className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-medium transition-all ${
                  isActive
                    ? 'bg-[#c49bff]/15 text-[#c49bff] border border-[#c49bff]/35'
                    : isDone
                    ? 'bg-white/[0.04] text-purple-100/80 border border-white/[0.08]'
                    : 'bg-white/[0.02] text-purple-200/45 border border-white/[0.05] hover:text-purple-200/80'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                    isActive
                      ? 'bg-[#c49bff] text-[#110820]'
                      : isDone
                      ? 'bg-[#c49bff]/30 text-[#c49bff]'
                      : 'bg-white/[0.07] text-purple-200/50'
                  }`}
                >
                  {isDone ? <Check className="w-3 h-3 stroke-[3]" /> : s.num}
                </span>
                <span className="hidden sm:inline truncate">{s.label}</span>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="shrink-0 mx-4 sm:mx-6 mt-3 p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSaveSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-6 space-y-4 sm:space-y-5">
          {/* ==================== STEP 1: CORE POSITION & PRICES ==================== */}
          {step === 1 && (
            <div className="space-y-4">
              {accounts.length > 1 && (
                <div>
                  <label className="block text-xs font-medium text-purple-200/70 mb-1.5">
                    {tr('Торговий акаунт', 'Trading Account')}
                  </label>
                  <GlassSelect
                    variant="field"
                    value={accountId ? String(accountId) : ''}
                    onChange={(val) => setAccountId(val ? Number(val) : null)}
                    options={accounts.map((acc) => ({
                      value: String(acc.id),
                      label: `${acc.name} (${acc.platform})`,
                    }))}
                  />
                </div>
              )}

              {/* Market, Direction, Status */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-purple-200/70 mb-1.5">{tr('Ринок', 'Market')}</label>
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
                      { value: 'OTHER', label: tr('Інше', 'Other') },
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-purple-200/70 mb-1.5">{tr('Сторона', 'Side')}</label>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => setDirection('LONG')}
                      className={`py-1.5 text-xs font-bold rounded-lg transition-all ${
                        direction === 'LONG'
                          ? 'bg-[#c49bff] text-[#110820]'
                          : 'text-purple-200/55 hover:text-white'
                      }`}
                    >
                      LONG
                    </button>
                    <button
                      type="button"
                      onClick={() => setDirection('SHORT')}
                      className={`py-1.5 text-xs font-bold rounded-lg transition-all ${
                        direction === 'SHORT'
                          ? 'bg-rose-500 text-white'
                          : 'text-purple-200/55 hover:text-white'
                      }`}
                    >
                      SHORT
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-purple-200/70 mb-1.5">{tr('Статус', 'Status')}</label>
                  <GlassSelect
                    variant="field"
                    menuAlign="right"
                    value={status}
                    onChange={(val) => handleStatusChange(val as StatusType)}
                    options={[
                      { value: 'PLANNED', label: tr('Запланована (лімітний ордер)', 'Planned (limit order)') },
                      { value: 'OPEN', label: tr('Відкрита (в процесі)', 'Open (in progress)') },
                      { value: 'CLOSED', label: tr('Закрита', 'Closed') },
                      { value: 'CANCELLED', label: tr('Скасована', 'Cancelled') },
                    ]}
                  />
                </div>
              </div>

              {/* Symbol + Quick Suggestions */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <label className="text-xs font-medium text-purple-200/70">{tr('Торгова пара *', 'Trading Pair *')}</label>
                    {isValidPair(symbol) && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.2 rounded-full font-mono">
                        <Check className="w-2.5 h-2.5" /> {tr('пара', 'pair')}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {QUICK_SYMBOLS[market]?.map((sym) => (
                      <button
                        key={sym}
                        type="button"
                        onClick={() => setSymbol(sym)}
                        className="inline-flex items-center justify-center h-5 text-[10px] px-2 rounded-full bg-white/[0.04] hover:bg-[#c49bff]/20 text-purple-200/65 hover:text-[#c49bff] border border-white/[0.06] transition-colors leading-none"
                      >
                        {sym}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative flex items-center">
                  <input
                    type="text"
                    required
                    value={symbol}
                    onChange={(e) => setSymbol(e.target.value)}
                    onBlur={handleSymbolBlur}
                    placeholder={tr('Напр. BTC/USDT, BTC/USDC, NVDA/USDT (IO)', 'e.g., BTC/USDT, BTC/USDC, NVDA/USDT (IO)')}
                    className="glass-input w-full rounded-xl pl-3.5 pr-32 py-2.5 text-sm text-white placeholder-purple-200/35 uppercase font-mono font-bold"
                  />
                  {/* Quick Quote Switcher */}
                  <QuoteSwitcher
                    activeQuote={activeQuote}
                    onSelect={handleQuoteClick}
                    className="absolute right-1.5"
                  />
                </div>
                <p className="text-[11px] text-purple-200/50 mt-1">
                  {tr("Обов'язковий формат пари:", 'Required pair format:')}{' '}
                  <span className="font-mono text-purple-200/75 font-semibold">n/USDT</span> {tr('або', 'or')}{' '}
                  <span className="font-mono text-purple-200/75 font-semibold">n/USDC</span>{' '}
                  {tr('(наприклад,', '(e.g.,')}{' '}
                  <span className="font-mono text-purple-100">BTC/USDT</span> {tr('або', 'or')}{' '}
                  <span className="font-mono text-purple-100">NVDA/USDT (IO)</span>)
                </p>
              </div>

              {/* Quantity, Entry Price, Exit Price */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <div className="flex items-center justify-between gap-1.5 mb-1.5">
                    <label className="text-xs font-medium text-purple-200/70 whitespace-nowrap">
                      {tr("Об'єм *", 'Size *')}
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowSizeCalc((v) => !v)}
                      className={`inline-flex items-center gap-1 h-5 text-[10px] px-2 rounded-full border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        showSizeCalc
                          ? 'bg-[#c49bff]/20 text-[#c49bff] border-[#c49bff]/40'
                          : 'bg-white/[0.04] text-purple-200/65 hover:text-[#c49bff] border-white/[0.08]'
                      }`}
                      title={tr("Розрахувати об'єм за ризиком", 'Calculate size by risk')}
                    >
                      <Calculator className="w-2.5 h-2.5 shrink-0" />
                      <span>{tr('По ризику', 'By risk')}</span>
                    </button>
                  </div>
                  <input
                    type="number"
                    step="any"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="1.0"
                    className="glass-input w-full rounded-xl px-3 py-2.5 text-sm text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-purple-200/70 mb-1.5">{tr('Ціна входу *', 'Entry Price *')}</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={entryPrice}
                    onChange={(e) => setEntryPrice(e.target.value)}
                    placeholder="65000"
                    className="glass-input w-full rounded-xl px-3 py-2.5 text-sm text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-purple-200/70 mb-1.5">
                    {tr('Ціна виходу', 'Exit Price')} {status === 'CLOSED' ? '*' : ''}
                  </label>
                  <input
                    type="number"
                    step="any"
                    disabled={status !== 'CLOSED'}
                    value={exitPrice}
                    onChange={(e) => setExitPrice(e.target.value)}
                    placeholder={
                      status === 'PLANNED'
                        ? tr('Лімітний ордер', 'Limit order')
                        : status === 'OPEN'
                        ? tr('В процесі', 'In progress')
                        : status === 'CANCELLED'
                        ? tr('Скасована', 'Cancelled')
                        : '68000'
                    }
                    className="glass-input w-full rounded-xl px-3 py-2.5 text-sm text-white font-mono disabled:opacity-40"
                  />
                </div>
              </div>

              {showSizeCalc && (
                <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-[#c49bff]/25 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#c49bff] flex items-center gap-1.5">
                      <Calculator className="w-3.5 h-3.5" />
                      <span>{tr('Швидкий розрахунок об’єму позиції', 'Quick Position Size Calculator')}</span>
                    </span>
                    <div className="flex items-center gap-1">
                      {[0.5, 1, 2].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setCalcRiskPct(String(pct))}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold cursor-pointer ${
                            parseFloat(calcRiskPct) === pct
                              ? 'bg-[#c49bff] text-[#110820]'
                              : 'bg-white/[0.05] text-purple-200/70 hover:text-white'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[10px] text-purple-200/60 mb-1">{tr('Баланс ($)', 'Balance ($)')}</label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={calcBalance}
                        onChange={(e) => setCalcBalance(e.target.value)}
                        className="glass-input w-full rounded-lg px-2.5 py-1.5 text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-purple-200/60 mb-1">{tr('Ризик (%)', 'Risk (%)')}</label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={calcRiskPct}
                        onChange={(e) => setCalcRiskPct(e.target.value)}
                        className="glass-input w-full rounded-lg px-2.5 py-1.5 text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-rose-400/90 mb-1">Stop Loss</label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={stopLoss}
                        onChange={(e) => setStopLoss(e.target.value)}
                        placeholder={direction === 'LONG' ? '64000' : '66000'}
                        className="glass-input w-full rounded-lg px-2.5 py-1.5 text-xs text-rose-300 font-mono"
                      />
                    </div>
                  </div>

                  {(() => {
                    const b = parseFloat(calcBalance) || 0;
                    const rPct = parseFloat(calcRiskPct) || 0;
                    const riskUsd = (b * rPct) / 100;
                    const slValid =
                      numEntry > 0 &&
                      numSL > 0 &&
                      ((direction === 'LONG' && numSL < numEntry) ||
                        (direction === 'SHORT' && numSL > numEntry));
                    const qty = slValid ? riskUsd / Math.abs(numEntry - numSL) : 0;
                    const formattedQty =
                      qty >= 1000
                        ? qty.toFixed(2)
                        : qty >= 1
                        ? qty.toFixed(4)
                        : qty >= 0.01
                        ? qty.toFixed(5)
                        : qty.toFixed(6);

                    return (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06] text-[11px]">
                        <div className="flex items-center gap-3 font-mono">
                          <span className="text-purple-200/60">
                            {tr('Ризик:', 'Risk:')} <strong className="text-rose-400">${riskUsd.toFixed(2)}</strong>
                          </span>
                          {slValid ? (
                            <>
                              <span className="text-purple-200/60">
                                {tr('Об’єм:', 'Size:')} <strong className="text-white">{formattedQty}</strong>
                              </span>
                              <span className="text-purple-200/60">
                                {tr('Сума:', 'Notional:')} <strong className="text-[#c49bff]">${(qty * numEntry).toFixed(0)}</strong>
                              </span>
                            </>
                          ) : (
                            <span className="text-amber-300/80 font-sans">
                              {tr('Вкажіть коректні ціну входу та Stop Loss', 'Enter valid entry price and Stop Loss')}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={!slValid || qty <= 0}
                          onClick={() => {
                            setQuantity(formattedQty);
                            setShowSizeCalc(false);
                          }}
                          className="px-3 py-1 rounded-lg bg-[#c49bff] text-[#110820] font-semibold text-[11px] disabled:opacity-40 cursor-pointer"
                        >
                          {tr('Застосувати', 'Apply')}
                        </button>
                      </div>
                    );
                  })()}
                </div>
              )}

              {status === 'PLANNED' && (
                <div className="p-3 rounded-2xl bg-sky-400/10 border border-sky-400/25 text-[11px] text-sky-100/85 flex items-center space-x-2">
                  <Clock className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  <span>
                    {tr(
                      'Угода зберігається як запланована (лімітний ордер) — не враховується у статистику та баланс, доки ордер не виконається.',
                      'Trade is saved as planned (limit order) — excluded from stats and balance until the order fills.'
                    )}
                  </span>
                </div>
              )}

              {status === 'OPEN' && (
                <div className="p-3 rounded-2xl bg-[#c49bff]/10 border border-[#c49bff]/25 text-[11px] text-purple-100/85 flex items-center space-x-2">
                  <Clock className="w-3.5 h-3.5 text-[#c49bff] shrink-0" />
                  <span>
                    {tr(
                      'Угода зберігається як активна (в процесі) — ціну та час виходу заповните при закритті.',
                      'Trade is saved as active (open) — you can fill in exit price and time when closing.'
                    )}
                  </span>
                </div>
              )}

              {/* Live PnL Preview */}
              {numEntry > 0 && numExit > 0 && status === 'CLOSED' && (
                <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.07] flex items-center justify-between text-xs">
                  <div className="flex items-center space-x-2 text-purple-200/65">
                    <Calculator className="w-4 h-4 text-[#c49bff]" />
                    <span>{tr('Попередній результат:', 'Estimated Result:')}</span>
                  </div>
                  <div className="flex items-center space-x-4 font-mono font-bold">
                    <span className={livePnl >= 0 ? 'text-[#c49bff]' : 'text-rose-400'}>
                      {livePnl >= 0 ? '+' : ''}${livePnl.toFixed(2)}
                    </span>
                    <span className={liveRoi >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                      {liveRoi >= 0 ? '+' : ''}{liveRoi.toFixed(2)}%
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ==================== STEP 2: RISK & TIMING ==================== */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-rose-400/90 mb-1.5">Stop Loss</label>
                  <input
                    type="number"
                    step="any"
                    value={stopLoss}
                    onChange={(e) => setStopLoss(e.target.value)}
                    placeholder="64000"
                    className="glass-input w-full rounded-xl px-3 py-2.5 text-sm text-rose-300 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#c49bff] mb-1.5">Take Profit</label>
                  <input
                    type="number"
                    step="any"
                    value={takeProfit}
                    onChange={(e) => setTakeProfit(e.target.value)}
                    placeholder="70000"
                    className="glass-input w-full rounded-xl px-3 py-2.5 text-sm text-purple-200 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-purple-200/70 mb-1.5">{tr('Комісія ($)', 'Fee ($)')}</label>
                  <input
                    type="number"
                    step="any"
                    value={fees}
                    onChange={(e) => setFees(e.target.value)}
                    placeholder="0.0"
                    className="glass-input w-full rounded-xl px-3 py-2.5 text-sm text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-purple-200/70 mb-1.5 flex items-center justify-between">
                    <span>{tr('Фандінг ($)', 'Funding ($)')}</span>
                    <span className="text-[10px] text-purple-200/40">+/-</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={funding}
                    onChange={(e) => setFunding(e.target.value)}
                    placeholder="0.0"
                    className="glass-input w-full rounded-xl px-3 py-2.5 text-sm text-white font-mono"
                  />
                </div>
              </div>

              {/* R:R live indicator */}
              {liveRR !== null && (
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.07] flex items-center justify-between text-xs">
                  <span className="text-purple-200/60">{tr('Реалізований Risk / Reward (R-Multiple):', 'Realized Risk / Reward (R-Multiple):')}</span>
                  <span className={`font-mono font-bold ${liveRR >= 0 ? 'text-[#c49bff]' : 'text-rose-400'}`}>
                    {liveRR > 0 ? `+${liveRR}R` : `${liveRR}R`}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label
                    htmlFor="trade-entry-date"
                    className="block text-xs font-medium text-purple-200/70 mb-1.5 flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5 text-[#c49bff]" />
                    <span>{tr('Час відкриття', 'Entry Time')}</span>
                  </label>
                  <GlassDateTimePicker
                    id="trade-entry-date"
                    value={entryDate}
                    onChange={setEntryDate}
                    placeholder={tr('Оберіть дату та час', 'Select date and time')}
                  />
                </div>

                <div>
                  <label
                    htmlFor="trade-exit-date"
                    className="block text-xs font-medium text-purple-200/70 mb-1.5 flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5 text-[#c49bff]" />
                    <span>{tr('Час закриття', 'Exit Time')}</span>
                  </label>
                  <GlassDateTimePicker
                    id="trade-exit-date"
                    disabled={status !== 'CLOSED'}
                    value={exitDate}
                    onChange={setExitDate}
                    allowClear
                    placeholder={
                      status === 'CLOSED'
                        ? tr('Оберіть дату та час', 'Select date and time')
                        : tr('Лише для закритої угоди', 'Closed trades only')
                    }
                  />
                </div>
              </div>
            </div>
          )}

          {/* ==================== STEP 3: NOTES, DISCIPLINE & CHART ==================== */}
          {step === 3 && (
            <div className="space-y-4">
              {/* Tags with quick clickable chips */}
              <div>
                <label className="block text-xs font-medium text-purple-200/70 mb-1.5 flex items-center space-x-1.5">
                  <TagIcon className="w-3.5 h-3.5 text-[#c49bff]" />
                  <span>{tr('Теги / Сетапи', 'Tags / Setups')}</span>
                </label>
                <input
                  type="text"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  placeholder="Breakout, SupportBounce, FVG..."
                  className="glass-input w-full rounded-xl px-3 py-2 text-xs text-white placeholder-purple-200/35"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {QUICK_TAGS.map((qt) => {
                    const active = tags
                      .split(',')
                      .map((t) => t.trim())
                      .includes(qt);
                    return (
                      <button
                        key={qt}
                        type="button"
                        onClick={() => toggleQuickTag(qt)}
                        className={`inline-flex items-center justify-center h-6 px-2.5 rounded-full border transition-all text-[10px] font-medium leading-none ${
                          active
                            ? 'bg-[#c49bff] text-[#110820] border-[#c49bff] font-semibold'
                            : 'bg-white/[0.03] text-purple-200/60 border-white/[0.07] hover:text-white'
                        }`}
                      >
                        #{qt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Setup & Post-trade notes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-purple-200/70 mb-1.5">{tr('Причини входу (Сетап)', 'Entry Reasons (Setup)')}</label>
                  <textarea
                    rows={3}
                    value={setupNotes}
                    onChange={(e) => setSetupNotes(e.target.value)}
                    placeholder={tr("Рівень, об'єми, ліквідність...", 'Levels, volume, liquidity...')}
                    className="glass-input w-full rounded-xl p-2.5 text-xs text-white placeholder-purple-200/35"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-purple-200/70 mb-1.5">{tr('Ретроспектива та висновки', 'Review & Takeaways')}</label>
                  <textarea
                    rows={3}
                    value={postTradeNotes}
                    onChange={(e) => setPostTradeNotes(e.target.value)}
                    placeholder={tr('Помилки, емоції, уроки...', 'Mistakes, emotions, lessons...')}
                    className="glass-input w-full rounded-xl p-2.5 text-xs text-white placeholder-purple-200/35"
                  />
                </div>
              </div>

              {/* Discipline compact box */}
              <div className="p-3.5 rounded-2xl bg-white/[0.025] border border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="flex items-center space-x-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={followedRules}
                    onChange={(e) => setFollowedRules(e.target.checked)}
                    className="rounded bg-white/10 border-white/20 text-[#c49bff] focus:ring-0 w-4 h-4"
                  />
                  <span className="text-xs text-purple-100/85 flex items-center gap-1.5">
                    {followedRules ? (
                      <ShieldCheck className="w-3.5 h-3.5 text-[#c49bff]" />
                    ) : (
                      <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                    )}
                    <span>{tr('Дотримався правил плану', 'Followed plan rules')}</span>
                  </span>
                </label>

                <div className="flex items-center space-x-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setDisciplineRating(star)}
                      className="p-0.5 focus:outline-none transition-transform hover:scale-110"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          star <= disciplineRating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-white/15'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* Screenshot / Chart URL */}
              <div>
                <label className="block text-xs font-medium text-purple-200/70 mb-1.5 flex items-center space-x-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-[#c49bff]" />
                  <span>{tr('Графік / Скріншот', 'Chart / Screenshot')}</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={chartUrl}
                    onChange={(e) => setChartUrl(e.target.value)}
                    placeholder={tr('Посилання на TradingView або файл', 'TradingView link or file')}
                    className="glass-input flex-1 rounded-xl px-3 py-2 text-xs text-white placeholder-purple-200/35"
                  />
                  <label className="inline-flex items-center space-x-1.5 px-3.5 py-2 bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.1] text-purple-100 rounded-xl text-xs font-medium cursor-pointer transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploading ? '...' : tr('Файл', 'File')}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="hidden"
                      disabled={uploading}
                    />
                  </label>
                </div>
                {chartUrl && (
                  <div className="mt-1.5 text-[11px] text-[#c49bff] truncate">
                    {tr('Прикріплено:', 'Attached:')} {chartUrl}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ==================== WIZARD FOOTER ==================== */}
        <div className="shrink-0 flex items-center justify-between gap-2 sm:gap-3 px-4 sm:px-6 py-3 sm:py-3.5 border-t border-white/[0.07] bg-white/[0.02] backdrop-blur-md">
            <div>
              {step === 1 ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 sm:h-10 px-3.5 sm:px-4 rounded-full bg-white/[0.04] hover:bg-white/[0.08] text-purple-200/75 hover:text-white text-xs font-medium transition-colors whitespace-nowrap flex items-center justify-center cursor-pointer"
                >
                  {tr('Скасувати', 'Cancel')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStep((prev) => (prev === 3 ? 2 : 1));
                  }}
                  className="h-9 sm:h-10 inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 rounded-full bg-white/[0.04] hover:bg-white/[0.08] text-purple-200/80 hover:text-white text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{tr('Назад', 'Back')}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5">
              {step < 3 && (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveSubmit()}
                    className="h-9 sm:h-10 px-3 sm:px-4 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-purple-100 hover:text-white text-xs font-medium transition-colors disabled:opacity-50 whitespace-nowrap flex items-center justify-center cursor-pointer"
                    title={tr('Зберегти угоду без заповнення наступних кроків', 'Save trade without filling remaining steps')}
                  >
                    {saving ? (
                      tr('Збереження...', 'Saving...')
                    ) : (
                      <>
                        <span>{tr('Зберегти', 'Save')}</span>
                        <span className="hidden sm:inline">&nbsp;{tr('зараз', 'now')}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleNext}
                    className="accent-pill h-9 sm:h-10 inline-flex items-center justify-center gap-1.5 px-4 sm:px-5 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    <span>{tr('Далі', 'Next')}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              {step === 3 && (
                <button
                  type="submit"
                  disabled={saving}
                  className="accent-pill h-9 sm:h-10 px-5 sm:px-6 rounded-full text-xs font-bold disabled:opacity-50 whitespace-nowrap flex items-center justify-center cursor-pointer"
                >
                  {saving
                    ? tr('Збереження...', 'Saving...')
                    : isEditing
                    ? tr('Оновити угоду', 'Update Trade')
                    : tr('Зберегти угоду', 'Save Trade')}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
