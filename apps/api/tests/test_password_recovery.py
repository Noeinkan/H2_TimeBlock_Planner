from datetime import UTC, datetime, timedelta
from unittest.mock import MagicMock
from urllib.parse import parse_qs, urlsplit

import pytest
from pydantic import SecretStr
from sqlalchemy import update
from sqlmodel import Session, select

from app.models import PasswordReset
from app.routers import password_recovery
from tests.conftest import TEST_PASSWORD, TEST_USER, login

RECOVERY = "/api/auth/password-recovery"
NEW_PASSWORD = "test-pass12!"


@pytest.fixture()
def deliveries(settings, monkeypatch):
    monkeypatch.setattr(settings, "recovery_email", "owner@example.com")
    monkeypatch.setattr(settings, "recovery_origin", "https://planner.example.com")
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.com")
    monkeypatch.setattr(settings, "smtp_user", "mailer")
    monkeypatch.setattr(settings, "smtp_pass", SecretStr("test-only"))
    monkeypatch.setattr(settings, "email_from", "planner@example.com")
    messages = []
    monkeypatch.setattr(
        password_recovery,
        "send_email",
        lambda config, subject, body: messages.append((config.recovery_email, subject, body)),
    )
    return messages


def get_token(deliveries):
    link = next(line for line in deliveries[-1][2].splitlines() if line.startswith("https://"))
    assert urlsplit(link).netloc == "planner.example.com"
    return parse_qs(urlsplit(link).fragment)["reset-password"][0]


def test_disabled_without_authenticated_email(client):
    assert client.get(RECOVERY).json() == {"enabled": False}
    assert client.post(RECOVERY, json={"username": TEST_USER}).status_code == 503


def test_reset_is_single_recipient_single_use_and_revokes_sessions(client, engine, deliveries):
    assert client.get(RECOVERY).json() == {"enabled": True}
    assert login(client).status_code == 204
    previous_cookie = client.cookies.get("session_id")

    unknown = client.post(RECOVERY, json={"username": "unknown"})
    assert unknown.status_code == 204
    assert not deliveries
    requested = client.post(RECOVERY, json={"username": TEST_USER, "email": "other@example.com"})
    assert requested.status_code == unknown.status_code and requested.content == unknown.content
    assert deliveries[-1][0] == "owner@example.com"
    token = get_token(deliveries)
    with Session(engine) as session:
        reset = session.exec(select(PasswordReset)).one()
        assert reset.digest != token
        assert len(reset.digest) == 64

    assert client.post(RECOVERY, json={"username": TEST_USER}).status_code == 204
    assert len(deliveries) == 1
    data = {"token": token, "new_password": NEW_PASSWORD}
    too_short = client.post(
        f"{RECOVERY}/complete", json={**data, "new_password": NEW_PASSWORD[:-1]}
    )
    assert too_short.status_code == 400
    assert "at least 12 characters" in too_short.json()["detail"]
    assert client.post(f"{RECOVERY}/complete", json=data).status_code == 204
    assert (
        client.get("/api/auth/me", headers={"Cookie": f"session_id={previous_cookie}"}).status_code
        == 401
    )
    assert client.post(f"{RECOVERY}/complete", json=data).status_code == 400
    assert login(client, password=TEST_PASSWORD).status_code == 401
    assert login(client, password=NEW_PASSWORD).status_code == 204
    assert len(deliveries) == 2 and "was changed" in deliveries[-1][1]
    assert NEW_PASSWORD not in deliveries[-1][2]


def test_expired_link_cannot_be_used_and_is_replaced(client, engine, deliveries):
    assert client.post(RECOVERY, json={"username": TEST_USER}).status_code == 204
    token = get_token(deliveries)
    with Session(engine) as session:
        session.execute(
            update(PasswordReset).values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
        )
        session.commit()
    data = {"token": token, "new_password": NEW_PASSWORD}
    assert client.post(f"{RECOVERY}/complete", json=data).status_code == 400
    assert client.post(RECOVERY, json={"username": TEST_USER}).status_code == 204
    assert get_token(deliveries) != token


def test_normal_password_change_invalidates_reset_and_sends_alert(client, deliveries):
    assert login(client).status_code == 204
    assert client.post(RECOVERY, json={"username": TEST_USER}).status_code == 204
    token = get_token(deliveries)
    assert (
        client.post(
            "/api/auth/password",
            json={
                "current_password": TEST_PASSWORD,
                "new_password": NEW_PASSWORD,
            },
        ).status_code
        == 204
    )
    assert "was changed" in deliveries[-1][1]
    assert (
        client.post(
            f"{RECOVERY}/complete",
            json={
                "token": token,
                "new_password": "some-other-password",
            },
        ).status_code
        == 400
    )

@pytest.mark.parametrize("port", [465, 587])
def test_smtp_uses_tls_and_only_the_owner(settings, monkeypatch, port):
    settings.smtp_host = "smtp.example.com"
    settings.smtp_port = port
    settings.smtp_user = "mailer"
    settings.smtp_pass = SecretStr("test-only")
    settings.email_from = "planner@example.com"
    settings.recovery_email = "owner@example.com"
    transport = MagicMock()
    connection = transport.return_value
    client_class = "SMTP_SSL" if port == 465 else "SMTP"
    monkeypatch.setattr(password_recovery.smtplib, client_class, transport)

    password_recovery.send_email(settings, "TimeBlock notification", "Example alert")

    assert transport.call_args.args == ("smtp.example.com", port)
    expected_calls = ["login", "send_message"]
    if port == 465:
        assert transport.call_args.kwargs["context"].check_hostname
    else:
        assert connection.starttls.call_args.kwargs["context"].check_hostname
        expected_calls.insert(0, "starttls")
    assert [call[0] for call in connection.method_calls] == expected_calls
    assert connection.send_message.call_args.kwargs["to_addrs"] == ["owner@example.com"]
