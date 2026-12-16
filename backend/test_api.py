import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

def test_login_demo():
    res = client.post("/api/v1/auth/login", json={
        "username_or_email": "trader",
        "password": "password123"
    })
    assert res.status_code == 200
    data = res.json()
    assert "access_token" in data
    assert data["user"]["username"] == "trader"

    token = data["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Test me
    me_res = client.get("/api/v1/auth/me", headers=headers)
    assert me_res.status_code == 200
    assert me_res.json()["username"] == "trader"

    # Test trades list
    trades_res = client.get("/api/v1/trades", headers=headers)
    assert trades_res.status_code == 200
    trades_data = trades_res.json()
    assert "items" in trades_data
    assert trades_data["total"] >= 6

    # Test analytics
    analytics_res = client.get("/api/v1/analytics", headers=headers)
    assert analytics_res.status_code == 200
    analytics_data = analytics_res.json()
    assert "summary" in analytics_data
    assert analytics_data["summary"]["total_trades"] >= 6
    assert "equity_curve" in analytics_data
    assert "balance_curve" in analytics_data
    if analytics_data["balance_curve"]:
        assert analytics_data["balance_curve"][-1]["balance"] == analytics_data["current_balance"]


def test_hyperliquid_import():
    res = client.post("/api/v1/auth/login", json={
        "username_or_email": "trader",
        "password": "password123"
    })
    token = res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    sample_csv = (
        "time,coin,dir,px,sz,ntl,fee,closedPnl\n"
        "01/15/2026 - 10:00:00,TESTCOIN,Open Long,100.0,1.0,100.0,0.05,-0.05\n"
        "01/15/2026 - 10:30:00,TESTCOIN,Open Long,110.0,1.0,110.0,0.05,-0.05\n"
        "01/15/2026 - 12:00:00,TESTCOIN,Close Long,120.0,2.0,240.0,0.10,29.90\n"
    )
    files = {"file": ("trade_history.csv", sample_csv, "text/csv")}
    imp_res = client.post("/api/v1/trades/import/hyperliquid", headers=headers, files=files)
    assert imp_res.status_code == 200
    imp_data = imp_res.json()
    assert imp_data["imported_count"] == 1
    assert imp_data["skipped_duplicates"] == 0
    assert imp_data["trades"][0]["entry_price"] == 105.0
    assert imp_data["trades"][0]["quantity"] == 2.0
    assert imp_data["trades"][0]["pnl"] == 29.8

    # Re-importing same CSV should skip duplicate
    imp_res2 = client.post("/api/v1/trades/import/hyperliquid", headers=headers, files=files)
    assert imp_res2.status_code == 200
    assert imp_res2.json()["imported_count"] == 0
    assert imp_res2.json()["skipped_duplicates"] == 1

    # Clean up test trade
    tid = imp_data["trades"][0]["id"]
    del_res = client.delete(f"/api/v1/trades/{tid}", headers=headers)
    assert del_res.status_code == 204


def test_hyperliquid_preview_and_commit():
    res = client.post("/api/v1/auth/login", json={
        "username_or_email": "trader",
        "password": "password123"
    })
    token = res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    sample_csv = (
        "time,coin,dir,px,sz,ntl,fee,closedPnl\n"
        "01/16/2026 - 10:00:00,SOL,Open Long,150.0,2.0,300.0,0.1,-0.1\n"
        "01/16/2026 - 11:00:00,SOL,Close Long,160.0,2.0,320.0,0.1,19.8\n"
        "01/16/2026 - 12:00:00,AVAX,Open Short,30.0,10.0,300.0,0.1,-0.1\n"
        "01/16/2026 - 13:00:00,AVAX,Close Short,28.0,10.0,280.0,0.1,19.8\n"
    )
    files = {"file": ("trade_history.csv", sample_csv, "text/csv")}
    preview_res = client.post("/api/v1/trades/import/hyperliquid/preview", headers=headers, files=files)
    assert preview_res.status_code == 200
    pdata = preview_res.json()
    assert pdata["total_parsed"] == 2
    assert pdata["duplicate_count"] == 0
    assert len(pdata["items"]) == 2
    assert pdata["items"][0]["symbol"] == "SOL/USDT"
    assert pdata["items"][1]["symbol"] == "AVAX/USDT"

    # User adjusts SOL trade (e.g. changes tags, notes) and chooses only SOL to import
    selected_items = [
        {
            "symbol": pdata["items"][0]["symbol"],
            "market": pdata["items"][0]["market"],
            "direction": pdata["items"][0]["direction"],
            "status": pdata["items"][0]["status"],
            "entry_date": pdata["items"][0]["entry_date"],
            "exit_date": pdata["items"][0]["exit_date"],
            "entry_price": pdata["items"][0]["entry_price"],
            "exit_price": pdata["items"][0]["exit_price"],
            "quantity": pdata["items"][0]["quantity"],
            "fees": pdata["items"][0]["fees"],
            "pnl": pdata["items"][0]["pnl"],
            "pnl_percentage": pdata["items"][0]["pnl_percentage"],
            "tags": "CustomTag,Swing",
            "setup_notes": "Edited before import",
        }
    ]
    commit_res = client.post("/api/v1/trades/import/commit", headers=headers, json={"trades": selected_items})
    assert commit_res.status_code == 200
    cdata = commit_res.json()
    assert cdata["imported_count"] == 1
    assert cdata["trades"][0]["symbol"] == "SOL/USDT"
    assert cdata["trades"][0]["tags"] == "CustomTag,Swing"
    assert cdata["trades"][0]["setup_notes"] == "Edited before import"

    # Now if preview is called again, SOL should be detected as duplicate!
    preview_res2 = client.post("/api/v1/trades/import/hyperliquid/preview", headers=headers, files=files)
    assert preview_res2.status_code == 200
    pdata2 = preview_res2.json()
    assert pdata2["duplicate_count"] == 1
    assert pdata2["items"][0]["is_duplicate"] is True
    assert pdata2["items"][1]["is_duplicate"] is False

    # Cleanup
    tid = cdata["trades"][0]["id"]
    client.delete(f"/api/v1/trades/{tid}", headers=headers)


def test_hyperliquid_deposit_preview_and_commit():
    res = client.post("/api/v1/auth/login", json={
        "username_or_email": "trader",
        "password": "password123"
    })
    token = res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    sample_csv = (
        "time,action,accountValueChange,fee,source,destination\n"
        "01/17/2026 - 10:00:00,deposit,500 USDC,0,,Hyperliquid\n"
        "01/17/2026 - 15:00:00,withdraw,-200 USDC,1 USDC,Hyperliquid,Arbitrum\n"
    )
    files = {"file": ("deposits_and_withdrawals.csv", sample_csv, "text/csv")}
    preview_res = client.post("/api/v1/deposits/import/hyperliquid/preview", headers=headers, files=files)
    assert preview_res.status_code == 200
    pdata = preview_res.json()
    assert pdata["total_parsed"] == 2
    assert pdata["duplicate_count"] == 0
    assert len(pdata["items"]) == 2

    # Commit only the deposit with customized note
    selected_items = [
        {
            "amount": pdata["items"][0]["amount"],
            "deposit_date": pdata["items"][0]["deposit_date"],
            "note": "Customized deposit note",
            "type": "deposit",
        }
    ]
    commit_res = client.post("/api/v1/deposits/import/commit", headers=headers, json={"deposits": selected_items})
    assert commit_res.status_code == 200
    cdata = commit_res.json()
    assert cdata["imported_count"] == 1
    assert cdata["deposits"][0]["amount"] == 500.0
    assert cdata["deposits"][0]["note"] == "Customized deposit note"

    # Cleanup
    did = cdata["deposits"][0]["id"]
    client.delete(f"/api/v1/deposits/{did}", headers=headers)


def test_monthly_reporting_periods():
    res = client.post("/api/v1/auth/login", json={
        "username_or_email": "trader",
        "password": "password123"
    })
    headers = {"Authorization": f"Bearer {res.json()['access_token']}"}

    base_all = client.get("/api/v1/analytics", headers=headers).json()
    base_overall_pnl = base_all["overall_total_pnl"]
    base_overall_trades = base_all["overall_total_trades"]

    created_ids = []
    try:
        t1 = client.post("/api/v1/trades", headers=headers, json={
            "symbol": "TESTMONTH1/USDT",
            "market": "CRYPTO",
            "direction": "LONG",
            "status": "CLOSED",
            "entry_price": 100,
            "exit_price": 150,
            "quantity": 2,
            "fees": 0,
            "entry_date": "2024-02-10T10:00:00",
            "exit_date": "2024-02-10T12:00:00",
            "followed_rules": True,
        })
        assert t1.status_code == 201
        created_ids.append(t1.json()["id"])

        t2 = client.post("/api/v1/trades", headers=headers, json={
            "symbol": "TESTMONTH2/USDT",
            "market": "CRYPTO",
            "direction": "SHORT",
            "status": "CLOSED",
            "entry_price": 200,
            "exit_price": 220,
            "quantity": 1,
            "fees": 0,
            "entry_date": "2024-03-05T10:00:00",
            "exit_date": "2024-03-05T14:00:00",
            "followed_rules": True,
        })
        assert t2.status_code == 201
        created_ids.append(t2.json()["id"])

        feb = client.get("/api/v1/analytics?month=2024-02", headers=headers)
        assert feb.status_code == 200
        feb_data = feb.json()
        assert feb_data["selected_month"] == "2024-02"
        assert feb_data["summary"]["total_pnl"] == 100.0
        assert feb_data["summary"]["total_trades"] == 1
        assert feb_data["summary"]["win_rate"] == 100.0
        assert feb_data["overall_total_trades"] == base_overall_trades + 2
        assert feb_data["overall_total_pnl"] == round(base_overall_pnl + 80.0, 2)
        month_keys = [m["month"] for m in feb_data["available_months"]]
        assert "2024-02" in month_keys
        assert "2024-03" in month_keys

        mar = client.get("/api/v1/analytics?month=2024-03", headers=headers)
        assert mar.status_code == 200
        assert mar.json()["summary"]["total_pnl"] == -20.0
        assert mar.json()["overall_total_pnl"] == round(base_overall_pnl + 80.0, 2)

        trades_feb = client.get("/api/v1/trades?month=2024-02", headers=headers)
        assert trades_feb.status_code == 200
        assert all(item["symbol"] == "TESTMONTH1/USDT" for item in trades_feb.json()["items"])

        bad_month = client.get("/api/v1/analytics?month=2024-13", headers=headers)
        assert bad_month.status_code == 400
    finally:
        for tid in created_ids:
            client.delete(f"/api/v1/trades/{tid}", headers=headers)


def test_delete_all_trades_isolated_user():
    import uuid
    suffix = uuid.uuid4().hex[:8]
    reg = client.post("/api/v1/auth/register", json={
        "username": f"wipe_{suffix}",
        "email": f"wipe_{suffix}@example.com",
        "password": "password123",
    })
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    for sym in ("BTC/USDT", "ETH/USDT"):
        r = client.post("/api/v1/trades", headers=headers, json={
            "symbol": sym,
            "market": "CRYPTO",
            "direction": "LONG",
            "status": "CLOSED",
            "entry_price": 100,
            "exit_price": 110,
            "quantity": 1,
            "entry_date": "2026-11-01T10:00:00",
            "exit_date": "2026-11-01T12:00:00",
        })
        assert r.status_code == 201

    assert client.get("/api/v1/trades", headers=headers).json()["total"] == 2

    del_all = client.delete("/api/v1/trades", headers=headers)
    assert del_all.status_code == 200
    assert del_all.json()["deleted_count"] == 2

    assert client.get("/api/v1/trades", headers=headers).json()["total"] == 0
    analytics = client.get("/api/v1/analytics", headers=headers).json()
    assert analytics["overall_total_trades"] == 0
    assert analytics["overall_total_pnl"] == 0.0


def test_open_trade_lifecycle_and_close():
    login = client.post("/api/v1/auth/login", json={
        "username_or_email": "trader",
        "password": "password123",
    })
    assert login.status_code == 200
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    created_id = None
    try:
        # 1. Creating a trade without explicit status defaults to OPEN with cleared exit/PnL fields
        create_res = client.post("/api/v1/trades", headers=headers, json={
            "symbol": "SOL/USDT",
            "market": "CRYPTO",
            "direction": "LONG",
            "entry_price": 150.0,
            "quantity": 2.0,
            "stop_loss": 140.0,
            "take_profit": 180.0,
            "fees": 5.0,
            "entry_date": "2026-11-11T10:00:00",
        })
        assert create_res.status_code == 201
        created = create_res.json()
        created_id = created["id"]
        assert created["status"] == "OPEN"
        assert created["exit_price"] is None
        assert created["exit_date"] is None
        assert created["pnl"] == 0.0
        assert created["pnl_percentage"] == 0.0
        assert created["r_multiple"] is None

        # 2. Creating a CLOSED trade without exit_price (or manual PnL) fails with 400
        bad_create = client.post("/api/v1/trades", headers=headers, json={
            "symbol": "BTC/USDT",
            "market": "CRYPTO",
            "direction": "LONG",
            "status": "CLOSED",
            "entry_price": 60000.0,
            "quantity": 0.1,
            "entry_date": "2026-11-11T10:00:00",
        })
        assert bad_create.status_code == 400

        # 3. Closing an OPEN trade without exit_price fails with 400
        bad_close = client.put(f"/api/v1/trades/{created_id}", headers=headers, json={
            "status": "CLOSED",
        })
        assert bad_close.status_code == 400

        # 4. Closing the OPEN trade with exit_price succeeds, auto-fills exit_date, and calculates PnL/R
        close_res = client.put(f"/api/v1/trades/{created_id}", headers=headers, json={
            "status": "CLOSED",
            "exit_price": 170.0,
        })
        assert close_res.status_code == 200
        closed = close_res.json()
        assert closed["status"] == "CLOSED"
        assert closed["exit_price"] == 170.0
        assert closed["exit_date"] is not None
        assert closed["pnl"] == 35.0  # (170 - 150) * 2 - 5
        assert closed["r_multiple"] == 1.75  # 35 / (10 * 2)

        # 5. Reverting CLOSED -> OPEN clears exit fields and zeroes PnL metrics
        reopen_res = client.put(f"/api/v1/trades/{created_id}", headers=headers, json={
            "status": "OPEN",
        })
        assert reopen_res.status_code == 200
        reopened = reopen_res.json()
        assert reopened["status"] == "OPEN"
        assert reopened["exit_price"] is None
        assert reopened["exit_date"] is None
        assert reopened["pnl"] == 0.0
        assert reopened["pnl_percentage"] == 0.0
        assert reopened["r_multiple"] is None
    finally:
        if created_id is not None:
            client.delete(f"/api/v1/trades/{created_id}", headers=headers)


def test_deposits_and_growth_percentages():
    import uuid
    suffix = uuid.uuid4().hex[:8]
    reg = client.post("/api/v1/auth/register", json={
        "username": f"dep_{suffix}",
        "email": f"dep_{suffix}@example.com",
        "password": "password123",
    })
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # Add Deposit #1 ($1000 in Oct 2026) and Deposit #2 ($1000 in Nov 2026)
    d1 = client.post("/api/v1/deposits", headers=headers, json={
        "amount": 1000.0,
        "deposit_date": "2026-10-01T10:00:00",
        "note": "Oct initial",
    })
    assert d1.status_code == 201
    d1_id = d1.json()["id"]

    d2 = client.post("/api/v1/deposits", headers=headers, json={
        "amount": 1000.0,
        "deposit_date": "2026-11-01T10:00:00",
        "note": "Nov top-up",
    })
    assert d2.status_code == 201

    # Invalid deposit (<= 0) rejected with 422
    bad_dep = client.post("/api/v1/deposits", headers=headers, json={"amount": -50})
    assert bad_dep.status_code == 422

    # Trades: +$250 in Oct 2026, +$100 in Nov 2026
    t_oct = client.post("/api/v1/trades", headers=headers, json={
        "symbol": "BTC/USDT",
        "market": "CRYPTO",
        "direction": "LONG",
        "status": "CLOSED",
        "entry_price": 1000.0,
        "exit_price": 1250.0,
        "quantity": 1.0,
        "entry_date": "2026-10-10T10:00:00",
        "exit_date": "2026-10-10T15:00:00",
    })
    assert t_oct.status_code == 201

    t_nov = client.post("/api/v1/trades", headers=headers, json={
        "symbol": "ETH/USDT",
        "market": "CRYPTO",
        "direction": "LONG",
        "status": "CLOSED",
        "entry_price": 1000.0,
        "exit_price": 1100.0,
        "quantity": 1.0,
        "entry_date": "2026-11-05T10:00:00",
        "exit_date": "2026-11-05T15:00:00",
    })
    assert t_nov.status_code == 201

    # Check Deposit list
    dep_list = client.get("/api/v1/deposits", headers=headers)
    assert dep_list.status_code == 200
    assert dep_list.json()["count"] == 2
    assert dep_list.json()["total_amount"] == 2000.0

    # Check Overall Analytics: total_deposits=2000, overall_total_pnl=350 -> +17.5%, balance=2350
    all_an = client.get("/api/v1/analytics", headers=headers).json()
    assert all_an["total_deposits"] == 2000.0
    assert all_an["overall_total_pnl"] == 350.0
    assert all_an["current_balance"] == 2350.0
    assert all_an["overall_deposit_growth_pct"] == 17.5
    assert all_an["summary"]["period_deposit_growth_pct"] == 17.5

    months_map = {m["month"]: m for m in all_an["available_months"]}
    assert months_map["2026-10"]["cumulative_deposits"] == 1000.0
    assert months_map["2026-10"]["deposit_growth_pct"] == 25.0  # +250 / 1000
    assert months_map["2026-11"]["cumulative_deposits"] == 2000.0
    assert months_map["2026-11"]["deposit_growth_pct"] == 5.0   # +100 / 2000

    # Check Period Filtered Analytics (?month=2026-10)
    oct_an = client.get("/api/v1/analytics?month=2026-10", headers=headers).json()
    assert oct_an["summary"]["period_deposits"] == 1000.0
    assert oct_an["summary"]["period_cumulative_deposits"] == 1000.0
    assert oct_an["summary"]["period_deposit_growth_pct"] == 25.0
    # Overall remains 17.5% across all months
    assert oct_an["overall_deposit_growth_pct"] == 17.5

    # Delete Deposit #1 -> remaining $1000 in Nov; Oct has no cumulative deposits (None), overall = 350 / 1000 = +35.0%
    del_res = client.delete(f"/api/v1/deposits/{d1_id}", headers=headers)
    assert del_res.status_code == 204
    after_del = client.get("/api/v1/analytics", headers=headers).json()
    assert after_del["total_deposits"] == 1000.0
    assert after_del["overall_deposit_growth_pct"] == 35.0
    after_months = {m["month"]: m for m in after_del["available_months"]}
    assert after_months["2026-10"]["deposit_growth_pct"] is None
    assert after_months["2026-11"]["deposit_growth_pct"] == 10.0


def test_deposit_withdrawal_flow():
    import uuid
    suffix = uuid.uuid4().hex[:8]
    reg = client.post("/api/v1/auth/register", json={
        "username": f"wdraw_{suffix}",
        "email": f"wdraw_{suffix}@example.com",
        "password": "password123",
    })
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # 1. Deposit 1000
    dep_res = client.post("/api/v1/deposits", headers=headers, json={
        "amount": 1000.0,
        "deposit_date": "2026-11-01T10:00:00",
        "note": "Initial deposit",
    })
    assert dep_res.status_code == 201
    assert dep_res.json()["amount"] == 1000.0
    assert dep_res.json()["type"] == "deposit"

    # 2. Withdraw 300 using dedicated /withdraw endpoint
    w_res1 = client.post("/api/v1/deposits/withdraw", headers=headers, json={
        "amount": 300.0,
        "deposit_date": "2026-11-05T12:00:00",
        "note": "Partial profit withdrawal",
    })
    assert w_res1.status_code == 201
    w1_data = w_res1.json()
    assert w1_data["amount"] == -300.0
    assert w1_data["type"] == "withdraw"
    assert w1_data["note"] == "Partial profit withdrawal"

    # 3. Withdraw 100 using /deposits with type='withdraw'
    w_res2 = client.post("/api/v1/deposits", headers=headers, json={
        "amount": 100.0,
        "deposit_date": "2026-11-10T15:00:00",
        "type": "withdraw",
    })
    assert w_res2.status_code == 201
    w2_data = w_res2.json()
    assert w2_data["amount"] == -100.0
    assert w2_data["type"] == "withdraw"
    assert w2_data["note"] == "Виведення коштів"

    # 4. Check list deposits response
    list_res = client.get("/api/v1/deposits", headers=headers)
    assert list_res.status_code == 200
    list_data = list_res.json()
    assert list_data["count"] == 3
    assert list_data["total_amount"] == 600.0  # 1000 - 300 - 100
    assert list_data["total_deposited"] == 1000.0
    assert list_data["total_withdrawn"] == 400.0

    # 5. Check account balance and analytics
    acc_res = client.get("/api/v1/accounts", headers=headers)
    assert acc_res.status_code == 200
    acc_data = acc_res.json()
    assert len(acc_data["items"]) >= 1
    assert acc_data["items"][0]["total_deposits"] == 600.0
    assert acc_data["items"][0]["current_balance"] == 600.0

    # 6. Invalid withdrawal amount <= 0 should fail with 422
    bad_w = client.post("/api/v1/deposits/withdraw", headers=headers, json={"amount": -50.0})
    assert bad_w.status_code == 422

    bad_w_zero = client.post("/api/v1/deposits/withdraw", headers=headers, json={"amount": 0})
    assert bad_w_zero.status_code == 422

    # 7. Delete one withdrawal and verify balance restored
    del_res = client.delete(f"/api/v1/deposits/{w1_data['id']}", headers=headers)
    assert del_res.status_code == 204

    after_list = client.get("/api/v1/deposits", headers=headers).json()
    assert after_list["count"] == 2
    assert after_list["total_amount"] == 900.0
    assert after_list["total_deposited"] == 1000.0
    assert after_list["total_withdrawn"] == 100.0


def test_trades_pagination():
    import uuid
    suffix = uuid.uuid4().hex[:8]
    reg = client.post("/api/v1/auth/register", json={
        "username": f"pag_{suffix}",
        "email": f"pag_{suffix}@example.com",
        "password": "password123",
    })
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # Create 7 trades with identical entry_date to also verify deterministic tie-breaker sorting
    for i in range(7):
        r = client.post("/api/v1/trades", headers=headers, json={
            "symbol": f"PAIR{i}/USDT",
            "market": "CRYPTO",
            "direction": "LONG",
            "status": "CLOSED" if i < 5 else "OPEN",
            "entry_price": 100.0,
            "exit_price": 110.0 if i < 5 else None,
            "quantity": 1.0,
            "entry_date": "2026-11-10T10:00:00",
            "exit_date": "2026-11-10T12:00:00" if i < 5 else None,
        })
        assert r.status_code == 201

    page1 = client.get("/api/v1/trades?skip=0&limit=3&sort_by=date_desc", headers=headers)
    assert page1.status_code == 200
    p1_data = page1.json()
    assert p1_data["total"] == 7
    assert len(p1_data["items"]) == 3

    page2 = client.get("/api/v1/trades?skip=3&limit=3&sort_by=date_desc", headers=headers)
    assert page2.status_code == 200
    p2_data = page2.json()
    assert p2_data["total"] == 7
    assert len(p2_data["items"]) == 3

    page3 = client.get("/api/v1/trades?skip=6&limit=3&sort_by=date_desc", headers=headers)
    assert page3.status_code == 200
    p3_data = page3.json()
    assert p3_data["total"] == 7
    assert len(p3_data["items"]) == 1

    # All returned IDs across pages must be disjoint and cover all 7 trades
    all_ids = [t["id"] for t in p1_data["items"] + p2_data["items"] + p3_data["items"]]
    assert len(all_ids) == 7
    assert len(set(all_ids)) == 7

    # Filtered pagination
    open_page = client.get("/api/v1/trades?status=OPEN&skip=0&limit=3", headers=headers)
    assert open_page.status_code == 200
    assert open_page.json()["total"] == 2
    assert len(open_page.json()["items"]) == 2

    # Out-of-range skip returns empty items while keeping accurate total
    empty_page = client.get("/api/v1/trades?skip=100&limit=10", headers=headers)
    assert empty_page.status_code == 200
    assert empty_page.json()["total"] == 7
    assert empty_page.json()["items"] == []


def test_hyperliquid_deposit_import():
    import uuid
    suffix = uuid.uuid4().hex[:8]
    reg = client.post("/api/v1/auth/register", json={
        "username": f"depimp_{suffix}",
        "email": f"depimp_{suffix}@example.com",
        "password": "password123",
    })
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    sample_csv = (
        "time,action,source,destination,accountValueChange,fee\n"
        "10/17/2026 - 20:13:44,deposit,hyperevm,trading,52.604246 USDC,0 USDC\n"
        "11/4/2026 - 19:05:39,deposit,hyperevm,trading,11.717616 USDC,0 USDC\n"
        "11/9/2026 - 17:57:12,deposit,hyperevm,trading,53.38464 USDC,0 USDC\n"
        "11/10/2026 - 16:17:16,send,trading,trading,1.889331 USDC,0 USDC\n"
    )
    files = {"file": ("deposits_and_withdrawals.csv", sample_csv, "text/csv")}
    imp_res = client.post("/api/v1/deposits/import/hyperliquid", headers=headers, files=files)
    assert imp_res.status_code == 200
    imp_data = imp_res.json()
    assert imp_data["imported_count"] == 4
    assert imp_data["skipped_duplicates"] == 0
    assert imp_data["total_amount"] == 119.6
    assert len(imp_data["deposits"]) == 4
    assert "Hyperliquid: deposit (hyperevm → trading)" in imp_data["deposits"][0]["note"]
    assert "Hyperliquid: send (trading → trading)" in imp_data["deposits"][3]["note"]

    # Re-importing the same CSV skips all duplicates
    imp_res2 = client.post("/api/v1/deposits/import/hyperliquid", headers=headers, files=files)
    assert imp_res2.status_code == 200
    assert imp_res2.json()["imported_count"] == 0
    assert imp_res2.json()["skipped_duplicates"] == 4
    assert imp_res2.json()["total_amount"] == 0.0

    # List deposits and analytics reflect total
    dep_list = client.get("/api/v1/deposits", headers=headers)
    assert dep_list.status_code == 200
    assert dep_list.json()["count"] == 4
    assert dep_list.json()["total_amount"] == 119.6

    # Withdraw row reduces net total and serializes properly
    withdraw_csv = (
        "time,action,source,destination,accountValueChange,fee\n"
        "11/11/2026 - 10:00:00,withdraw,trading,arbitrum,-19.60 USDC,1 USDC\n"
    )
    w_res = client.post(
        "/api/v1/deposits/import/hyperliquid",
        headers=headers,
        files={"file": ("deposits_and_withdrawals.csv", withdraw_csv, "text/csv")},
    )
    assert w_res.status_code == 200
    assert w_res.json()["imported_count"] == 1
    assert w_res.json()["total_amount"] == -19.6
    assert "fee 1 USDC" in w_res.json()["deposits"][0]["note"]

    dep_list2 = client.get("/api/v1/deposits", headers=headers)
    assert dep_list2.status_code == 200
    assert dep_list2.json()["count"] == 5
    assert dep_list2.json()["total_amount"] == 100.0

    # Missing required columns returns 400
    bad_csv = "time,coin,px\n10/17/2026 - 20:13:44,BTC,50000\n"
    bad_res = client.post(
        "/api/v1/deposits/import/hyperliquid",
        headers=headers,
        files={"file": ("bad.csv", bad_csv, "text/csv")},
    )
    assert bad_res.status_code == 400


def test_multi_accounts_isolation_and_lifecycle():
    import uuid
    suffix = uuid.uuid4().hex[:8]
    reg = client.post("/api/v1/auth/register", json={
        "username": f"multi_{suffix}",
        "email": f"multi_{suffix}@example.com",
        "password": "password123",
    })
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # 1. User automatically gets a default account
    acc_list = client.get("/api/v1/accounts", headers=headers)
    assert acc_list.status_code == 200
    acc_data = acc_list.json()
    assert acc_data["total"] == 1
    acc1 = acc_data["items"][0]
    assert acc1["is_default"] is True

    # Cannot delete the only remaining account
    del_only = client.delete(f"/api/v1/accounts/{acc1['id']}", headers=headers)
    assert del_only.status_code == 400

    # 2. Create a second account (OKX Futures)
    c_res = client.post("/api/v1/accounts", headers=headers, json={
        "name": "OKX Futures",
        "platform": "OKX",
        "account_type": "FUTURES",
        "currency": "USD",
        "color": "#60a5fa",
    })
    assert c_res.status_code == 201
    acc2 = c_res.json()
    assert acc2["name"] == "OKX Futures"
    assert acc2["platform"] == "OKX"

    # 3. Add deposits and trades separately to acc1 and acc2
    d1 = client.post("/api/v1/deposits", headers=headers, json={
        "account_id": acc1["id"],
        "amount": 1000.0,
        "deposit_date": "2026-11-01T10:00:00",
    })
    assert d1.status_code == 201

    d2 = client.post("/api/v1/deposits", headers=headers, json={
        "account_id": acc2["id"],
        "amount": 500.0,
        "deposit_date": "2026-11-02T10:00:00",
    })
    assert d2.status_code == 201

    t1 = client.post("/api/v1/trades", headers=headers, json={
        "account_id": acc1["id"],
        "symbol": "BTC/USDT",
        "market": "CRYPTO",
        "direction": "LONG",
        "status": "CLOSED",
        "entry_price": 100.0,
        "exit_price": 120.0,
        "quantity": 10.0,
        "entry_date": "2026-11-05T10:00:00",
        "exit_date": "2026-11-05T12:00:00",
    })
    assert t1.status_code == 201  # +200 PnL

    t2 = client.post("/api/v1/trades", headers=headers, json={
        "account_id": acc2["id"],
        "symbol": "ETH/USDT",
        "market": "CRYPTO",
        "direction": "SHORT",
        "status": "CLOSED",
        "entry_price": 100.0,
        "exit_price": 110.0,
        "quantity": 5.0,
        "entry_date": "2026-11-06T10:00:00",
        "exit_date": "2026-11-06T12:00:00",
    })
    assert t2.status_code == 201  # -50 PnL

    # 4. Verify filtered trades, deposits, and analytics per account vs combined
    assert client.get(f"/api/v1/trades?account_id={acc1['id']}", headers=headers).json()["total"] == 1
    assert client.get(f"/api/v1/trades?account_id={acc2['id']}", headers=headers).json()["total"] == 1
    assert client.get("/api/v1/trades", headers=headers).json()["total"] == 2

    an_acc1 = client.get(f"/api/v1/analytics?account_id={acc1['id']}", headers=headers).json()
    assert an_acc1["overall_total_pnl"] == 200.0
    assert an_acc1["total_deposits"] == 1000.0
    assert an_acc1["current_balance"] == 1200.0

    an_acc2 = client.get(f"/api/v1/analytics?account_id={acc2['id']}", headers=headers).json()
    assert an_acc2["overall_total_pnl"] == -50.0
    assert an_acc2["total_deposits"] == 500.0
    assert an_acc2["current_balance"] == 450.0

    an_all = client.get("/api/v1/analytics", headers=headers).json()
    assert an_all["overall_total_pnl"] == 150.0
    assert an_all["total_deposits"] == 1500.0
    assert an_all["current_balance"] == 1650.0

    # 5. Verify account list reflects computed stats
    acc_list2 = client.get("/api/v1/accounts", headers=headers).json()["items"]
    by_id = {a["id"]: a for a in acc_list2}
    assert by_id[acc1["id"]]["total_pnl"] == 200.0
    assert by_id[acc2["id"]]["total_pnl"] == -50.0
    assert by_id[acc2["id"]]["current_balance"] == 450.0

    # 6. Delete acc2 transferring data to acc1
    del_acc2 = client.delete(f"/api/v1/accounts/{acc2['id']}?delete_data=false", headers=headers)
    assert del_acc2.status_code == 204

    assert client.get("/api/v1/accounts", headers=headers).json()["total"] == 1
    assert client.get(f"/api/v1/trades?account_id={acc1['id']}", headers=headers).json()["total"] == 2
    assert client.get(f"/api/v1/deposits?account_id={acc1['id']}", headers=headers).json()["count"] == 2


def test_trade_funding_and_pnl_calculation():
    """Verify that funding is calculated directly within a trade and aggregated into analytics/accounts."""
    import uuid
    suffix = uuid.uuid4().hex[:8]
    reg = client.post("/api/v1/auth/register", json={
        "username": f"tradefund_{suffix}",
        "email": f"tradefund_{suffix}@example.com",
        "password": "password123",
    })
    assert reg.status_code == 201
    auth_headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # Add deposit $1000
    dep_res = client.post("/api/v1/deposits", headers=auth_headers, json={"amount": 1000.0})
    assert dep_res.status_code == 201

    # 1. Create a trade open for multiple days with accumulated funding
    # Entry: 100, Exit: 110, Qty: 2.0 -> Gross = +20.0. Fees = 1.0, Funding = -2.50 (paid funding)
    # Expected PnL = 20.0 - 1.0 + (-2.50) = 16.50
    trade_res = client.post("/api/v1/trades", headers=auth_headers, json={
        "symbol": "BTC/USDT",
        "market": "CRYPTO",
        "direction": "LONG",
        "status": "CLOSED",
        "entry_price": 100.0,
        "exit_price": 110.0,
        "quantity": 2.0,
        "fees": 1.0,
        "funding": -2.50,
        "stop_loss": 90.0,
        "entry_date": "2026-11-10T10:00:00",
        "exit_date": "2026-11-13T10:00:00",
    })
    assert trade_res.status_code == 201, trade_res.text
    trade_data = trade_res.json()
    assert trade_data["funding"] == -2.50
    assert trade_data["pnl"] == 16.50
    # Risk = (100 - 90) * 2 = 20. R:R = round(16.5 / 20, 2) = 0.82
    assert trade_data["r_multiple"] == 0.83 or trade_data["r_multiple"] == 0.82
    tid = trade_data["id"]

    # 2. Check analytics
    analytics = client.get("/api/v1/analytics", headers=auth_headers).json()
    assert analytics["overall_trade_pnl"] == 16.50
    assert analytics["overall_funding_pnl"] == -2.50
    assert analytics["overall_total_pnl"] == 16.50
    assert analytics["current_balance"] == 1016.50

    # 3. Check accounts
    accounts = client.get("/api/v1/accounts", headers=auth_headers).json()["items"]
    assert accounts[0]["total_pnl"] == 16.50
    assert accounts[0]["funding_pnl"] == -2.50
    assert accounts[0]["current_balance"] == 1016.50

    # 4. Update trade funding to +3.0 (received funding)
    # New PnL = 20.0 - 1.0 + 3.0 = 22.0
    up_res = client.put(f"/api/v1/trades/{tid}", headers=auth_headers, json={
        "funding": 3.0,
    })
    assert up_res.status_code == 200
    assert up_res.json()["funding"] == 3.0
    assert up_res.json()["pnl"] == 22.0

    # 5. Check analytics after update
    analytics_up = client.get("/api/v1/analytics", headers=auth_headers).json()
    assert analytics_up["overall_trade_pnl"] == 22.00
    assert analytics_up["overall_funding_pnl"] == 3.00
    assert analytics_up["overall_total_pnl"] == 22.00
    assert analytics_up["current_balance"] == 1022.00


def test_pnl_calendar_daily_stats_and_filter():
    res = client.post("/api/v1/auth/login", json={
        "username_or_email": "trader",
        "password": "password123"
    })
    headers = {"Authorization": f"Bearer {res.json()['access_token']}"}

    # 1. Check analytics daily_activity schema has new fields
    analytics = client.get("/api/v1/analytics", headers=headers).json()
    assert "daily_activity" in analytics
    if len(analytics["daily_activity"]) > 0:
        day_item = analytics["daily_activity"][0]
        assert "date" in day_item
        assert "trades_count" in day_item
        assert "total_pnl" in day_item
        assert "winning_trades" in day_item
        assert "losing_trades" in day_item
        assert "win_rate" in day_item
        assert "profit_factor" in day_item

    # 2. Create a trade on a specific date and test ?date=YYYY-MM-DD filter
    trade_res = client.post("/api/v1/trades", headers=headers, json={
        "symbol": "CALENDARDAY/USDT",
        "market": "CRYPTO",
        "direction": "LONG",
        "status": "CLOSED",
        "entry_price": 50.0,
        "exit_price": 60.0,
        "quantity": 10.0,
        "fees": 1.0,
        "pnl": 99.0,
        "entry_date": "2026-12-25T10:00:00",
        "exit_date": "2026-12-25T15:00:00",
        "discipline_rating": 5,
        "followed_rules": True
    })
    assert trade_res.status_code == 201
    tid = trade_res.json()["id"]

    try:
        # Query specifically for 2026-12-25
        date_query_res = client.get("/api/v1/trades?date=2026-12-25", headers=headers)
        assert date_query_res.status_code == 200
        items = date_query_res.json()["items"]
        assert any(t["id"] == tid for t in items)

        # Query for a different date where it shouldn't exist
        empty_query_res = client.get("/api/v1/trades?date=2026-12-26", headers=headers)
        assert empty_query_res.status_code == 200
        assert not any(t["id"] == tid for t in empty_query_res.json()["items"])
    finally:
        client.delete(f"/api/v1/trades/{tid}", headers=headers)


def test_trade_datetime_utc_serialization_and_stability():
    """Verify that trade entry_date and exit_date serialize with UTC 'Z' indicator and don't drift on updates."""
    login_res = client.post("/api/v1/auth/login", json={
        "username_or_email": "trader",
        "password": "password123"
    })
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    create_res = client.post("/api/v1/trades", headers=headers, json={
        "symbol": "TIMECHECK/USDT",
        "market": "CRYPTO",
        "direction": "LONG",
        "status": "CLOSED",
        "entry_price": 2000.0,
        "exit_price": 2100.0,
        "quantity": 1.0,
        "fees": 1.0,
        "entry_date": "2026-11-16T10:37:00Z",
        "exit_date": "2026-11-16T12:00:00Z",
    })
    assert create_res.status_code == 201
    trade_data = create_res.json()
    tid = trade_data["id"]

    try:
        assert trade_data["entry_date"].endswith("Z")
        assert "10:37:00" in trade_data["entry_date"]
        assert trade_data["exit_date"].endswith("Z")
        assert "12:00:00" in trade_data["exit_date"]

        # Fetch trade by ID
        get_res = client.get(f"/api/v1/trades/{tid}", headers=headers)
        assert get_res.status_code == 200
        get_data = get_res.json()
        assert get_data["entry_date"] == trade_data["entry_date"]
        assert get_data["exit_date"] == trade_data["exit_date"]

        # Update price without touching entry_date - date should remain exact
        update_res = client.put(f"/api/v1/trades/{tid}", headers=headers, json={
            "entry_price": 2050.0,
        })
        assert update_res.status_code == 200
        up_data = update_res.json()
        assert up_data["entry_date"] == trade_data["entry_date"]
        assert up_data["exit_date"] == trade_data["exit_date"]

        # Update entry_date explicitly
        update_date_res = client.put(f"/api/v1/trades/{tid}", headers=headers, json={
            "entry_date": "2026-11-16T14:45:00Z",
        })
        assert update_date_res.status_code == 200
        up_date_data = update_date_res.json()
        assert up_date_data["entry_date"].endswith("Z")
        assert "14:45:00" in up_date_data["entry_date"]
    finally:
        client.delete(f"/api/v1/trades/{tid}", headers=headers)


def test_symbol_pair_formatting_and_import_quotes():
    res = client.post("/api/v1/auth/login", json={
        "username_or_email": "trader",
        "password": "password123"
    })
    token = res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Manual create with unformatted symbol 'BTC' -> auto normalized to 'BTC/USDT'
    create_res1 = client.post("/api/v1/trades", headers=headers, json={
        "symbol": "BTC",
        "market": "CRYPTO",
        "direction": "LONG",
        "status": "OPEN",
        "entry_price": 50000.0,
        "quantity": 1.0,
        "entry_date": "2026-11-20T10:00:00Z"
    })
    assert create_res1.status_code == 201
    t1 = create_res1.json()
    assert t1["symbol"] == "BTC/USDT"
    client.delete(f"/api/v1/trades/{t1['id']}", headers=headers)

    # 2. Manual create with 'NVDA (IO)' -> auto normalized to 'NVDA/USDT (IO)'
    create_res2 = client.post("/api/v1/trades", headers=headers, json={
        "symbol": "NVDA (IO)",
        "market": "STOCKS",
        "direction": "LONG",
        "status": "OPEN",
        "entry_price": 140.0,
        "quantity": 10.0,
        "entry_date": "2026-11-20T10:00:00Z"
    })
    assert create_res2.status_code == 201
    t2 = create_res2.json()
    assert t2["symbol"] == "NVDA/USDT (IO)"
    client.delete(f"/api/v1/trades/{t2['id']}", headers=headers)

    # 3. Hyperliquid import with quote=USDC
    sample_csv = (
        "time,coin,dir,px,sz,ntl,fee,closedPnl\n"
        "01/18/2026 - 10:00:00,BTC,Open Long,60000.0,0.5,30000.0,0.05,-0.05\n"
        "01/18/2026 - 11:00:00,BTC,Close Long,61000.0,0.5,30500.0,0.05,499.95\n"
        "01/18/2026 - 12:00:00,NVDA (IO),Open Long,130.0,5.0,650.0,0.05,-0.05\n"
        "01/18/2026 - 13:00:00,NVDA (IO),Close Long,135.0,5.0,675.0,0.05,24.95\n"
    )
    files = {"file": ("trade_history.csv", sample_csv, "text/csv")}
    preview_res = client.post("/api/v1/trades/import/hyperliquid/preview?quote=USDC", headers=headers, files=files)
    assert preview_res.status_code == 200
    pdata = preview_res.json()
    assert pdata["total_parsed"] == 2
    assert pdata["items"][0]["symbol"] == "BTC/USDC"
    assert pdata["items"][1]["symbol"] == "NVDA/USDC (IO)"


def test_hyperliquid_import_timezone_conversion():
    """Verify Hyperliquid trades and deposits CSV timestamps convert from source timezone to UTC."""
    res = client.post("/api/v1/auth/login", json={
        "username_or_email": "trader",
        "password": "password123"
    })
    token = res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Winter time (Europe/Kyiv = UTC+2): 01/15/2026 01:10:00 -> 2026-01-14T23:10:00Z (previous day!)
    # Summer DST (Europe/Kyiv = UTC+3): 07/15/2026 10:00:00 -> 2026-07-15T07:00:00Z
    sample_csv = (
        "time,coin,dir,px,sz,ntl,fee,closedPnl\n"
        "01/15/2026 - 01:10:00,TZTEST,Open Long,100.0,1.0,100.0,0.05,-0.05\n"
        "01/15/2026 - 02:30:00,TZTEST,Close Long,110.0,1.0,110.0,0.05,9.90\n"
        "07/15/2026 - 10:00:00,TZSUMMER,Open Short,200.0,1.0,200.0,0.05,-0.05\n"
        "07/15/2026 - 11:30:00,TZSUMMER,Close Short,190.0,1.0,190.0,0.05,9.90\n"
    )
    files = {"file": ("trade_history.csv", sample_csv, "text/csv")}

    # Invalid timezone should fail cleanly with 400
    bad_res = client.post(
        "/api/v1/trades/import/hyperliquid/preview?timezone=Invalid/Zone",
        headers=headers,
        files=files,
    )
    assert bad_res.status_code == 400

    # Valid IANA timezone (Europe/Kyiv)
    preview_res = client.post(
        "/api/v1/trades/import/hyperliquid/preview?timezone=Europe/Kyiv",
        headers=headers,
        files=files,
    )
    assert preview_res.status_code == 200
    items = preview_res.json()["items"]
    assert len(items) == 2
    assert items[0]["entry_date"] == "2026-01-14T23:10:00Z"
    assert items[0]["exit_date"] == "2026-01-15T00:30:00Z"
    assert items[1]["entry_date"] == "2026-07-15T07:00:00Z"
    assert items[1]["exit_date"] == "2026-07-15T08:30:00Z"

    # Commit with explicit non-UTC offset should also normalize to UTC
    commit_payload = {
        "trades": [
            {
                "symbol": items[0]["symbol"],
                "market": items[0]["market"],
                "direction": items[0]["direction"],
                "status": items[0]["status"],
                "entry_date": "2026-01-15T01:10:00+02:00",
                "exit_date": "2026-01-15T02:30:00+02:00",
                "entry_price": items[0]["entry_price"],
                "exit_price": items[0]["exit_price"],
                "quantity": items[0]["quantity"],
                "fees": items[0]["fees"],
                "pnl": items[0]["pnl"],
                "pnl_percentage": items[0]["pnl_percentage"],
            }
        ]
    }
    commit_res = client.post("/api/v1/trades/import/commit", headers=headers, json=commit_payload)
    assert commit_res.status_code == 200
    created = commit_res.json()["trades"]
    assert len(created) == 1
    assert created[0]["entry_date"] == "2026-01-14T23:10:00Z"
    assert created[0]["exit_date"] == "2026-01-15T00:30:00Z"
    client.delete(f"/api/v1/trades/{created[0]['id']}", headers=headers)

    # Deposits preview with Europe/Kyiv timezone
    dep_csv = (
        "time,action,accountValueChange,fee,source,destination\n"
        "01/15/2026 - 01:15:00,deposit,250 USDC,0,,Hyperliquid\n"
    )
    dep_files = {"file": ("deposits_and_withdrawals.csv", dep_csv, "text/csv")}
    dep_preview = client.post(
        "/api/v1/deposits/import/hyperliquid/preview?timezone=Europe/Kyiv",
        headers=headers,
        files=dep_files,
    )
    assert dep_preview.status_code == 200
    dep_items = dep_preview.json()["items"]
    assert len(dep_items) == 1
    assert dep_items[0]["deposit_date"] == "2026-01-14T23:15:00Z"


def test_error_codes_and_backward_compatibility():
    # 1. Invalid credentials returns both code and backward-compatible detail
    bad_login = client.post("/api/v1/auth/login", json={
        "username_or_email": "nonexistent_user_xyz",
        "password": "wrong_password",
    })
    assert bad_login.status_code == 401
    bad_login_body = bad_login.json()
    assert bad_login_body["code"] == "AUTH_INVALID_CREDENTIALS"
    assert isinstance(bad_login_body["detail"], str) and bad_login_body["detail"]

    # 2. Unauthorized returns AUTH_UNAUTHORIZED + detail
    unauth = client.get("/api/v1/trades")
    assert unauth.status_code == 401

    # Authenticate as demo trader
    login_res = client.post("/api/v1/auth/login", json={
        "username_or_email": "trader",
        "password": "password123",
    })
    assert login_res.status_code == 200
    headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

    # 3. Not found returns TRADE_NOT_FOUND + detail
    not_found = client.get("/api/v1/trades/999999999", headers=headers)
    assert not_found.status_code == 404
    nf_body = not_found.json()
    assert nf_body["code"] == "TRADE_NOT_FOUND"
    assert isinstance(nf_body["detail"], str) and nf_body["detail"]

    # 4. Invalid month format returns INVALID_MONTH_FORMAT + detail
    bad_month = client.get("/api/v1/analytics?month=invalid", headers=headers)
    assert bad_month.status_code == 400
    bm_body = bad_month.json()
    assert bm_body["code"] == "INVALID_MONTH_FORMAT"
    assert isinstance(bm_body["detail"], str) and bm_body["detail"]

    # 5. CSV import with invalid timezone returns code + detail + params
    csv_data = "time,coin,dir,px,sz,fee,closedPnl\n01/15/2026 - 01:10:00,BTC,Open Long,90000,0.1,1,0\n"
    bad_tz = client.post(
        "/api/v1/trades/import/hyperliquid/preview?timezone=Invalid/Zone",
        headers=headers,
        files={"file": ("trades.csv", csv_data, "text/csv")},
    )
    assert bad_tz.status_code == 400
    tz_body = bad_tz.json()
    assert tz_body["code"] == "IMPORT_CSV_INVALID_TIMEZONE"
    assert tz_body["params"] == {"timezone": "Invalid/Zone"}
    assert "Invalid/Zone" in tz_body["detail"]


def test_planned_trade_lifecycle():
    import uuid
    suffix = uuid.uuid4().hex[:8]
    reg = client.post("/api/v1/auth/register", json={
        "username": f"planned_{suffix}",
        "email": f"planned_{suffix}@example.com",
        "password": "password123",
    })
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # 1. Create a PLANNED (limit order) trade
    create_res = client.post("/api/v1/trades", headers=headers, json={
        "symbol": "BTC/USDT",
        "market": "CRYPTO",
        "direction": "LONG",
        "status": "PLANNED",
        "entry_price": 62000.0,
        "exit_price": 65000.0,  # Should be ignored while PLANNED
        "quantity": 0.5,
        "stop_loss": 60000.0,
        "take_profit": 66000.0,
        "entry_date": "2026-12-16T10:00:00Z",
        "setup_notes": "Limit order at demand zone",
    })
    assert create_res.status_code == 201, create_res.text
    planned = create_res.json()
    assert planned["status"] == "PLANNED"
    assert planned["exit_price"] is None
    assert planned["exit_date"] is None
    assert planned["pnl"] == 0.0
    assert planned["pnl_percentage"] == 0.0
    assert planned["r_multiple"] is None

    # 2. Filter by status=PLANNED
    filtered = client.get("/api/v1/trades?status=PLANNED", headers=headers)
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 1
    assert filtered.json()["items"][0]["id"] == planned["id"]

    # 3. PLANNED trade is excluded from analytics open_trades and total_pnl
    analytics = client.get("/api/v1/analytics", headers=headers).json()
    assert analytics["summary"]["open_trades"] == 0
    assert analytics["summary"]["total_trades"] == 0
    assert analytics["overall_total_pnl"] == 0.0

    # 4. Transition PLANNED -> OPEN -> CLOSED
    open_res = client.put(f"/api/v1/trades/{planned['id']}", headers=headers, json={
        "status": "OPEN",
    })
    assert open_res.status_code == 200
    assert open_res.json()["status"] == "OPEN"

    close_res = client.put(f"/api/v1/trades/{planned['id']}", headers=headers, json={
        "status": "CLOSED",
        "exit_price": 66000.0,
        "exit_date": "2026-12-16T15:00:00Z",
    })
    assert close_res.status_code == 200
    closed = close_res.json()
    assert closed["status"] == "CLOSED"
    assert closed["pnl"] == 2000.0





