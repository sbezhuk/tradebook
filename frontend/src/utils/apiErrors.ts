import { trStatic } from '../context/LanguageContext';

export interface ValidationErrorItem {
  loc?: (string | number)[];
  msg?: string;
  type?: string;
}

export interface ApiErrorPayload {
  detail?: string | ValidationErrorItem[];
  message?: string;
  code?: string;
  params?: Record<string, unknown>;
}

export class ApiError extends Error {
  code?: string;
  status?: number;
  params?: Record<string, unknown>;
  rawDetail?: string;

  constructor(
    message: string,
    options?: {
      code?: string;
      status?: number;
      params?: Record<string, unknown>;
      rawDetail?: string;
    }
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = options?.code;
    this.status = options?.status;
    this.params = options?.params;
    this.rawDetail = options?.rawDetail;
  }
}

type ErrorMessageResolver = (params?: Record<string, unknown>) => string;

const ERROR_MESSAGES: Record<string, ErrorMessageResolver> = {
  // Auth & OTP
  AUTH_INVALID_CREDENTIALS: () =>
    trStatic('Невірний логін або пароль', 'Invalid username/email or password'),
  AUTH_UNAUTHORIZED: () =>
    trStatic('Недійсний токен авторизації', 'Invalid authentication token'),
  AUTH_USER_NOT_FOUND: () =>
    trStatic('Користувача не знайдено', 'User not found'),
  AUTH_EMAIL_EXISTS: () =>
    trStatic('Користувач з таким email вже існує', 'A user with this email already exists'),
  AUTH_USERNAME_EXISTS: () =>
    trStatic('Користувач з таким логіном вже існує', 'A user with this username already exists'),
  AUTH_EMAIL_OR_TEMP_TOKEN_REQUIRED: () =>
    trStatic('Не вказано email або temp_token', 'Email or temp_token is required'),
  AUTH_INVALID_TEMP_TOKEN: () =>
    trStatic(
      'Сесія підтвердження коду застаріла. Будь ласка, увійдіть знову.',
      'Verification session expired. Please sign in again.'
    ),
  OTP_RATE_LIMITED: (params) => {
    const seconds = Number(params?.seconds ?? 0);
    return trStatic(
      `Зачекайте ще ${seconds} секунд перед повторним запитом коду.`,
      `Please wait ${seconds} seconds before requesting a new code.`
    );
  },
  OTP_SEND_FAILED: (params) => {
    const err = params?.error ? `: ${String(params.error)}` : '';
    return trStatic(
      `Не вдалося надіслати код на пошту${err}`,
      `Failed to send verification code to email${err}`
    );
  },
  OTP_REQUIRED: () =>
    trStatic(
      'Будь ласка, введіть 6-значний код підтвердження з пошти',
      'Please enter the 6-digit verification code from your email'
    ),
  OTP_NOT_FOUND_OR_EXPIRED: () =>
    trStatic(
      'Код підтвердження не знайдено або термін його дії закінчився. Запросіть новий код.',
      'Verification code not found or expired. Please request a new code.'
    ),
  OTP_EXPIRED: () =>
    trStatic(
      'Термін дії коду підтвердження минув. Запросіть новий код.',
      'Verification code expired. Please request a new code.'
    ),
  OTP_MAX_ATTEMPTS: () =>
    trStatic(
      'Перевищено ліміт спроб введення коду. Будь ласка, запросіть новий код.',
      'Too many invalid attempts. Please request a new verification code.'
    ),
  OTP_INVALID: (params) => {
    const remaining = typeof params?.remaining_attempts === 'number' ? params.remaining_attempts : undefined;
    const base = trStatic('Невірний код підтвердження.', 'Invalid verification code.');
    if (remaining !== undefined && remaining > 0) {
      return `${base} ${trStatic(`Залишилось спроб: ${remaining}.`, `Attempts remaining: ${remaining}.`)}`;
    }
    return base;
  },

  // Accounts
  ACCOUNT_NAME_EMPTY: () =>
    trStatic('Назва акаунту не може бути порожньою', 'Account name cannot be empty'),
  ACCOUNT_NOT_FOUND: () =>
    trStatic('Акаунт не знайдено', 'Account not found'),
  ACCOUNT_DELETE_LAST_FORBIDDEN: () =>
    trStatic('Неможливо видалити єдиний акаунт профілю', 'Cannot delete the only account in your profile'),

  // Trades & Analytics
  TRADE_NOT_FOUND: () =>
    trStatic('Угоду не знайдено', 'Trade not found'),
  TRADE_INVALID_STATUS: () =>
    trStatic(
      'Невірний статус угоди. Доступно: OPEN, CLOSED, CANCELLED, PLANNED',
      'Invalid trade status. Allowed: OPEN, CLOSED, CANCELLED, PLANNED'
    ),
  TRADE_EXIT_PRICE_REQUIRED: () =>
    trStatic(
      'Для закритої угоди необхідно вказати ціну виходу',
      'Exit price is required for a closed trade'
    ),
  INVALID_MONTH_FORMAT: () =>
    trStatic('Невірний формат місяця. Очікується YYYY-MM', 'Invalid month format. Expected YYYY-MM'),
  INVALID_DATE_FORMAT: () =>
    trStatic('Невірний формат дати. Очікується YYYY-MM-DD', 'Invalid date format. Expected YYYY-MM-DD'),

  // Deposits
  DEPOSIT_NOT_FOUND: () =>
    trStatic('Депозит не знайдено', 'Deposit not found'),

  // CSV Import
  IMPORT_CSV_FILE_REQUIRED: () =>
    trStatic(
      'Будь ласка, завантажте CSV файл експорту з Hyperliquid',
      'Please upload a Hyperliquid export CSV file'
    ),
  IMPORT_DEPOSITS_CSV_FILE_REQUIRED: () =>
    trStatic(
      'Будь ласка, завантажте CSV файл експорту депозитів з Hyperliquid',
      'Please upload a Hyperliquid deposits export CSV file'
    ),
  IMPORT_CSV_ENCODING_UTF8: () =>
    trStatic('Файл повинен бути в кодуванні UTF-8', 'File must be UTF-8 encoded'),
  IMPORT_CSV_EMPTY: () =>
    trStatic('CSV файл порожній або не містить заголовків', 'CSV file is empty or missing headers'),
  IMPORT_CSV_MISSING_COLUMNS: (params) => {
    const columns = String(params?.columns ?? '');
    return trStatic(
      `Невірний формат файлу Hyperliquid. Відсутні колонки: ${columns}`,
      `Invalid Hyperliquid file format. Missing columns: ${columns}`
    );
  },
  IMPORT_DEPOSITS_CSV_MISSING_COLUMNS: (params) => {
    const columns = String(params?.columns ?? '');
    return trStatic(
      `Невірний формат файлу депозитів Hyperliquid. Відсутні колонки: ${columns}`,
      `Invalid Hyperliquid deposits file format. Missing columns: ${columns}`
    );
  },
  IMPORT_CSV_INVALID_TIMEZONE: (params) => {
    const tz = String(params?.timezone ?? '');
    return trStatic(`Невідома таймзона: ${tz}`, `Unknown timezone: ${tz}`);
  },
  IMPORT_CSV_PARSE_ERROR: (params) => {
    const err = params?.error ? `: ${String(params.error)}` : '';
    return trStatic(`Помилка парсингу CSV${err}`, `CSV parsing error${err}`);
  },

  // Upload
  UPLOAD_INVALID_IMAGE_FORMAT: () =>
    trStatic(
      'Дозволені лише графічні формати: PNG, JPG, JPEG, WEBP, GIF',
      'Only image formats are allowed: PNG, JPG, JPEG, WEBP, GIF'
    ),
  UPLOAD_SAVE_FAILED: (params) => {
    const err = params?.error ? `: ${String(params.error)}` : '';
    return trStatic(`Помилка збереження файлу${err}`, `Failed to save file${err}`);
  },
};

function extractDetailText(detail: ApiErrorPayload['detail']): string | undefined {
  if (typeof detail === 'string') {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    if (first && typeof first.msg === 'string') {
      return first.msg;
    }
  }
  return undefined;
}

export function resolveApiErrorMessage(
  errorData: ApiErrorPayload | null | undefined,
  fallback: string
): string {
  if (errorData?.code && ERROR_MESSAGES[errorData.code]) {
    return ERROR_MESSAGES[errorData.code](errorData.params);
  }
  return extractDetailText(errorData?.detail) || errorData?.message || fallback;
}

export function buildApiError(
  errorData: ApiErrorPayload | null | undefined,
  fallback: string,
  status?: number
): ApiError {
  return new ApiError(resolveApiErrorMessage(errorData, fallback), {
    code: errorData?.code,
    status,
    params: errorData?.params,
    rawDetail: extractDetailText(errorData?.detail),
  });
}
