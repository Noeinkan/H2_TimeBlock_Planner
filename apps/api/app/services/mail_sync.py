"""Gmail and Outlook OAuth plus read-only message listing.

Refresh tokens stay in the database. Client secrets stay in the environment.
"""

from __future__ import annotations

from urllib.parse import urlencode

import httpx

from app.config import Settings

GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly"
GRAPH_SCOPES = "offline_access https://graph.microsoft.com/Mail.Read https://graph.microsoft.com/User.Read"


class MailNotConfigured(Exception):
    pass


class MailAPIError(Exception):
    pass


def gmail_configured(settings: Settings) -> bool:
    return bool(
        settings.google_client_id
        and settings.google_client_secret
        and settings.google_redirect_uri
    )


def outlook_configured(settings: Settings) -> bool:
    return bool(
        settings.ms_client_id and settings.ms_client_secret and settings.ms_redirect_uri
    )


def gmail_authorize_url(state: str, settings: Settings) -> str:
    if not gmail_configured(settings):
        raise MailNotConfigured("Gmail is not connected")
    query = urlencode(
        {
            "client_id": settings.google_client_id,
            "redirect_uri": settings.google_redirect_uri,
            "response_type": "code",
            "scope": GMAIL_SCOPE,
            "access_type": "offline",
            "prompt": "consent",
            "state": state,
        }
    )
    return f"https://accounts.google.com/o/oauth2/v2/auth?{query}"


def outlook_authorize_url(state: str, settings: Settings) -> str:
    if not outlook_configured(settings):
        raise MailNotConfigured("Outlook is not connected")
    tenant = settings.ms_tenant or "common"
    query = urlencode(
        {
            "client_id": settings.ms_client_id,
            "redirect_uri": settings.ms_redirect_uri,
            "response_type": "code",
            "response_mode": "query",
            "scope": GRAPH_SCOPES,
            "state": state,
            "prompt": "consent",
        }
    )
    return f"https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize?{query}"


def _post_form(url: str, data: dict) -> dict:
    try:
        response = httpx.post(url, data=data, timeout=20.0)
    except httpx.HTTPError as exc:
        raise MailAPIError("Mail provider is unreachable") from exc
    if response.status_code >= 400:
        raise MailAPIError("Mail provider rejected the connection")
    try:
        body = response.json()
    except ValueError as exc:
        raise MailAPIError("Mail provider returned an unreadable response") from exc
    return body if isinstance(body, dict) else {}


def exchange_gmail_code(code: str, settings: Settings) -> dict:
    body = _post_form(
        "https://oauth2.googleapis.com/token",
        {
            "code": code,
            "client_id": settings.google_client_id,
            "client_secret": settings.google_client_secret,
            "redirect_uri": settings.google_redirect_uri,
            "grant_type": "authorization_code",
        },
    )
    if not body.get("refresh_token") and not body.get("access_token"):
        raise MailAPIError("Gmail did not return a token")
    return body


def refresh_gmail_access(refresh_token: str, settings: Settings) -> str:
    body = _post_form(
        "https://oauth2.googleapis.com/token",
        {
            "client_id": settings.google_client_id,
            "client_secret": settings.google_client_secret,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        },
    )
    token = body.get("access_token")
    if not token:
        raise MailAPIError("Gmail did not refresh the session")
    return str(token)


def gmail_profile_email(access_token: str) -> str:
    try:
        response = httpx.get(
            "https://gmail.googleapis.com/gmail/v1/users/me/profile",
            headers={"Authorization": f"Bearer {access_token}"},
            timeout=20.0,
        )
    except httpx.HTTPError as exc:
        raise MailAPIError("Gmail is unreachable") from exc
    if response.status_code >= 400:
        return ""
    return str((response.json() or {}).get("emailAddress") or "")


def list_gmail_messages(access_token: str, query: str) -> list[dict]:
    try:
        listed = httpx.get(
            "https://gmail.googleapis.com/gmail/v1/users/me/messages",
            headers={"Authorization": f"Bearer {access_token}"},
            params={"q": query or "is:starred", "maxResults": 20},
            timeout=20.0,
        )
    except httpx.HTTPError as exc:
        raise MailAPIError("Gmail is unreachable") from exc
    if listed.status_code >= 400:
        raise MailAPIError("Gmail could not list messages")
    ids = [row.get("id") for row in (listed.json() or {}).get("messages") or [] if row.get("id")]
    messages: list[dict] = []
    for message_id in ids:
        try:
            detail = httpx.get(
                f"https://gmail.googleapis.com/gmail/v1/users/me/messages/{message_id}",
                headers={"Authorization": f"Bearer {access_token}"},
                params={"format": "metadata", "metadataHeaders": ["Subject", "From"]},
                timeout=20.0,
            )
        except httpx.HTTPError:
            continue
        if detail.status_code >= 400:
            continue
        payload = detail.json() or {}
        headers = {
            (item.get("name") or "").lower(): item.get("value") or ""
            for item in (payload.get("payload") or {}).get("headers") or []
        }
        messages.append(
            {
                "id": message_id,
                "subject": headers.get("subject") or "(no subject)",
                "sender": headers.get("from") or "",
                "url": f"https://mail.google.com/mail/u/0/#all/{message_id}",
            }
        )
    return messages


def exchange_outlook_code(code: str, settings: Settings) -> dict:
    tenant = settings.ms_tenant or "common"
    body = _post_form(
        f"https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token",
        {
            "client_id": settings.ms_client_id,
            "client_secret": settings.ms_client_secret,
            "code": code,
            "redirect_uri": settings.ms_redirect_uri,
            "grant_type": "authorization_code",
            "scope": GRAPH_SCOPES,
        },
    )
    if not body.get("refresh_token") and not body.get("access_token"):
        raise MailAPIError("Outlook did not return a token")
    return body


def refresh_outlook_access(refresh_token: str, settings: Settings) -> str:
    tenant = settings.ms_tenant or "common"
    body = _post_form(
        f"https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token",
        {
            "client_id": settings.ms_client_id,
            "client_secret": settings.ms_client_secret,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
            "scope": GRAPH_SCOPES,
        },
    )
    token = body.get("access_token")
    if not token:
        raise MailAPIError("Outlook did not refresh the session")
    return str(token)


def outlook_profile_email(access_token: str) -> str:
    try:
        response = httpx.get(
            "https://graph.microsoft.com/v1.0/me",
            headers={"Authorization": f"Bearer {access_token}"},
            params={"$select": "mail,userPrincipalName"},
            timeout=20.0,
        )
    except httpx.HTTPError as exc:
        raise MailAPIError("Outlook is unreachable") from exc
    if response.status_code >= 400:
        return ""
    body = response.json() or {}
    return str(body.get("mail") or body.get("userPrincipalName") or "")


def list_outlook_messages(access_token: str, mode: str) -> list[dict]:
    headers = {"Authorization": f"Bearer {access_token}"}
    params: dict[str, str] = {
        "$top": "20",
        "$select": "id,subject,from,webLink",
    }
    if (mode or "flagged").strip().lower() == "flagged":
        params["$filter"] = "flag/flagStatus eq 'flagged'"
    else:
        headers["ConsistencyLevel"] = "eventual"
        params["$search"] = f'"{mode}"'
    try:
        response = httpx.get(
            "https://graph.microsoft.com/v1.0/me/messages",
            headers=headers,
            params=params,
            timeout=20.0,
        )
    except httpx.HTTPError as exc:
        raise MailAPIError("Outlook is unreachable") from exc
    if response.status_code >= 400:
        raise MailAPIError("Outlook could not list messages")
    messages = []
    for row in (response.json() or {}).get("value") or []:
        sender = ((row.get("from") or {}).get("emailAddress") or {}).get("address") or ""
        name = ((row.get("from") or {}).get("emailAddress") or {}).get("name") or ""
        messages.append(
            {
                "id": row.get("id") or "",
                "subject": row.get("subject") or "(no subject)",
                "sender": name or sender,
                "url": row.get("webLink") or "",
            }
        )
    return [message for message in messages if message["id"]]
