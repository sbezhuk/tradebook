import React, { useState } from 'react';
import type { TradePreviewItem, DepositPreviewItem, DirectionType, StatusType, MarketType } from '../types';
import { GlassDateTimePicker } from './GlassDateTimePicker';
import { GlassSelect } from './GlassSelect';
import { QuoteSwitcher } from './QuoteSwitcher';
import { toLocalInputValue, fromLocalInputToUtcIso } from '../utils/date';
import { useLanguage } from '../context/LanguageContext';
import {
  normalizeSymbolPair,
  changeSymbolQuote,
  isValidPair,
  detectQuoteCurrency,
} from '../utils/symbol';
import { X, Check, Calculator, ArrowUpRight, ArrowDownLeft, AlertCircle } from 'lucide-react';

interface ImportEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  itemType: 'trade' | 'deposit';
  item: TradePreviewItem | DepositPreviewItem | null;
  onSaveTrade?: (updated: TradePreviewItem) => void;
  onSaveDeposit?: (updated: DepositPreviewItem) => void;
}

export const ImportEditModal: React.FC<ImportEditModalProps> = ({
  isOpen,
  onClose,
  itemType,
  item,
  onSaveTrade,
  onSaveDeposit,
}) => {
  if (!isOpen || !item) return null;

  return itemType === 'trade' ? (
    <TradeEditContent
      item={item as TradePreviewItem}
      onClose={onClose}
      onSave={(updated) => {
        onSaveTrade?.(updated);
        onClose();
      }}
    />
  ) : (
    <DepositEditContent
      item={item as DepositPreviewItem}
      onClose={onClose}
      onSave={(updated) => {
        onSaveDeposit?.(updated);
        onClose();
      }}
    />
  );
};

const TradeEditContent: React.FC<{
  item: TradePreviewItem;
  onClose: () => void;
  onSave: (updated: TradePreviewItem) => void;
}> = ({ item, onClose, onSave }) => {
  const { tr } = useLanguage();
  const marketOptions = [
    { value: 'CRYPTO', label: 'Crypto' },
    { value: 'FOREX', label: 'Forex' },
    { value: 'FUTURES', label: 'Futures' },
    { value: 'STOCKS', label: 'Stocks' },
    { value: 'COMMODITIES', label: 'Commodities' },
    { value: 'OTHER', label: tr('Інше', 'Other') },
  ];
  const [symbol, setSymbol] = useState(item.symbol);
  const [direction, setDirection] = useState<DirectionType>(item.direction);
  const [status, setStatus] = useState<StatusType>(item.status);
  const [market, setMarket] = useState<MarketType>(item.market || 'CRYPTO');
  const [entryDate, setEntryDate] = useState(() => toLocalInputValue(item.entry_date));
  const [exitDate, setExitDate] = useState(() => toLocalInputValue(item.exit_date));
  const [entryPrice, setEntryPrice] = useState(String(item.entry_price));
  const [exitPrice, setExitPrice] = useState(item.exit_price != null ? String(item.exit_price) : '');
  const [quantity, setQuantity] = useState(String(item.quantity));
  const [fees, setFees] = useState(String(item.fees));
  const [pnl, setPnl] = useState(String(item.pnl));
  const [tags, setTags] = useState(item.tags || '');
  const [setupNotes, setSetupNotes] = useState(item.setup_notes || '');
  const [error, setError] = useState<string | null>(null);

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
      setSymbol(normalizeSymbolPair(symbol.trim(), 'USDT'));
    }
  };

  const calculateAutoPnl = () => {
    const ep = parseFloat(entryPrice);
    const xp = parseFloat(exitPrice);
    const qty = parseFloat(quantity);
    const f = parseFloat(fees) || 0;

    if (isNaN(ep) || isNaN(xp) || isNaN(qty) || ep <= 0 || qty <= 0) {
      setError(
        tr(
          'Для розрахунку PnL вкажіть коректні ціну входу, ціну виходу та кількість',
          'Enter valid entry price, exit price, and quantity to calculate PnL'
        )
      );
      return;
    }

    let calculatedPnl = 0;
    if (direction === 'LONG') {
      calculatedPnl = (xp - ep) * qty - f;
    } else {
      calculatedPnl = (ep - xp) * qty - f;
    }
    setPnl(calculatedPnl.toFixed(4).replace(/\.?0+$/, ''));
    setError(null);
  };

  const handleSave = () => {
    const ep = parseFloat(entryPrice);
    const xp = exitPrice ? parseFloat(exitPrice) : null;
    const qty = parseFloat(quantity);
    const f = parseFloat(fees) || 0;
    const p = parseFloat(pnl) || 0;

    const rawSym = symbol.trim();
    if (!rawSym) {
      setError(tr('Вкажіть торгову пару (напр. BTC/USDT або BTC/USDC)', 'Enter a trading pair (e.g., BTC/USDT or BTC/USDC)'));
      return;
    }
    const normalizedSymbol = normalizeSymbolPair(rawSym, 'USDT');
    if (!isValidPair(normalizedSymbol)) {
      setError(
        tr(
          'Вкажіть коректну торгову пару (напр. BTC/USDT, BTC/USDC або NVDA/USDT (IO))',
          'Enter a valid trading pair (e.g., BTC/USDT, BTC/USDC, or NVDA/USDT (IO))'
        )
      );
      return;
    }
    if (isNaN(ep) || ep <= 0) {
      setError(tr('Ціна входу повинна бути більше 0', 'Entry price must be greater than 0'));
      return;
    }
    if (isNaN(qty) || qty <= 0) {
      setError(tr('Кількість повинна бути більше 0', 'Quantity must be greater than 0'));
      return;
    }
    if (status === 'CLOSED' && (xp == null || isNaN(xp))) {
      setError(tr('Для закритої угоди вкажіть ціну виходу', 'Enter an exit price for a closed trade'));
      return;
    }

    let pnlPct = 0;
    if (ep > 0 && xp != null && status === 'CLOSED') {
      pnlPct = direction === 'LONG' ? ((xp - ep) / ep) * 100 : ((ep - xp) / ep) * 100;
    }

    const updated: TradePreviewItem = {
      ...item,
      symbol: normalizedSymbol,
      market,
      direction,
      status,
      entry_date: fromLocalInputToUtcIso(entryDate),
      exit_date: status === 'CLOSED' && exitDate ? fromLocalInputToUtcIso(exitDate) : null,
      entry_price: ep,
      exit_price: status === 'CLOSED' ? xp : null,
      quantity: qty,
      fees: f,
      pnl: status === 'CLOSED' ? p : 0,
      pnl_percentage: status === 'CLOSED' ? parseFloat(pnlPct.toFixed(2)) : 0,
      tags: tags.trim(),
      setup_notes: setupNotes.trim() || null,
    };

    onSave(updated);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div className="glass-panel w-full max-w-xl rounded-2xl border border-white/[0.12] p-5 sm:p-6 space-y-4 my-8 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#c49bff]/15 text-[#c49bff] font-bold text-xs flex items-center justify-center">
              {tr('ред', 'edit')}
            </div>
            <div>
              <h3 className="text-base font-bold text-white">{tr('Редагування угоди', 'Edit Trade')}</h3>
              <p className="text-[11px] text-purple-200/50">{tr('Внесіть корективи перед збереженням в базу', 'Make adjustments before saving to the database')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-purple-200/70 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Form Body */}
        <div className="space-y-4 text-xs">
          {/* Symbol & Market */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-[11px] font-medium text-purple-200/70">{tr('Торгова пара *', 'Trading Pair *')}</label>
                {isValidPair(symbol) && (
                  <span className="inline-flex items-center gap-0.5 text-[9px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.2 rounded-full font-mono">
                    <Check className="w-2.5 h-2.5" /> {tr('пара', 'pair')}
                  </span>
                )}
              </div>
              <div className="relative flex items-center">
                <input
                  type="text"
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  onBlur={handleSymbolBlur}
                  placeholder={tr('напр. BTC/USDT, BTC/USDC, NVDA/USDT (IO)', 'e.g., BTC/USDT, BTC/USDC, NVDA/USDT (IO)')}
                  className="glass-input w-full h-10 pl-3 pr-32 rounded-xl text-white font-mono uppercase font-bold text-xs"
                />
                <QuoteSwitcher
                  activeQuote={activeQuote}
                  onSelect={handleQuoteClick}
                  className="absolute right-1.5"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-purple-200/70 mb-1.5">{tr('Ринок', 'Market')}</label>
              <GlassSelect
                variant="field"
                value={market}
                onChange={(val) => setMarket(val as MarketType)}
                options={marketOptions}
              />
            </div>
          </div>

          {/* Direction & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <div>
              <label className="block text-[11px] font-medium text-purple-200/70 mb-1.5">{tr('Напрямок', 'Direction')}</label>
              <div className="grid grid-cols-2 gap-2 h-10">
                <button
                  type="button"
                  onClick={() => setDirection('LONG')}
                  className={`h-full rounded-xl font-bold border transition-all cursor-pointer flex items-center justify-center space-x-1.5 ${
                    direction === 'LONG'
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                      : 'bg-white/[0.03] border-white/[0.08] text-purple-200/60 hover:text-white'
                  }`}
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>LONG</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDirection('SHORT')}
                  className={`h-full rounded-xl font-bold border transition-all cursor-pointer flex items-center justify-center space-x-1.5 ${
                    direction === 'SHORT'
                      ? 'bg-rose-500/20 border-rose-500 text-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.2)]'
                      : 'bg-white/[0.03] border-white/[0.08] text-purple-200/60 hover:text-white'
                  }`}
                >
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                  <span>SHORT</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-purple-200/70 mb-1.5">{tr('Статус', 'Status')}</label>
              <div className="grid grid-cols-2 gap-2 h-10">
                <button
                  type="button"
                  onClick={() => setStatus('CLOSED')}
                  className={`h-full rounded-xl font-bold border transition-all cursor-pointer flex items-center justify-center ${
                    status === 'CLOSED'
                      ? 'bg-[#c49bff]/20 border-[#c49bff] text-[#c49bff] shadow-[0_0_12px_rgba(196,155,255,0.2)]'
                      : 'bg-white/[0.03] border-white/[0.08] text-purple-200/60 hover:text-white'
                  }`}
                >
                  CLOSED
                </button>
                <button
                  type="button"
                  onClick={() => setStatus('OPEN')}
                  className={`h-full rounded-xl font-bold border transition-all cursor-pointer flex items-center justify-center ${
                    status === 'OPEN'
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                      : 'bg-white/[0.03] border-white/[0.08] text-purple-200/60 hover:text-white'
                  }`}
                >
                  OPEN
                </button>
              </div>
            </div>
          </div>

          {/* Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <div>
              <label className="block text-[11px] font-medium text-purple-200/70 mb-1.5">{tr('Час входу', 'Entry Time')}</label>
              <GlassDateTimePicker value={entryDate} onChange={setEntryDate} />
            </div>
            {status === 'CLOSED' && (
              <div>
                <label className="block text-[11px] font-medium text-purple-200/70 mb-1.5">{tr('Час виходу', 'Exit Time')}</label>
                <GlassDateTimePicker value={exitDate} onChange={setExitDate} allowClear />
              </div>
            )}
          </div>

          {/* Prices & Quantity */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
            <div>
              <label className="block text-[11px] font-medium text-purple-200/70 mb-1.5">{tr('Ціна входу ($)', 'Entry Price ($)')}</label>
              <input
                type="number"
                step="any"
                value={entryPrice}
                onChange={(e) => setEntryPrice(e.target.value)}
                className="glass-input w-full h-10 px-3 rounded-xl text-white font-mono text-xs"
              />
            </div>
            {status === 'CLOSED' ? (
              <div>
                <label className="block text-[11px] font-medium text-purple-200/70 mb-1.5">{tr('Ціна виходу ($)', 'Exit Price ($)')}</label>
                <input
                  type="number"
                  step="any"
                  value={exitPrice}
                  onChange={(e) => setExitPrice(e.target.value)}
                  className="glass-input w-full h-10 px-3 rounded-xl text-white font-mono text-xs"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-medium text-purple-200/70 mb-1.5">{tr('Ціна виходу ($)', 'Exit Price ($)')}</label>
                <div className="glass-input w-full h-10 px-3 rounded-xl text-purple-200/40 font-mono text-[11px] flex items-center select-none opacity-60">
                  {tr('Позиція відкрита', 'Position is open')}
                </div>
              </div>
            )}
            <div>
              <label className="block text-[11px] font-medium text-purple-200/70 mb-1.5">{tr('Кількість (розмір)', 'Quantity (Size)')}</label>
              <input
                type="number"
                step="any"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="glass-input w-full h-10 px-3 rounded-xl text-white font-mono text-xs"
              />
            </div>
          </div>

          {/* Fees & PnL */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <div>
              <label className="block text-[11px] font-medium text-purple-200/70 mb-1.5">{tr('Комісії ($)', 'Fees ($)')}</label>
              <input
                type="number"
                step="any"
                value={fees}
                onChange={(e) => setFees(e.target.value)}
                className="glass-input w-full h-10 px-3 rounded-xl text-white font-mono text-xs"
              />
            </div>
            {status === 'CLOSED' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-medium text-purple-200/70">{tr('Чистий PnL ($)', 'Net PnL ($)')}</label>
                  <button
                    type="button"
                    onClick={calculateAutoPnl}
                    className="text-[10px] text-[#c49bff] hover:underline flex items-center space-x-1 cursor-pointer"
                  >
                    <Calculator className="w-3 h-3" />
                    <span>{tr('Порахувати за цінами', 'Calculate from prices')}</span>
                  </button>
                </div>
                <input
                  type="number"
                  step="any"
                  value={pnl}
                  onChange={(e) => setPnl(e.target.value)}
                  className={`glass-input w-full h-10 px-3 rounded-xl font-mono text-xs font-semibold ${
                    parseFloat(pnl) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                />
              </div>
            )}
          </div>

          {/* Tags & Setup Notes */}
          <div>
            <label className="block text-[11px] font-medium text-purple-200/70 mb-1.5">
              {tr('Теги', 'Tags')} <span className="text-purple-200/40">{tr('(через кому)', '(comma-separated)')}</span>
            </label>
            <input
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="Breakout, Support, Scalp"
              className="glass-input w-full h-10 px-3 rounded-xl text-white text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-purple-200/70 mb-1.5">{tr('Нотатки до угоди', 'Trade Notes')}</label>
            <textarea
              rows={2}
              value={setupNotes}
              onChange={(e) => setSetupNotes(e.target.value)}
              placeholder={tr('Коментар, контекст входу...', 'Comment, entry context...')}
              className="glass-input w-full p-2.5 rounded-xl text-white text-xs resize-none"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end space-x-2.5 pt-3 border-t border-white/[0.08]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-purple-200/70 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {tr('Скасувати', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="accent-pill px-5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer shadow-lg"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{tr('Застосувати зміни', 'Apply Changes')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

const DepositEditContent: React.FC<{
  item: DepositPreviewItem;
  onClose: () => void;
  onSave: (updated: DepositPreviewItem) => void;
}> = ({ item, onClose, onSave }) => {
  const { tr } = useLanguage();
  const [type, setType] = useState<'deposit' | 'withdraw'>(item.type);
  const [amount, setAmount] = useState(String(Math.abs(item.amount)));
  const [date, setDate] = useState(() => toLocalInputValue(item.deposit_date));
  const [note, setNote] = useState(item.note || '');
  const [error, setError] = useState<string | null>(null);

  const handleSave = () => {
    const rawAmt = parseFloat(amount);
    if (isNaN(rawAmt) || rawAmt <= 0) {
      setError(tr('Сума повинна бути додатнім числом', 'Amount must be a positive number'));
      return;
    }

    const finalAmount = type === 'withdraw' ? -Math.abs(rawAmt) : Math.abs(rawAmt);
    const updated: DepositPreviewItem = {
      ...item,
      type,
      amount: finalAmount,
      deposit_date: fromLocalInputToUtcIso(date),
      note: note.trim() || null,
    };
    onSave(updated);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fade-in">
      <div className="glass-panel w-full max-w-md rounded-2xl border border-white/[0.12] p-5 sm:p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#c49bff]/15 text-[#c49bff] font-bold text-xs flex items-center justify-center">
              {tr('ред', 'edit')}
            </div>
            <div>
              <h3 className="text-base font-bold text-white">{tr('Редагування транзакції', 'Edit Transaction')}</h3>
              <p className="text-[11px] text-purple-200/50">{tr('Внесіть корективи перед збереженням', 'Make adjustments before saving')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-purple-200/70 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-3.5 text-xs">
          <div>
            <label className="block text-[11px] font-medium text-purple-200/70 mb-1.5">{tr('Тип операції', 'Transaction Type')}</label>
            <div className="grid grid-cols-2 gap-2 h-10">
              <button
                type="button"
                onClick={() => setType('deposit')}
                className={`h-full rounded-xl font-bold border transition-all cursor-pointer flex items-center justify-center space-x-1.5 ${
                  type === 'deposit'
                    ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                    : 'bg-white/[0.03] border-white/[0.08] text-purple-200/60 hover:text-white'
                }`}
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                <span>{tr('Поповнення', 'Deposit')}</span>
              </button>
              <button
                type="button"
                onClick={() => setType('withdraw')}
                className={`h-full rounded-xl font-bold border transition-all cursor-pointer flex items-center justify-center space-x-1.5 ${
                  type === 'withdraw'
                    ? 'bg-rose-500/20 border-rose-500 text-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.2)]'
                    : 'bg-white/[0.03] border-white/[0.08] text-purple-200/60 hover:text-white'
                }`}
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>{tr('Виведення', 'Withdraw')}</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-purple-200/70 mb-1.5">{tr('Сума ($)', 'Amount ($)')}</label>
            <input
              type="number"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="glass-input w-full h-10 px-3 rounded-xl text-white font-mono text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-purple-200/70 mb-1.5">{tr('Дата та час', 'Date & Time')}</label>
            <GlassDateTimePicker value={date} onChange={setDate} />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-purple-200/70 mb-1.5">{tr('Нотатка / Опис', 'Note / Description')}</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Hyperliquid: deposit..."
              className="glass-input w-full h-10 px-3 rounded-xl text-white text-xs"
            />
          </div>
        </div>

        <div className="flex items-center justify-end space-x-2.5 pt-3 border-t border-white/[0.08]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-purple-200/70 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {tr('Скасувати', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="accent-pill px-5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer shadow-lg"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{tr('Застосувати зміни', 'Apply Changes')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
