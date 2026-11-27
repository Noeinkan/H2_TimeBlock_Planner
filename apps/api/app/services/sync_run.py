"""Apply pull and push against the database. Network calls are injected."""

from __future__ import annotations

import json
from datetime import timedelta

from sqlmodel import Session, select

from app.config import Settings
from app.models import (
    Block,
    BlockStatus,
    CaptureInboxItem,
    Day,
    SyncAccount,
    SyncCursor,
    SyncOAuthState,
    SyncOutbox,
    User,
)
from app.services.shutdown import get_or_create_day
from app.services.sync_logic import apply_linear_pull, apply_mail_pull, plan_linear_push
from app.timeutils import london_date_str, to_london, utc_now

EARLIEST = "2000-01-01T00:00:00.000Z"


def _cursor(session: Session, user_id: int, provider: str) -> SyncCursor:
    row = session.exec(
        select(SyncCursor).where(
            SyncCursor.user_id == user_id, SyncCursor.provider == provider
        )
    ).first()
    if row:
        return row
    row = SyncCursor(user_id=user_id, provider=provider, cursor="")
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def _account(session: Session, user_id: int, provider: str) -> SyncAccount | None:
    return session.exec(
        select(SyncAccount).where(
            SyncAccount.user_id == user_id, SyncAccount.provider == provider
        )
    ).first()


def push_pending(session: Session, user_id: int) -> int:
    rows = session.exec(select(SyncOutbox).where(SyncOutbox.user_id == user_id)).all()
    return len(rows)


def provider_status(session: Session, user: User, settings: Settings) -> list[dict]:
    from app.services.mail_sync import gmail_configured, outlook_configured

    gmail = _account(session, user.id, "gmail")
    outlook = _account(session, user.id, "outlook")
    return [
        {
            "id": "linear",
            "label": "Linear",
            "configured": bool((settings.linear_api_key or "").strip()),
            "connected": bool((settings.linear_api_key or "").strip()),
            "mode": "two-way",
        },
        {
            "id": "gmail",
            "label": "Gmail",
            "configured": gmail_configured(settings),
            "connected": bool(gmail and gmail.refresh_token),
            "mode": "pull",
        },
        {
            "id": "outlook",
            "label": "Outlook",
            "configured": outlook_configured(settings),
            "connected": bool(outlook and outlook.refresh_token),
            "mode": "pull",
        },
    ]


def last_synced_at(session: Session, user_id: int):
    rows = session.exec(select(SyncCursor).where(SyncCursor.user_id == user_id)).all()
    stamps = [row.last_synced_at for row in rows if row.last_synced_at]
    return max(stamps) if stamps else None


def _user_blocks(session: Session, user_id: int) -> list[Block]:
    return list(
        session.exec(
            select(Block).join(Day).where(Day.user_id == user_id)
        ).all()
    )


def _user_inbox(session: Session, user_id: int) -> list[CaptureInboxItem]:
    return list(
        session.exec(
            select(CaptureInboxItem).join(Day).where(Day.user_id == user_id)
        ).all()
    )


def _known_mail_ids(items: list[CaptureInboxItem], provider: str) -> set[str]:
    return {
        item.external_id
        for item in items
        if item.external_provider == provider and item.external_id
    }


def pull_all(session: Session, user: User, settings: Settings) -> list[str]:
    notes: list[str] = []
    notes.extend(_pull_linear(session, user, settings))
    notes.extend(_pull_mail(session, user, settings, "gmail"))
    notes.extend(_pull_mail(session, user, settings, "outlook"))
    if not notes:
        notes.append("Nothing new to pull.")
    return notes


def _pull_linear(session: Session, user: User, settings: Settings) -> list[str]:
    if not (settings.linear_api_key or "").strip():
        return ["Linear not connected — skipped."]
    from app.services.linear import LinearAPIError, LinearNotConfigured, fetch_updated_assigned

    cursor = _cursor(session, user.id, "linear")
    since = cursor.cursor or EARLIEST
    try:
        raw = fetch_updated_assigned(since, settings)
    except LinearNotConfigured:
        return ["Linear not connected — skipped."]
    except LinearAPIError as exc:
        return [f"Linear: {exc}"]

    blocks = _user_blocks(session, user.id)
    inbox = _user_inbox(session, user.id)
    block_rows = [
        {
            "id": block.id,
            "linear_issue_id": block.linear_issue_id,
            "linear_identifier": block.linear_identifier,
            "title": block.title,
            "status": block.status.value if hasattr(block.status, "value") else str(block.status),
            "linear_dirty": bool(block.linear_dirty),
        }
        for block in blocks
    ]
    inbox_rows = [
        {
            "id": item.id,
            "external_provider": item.external_provider or "linear",
            "external_id": item.external_id,
            "text": item.text,
            "triaged": item.triaged_at is not None,
            "external_url": item.external_url,
        }
        for item in inbox
        if (item.external_provider or "") in ("", "linear")
    ]
    # Only pass linear-tagged or untagged rows that already have an external id,
    # plus we still want updates. Untagged manual inbox items have no external id
    # and are ignored by apply_linear_pull.
    result = apply_linear_pull(raw, block_rows, [row for row in inbox_rows if row["external_id"]])
    by_block = {block.id: block for block in blocks}
    for row in result["blocks"]:
        if not row.get("touched"):
            continue
        block = by_block.get(row["id"])
        if not block or block.linear_dirty:
            continue
        block.title = row["title"]
        block.linear_identifier = row.get("linear_identifier") or block.linear_identifier
        if row.get("status"):
            block.status = BlockStatus(row["status"])
        block.linear_remote_updated_at = since
        session.add(block)

    inbox_by_ext = {item.external_id: item for item in inbox if item.external_id}
    today = get_or_create_day(session, user.id, london_date_str())
    for row in result["inbox"]:
        if row.get("new"):
            session.add(
                CaptureInboxItem(
                    day_id=today.id,
                    text=row["text"],
                    external_provider="linear",
                    external_id=row["external_id"],
                    external_url=row.get("external_url") or "",
                )
            )
            continue
        if not row.get("touched"):
            continue
        item = inbox_by_ext.get(row.get("external_id") or "")
        if not item:
            continue
        item.text = row["text"]
        if row.get("external_url"):
            item.external_url = row["external_url"]
        if row.get("triaged") and item.triaged_at is None:
            item.triaged_at = utc_now()
        session.add(item)

    newest = since
    for issue in raw:
        stamp = issue.get("updatedAt") or ""
        if stamp > newest:
            newest = stamp
    cursor.cursor = newest
    cursor.last_synced_at = utc_now()
    session.add(cursor)
    session.commit()
    return result["notes"]


def _pull_mail(session: Session, user: User, settings: Settings, provider: str) -> list[str]:
    from app.services.mail_sync import (
        MailAPIError,
        MailNotConfigured,
        gmail_configured,
        list_gmail_messages,
        list_outlook_messages,
        outlook_configured,
        refresh_gmail_access,
        refresh_outlook_access,
    )

    configured = gmail_configured(settings) if provider == "gmail" else outlook_configured(settings)
    account = _account(session, user.id, provider)
    label = "Gmail" if provider == "gmail" else "Outlook"
    if not configured or not account or not account.refresh_token:
        return [f"{label} not connected — skipped."]
    try:
        if provider == "gmail":
            token = refresh_gmail_access(account.refresh_token, settings)
            messages = list_gmail_messages(token, settings.gmail_sync_query)
        else:
            token = refresh_outlook_access(account.refresh_token, settings)
            messages = list_outlook_messages(token, settings.outlook_sync_filter)
    except (MailNotConfigured, MailAPIError) as exc:
        return [f"{label}: {exc}"]

    known = _known_mail_ids(_user_inbox(session, user.id), provider)
    result = apply_mail_pull(provider, messages, known)
    if result["inbox"]:
        today = get_or_create_day(session, user.id, london_date_str())
        for row in result["inbox"]:
            session.add(
                CaptureInboxItem(
                    day_id=today.id,
                    text=row["text"],
                    external_provider=provider,
                    external_id=row["external_id"],
                    external_url=row.get("external_url") or "",
                )
            )
    cursor = _cursor(session, user.id, provider)
    cursor.last_synced_at = utc_now()
    session.add(cursor)
    session.commit()
    return result["notes"]


def push_linear(session: Session, user: User, settings: Settings) -> list[str]:
    if not (settings.linear_api_key or "").strip():
        return ["Linear not connected — nothing to push."]
    from app.services.linear import (
        LinearAPIError,
        LinearNotConfigured,
        close_issue,
        comment_on_issue,
        update_issue_title,
    )

    rows = list(
        session.exec(
            select(SyncOutbox)
            .where(SyncOutbox.user_id == user.id, SyncOutbox.provider == "linear")
            .order_by(SyncOutbox.id)
        ).all()
    )
    if not rows:
        return ["Nothing to push."]
    planned = plan_linear_push(
        [
            {
                "id": row.id,
                "op": row.op,
                "external_id": row.external_id,
                "block_id": row.block_id,
                "payload": json.loads(row.payload or "{}"),
            }
            for row in rows
        ]
    )
    notes: list[str] = []
    done_ids: set[int] = set()
    blocks = {block.id: block for block in _user_blocks(session, user.id)}
    for item in planned:
        issue_id = item["external_id"]
        try:
            for step in item["steps"]:
                payload = step["payload"]
                if step["op"] == "title":
                    update_issue_title(issue_id, payload.get("title") or "", settings)
                    notes.append(f"Pushed title for {payload.get('identifier') or issue_id}.")
                elif step["op"] == "comment":
                    comment_on_issue(issue_id, payload.get("body") or "", settings)
                    notes.append(f"Commented on {payload.get('identifier') or issue_id}.")
                elif step["op"] == "complete":
                    close_issue(issue_id, settings)
                    notes.append(
                        f"Moved {payload.get('identifier') or issue_id} "
                        f"to {settings.linear_done_state}."
                    )
        except (LinearNotConfigured, LinearAPIError) as exc:
            notes.append(f"Linear push failed for {issue_id}: {exc}")
            continue
        done_ids.update(item["ids"])
        for step in item["steps"]:
            block = blocks.get(step.get("block_id"))
            if block:
                block.linear_dirty = False
                session.add(block)
    for row in rows:
        if row.id in done_ids:
            session.delete(row)
    cursor = _cursor(session, user.id, "linear")
    cursor.last_synced_at = utc_now()
    session.add(cursor)
    session.commit()
    if not notes:
        notes.append("Nothing to push.")
    return notes


def _cursor_value(session: Session, user_id: int, provider: str) -> str:
    row = session.exec(
        select(SyncCursor).where(
            SyncCursor.user_id == user_id, SyncCursor.provider == provider
        )
    ).first()
    return row.cursor if row and row.cursor else ""


def count_pull_pending(session: Session, user: User, settings: Settings) -> int:
    """Best-effort incoming count. Failures count as zero so the badge still loads."""
    total = 0
    if (settings.linear_api_key or "").strip():
        try:
            from app.services.linear import fetch_updated_assigned

            since = _cursor_value(session, user.id, "linear") or EARLIEST
            total += len(fetch_updated_assigned(since, settings))
        except Exception:
            pass
    total += _count_mail(session, user, settings, "gmail")
    total += _count_mail(session, user, settings, "outlook")
    return total


def _count_mail(session: Session, user: User, settings: Settings, provider: str) -> int:
    from app.services.mail_sync import (
        gmail_configured,
        list_gmail_messages,
        list_outlook_messages,
        outlook_configured,
        refresh_gmail_access,
        refresh_outlook_access,
    )

    account = _account(session, user.id, provider)
    if not account or not account.refresh_token:
        return 0
    try:
        if provider == "gmail" and gmail_configured(settings):
            token = refresh_gmail_access(account.refresh_token, settings)
            messages = list_gmail_messages(token, settings.gmail_sync_query)
        elif provider == "outlook" and outlook_configured(settings):
            token = refresh_outlook_access(account.refresh_token, settings)
            messages = list_outlook_messages(token, settings.outlook_sync_filter)
        else:
            return 0
    except Exception:
        return 0
    known = _known_mail_ids(_user_inbox(session, user.id), provider)
    return sum(1 for message in messages if message.get("id") and message["id"] not in known)


def enqueue_linear_edit(
    session: Session,
    user_id: int,
    block: Block,
    *,
    old_title: str,
    old_status: BlockStatus,
    comment: bool,
) -> None:
    if not block.linear_issue_id:
        return
    identifier = block.linear_identifier or block.linear_issue_id
    queued = False
    if block.title != old_title:
        session.add(
            SyncOutbox(
                user_id=user_id,
                provider="linear",
                op="title",
                external_id=block.linear_issue_id,
                block_id=block.id,
                payload=json.dumps({"title": block.title, "identifier": identifier}),
            )
        )
        queued = True
    if block.status == BlockStatus.done and old_status != BlockStatus.done:
        session.add(
            SyncOutbox(
                user_id=user_id,
                provider="linear",
                op="complete",
                external_id=block.linear_issue_id,
                block_id=block.id,
                payload=json.dumps({"identifier": identifier}),
            )
        )
        if comment:
            start = to_london(block.start_utc)
            end = to_london(block.end_utc)
            body = (
                f"Scheduled {start.strftime('%Y-%m-%d %H:%M')}–{end.strftime('%H:%M')} "
                "Europe/London."
            )
            session.add(
                SyncOutbox(
                    user_id=user_id,
                    provider="linear",
                    op="comment",
                    external_id=block.linear_issue_id,
                    block_id=block.id,
                    payload=json.dumps({"body": body, "identifier": identifier}),
                )
            )
        queued = True
    if queued:
        block.linear_dirty = True


def new_oauth_state(session: Session, user_id: int, provider: str) -> str:
    import secrets

    state = secrets.token_urlsafe(24)
    session.add(
        SyncOAuthState(
            state=state,
            user_id=user_id,
            provider=provider,
            expires_at=utc_now() + timedelta(minutes=15),
        )
    )
    session.commit()
    return state


def consume_oauth_state(session: Session, state: str, provider: str) -> SyncOAuthState | None:
    row = session.get(SyncOAuthState, state)
    if not row or row.provider != provider or row.expires_at < utc_now():
        return None
    session.delete(row)
    session.commit()
    return row


def save_refresh_token(
    session: Session, user_id: int, provider: str, refresh_token: str, email: str
) -> None:
    account = _account(session, user_id, provider)
    if account is None:
        account = SyncAccount(user_id=user_id, provider=provider)
    if refresh_token:
        account.refresh_token = refresh_token
    account.account_email = email or account.account_email
    account.connected_at = utc_now()
    session.add(account)
    session.commit()
