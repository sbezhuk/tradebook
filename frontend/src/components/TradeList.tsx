import React, { useMemo, useRef } from 'react';
import { useLanguage } from '../context/LanguageContext';
import type { Trade, MonthlySummaryItem, TradingAccount } from '../types';
import { GlassSelect } from './GlassSelect';
import { PaginationBar } from './PaginationBar';
import { formatDisplayDateTime } from '../utils/date';
import {
  Filter,
  ArrowUpRight,
  ArrowDownRight,
  ExternalLink,
  Edit3,
  Trash2,
  Image as ImageIcon,
  UploadCloud,
  Download,
  CheckCircle2,
} from 'lucide-react';

export interface TradeFilters {
  symbol?: string;
  market?: string;
  direction?: string;
  status?: string;
  tag?: string;
  sort_by?: string;
}

interface TradeListProps {
  trades: Trade[];
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  loading: boolean;
  filters?: TradeFilters;
  selectedMonth?: string;
  onSelectMonth?: (month: string) => void;
  availableMonths?: MonthlySummaryItem[];
  accounts?: TradingAccount[];
  onSelectTrade: (trade: Trade) => void;
  onEditTrade: (trade: Trade, closeMode?: boolean) => void;
  onDeleteTrade: (id: number) => void;
  onNewTrade: () => void;
  onOpenImport: () => void;
  onExportCsv?: () => void;
  onFilterChange: (filters: TradeFilters) => void;
}

export const TradeList: React.FC<TradeListProps> = ({
  trades,
  total,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  loading,
  filters,
  selectedMonth = '',
  onSelectMonth,
  availableMonths = [],
  accounts = [],
  onSelectTrade,
  onEditTrade,
  onDeleteTrade,
  onNewTrade,
  onOpenImport,
  onExportCsv,
  onFilterChange,
}) => {
  const { tr, dateLocale, lang } = useLanguage();
  const formatMonthLabel = (m: MonthlySummaryItem) => {
    if (lang !== 'en') return m.label;
    const [y, mo] = m.month.split('-').map(Number);
    if (y && mo) {
      return new Date(y, mo - 1, 1).toLocaleDateString(dateLocale, {
        month: 'long',
        year: 'numeric',
      });
    }
    return m.label;
  };
  const selectedMarket = filters?.market ?? '';
  const selectedDirection = filters?.direction ?? '';
  const selectedStatus = filters?.status ?? '';
  const sortBy = filters?.sort_by ?? 'date_desc';
  const topRef = useRef<HTMLDivElement>(null);

  const accountMap = useMemo(() => {
    const map = new Map<number, TradingAccount>();
    accounts.forEach((a) => map.set(a.id, a));
    return map;
  }, [accounts]);

  const triggerFilter = (overrides: Record<string, string>) => {
    onFilterChange({
      ...filters,
      market: selectedMarket,
      direction: selectedDirection,
      status: selectedStatus,
      sort_by: sortBy,
      ...overrides,
    });
  };

  const formatDate = (dateStr: string) => {
    return formatDisplayDateTime(dateStr, true, dateLocale);
  };

  return (
    <div ref={topRef} className="space-y-5 scroll-mt-6">
      {/* Header + Clean Adaptive Filter Toolbar */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-white">{tr('Журнал угод', 'Trade Journal')}</h1>
            <p className="text-sm text-purple-200/50 mt-1">
              {tr('Всі відкриті та закриті позиції з детальним аналізом виконання.', 'All open and closed positions with detailed execution analysis.')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
            {onExportCsv && (
              <button
                type="button"
                onClick={onExportCsv}
                className="h-9 inline-flex items-center space-x-1.5 px-3.5 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-purple-100/85 hover:text-white text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#c49bff]" />
                <span>{tr('Експорт CSV', 'Export CSV')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenImport}
              className="h-9 inline-flex items-center space-x-1.5 px-4 rounded-full bg-[#c49bff]/15 hover:bg-[#c49bff]/25 border border-[#c49bff]/35 text-[#e2ccff] text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
            >
              <UploadCloud className="w-3.5 h-3.5 text-[#c49bff]" />
              <span>{tr('Імпорт угод', 'Import Trades')}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onSelectMonth && (
            <GlassSelect
              value={selectedMonth}
              onChange={(val) => onSelectMonth(val)}
              highlight
              options={[
                { value: '', label: tr('Всі місяці', 'All months') },
                ...availableMonths.map((m) => ({
                  value: m.month,
                  label: `${formatMonthLabel(m)} (${m.trades_count})`,
                })),
              ]}
            />
          )}

          <GlassSelect
            value={selectedMarket}
            onChange={(val) => triggerFilter({ market: val })}
            options={[
              { value: '', label: tr('Всі ринки', 'All markets') },
              { value: 'CRYPTO', label: 'Crypto' },
              { value: 'FOREX', label: 'Forex' },
              { value: 'STOCKS', label: 'Stocks' },
              { value: 'FUTURES', label: 'Futures' },
              { value: 'COMMODITIES', label: 'Commodities' },
            ]}
          />

          <GlassSelect
            value={selectedDirection}
            onChange={(val) => triggerFilter({ direction: val })}
            options={[
              { value: '', label: tr('Всі сторони', 'All sides') },
              { value: 'LONG', label: 'Long' },
              { value: 'SHORT', label: 'Short' },
            ]}
          />

          <GlassSelect
            value={selectedStatus}
            onChange={(val) => triggerFilter({ status: val })}
            options={[
              { value: '', label: tr('Всі статуси', 'All statuses') },
              { value: 'CLOSED', label: tr('Закриті', 'Closed') },
              { value: 'OPEN', label: tr('Відкриті', 'Open') },
              { value: 'PLANNED', label: tr('Заплановані', 'Planned') },
              { value: 'CANCELLED', label: tr('Скасовані', 'Cancelled') },
            ]}
          />

          <GlassSelect
            value={sortBy}
            onChange={(val) => triggerFilter({ sort_by: val })}
            options={[
              { value: 'date_desc', label: tr('Спочатку новіші', 'Newest first') },
              { value: 'date_asc', label: tr('Спочатку старіші', 'Oldest first') },
              { value: 'pnl_desc', label: tr('За прибутком', 'Highest PnL') },
              { value: 'pnl_asc', label: tr('За збитком', 'Lowest PnL') },
            ]}
          />
        </div>
      </div>

      {/* Trades Table */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-16 text-center text-purple-200/60">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-[#c49bff] mb-3" />
            <p className="text-xs font-medium">{tr('Завантаження угод...', 'Loading trades...')}</p>
          </div>
        ) : trades.length === 0 ? (
          <div className="p-16 text-center">
            <div className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto mb-3 text-[#c49bff]">
              <Filter className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-semibold text-white">{tr('Угод не знайдено', 'No trades found')}</h3>
            <p className="text-xs text-purple-200/50 mt-1 max-w-sm mx-auto">
              {tr('Створіть нову угоду або змініть параметри пошуку чи фільтрації.', 'Create a new trade or adjust your search or filter criteria.')}
            </p>
            <button
              onClick={onNewTrade}
              className="accent-pill mt-4 inline-flex items-center space-x-2 px-4 py-2 rounded-full text-xs font-semibold"
            >
              <span>{tr('Додати угоду', 'Add Trade')}</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] bg-white/[0.02] text-purple-200/50 font-medium whitespace-nowrap">
                  <th className="py-4 pl-5 pr-3">{tr('Інструмент', 'Symbol')}</th>
                  <th className="py-4 px-3">{tr('Сторона', 'Side')}</th>
                  <th className="py-4 px-3">{tr('Статус', 'Status')}</th>
                  <th className="py-4 px-3">{tr('Вхід / Вихід', 'Entry / Exit')}</th>
                  <th className="py-4 px-3">{tr("Об'єм", 'Size')}</th>
                  <th className="py-4 px-3">SL / TP</th>
                  <th className="py-4 px-3 text-right">PnL / ROI</th>
                  <th className="py-4 px-3 text-center">R:R</th>
                  <th className="py-4 px-3">{tr('Теги', 'Tags')}</th>
                  <th className="py-4 pl-3 pr-5 text-center">{tr('Дії', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {trades.map((trade) => {
                  const isLong = trade.direction === 'LONG';
                  const isOpen = trade.status === 'OPEN';
                  const isPlanned = trade.status === 'PLANNED';
                  const isWin = trade.pnl > 0;
                  const isLoss = trade.pnl < 0;

                  return (
                    <tr
                      key={trade.id}
                      className="hover:bg-white/[0.03] transition-colors group cursor-pointer"
                      onClick={() => onSelectTrade(trade)}
                    >
                      <td className="py-4 pl-5 pr-3 whitespace-nowrap">
                        <div className="flex items-center space-x-2">
                          <span className="font-semibold text-white text-sm group-hover:text-[#c49bff] transition-colors">
                            {trade.symbol}
                          </span>
                          {trade.chart_url && (
                            <ImageIcon className="w-3.5 h-3.5 text-[#c49bff]/70" />
                          )}
                        </div>
                        <div className="flex items-center space-x-1.5 text-[11px] text-purple-200/45 mt-0.5 whitespace-nowrap">
                          <span className="font-mono text-[10px] text-purple-200/60">
                            {trade.market}
                          </span>
                          <span>•</span>
                          <span>{formatDate(trade.entry_date)}</span>
                          {accounts.length > 1 &&
                            trade.account_id &&
                            accountMap.get(trade.account_id) && (
                              <>
                                <span>•</span>
                                <span className="inline-flex items-center gap-1 text-[10px] text-purple-100/75">
                                  <span
                                    className="w-1.5 h-1.5 rounded-full"
                                    style={{
                                      backgroundColor:
                                        accountMap.get(trade.account_id)?.color || '#c49bff',
                                    }}
                                  />
                                  <span className="max-w-[90px] truncate">
                                    {accountMap.get(trade.account_id)?.name}
                                  </span>
                                </span>
                              </>
                            )}
                        </div>
                      </td>

                      <td className="py-3.5 px-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center space-x-1 px-2.5 h-5 rounded-full text-[10px] font-semibold leading-none ${
                            isLong
                              ? 'bg-[#c49bff]/15 text-[#c49bff]'
                              : 'bg-rose-500/15 text-rose-400'
                          }`}
                        >
                          {isLong ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                          <span>{trade.direction}</span>
                        </span>
                      </td>

                      <td className="py-3.5 px-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center justify-center h-5 px-2.5 rounded-full text-[10px] font-medium leading-none ${
                            isOpen
                              ? 'bg-amber-400/15 text-amber-300'
                              : isPlanned
                              ? 'bg-sky-400/15 text-sky-300'
                              : 'bg-white/[0.05] text-purple-200/65'
                          }`}
                        >
                          {trade.status === 'OPEN'
                            ? tr('Відкрита', 'Open')
                            : trade.status === 'PLANNED'
                            ? tr('Запланована', 'Planned')
                            : trade.status === 'CLOSED'
                            ? tr('Закрита', 'Closed')
                            : tr('Скасована', 'Cancelled')}
                        </span>
                      </td>

                      <td className="py-3.5 px-2.5 font-mono text-[11px] whitespace-nowrap">
                        <div className="text-white font-medium">{trade.entry_price}</div>
                        <div className="text-purple-200/45">
                          {trade.exit_price ? trade.exit_price : '—'}
                        </div>
                      </td>

                      <td className="py-3.5 px-2.5 font-mono text-purple-100/80 whitespace-nowrap">
                        {trade.quantity}
                      </td>

                      <td className="py-3.5 px-2.5 font-mono text-[11px] whitespace-nowrap">
                        <div className="text-rose-400/80">{trade.stop_loss ?? '—'}</div>
                        <div className="text-[#c49bff]/80">{trade.take_profit ?? '—'}</div>
                      </td>

                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        {isOpen ? (
                          <span className="text-amber-300 font-mono text-[11px]">{tr('в процесі', 'in progress')}</span>
                        ) : isPlanned ? (
                          <span className="text-sky-300 font-mono text-[11px]">{tr('ліміт ордер', 'limit order')}</span>
                        ) : (
                          <div>
                            <div
                              className={`text-sm font-bold font-mono ${
                                isWin ? 'text-[#c49bff]' : isLoss ? 'text-rose-400' : 'text-purple-200'
                              }`}
                            >
                              {isWin ? '+' : ''}${trade.pnl.toFixed(2)}
                            </div>
                            <div className="text-[11px] font-mono text-purple-200/45">
                              {isWin ? '+' : ''}{trade.pnl_percentage.toFixed(2)}%
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-2.5 text-center whitespace-nowrap">
                        {trade.r_multiple !== null && trade.r_multiple !== undefined ? (
                          <div className="inline-flex flex-col items-center justify-center min-w-[52px]">
                            <span
                              className={`font-mono tabular-nums text-xs font-semibold leading-none ${
                                trade.r_multiple > 0
                                  ? 'text-[#c49bff]'
                                  : trade.r_multiple < 0
                                  ? 'text-rose-400'
                                  : 'text-purple-200/50'
                              }`}
                            >
                              {trade.r_multiple > 0 ? `+${trade.r_multiple}` : trade.r_multiple}
                              <span className="text-[10px] font-medium opacity-65 ml-0.5">R</span>
                            </span>
                            {trade.r_multiple !== 0 && (
                              <div className="w-10 h-[3px] rounded-full bg-white/[0.06] overflow-hidden mt-1.5">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    trade.r_multiple >= 2
                                      ? 'bg-[#c49bff]'
                                      : trade.r_multiple > 0
                                      ? 'bg-[#c49bff]/70'
                                      : 'bg-rose-400/75'
                                  }`}
                                  style={{
                                    width: `${Math.max(12, Math.min(Math.abs(trade.r_multiple) / 3, 1) * 100)}%`,
                                  }}
                                />
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="inline-flex flex-col items-center justify-center min-w-[52px] select-none">
                            <span className="font-mono tabular-nums text-xs font-medium leading-none text-purple-200/25">
                              —
                            </span>
                            <div className="w-10 h-[3px] rounded-full bg-white/[0.04] mt-1.5" />
                          </div>
                        )}
                      </td>

                      <td className="py-4 px-3">
                        <div className="flex flex-wrap gap-1 max-w-[140px]">
                          {trade.tags ? (
                            trade.tags.split(',').slice(0, 2).map((t, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center justify-center h-5 px-2 rounded-full bg-white/[0.05] text-purple-200/75 text-[10px] truncate leading-none"
                              >
                                #{t.trim()}
                              </span>
                            ))
                          ) : (
                            <span className="text-purple-200/30">—</span>
                          )}
                        </div>
                      </td>

                      <td className="py-4 pl-3 pr-5 text-center" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-center space-x-1">
                          {isOpen && (
                            <button
                              type="button"
                              onClick={() => onEditTrade(trade, true)}
                              title={tr('Закрити угоду', 'Close trade')}
                              className="p-1.5 text-amber-300 hover:text-emerald-400 hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => onSelectTrade(trade)}
                            title={tr('Деталі', 'Details')}
                            className="p-1.5 text-purple-200/50 hover:text-white hover:bg-white/[0.06] rounded-lg transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onEditTrade(trade)}
                            title={tr('Редагувати', 'Edit')}
                            className="p-1.5 text-purple-200/50 hover:text-[#c49bff] hover:bg-white/[0.06] rounded-lg transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              if (
                                window.confirm(
                                  tr(
                                    `Ви дійсно бажаєте видалити угоду ${trade.symbol}?`,
                                    `Are you sure you want to delete trade ${trade.symbol}?`
                                  )
                                )
                              ) {
                                onDeleteTrade(trade.id);
                              }
                            }}
                            title={tr('Видалити', 'Delete')}
                            className="p-1.5 text-purple-200/50 hover:text-rose-400 hover:bg-white/[0.06] rounded-lg transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination Bar */}
      <PaginationBar
        total={total}
        page={page}
        pageSize={pageSize}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        loading={loading}
        ariaLabel={tr('Пагінація журналу угод', 'Trade journal pagination')}
        onAfterPageSelect={() => topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      />
    </div>
  );
};
