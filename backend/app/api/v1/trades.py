from typing import Optional, List
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, Query, status, UploadFile, File
from sqlalchemy.orm import Session
from sqlalchemy import desc, asc, func
from app.core.database import get_db
from app.core.errors import AppHTTPException, CsvImportError, ErrorCode
from app.models.user import User
from app.models.trade import Trade
from app.schemas.trade import (
    TradeCreate,
    TradeUpdate,
    TradeResponse,
    TradeListResponse,
    HyperliquidImportResponse,
    TradePreviewItem,
    HyperliquidTradesPreviewResponse,
    TradeCommitItem,
    TradeBatchCommitRequest,
    DeleteAllTradesResponse,
)
from app.api.deps import get_current_user
from app.services.trade_calculator import calculate_trade_metrics
from app.services.hyperliquid_importer import (
    parse_hyperliquid_csv,
)
from app.services.account_service import (
    ensure_user_default_account,
    resolve_user_account,
    validate_optional_account_filter,
)

router = APIRouter(prefix="/trades", tags=["Угоди"])


def _normalize_utc_naive(dt: datetime) -> datetime:
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt

@router.get("", response_model=TradeListResponse)
def list_trades(
    market: Optional[str] = Query(None, description="Фільтр за ринком (CRYPTO, FOREX, STOCKS тощо)"),
    symbol: Optional[str] = Query(None, description="Пошук за символом"),
    direction: Optional[str] = Query(None, description="LONG або SHORT"),
    status: Optional[str] = Query(None, description="OPEN, CLOSED, CANCELLED, PLANNED"),
    tag: Optional[str] = Query(None, description="Фільтр за тегом"),
    month: Optional[str] = Query(None, description="Фільтр за звітним місяцем (YYYY-MM)"),
    date: Optional[str] = Query(None, description="Фільтр за конкретною датою (YYYY-MM-DD)"),
    account_id: Optional[int] = Query(None, description="Фільтр за торговим акаунтом"),
    sort_by: str = Query("date_desc", description="date_desc, date_asc, pnl_desc, pnl_asc"),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    ensure_user_default_account(db, current_user.id)
    query = db.query(Trade).filter(Trade.user_id == current_user.id)

    valid_account_id = validate_optional_account_filter(db, current_user.id, account_id)
    if valid_account_id is not None:
        query = query.filter(Trade.account_id == valid_account_id)

    if market:
        query = query.filter(Trade.market == market)
    if symbol:
        query = query.filter(Trade.symbol.ilike(f"%{symbol}%"))
    if direction:
        query = query.filter(Trade.direction == direction.upper())
    if status:
        query = query.filter(Trade.status == status.upper())
    if tag:
        query = query.filter(Trade.tags.ilike(f"%{tag}%"))
    if month:
        try:
            year_str, month_str = month.split("-")
            year = int(year_str)
            m = int(month_str)
            if not (1900 <= year <= 2200 and 1 <= m <= 12):
                raise ValueError
            month_start = datetime(year, m, 1)
            next_month_start = datetime(year + 1, 1, 1) if m == 12 else datetime(year, m + 1, 1)
        except ValueError:
            raise AppHTTPException(
                status_code=400,
                code=ErrorCode.INVALID_MONTH_FORMAT,
                detail="Invalid month format. Expected YYYY-MM",
            )
        period_dt = func.coalesce(Trade.exit_date, Trade.entry_date)
        query = query.filter(period_dt >= month_start, period_dt < next_month_start)
    if date:
        try:
            year_str, month_str, day_str = date.split("-")
            year = int(year_str)
            m = int(month_str)
            d = int(day_str)
            if not (1900 <= year <= 2200 and 1 <= m <= 12 and 1 <= d <= 31):
                raise ValueError
            day_start = datetime(year, m, d)
            day_next = day_start + timedelta(days=1)
        except ValueError:
            raise AppHTTPException(
                status_code=400,
                code=ErrorCode.INVALID_DATE_FORMAT,
                detail="Invalid date format. Expected YYYY-MM-DD",
            )
        period_dt = func.coalesce(Trade.exit_date, Trade.entry_date)
        query = query.filter(period_dt >= day_start, period_dt < day_next)

    total = query.count()

    if sort_by == "date_asc":
        query = query.order_by(asc(Trade.entry_date), asc(Trade.id))
    elif sort_by == "pnl_desc":
        query = query.order_by(desc(Trade.pnl), desc(Trade.id))
    elif sort_by == "pnl_asc":
        query = query.order_by(asc(Trade.pnl), asc(Trade.id))
    else:  # date_desc default
        query = query.order_by(desc(Trade.entry_date), desc(Trade.id))

    items = query.offset(skip).limit(limit).all()

    return TradeListResponse(
        items=[TradeResponse.model_validate(t) for t in items],
        total=total
    )

VALID_TRADE_STATUSES = {"OPEN", "CLOSED", "CANCELLED", "PLANNED"}


@router.post("", response_model=TradeResponse, status_code=status.HTTP_201_CREATED)
def create_trade(
    trade_in: TradeCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    target_status = trade_in.status.upper()
    if target_status not in VALID_TRADE_STATUSES:
        raise AppHTTPException(
            status_code=400,
            code=ErrorCode.TRADE_INVALID_STATUS,
            detail="Invalid trade status. Allowed: OPEN, CLOSED, CANCELLED, PLANNED",
        )

    if target_status != "CLOSED":
        exit_price = None
        exit_date = None
        pnl, pnl_pct, r_multiple = 0.0, 0.0, None
    else:
        exit_price = trade_in.exit_price
        if exit_price is None and trade_in.pnl is None:
            raise AppHTTPException(
                status_code=400,
                code=ErrorCode.TRADE_EXIT_PRICE_REQUIRED,
                detail="Exit price is required for a closed trade",
            )
        exit_date = trade_in.exit_date or datetime.utcnow()
        pnl, pnl_pct, r_multiple = calculate_trade_metrics(
            direction=trade_in.direction,
            entry_price=trade_in.entry_price,
            exit_price=exit_price,
            quantity=trade_in.quantity,
            fees=trade_in.fees,
            funding=trade_in.funding or 0.0,
            stop_loss=trade_in.stop_loss,
            manual_pnl=trade_in.pnl
        )

    target_account = resolve_user_account(db, current_user.id, trade_in.account_id)

    trade = Trade(
        user_id=current_user.id,
        account_id=target_account.id,
        symbol=trade_in.symbol.upper(),
        market=trade_in.market.upper(),
        direction=trade_in.direction.upper(),
        status=target_status,
        entry_date=trade_in.entry_date,
        exit_date=exit_date,
        entry_price=trade_in.entry_price,
        exit_price=exit_price,
        quantity=trade_in.quantity,
        stop_loss=trade_in.stop_loss,
        take_profit=trade_in.take_profit,
        fees=trade_in.fees,
        funding=trade_in.funding or 0.0,
        pnl=pnl,
        pnl_percentage=pnl_pct,
        r_multiple=r_multiple,
        tags=trade_in.tags or "",
        setup_notes=trade_in.setup_notes,
        post_trade_notes=trade_in.post_trade_notes,
        discipline_rating=trade_in.discipline_rating,
        followed_rules=trade_in.followed_rules,
        chart_url=trade_in.chart_url
    )

    db.add(trade)
    db.commit()
    db.refresh(trade)
    return TradeResponse.model_validate(trade)

@router.get("/tags/all", response_model=List[str])
def get_user_tags(
    account_id: Optional[int] = Query(None, description="Фільтр за торговим акаунтом"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(Trade.tags).filter(Trade.user_id == current_user.id)
    valid_account_id = validate_optional_account_filter(db, current_user.id, account_id)
    if valid_account_id is not None:
        query = query.filter(Trade.account_id == valid_account_id)
    trades = query.all()
    all_tags = set()
    for (tags_str,) in trades:
        if tags_str:
            for t in tags_str.split(","):
                clean = t.strip()
                if clean:
                    all_tags.add(clean)
    return sorted(list(all_tags))

@router.post("/import/hyperliquid/preview", response_model=HyperliquidTradesPreviewResponse)
async def preview_hyperliquid_trades(
    file: UploadFile = File(...),
    account_id: Optional[int] = Query(None, description="ID торгового акаунту для імпорту"),
    quote: str = Query("USDT", description="Валюта котирування (USDT або USDC)"),
    tz_name: Optional[str] = Query("UTC", alias="timezone", description="Таймзона дат у CSV (напр. Europe/Kyiv або UTC)"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    target_account = resolve_user_account(db, current_user.id, account_id)
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise AppHTTPException(
            status_code=400,
            code=ErrorCode.IMPORT_CSV_FILE_REQUIRED,
            detail="Please upload a Hyperliquid export CSV file",
        )

    raw_bytes = await file.read()
    try:
        csv_text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise AppHTTPException(
            status_code=400,
            code=ErrorCode.IMPORT_CSV_ENCODING_UTF8,
            detail="File must be UTF-8 encoded",
        )

    try:
        parsed_trades = parse_hyperliquid_csv(csv_text, default_quote=quote, source_timezone=tz_name)
    except CsvImportError as e:
        raise AppHTTPException(status_code=400, code=e.code, detail=e.detail, params=e.params)
    except ValueError as e:
        raise AppHTTPException(
            status_code=400,
            code=ErrorCode.IMPORT_CSV_PARSE_ERROR,
            detail=str(e),
            params={"error": str(e)},
        )
    except Exception as e:
        raise AppHTTPException(
            status_code=400,
            code=ErrorCode.IMPORT_CSV_PARSE_ERROR,
            detail=f"CSV parsing error: {str(e)}",
            params={"error": str(e)},
        )

    existing = (
        db.query(Trade)
        .filter(Trade.user_id == current_user.id, Trade.account_id == target_account.id)
        .all()
    )
    existing_keys = set()
    for ex in existing:
        ex_dt = ex.entry_date.replace(tzinfo=None) if ex.entry_date else None
        existing_keys.add((
            ex.symbol.upper(),
            ex.direction.upper(),
            ex_dt.strftime("%Y-%m-%d %H:%M:%S") if ex_dt else "",
            round(ex.entry_price, 6),
            round(ex.quantity, 6),
        ))

    items: List[TradePreviewItem] = []
    duplicate_count = 0
    seen_in_batch = set()

    for idx, pt in enumerate(parsed_trades):
        entry_naive = pt.entry_date.replace(tzinfo=None)
        exit_naive = pt.exit_date.replace(tzinfo=None) if pt.exit_date else None
        dedup_key = (
            pt.symbol.upper(),
            pt.direction.upper(),
            entry_naive.strftime("%Y-%m-%d %H:%M:%S"),
            round(pt.entry_price, 6),
            round(pt.quantity, 6),
        )
        is_dup = False
        dup_reason = None
        if dedup_key in existing_keys:
            is_dup = True
            dup_reason = "Ця угода вже збережена в базі для даного акаунту"
            duplicate_count += 1
        elif dedup_key in seen_in_batch:
            is_dup = True
            dup_reason = "Повторюється всередині завантаженого файлу"
            duplicate_count += 1
        else:
            seen_in_batch.add(dedup_key)

        items.append(
            TradePreviewItem(
                temp_id=f"preview-trade-{idx}",
                symbol=pt.symbol.upper(),
                market=pt.market,
                direction=pt.direction,
                status=pt.status,
                entry_date=entry_naive,
                exit_date=exit_naive,
                entry_price=pt.entry_price,
                exit_price=pt.exit_price,
                quantity=pt.quantity,
                fees=pt.fees,
                funding=0.0,
                pnl=pt.pnl,
                pnl_percentage=pt.pnl_percentage,
                tags=pt.tags,
                setup_notes=pt.setup_notes,
                is_duplicate=is_dup,
                duplicate_reason=dup_reason,
            )
        )

    return HyperliquidTradesPreviewResponse(
        total_parsed=len(items),
        duplicate_count=duplicate_count,
        items=items,
    )


@router.post("/import/commit", response_model=HyperliquidImportResponse)
def commit_trades_import(
    payload: TradeBatchCommitRequest,
    account_id: Optional[int] = Query(None, description="ID торгового акаунту для збереження"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    target_account = resolve_user_account(db, current_user.id, account_id)
    if not payload.trades:
        return HyperliquidImportResponse(
            imported_count=0,
            skipped_duplicates=0,
            open_count=0,
            total_pnl=0.0,
            trades=[]
        )

    existing = (
        db.query(Trade)
        .filter(Trade.user_id == current_user.id, Trade.account_id == target_account.id)
        .all()
    )
    existing_keys = set()
    for ex in existing:
        ex_dt = ex.entry_date.replace(tzinfo=None) if ex.entry_date else None
        existing_keys.add((
            ex.symbol.upper(),
            ex.direction.upper(),
            ex_dt.strftime("%Y-%m-%d %H:%M:%S") if ex_dt else "",
            round(ex.entry_price, 6),
            round(ex.quantity, 6),
        ))

    created_trades: List[Trade] = []
    skipped = 0
    open_count = 0
    total_pnl = 0.0

    for pt in payload.trades:
        entry_naive = _normalize_utc_naive(pt.entry_date) if pt.entry_date else datetime.utcnow()
        exit_naive = _normalize_utc_naive(pt.exit_date) if pt.exit_date else None
        target_status = pt.status.upper() if pt.status else "CLOSED"

        dedup_key = (
            pt.symbol.upper(),
            pt.direction.upper(),
            entry_naive.strftime("%Y-%m-%d %H:%M:%S"),
            round(pt.entry_price, 6),
            round(pt.quantity, 6),
        )
        if dedup_key in existing_keys:
            skipped += 1
            continue
        existing_keys.add(dedup_key)

        pnl_val = pt.pnl
        pnl_pct_val = pt.pnl_percentage
        r_multiple = None

        if target_status == "OPEN":
            exit_price = None
            exit_naive = None
            pnl_val = 0.0
            pnl_pct_val = 0.0
        else:
            exit_price = pt.exit_price
            if pnl_val is None:
                pnl_calc, pct_calc, r_mult = calculate_trade_metrics(
                    direction=pt.direction,
                    entry_price=pt.entry_price,
                    exit_price=exit_price,
                    quantity=pt.quantity,
                    fees=pt.fees,
                    funding=pt.funding or 0.0,
                    stop_loss=pt.stop_loss,
                    manual_pnl=None
                )
                pnl_val = pnl_calc
                pnl_pct_val = pct_calc
                r_multiple = r_mult
            elif pnl_pct_val is None:
                if pt.entry_price > 0 and exit_price is not None:
                    if pt.direction.upper() == "LONG":
                        pnl_pct_val = round(((exit_price - pt.entry_price) / pt.entry_price) * 100.0, 2)
                    else:
                        pnl_pct_val = round(((pt.entry_price - exit_price) / pt.entry_price) * 100.0, 2)
                else:
                    pnl_pct_val = 0.0

        trade = Trade(
            user_id=current_user.id,
            account_id=target_account.id,
            symbol=pt.symbol.upper(),
            market=pt.market.upper() if pt.market else "CRYPTO",
            direction=pt.direction.upper(),
            status=target_status,
            entry_date=entry_naive,
            exit_date=exit_naive,
            entry_price=pt.entry_price,
            exit_price=exit_price,
            quantity=pt.quantity,
            stop_loss=pt.stop_loss,
            take_profit=pt.take_profit,
            fees=pt.fees,
            funding=pt.funding or 0.0,
            pnl=round(pnl_val, 4) if pnl_val is not None else 0.0,
            pnl_percentage=round(pnl_pct_val, 2) if pnl_pct_val is not None else 0.0,
            r_multiple=r_multiple,
            tags=pt.tags or "",
            setup_notes=pt.setup_notes,
            post_trade_notes=pt.post_trade_notes,
            discipline_rating=pt.discipline_rating if pt.discipline_rating is not None else 5,
            followed_rules=pt.followed_rules if pt.followed_rules is not None else True,
        )
        db.add(trade)
        created_trades.append(trade)
        if target_status == "OPEN":
            open_count += 1
        else:
            total_pnl += trade.pnl

    db.commit()
    for tr in created_trades:
        db.refresh(tr)

    return HyperliquidImportResponse(
        imported_count=len(created_trades),
        skipped_duplicates=skipped,
        open_count=open_count,
        total_pnl=round(total_pnl, 4),
        trades=[TradeResponse.model_validate(t) for t in created_trades]
    )


@router.post("/import/hyperliquid", response_model=HyperliquidImportResponse)
async def import_hyperliquid_trades(
    file: UploadFile = File(...),
    account_id: Optional[int] = Query(None, description="ID торгового акаунту для імпорту"),
    quote: str = Query("USDT", description="Валюта котирування (USDT або USDC)"),
    tz_name: Optional[str] = Query("UTC", alias="timezone", description="Таймзона дат у CSV (напр. Europe/Kyiv або UTC)"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    target_account = resolve_user_account(db, current_user.id, account_id)
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise AppHTTPException(
            status_code=400,
            code=ErrorCode.IMPORT_CSV_FILE_REQUIRED,
            detail="Please upload a Hyperliquid export CSV file",
        )

    raw_bytes = await file.read()
    try:
        csv_text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise AppHTTPException(
            status_code=400,
            code=ErrorCode.IMPORT_CSV_ENCODING_UTF8,
            detail="File must be UTF-8 encoded",
        )

    try:
        parsed_trades = parse_hyperliquid_csv(csv_text, default_quote=quote, source_timezone=tz_name)
    except CsvImportError as e:
        raise AppHTTPException(status_code=400, code=e.code, detail=e.detail, params=e.params)
    except ValueError as e:
        raise AppHTTPException(
            status_code=400,
            code=ErrorCode.IMPORT_CSV_PARSE_ERROR,
            detail=str(e),
            params={"error": str(e)},
        )
    except Exception as e:
        raise AppHTTPException(
            status_code=400,
            code=ErrorCode.IMPORT_CSV_PARSE_ERROR,
            detail=f"CSV parsing error: {str(e)}",
            params={"error": str(e)},
        )

    if not parsed_trades:
        return HyperliquidImportResponse(
            imported_count=0,
            skipped_duplicates=0,
            open_count=0,
            total_pnl=0.0,
            trades=[]
        )

    # Fetch existing trades in target account for duplicate check
    existing = (
        db.query(Trade)
        .filter(Trade.user_id == current_user.id, Trade.account_id == target_account.id)
        .all()
    )
    existing_keys = set()
    for ex in existing:
        ex_dt = ex.entry_date.replace(tzinfo=None) if ex.entry_date else None
        existing_keys.add((
            ex.symbol.upper(),
            ex.direction.upper(),
            ex_dt.strftime("%Y-%m-%d %H:%M:%S") if ex_dt else "",
            round(ex.entry_price, 6),
            round(ex.quantity, 6),
        ))

    created_trades: List[Trade] = []
    skipped = 0
    open_count = 0
    total_pnl = 0.0

    for pt in parsed_trades:
        entry_naive = pt.entry_date.replace(tzinfo=None)
        exit_naive = pt.exit_date.replace(tzinfo=None) if pt.exit_date else None

        dedup_key = (
            pt.symbol.upper(),
            pt.direction.upper(),
            entry_naive.strftime("%Y-%m-%d %H:%M:%S"),
            round(pt.entry_price, 6),
            round(pt.quantity, 6),
        )
        if dedup_key in existing_keys:
            skipped += 1
            continue

        existing_keys.add(dedup_key)

        trade = Trade(
            user_id=current_user.id,
            account_id=target_account.id,
            symbol=pt.symbol.upper(),
            market=pt.market,
            direction=pt.direction,
            status=pt.status,
            entry_date=entry_naive,
            exit_date=exit_naive,
            entry_price=pt.entry_price,
            exit_price=pt.exit_price,
            quantity=pt.quantity,
            fees=pt.fees,
            pnl=pt.pnl,
            pnl_percentage=pt.pnl_percentage,
            tags=pt.tags,
            setup_notes=pt.setup_notes,
            discipline_rating=5,
            followed_rules=True,
        )
        db.add(trade)
        created_trades.append(trade)
        if pt.status == "OPEN":
            open_count += 1
        else:
            total_pnl += pt.pnl

    db.commit()
    for tr in created_trades:
        db.refresh(tr)

    return HyperliquidImportResponse(
        imported_count=len(created_trades),
        skipped_duplicates=skipped,
        open_count=open_count,
        total_pnl=round(total_pnl, 4),
        trades=[TradeResponse.model_validate(t) for t in created_trades]
    )


@router.delete("", response_model=DeleteAllTradesResponse)
def delete_all_trades(
    account_id: Optional[int] = Query(None, description="Очистити угоди лише вказаного акаунту"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(Trade).filter(Trade.user_id == current_user.id)
    valid_account_id = validate_optional_account_filter(db, current_user.id, account_id)
    if valid_account_id is not None:
        query = query.filter(Trade.account_id == valid_account_id)
    deleted_count = query.delete(synchronize_session=False)
    db.commit()
    return DeleteAllTradesResponse(deleted_count=deleted_count)

@router.get("/{trade_id}", response_model=TradeResponse)
def get_trade(
    trade_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    trade = db.query(Trade).filter(Trade.id == trade_id, Trade.user_id == current_user.id).first()
    if not trade:
        raise AppHTTPException(status_code=404, code=ErrorCode.TRADE_NOT_FOUND, detail="Trade not found")
    return TradeResponse.model_validate(trade)

@router.put("/{trade_id}", response_model=TradeResponse)
def update_trade(
    trade_id: int,
    trade_in: TradeUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    trade = db.query(Trade).filter(Trade.id == trade_id, Trade.user_id == current_user.id).first()
    if not trade:
        raise AppHTTPException(status_code=404, code=ErrorCode.TRADE_NOT_FOUND, detail="Trade not found")

    update_data = trade_in.model_dump(exclude_unset=True)
    if "account_id" in update_data:
        if update_data["account_id"] is not None:
            resolved_acc = resolve_user_account(db, current_user.id, update_data["account_id"])
            update_data["account_id"] = resolved_acc.id
        else:
            update_data.pop("account_id")

    for field, value in update_data.items():
        if field in ("symbol", "market", "direction", "status") and isinstance(value, str):
            setattr(trade, field, value.upper())
        else:
            setattr(trade, field, value)

    if trade.status not in VALID_TRADE_STATUSES:
        raise AppHTTPException(
            status_code=400,
            code=ErrorCode.TRADE_INVALID_STATUS,
            detail="Invalid trade status. Allowed: OPEN, CLOSED, CANCELLED, PLANNED",
        )

    if trade.status != "CLOSED":
        trade.exit_price = None
        trade.exit_date = None
        trade.pnl = 0.0
        trade.pnl_percentage = 0.0
        trade.r_multiple = None
    else:
        if trade.exit_price is None and (trade.pnl is None or trade.pnl == 0.0):
            raise AppHTTPException(
                status_code=400,
                code=ErrorCode.TRADE_EXIT_PRICE_REQUIRED,
                detail="Exit price is required for a closed trade",
            )
        if trade.exit_date is None:
            trade.exit_date = datetime.now(timezone.utc)
        pnl, pnl_pct, r_multiple = calculate_trade_metrics(
            direction=trade.direction,
            entry_price=trade.entry_price,
            exit_price=trade.exit_price,
            quantity=trade.quantity,
            fees=trade.fees,
            funding=trade.funding or 0.0,
            stop_loss=trade.stop_loss,
            manual_pnl=trade.pnl
        )
        trade.pnl = pnl
        trade.pnl_percentage = pnl_pct
        trade.r_multiple = r_multiple

    db.commit()
    db.refresh(trade)
    return TradeResponse.model_validate(trade)

@router.delete("/{trade_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_trade(
    trade_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    trade = db.query(Trade).filter(Trade.id == trade_id, Trade.user_id == current_user.id).first()
    if not trade:
        raise AppHTTPException(status_code=404, code=ErrorCode.TRADE_NOT_FOUND, detail="Trade not found")
    db.delete(trade)
    db.commit()
    return None
