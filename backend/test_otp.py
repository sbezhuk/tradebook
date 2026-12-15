import time
import pytest
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from app.main import app
from app.core.database import SessionLocal
from app.models.otp import OTPCode
from app.models.user import User
from app.services.email_service import hash_otp_code

client = TestClient(app)

def test_registration_otp_flow():
    email = "new_trader@example.com"
    username = "new_trader"
    password = "secure_password_123"

    # Step 1: Send OTP for registration
    send_res = client.post("/api/v1/auth/register/send-otp", json={
        "email": email,
        "username": username,
        "password": password
    })
    assert send_res.status_code == 200
    data = send_res.json()
    assert data["email"] == email
    assert "Код підтвердження" in data["message"]

    # Retrieve the generated OTP from database
    db = SessionLocal()
    otp_record = db.query(OTPCode).filter(
        OTPCode.email == email,
        OTPCode.purpose == "registration",
        OTPCode.is_used == False
    ).first()
    assert otp_record is not None
    db.close()

    # Step 2: Attempt registration with an invalid code
    bad_res = client.post("/api/v1/auth/register", json={
        "email": email,
        "username": username,
        "password": password,
        "otp_code": "000000"
    })
    assert bad_res.status_code == 400
    assert "Invalid verification code" in bad_res.json()["detail"]
    assert bad_res.json()["code"] == "OTP_INVALID"

    # We need the real 6-digit code for this test. We can compute which 6-digit code matches the hash:
    real_code = None
    for c in range(100000, 1000000):
        if hash_otp_code(str(c), email) == otp_record.code_hash:
            real_code = str(c)
            break
    assert real_code is not None

    # Step 3: Register with the correct code
    good_res = client.post("/api/v1/auth/register", json={
        "email": email,
        "username": username,
        "password": password,
        "otp_code": real_code
    })
    assert good_res.status_code == 201
    auth_data = good_res.json()
    assert "access_token" in auth_data
    assert auth_data["user"]["username"] == username
    assert auth_data["user"]["email"] == email

    # Step 4: Reusing the same code must fail
    reuse_res = client.post("/api/v1/auth/register", json={
        "email": "another@example.com",
        "username": "another_user",
        "password": password,
        "otp_code": real_code
    })
    assert reuse_res.status_code == 400


def test_registration_otp_rate_limiting():
    email = "fast_clicker@example.com"
    username = "fast_clicker"
    password = "password123"

    # First request
    res1 = client.post("/api/v1/auth/register/send-otp", json={
        "email": email,
        "username": username,
        "password": password
    })
    assert res1.status_code == 200

    # Immediate second request should be throttled (429)
    res2 = client.post("/api/v1/auth/register/send-otp", json={
        "email": email,
        "username": username,
        "password": password
    })
    assert res2.status_code == 429
    assert "Please wait" in res2.json()["detail"]
    assert res2.json()["code"] == "OTP_RATE_LIMITED"


def test_login_otp_flow():
    # User was created in test_registration_otp_flow: new_trader / secure_password_123
    # Step 1: Login with valid credentials initiates OTP
    login_res = client.post("/api/v1/auth/login", json={
        "username_or_email": "new_trader",
        "password": "secure_password_123"
    })
    assert login_res.status_code == 200
    login_data = login_res.json()
    assert login_data.get("otp_required") is True
    temp_token = login_data["temp_token"]
    assert "email_masked" in login_data

    # Step 2: Retrieve the login OTP from DB
    db = SessionLocal()
    otp_record = db.query(OTPCode).filter(
        OTPCode.email == "new_trader@example.com",
        OTPCode.purpose == "login",
        OTPCode.is_used == False
    ).order_by(OTPCode.created_at.desc()).first()
    assert otp_record is not None
    db.close()

    # Step 3: Verify with invalid OTP code
    bad_verify = client.post("/api/v1/auth/login/verify-otp", json={
        "temp_token": temp_token,
        "otp_code": "111111"
    })
    assert bad_verify.status_code == 400
    assert "Invalid verification code" in bad_verify.json()["detail"]
    assert bad_verify.json()["code"] == "OTP_INVALID"

    # Find the real code
    real_code = None
    for c in range(100000, 1000000):
        if hash_otp_code(str(c), "new_trader@example.com") == otp_record.code_hash:
            real_code = str(c)
            break
    assert real_code is not None

    # Step 4: Verify with correct OTP code
    good_verify = client.post("/api/v1/auth/login/verify-otp", json={
        "temp_token": temp_token,
        "otp_code": real_code
    })
    assert good_verify.status_code == 200
    token_data = good_verify.json()
    assert "access_token" in token_data
    assert token_data["user"]["username"] == "new_trader"


def test_demo_login_bypasses_otp():
    res = client.post("/api/v1/auth/login", json={
        "username_or_email": "trader",
        "password": "password123"
    })
    assert res.status_code == 200
    data = res.json()
    assert "access_token" in data
    assert data.get("otp_required") is not True
    assert data["user"]["username"] == "trader"


def test_expired_otp_rejected():
    email = "expired_user@example.com"
    send_res = client.post("/api/v1/auth/register/send-otp", json={
        "email": email,
        "username": "expired_user",
        "password": "password123"
    })
    assert send_res.status_code == 200

    # Manually expire the code in DB
    db = SessionLocal()
    otp_record = db.query(OTPCode).filter(
        OTPCode.email == email,
        OTPCode.purpose == "registration"
    ).first()
    assert otp_record is not None
    otp_record.expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
    db.commit()
    db.close()

    res = client.post("/api/v1/auth/register", json={
        "email": email,
        "username": "expired_user",
        "password": "password123",
        "otp_code": "123456"
    })
    assert res.status_code == 400
    assert "expired" in res.json()["detail"]
    assert res.json()["code"] == "OTP_EXPIRED"


def test_max_attempts_exceeded():
    email = "brute_force_tester@example.com"
    send_res = client.post("/api/v1/auth/register/send-otp", json={
        "email": email,
        "username": "brute_user",
        "password": "password123"
    })
    assert send_res.status_code == 200

    # Send 5 incorrect attempts
    for i in range(5):
        res = client.post("/api/v1/auth/register", json={
            "email": email,
            "username": "brute_user",
            "password": "password123",
            "otp_code": "000000"
        })
        assert res.status_code == 400

    # 6th attempt should state limit exceeded
    res6 = client.post("/api/v1/auth/register", json={
        "email": email,
        "username": "brute_user",
        "password": "password123",
        "otp_code": "000000"
    })
    assert res6.status_code == 400
    assert "Too many invalid attempts" in res6.json()["detail"]
    assert res6.json()["code"] == "OTP_MAX_ATTEMPTS"


def test_demo_review_default_otp_only_for_review_account():
    from app.core.security import get_password_hash

    db = SessionLocal()
    review_user = db.query(User).filter(User.username == "demo_review").first()
    if not review_user:
        review_user = User(
            email="demo_review@tradebook.app",
            username="demo_review",
            hashed_password=get_password_hash("!Password1"),
        )
        db.add(review_user)
    other_user = db.query(User).filter(User.username == "regular_otp_user").first()
    if not other_user:
        other_user = User(
            email="regular_otp_user@example.com",
            username="regular_otp_user",
            hashed_password=get_password_hash("!Password1"),
        )
        db.add(other_user)
    db.commit()
    db.close()

    # Wrong OTP must be rejected for demo_review
    login_res = client.post("/api/v1/auth/login", json={
        "username_or_email": "demo_review",
        "password": "!Password1"
    })
    assert login_res.status_code == 200
    login_data = login_res.json()
    assert login_data["otp_required"] is True
    temp_token = login_data["temp_token"]

    bad_verify = client.post("/api/v1/auth/login/verify-otp", json={
        "temp_token": temp_token,
        "otp_code": "654321"
    })
    assert bad_verify.status_code == 400

    # Default OTP 123456 succeeds for demo_review
    good_verify = client.post("/api/v1/auth/login/verify-otp", json={
        "temp_token": temp_token,
        "otp_code": "123456"
    })
    assert good_verify.status_code == 200
    assert "access_token" in good_verify.json()
    assert good_verify.json()["user"]["username"] == "demo_review"

    # Direct login with otp_code=123456 also succeeds for demo_review
    direct_res = client.post("/api/v1/auth/login", json={
        "username_or_email": "demo_review",
        "password": "!Password1",
        "otp_code": "123456"
    })
    assert direct_res.status_code == 200
    assert "access_token" in direct_res.json()

    # Other users must NOT accept 123456 as a default OTP
    other_direct = client.post("/api/v1/auth/login", json={
        "username_or_email": "regular_otp_user",
        "password": "!Password1",
        "otp_code": "123456"
    })
    assert other_direct.status_code == 400


