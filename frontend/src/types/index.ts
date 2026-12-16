export type MarketType = 'CRYPTO' | 'FOREX' | 'STOCKS' | 'FUTURES' | 'COMMODITIES' | 'OTHER';
export type DirectionType = 'LONG' | 'SHORT';
export type StatusType = 'OPEN' | 'CLOSED' | 'CANCELLED' | 'PLANNED';
export type AccountPlatform = 'HYPERLIQUID' | 'OKX';
export type AccountType = 'PERSONAL' | 'FUTURES' | 'SPOT' | 'PROP' | 'DEMO';

export interface TradingAccount {
  id: number;
  user_id: number;
  name: string;
  platform: AccountPlatform | string;
  account_type: AccountType | string;
  currency: string;
  color: string;
  is_default: boolean;
  created_at: string;
  trades_count: number;
  open_trades: number;
  total_pnl: number;
  trade_pnl?: number;
  funding_pnl?: number;
  total_deposits: number;
  current_balance: number;
}

export interface AccountFormData {
  name: string;
  platform: string;
  account_type: string;
  currency?: string;
  color: string;
  is_default?: boolean;
}

export interface AccountListResponse {
  items: TradingAccount[];
  total: number;
}

export interface User {
  id: number;
  email: string;
  username: string;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface LoginOtpRequiredResponse {
  otp_required: true;
  temp_token: string;
  email_masked: string;
  message: string;
}

export type LoginResult = AuthResponse | LoginOtpRequiredResponse;

export interface OtpSendResponse {
  message: string;
  email: string;
  expires_in_seconds: number;
  cooldown_seconds: number;
}

export interface Trade {
  id: number;
  user_id: number;
  account_id?: number | null;
  symbol: string;
  market: MarketType;
  direction: DirectionType;
  status: StatusType;
  entry_date: string;
  exit_date?: string | null;
  entry_price: number;
  exit_price?: number | null;
  quantity: number;
  stop_loss?: number | null;
  take_profit?: number | null;
  fees: number;
  funding?: number;
  pnl: number;
  pnl_percentage: number;
  r_multiple?: number | null;
  tags?: string;
  setup_notes?: string | null;
  post_trade_notes?: string | null;
  discipline_rating: number;
  followed_rules: boolean;
  chart_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TradeFormData {
  account_id?: number | null;
  symbol: string;
  market: MarketType;
  direction: DirectionType;
  status: StatusType;
  entry_date: string;
  exit_date?: string | null;
  entry_price: number;
  exit_price?: number | null;
  quantity: number;
  stop_loss?: number | null;
  take_profit?: number | null;
  fees: number;
  funding?: number;
  pnl?: number | null;
  tags?: string;
  setup_notes?: string | null;
  post_trade_notes?: string | null;
  discipline_rating: number;
  followed_rules: boolean;
  chart_url?: string | null;
}

export interface SummaryStats {
  total_trades: number;
  winning_trades: number;
  losing_trades: number;
  breakeven_trades: number;
  open_trades: number;
  win_rate: number;
  total_pnl: number;
  gross_profit: number;
  gross_loss: number;
  profit_factor: number;
  average_trade: number;
  average_win: number;
  average_loss: number;
  best_trade: number;
  worst_trade: number;
  max_consecutive_wins: number;
  max_consecutive_losses: number;
  rule_discipline_rate: number;
  period_deposits: number;
  period_cumulative_deposits: number;
  period_deposit_growth_pct: number | null;
}

export interface EquityPoint {
  date: string;
  trade_id: number;
  symbol: string;
  pnl: number;
  cumulative_pnl: number;
}

export interface BalancePoint {
  date: string;
  event_type: 'trade' | 'deposit' | 'withdrawal' | 'start';
  label: string;
  delta: number;
  balance: number;
  deposits_total: number;
  growth_pct: number | null;
}

export interface BreakdownItem {
  name: string;
  trades_count: number;
  win_rate: number;
  total_pnl: number;
}

export interface DailyActivityItem {
  date: string;
  trades_count: number;
  total_pnl: number;
  winning_trades?: number;
  losing_trades?: number;
  breakeven_trades?: number;
  win_rate?: number;
  profit_factor?: number;
  gross_profit?: number;
  gross_loss?: number;
  best_trade?: number;
  worst_trade?: number;
  total_fees?: number;
  volume?: number;
}

export interface MonthlySummaryItem {
  month: string;
  label: string;
  trades_count: number;
  winning_trades: number;
  losing_trades: number;
  win_rate: number;
  total_pnl: number;
  profit_factor: number;
  deposits_amount: number;
  cumulative_deposits: number;
  deposit_growth_pct: number | null;
}

export interface AnalyticsData {
  overall_total_pnl: number;
  overall_trade_pnl?: number;
  overall_funding_pnl?: number;
  overall_total_trades: number;
  total_deposits: number;
  current_balance: number;
  overall_deposit_growth_pct: number | null;
  selected_month: string | null;
  available_months: MonthlySummaryItem[];
  summary: SummaryStats;
  equity_curve: EquityPoint[];
  balance_curve?: BalancePoint[];
  by_market: BreakdownItem[];
  by_direction: BreakdownItem[];
  by_tag: BreakdownItem[];
  by_symbol: BreakdownItem[];
  by_day_of_week: BreakdownItem[];
  daily_activity: DailyActivityItem[];
}

export interface HyperliquidImportResponse {
  imported_count: number;
  skipped_duplicates: number;
  open_count: number;
  total_pnl: number;
  trades: Trade[];
}

export interface TradePreviewItem {
  temp_id: string;
  symbol: string;
  market: MarketType;
  direction: DirectionType;
  status: StatusType;
  entry_date: string;
  exit_date?: string | null;
  entry_price: number;
  exit_price?: number | null;
  quantity: number;
  fees: number;
  funding?: number;
  pnl: number;
  pnl_percentage: number;
  tags?: string;
  setup_notes?: string | null;
  post_trade_notes?: string | null;
  discipline_rating?: number;
  followed_rules?: boolean;
  is_duplicate: boolean;
  duplicate_reason?: string | null;
}

export interface HyperliquidTradesPreviewResponse {
  total_parsed: number;
  duplicate_count: number;
  items: TradePreviewItem[];
}

export interface DepositPreviewItem {
  temp_id: string;
  amount: number;
  deposit_date: string;
  action: string;
  note?: string | null;
  type: 'deposit' | 'withdraw';
  is_duplicate: boolean;
  duplicate_reason?: string | null;
}

export interface HyperliquidDepositsPreviewResponse {
  total_parsed: number;
  duplicate_count: number;
  items: DepositPreviewItem[];
}

export interface HyperliquidDepositImportResponse {
  imported_count: number;
  skipped_duplicates: number;
  total_amount: number;
  deposits: Deposit[];
}

export interface Deposit {
  id: number;
  user_id: number;
  account_id?: number | null;
  amount: number;
  deposit_date: string;
  note?: string | null;
  created_at: string;
  type?: 'deposit' | 'withdraw';
}

export interface DepositFormData {
  account_id?: number | null;
  amount: number;
  deposit_date: string;
  note?: string | null;
  type?: 'deposit' | 'withdraw';
}

export interface DepositListResponse {
  items: Deposit[];
  total_amount: number;
  count: number;
  total_deposited?: number;
  total_withdrawn?: number;
}
