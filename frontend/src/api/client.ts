import { trStatic } from '../context/LanguageContext';
import { buildApiError, ApiError, type ApiErrorPayload } from '../utils/apiErrors';
import type {
  AuthResponse,
  LoginResult,
  OtpSendResponse,
  User,
  Trade,
  TradeFormData,
  AnalyticsData,
  HyperliquidImportResponse,
  HyperliquidDepositImportResponse,
  TradePreviewItem,
  HyperliquidTradesPreviewResponse,
  HyperliquidDepositsPreviewResponse,
  Deposit,
  DepositFormData,
  DepositListResponse,
  TradingAccount,
  AccountFormData,
  AccountListResponse,
} from '../types';

const API_BASE = '/api/v1';

class ApiClient {
  private token: string | null = null;

  constructor() {
    this.token = localStorage.getItem('tradebook_token');
  }

  setToken(token: string | null) {
    this.token = token;
    if (token) {
      localStorage.setItem('tradebook_token', token);
    } else {
      localStorage.removeItem('tradebook_token');
    }
  }

  getToken(): string | null {
    return this.token;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
    });

    if (response.status === 401) {
      const errorData = (await response.json().catch(() => ({}))) as ApiErrorPayload;
      if (errorData.code === 'AUTH_INVALID_CREDENTIALS') {
        throw buildApiError(
          errorData,
          trStatic('Невірний логін або пароль', 'Invalid username/email or password'),
          response.status
        );
      }
      this.setToken(null);
      window.dispatchEvent(new Event('auth:unauthorized'));
      throw buildApiError(
        errorData.code && errorData.code !== 'AUTH_UNAUTHORIZED' ? errorData : null,
        trStatic('Сесія завершилась. Будь ласка, увійдіть знову.', 'Session expired. Please sign in again.'),
        response.status
      );
    }

    if (!response.ok) {
      const fallback = trStatic('Сталася помилка при запиті', 'An error occurred during the request');
      try {
        const errorData = (await response.json()) as ApiErrorPayload;
        throw buildApiError(errorData, fallback, response.status);
      } catch (err) {
        if (err instanceof ApiError) {
          throw err;
        }
        throw new ApiError(fallback, { status: response.status });
      }
    }

    if (response.status === 204) {
      return {} as T;
    }

    return response.json();
  }

  // Auth
  async sendRegisterOtp(data: { email: string; username: string; password: string }): Promise<OtpSendResponse> {
    return this.request<OtpSendResponse>('/auth/register/send-otp', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async register(data: { email: string; username: string; password: string; otp_code?: string }): Promise<AuthResponse> {
    const res = await this.request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    this.setToken(res.access_token);
    return res;
  }

  async login(data: { username_or_email: string; password: string; otp_code?: string }): Promise<LoginResult> {
    const res = await this.request<LoginResult>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    if ('access_token' in res) {
      this.setToken(res.access_token);
    }
    return res;
  }

  async verifyLoginOtp(data: { temp_token: string; otp_code: string }): Promise<AuthResponse> {
    const res = await this.request<AuthResponse>('/auth/login/verify-otp', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    this.setToken(res.access_token);
    return res;
  }

  async resendOtp(data: { email?: string; temp_token?: string; purpose?: 'registration' | 'login' }): Promise<OtpSendResponse> {
    return this.request<OtpSendResponse>('/auth/resend-otp', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getMe(): Promise<User> {
    return this.request<User>('/auth/me');
  }

  // Accounts
  async getAccounts(): Promise<AccountListResponse> {
    return this.request<AccountListResponse>('/accounts');
  }

  async createAccount(data: AccountFormData): Promise<TradingAccount> {
    return this.request<TradingAccount>('/accounts', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateAccount(id: number, data: Partial<AccountFormData>): Promise<TradingAccount> {
    return this.request<TradingAccount>(`/accounts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteAccount(id: number, deleteData = false): Promise<void> {
    return this.request<void>(`/accounts/${id}?delete_data=${deleteData ? 'true' : 'false'}`, {
      method: 'DELETE',
    });
  }

  // Trades
  async getTrades(params: Record<string, string | number | undefined> = {}): Promise<{ items: Trade[]; total: number }> {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '') {
        query.append(key, String(val));
      }
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<{ items: Trade[]; total: number }>(`/trades${qs}`);
  }

  async getTrade(id: number): Promise<Trade> {
    return this.request<Trade>(`/trades/${id}`);
  }

  async createTrade(data: TradeFormData): Promise<Trade> {
    return this.request<Trade>('/trades', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateTrade(id: number, data: Partial<TradeFormData>): Promise<Trade> {
    return this.request<Trade>(`/trades/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteTrade(id: number): Promise<void> {
    return this.request<void>(`/trades/${id}`, {
      method: 'DELETE',
    });
  }

  async deleteAllTrades(accountId?: number | null): Promise<{ deleted_count: number }> {
    const qs = accountId ? `?account_id=${accountId}` : '';
    return this.request<{ deleted_count: number }>(`/trades${qs}`, {
      method: 'DELETE',
    });
  }

  async getTags(accountId?: number | null): Promise<string[]> {
    const qs = accountId ? `?account_id=${accountId}` : '';
    return this.request<string[]>(`/trades/tags/all${qs}`);
  }

  // Analytics
  async getAnalytics(month?: string, accountId?: number | null): Promise<AnalyticsData> {
    const query = new URLSearchParams();
    if (month) query.append('month', month);
    if (accountId) query.append('account_id', String(accountId));
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<AnalyticsData>(`/analytics${qs}`);
  }

  // Deposits
  async getDeposits(accountId?: number | null): Promise<DepositListResponse> {
    const qs = accountId ? `?account_id=${accountId}` : '';
    return this.request<DepositListResponse>(`/deposits${qs}`);
  }

  async createDeposit(data: DepositFormData): Promise<Deposit> {
    const isWithdraw = data.type === 'withdraw' || data.amount < 0;
    const payload = {
      ...data,
      amount: Math.abs(data.amount),
      type: isWithdraw ? 'withdraw' : 'deposit',
    };
    const endpoint = isWithdraw ? '/deposits/withdraw' : '/deposits';
    return this.request<Deposit>(endpoint, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async withdrawDeposit(data: DepositFormData): Promise<Deposit> {
    return this.request<Deposit>('/deposits/withdraw', {
      method: 'POST',
      body: JSON.stringify({
        ...data,
        amount: Math.abs(data.amount),
      }),
    });
  }

  async deleteDeposit(id: number): Promise<void> {
    return this.request<void>(`/deposits/${id}`, {
      method: 'DELETE',
    });
  }

  private async uploadFile<T>(endpoint: string, file: File, fallbackError: string): Promise<T> {
    const formData = new FormData();
    formData.append('file', file);

    const headers: Record<string, string> = {};
    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
      method: 'POST',
      headers,
      body: formData,
    });

    if (response.status === 401) {
      this.setToken(null);
      window.dispatchEvent(new Event('auth:unauthorized'));
      throw new Error(trStatic('Сесія завершилась. Будь ласка, увійдіть знову.', 'Session expired. Please sign in again.'));
    }

    if (!response.ok) {
      const errorData = (await response.json().catch(() => ({}))) as ApiErrorPayload;
      throw buildApiError(errorData, fallbackError, response.status);
    }

    return response.json();
  }

  // Import Hyperliquid CSV
  async previewHyperliquidCsv(
    file: File,
    accountId?: number | null,
    quote: string = 'USDT',
    timezone?: string
  ): Promise<HyperliquidTradesPreviewResponse> {
    const params = new URLSearchParams();
    if (accountId) params.set('account_id', String(accountId));
    if (quote) params.set('quote', quote);
    if (timezone) params.set('timezone', timezone);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.uploadFile<HyperliquidTradesPreviewResponse>(
      `/trades/import/hyperliquid/preview${qs}`,
      file,
      trStatic('Не вдалося зчитати файл угод Hyperliquid', 'Failed to read Hyperliquid trades file')
    );
  }

  async commitTradesImport(
    trades: Partial<TradePreviewItem>[],
    accountId?: number | null
  ): Promise<HyperliquidImportResponse> {
    const qs = accountId ? `?account_id=${accountId}` : '';
    return this.request<HyperliquidImportResponse>(`/trades/import/commit${qs}`, {
      method: 'POST',
      body: JSON.stringify({ trades }),
    });
  }

  async importHyperliquidCsv(
    file: File,
    accountId?: number | null,
    quote: string = 'USDT',
    timezone?: string
  ): Promise<HyperliquidImportResponse> {
    const params = new URLSearchParams();
    if (accountId) params.set('account_id', String(accountId));
    if (quote) params.set('quote', quote);
    if (timezone) params.set('timezone', timezone);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.uploadFile<HyperliquidImportResponse>(
      `/trades/import/hyperliquid${qs}`,
      file,
      trStatic('Не вдалося імпортувати файл Hyperliquid', 'Failed to import Hyperliquid file')
    );
  }

  async previewHyperliquidDepositsCsv(
    file: File,
    accountId?: number | null,
    timezone?: string
  ): Promise<HyperliquidDepositsPreviewResponse> {
    const params = new URLSearchParams();
    if (accountId) params.set('account_id', String(accountId));
    if (timezone) params.set('timezone', timezone);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.uploadFile<HyperliquidDepositsPreviewResponse>(
      `/deposits/import/hyperliquid/preview${qs}`,
      file,
      trStatic('Не вдалося зчитати файл депозитів Hyperliquid', 'Failed to read Hyperliquid deposits file')
    );
  }

  async commitDepositsImport(
    deposits: { amount: number; deposit_date: string; note?: string | null; type?: string }[],
    accountId?: number | null
  ): Promise<HyperliquidDepositImportResponse> {
    const qs = accountId ? `?account_id=${accountId}` : '';
    return this.request<HyperliquidDepositImportResponse>(`/deposits/import/commit${qs}`, {
      method: 'POST',
      body: JSON.stringify({ deposits }),
    });
  }

  async importHyperliquidDepositsCsv(
    file: File,
    accountId?: number | null,
    timezone?: string
  ): Promise<HyperliquidDepositImportResponse> {
    const params = new URLSearchParams();
    if (accountId) params.set('account_id', String(accountId));
    if (timezone) params.set('timezone', timezone);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.uploadFile<HyperliquidDepositImportResponse>(
      `/deposits/import/hyperliquid${qs}`,
      file,
      trStatic('Не вдалося імпортувати депозити з файлу Hyperliquid', 'Failed to import deposits from Hyperliquid file')
    );
  }

  // File Upload
  async uploadImage(file: File): Promise<{ url: string }> {
    const formData = new FormData();
    formData.append('file', file);

    const headers: Record<string, string> = {};
    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const response = await fetch(`${API_BASE}/upload/image`, {
      method: 'POST',
      headers,
      body: formData,
    });

    if (!response.ok) {
      const errorData = (await response.json().catch(() => ({}))) as ApiErrorPayload;
      throw buildApiError(
        errorData,
        trStatic('Не вдалося завантажити зображення', 'Failed to upload image'),
        response.status
      );
    }

    return response.json();
  }
}

export const api = new ApiClient();
