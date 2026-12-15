from enum import Enum
from typing import Any, Optional
from fastapi import HTTPException


class ErrorCode(str, Enum):
    """Canonical machine-readable error codes for API responses."""

    # Auth & OTP
    AUTH_INVALID_CREDENTIALS = "AUTH_INVALID_CREDENTIALS"
    AUTH_UNAUTHORIZED = "AUTH_UNAUTHORIZED"
    AUTH_USER_NOT_FOUND = "AUTH_USER_NOT_FOUND"
    AUTH_EMAIL_EXISTS = "AUTH_EMAIL_EXISTS"
    AUTH_USERNAME_EXISTS = "AUTH_USERNAME_EXISTS"
    AUTH_EMAIL_OR_TEMP_TOKEN_REQUIRED = "AUTH_EMAIL_OR_TEMP_TOKEN_REQUIRED"
    AUTH_INVALID_TEMP_TOKEN = "AUTH_INVALID_TEMP_TOKEN"
    OTP_RATE_LIMITED = "OTP_RATE_LIMITED"
    OTP_SEND_FAILED = "OTP_SEND_FAILED"
    OTP_REQUIRED = "OTP_REQUIRED"
    OTP_NOT_FOUND_OR_EXPIRED = "OTP_NOT_FOUND_OR_EXPIRED"
    OTP_EXPIRED = "OTP_EXPIRED"
    OTP_MAX_ATTEMPTS = "OTP_MAX_ATTEMPTS"
    OTP_INVALID = "OTP_INVALID"

    # Accounts
    ACCOUNT_NAME_EMPTY = "ACCOUNT_NAME_EMPTY"
    ACCOUNT_NOT_FOUND = "ACCOUNT_NOT_FOUND"
    ACCOUNT_DELETE_LAST_FORBIDDEN = "ACCOUNT_DELETE_LAST_FORBIDDEN"

    # Trades & Analytics
    TRADE_NOT_FOUND = "TRADE_NOT_FOUND"
    TRADE_INVALID_STATUS = "TRADE_INVALID_STATUS"
    TRADE_EXIT_PRICE_REQUIRED = "TRADE_EXIT_PRICE_REQUIRED"
    INVALID_MONTH_FORMAT = "INVALID_MONTH_FORMAT"
    INVALID_DATE_FORMAT = "INVALID_DATE_FORMAT"

    # Deposits
    DEPOSIT_NOT_FOUND = "DEPOSIT_NOT_FOUND"

    # CSV Import
    IMPORT_CSV_FILE_REQUIRED = "IMPORT_CSV_FILE_REQUIRED"
    IMPORT_DEPOSITS_CSV_FILE_REQUIRED = "IMPORT_DEPOSITS_CSV_FILE_REQUIRED"
    IMPORT_CSV_ENCODING_UTF8 = "IMPORT_CSV_ENCODING_UTF8"
    IMPORT_CSV_EMPTY = "IMPORT_CSV_EMPTY"
    IMPORT_CSV_MISSING_COLUMNS = "IMPORT_CSV_MISSING_COLUMNS"
    IMPORT_DEPOSITS_CSV_MISSING_COLUMNS = "IMPORT_DEPOSITS_CSV_MISSING_COLUMNS"
    IMPORT_CSV_INVALID_TIMEZONE = "IMPORT_CSV_INVALID_TIMEZONE"
    IMPORT_CSV_PARSE_ERROR = "IMPORT_CSV_PARSE_ERROR"

    # Upload
    UPLOAD_INVALID_IMAGE_FORMAT = "UPLOAD_INVALID_IMAGE_FORMAT"
    UPLOAD_SAVE_FAILED = "UPLOAD_SAVE_FAILED"


class AppHTTPException(HTTPException):
    """HTTPException carrying a backward-compatible `detail` plus `code` and optional `params`."""

    def __init__(
        self,
        status_code: int,
        code: str | ErrorCode,
        detail: str,
        params: Optional[dict[str, Any]] = None,
        headers: Optional[dict[str, str]] = None,
    ) -> None:
        super().__init__(status_code=status_code, detail=detail, headers=headers)
        self.code = code.value if isinstance(code, ErrorCode) else str(code)
        self.params = params


class CsvImportError(ValueError):
    """ValueError subclass carrying structured error code and params for CSV import."""

    def __init__(
        self,
        code: ErrorCode,
        detail: str,
        params: Optional[dict[str, Any]] = None,
    ) -> None:
        super().__init__(detail)
        self.code = code
        self.detail = detail
        self.params = params
