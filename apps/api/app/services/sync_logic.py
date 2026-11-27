"""Pure sync decisions. No network and no database.

Conflicts use last-write-wins: a block marked dirty still has a local edit
waiting to push, so Pull keeps it and says so. Otherwise Linear wins.
"""

from __future__ import annotations

CLOSED = {"completed", "canceled"}


def _issue_text(issue: dict) -> str:
    identifier = (issue.get("identifier") or "").strip()
    title = (issue.get("title") or "").strip()
    return f"{identifier} {title}".strip()


def apply_linear_pull(
    issues: list[dict],
    blocks: list[dict],
    inbox: list[dict],
) -> dict:
    """Return updated block rows, inbox rows (including new ones), and notes.

    Block dicts need id, linear_issue_id, title, status, linear_dirty,
    linear_identifier. Inbox dicts need external_id, text, triaged, external_url.
    New inbox rows have ``"new": True``.
    """
    notes: list[str] = []
    blocks_by_issue: dict[str, list[dict]] = {}
    for block in blocks:
        issue_id = block.get("linear_issue_id") or ""
        if issue_id:
            blocks_by_issue.setdefault(issue_id, []).append(block)
    inbox_by_id = {
        item["external_id"]: item
        for item in inbox
        if (item.get("external_provider") or "linear") == "linear" and item.get("external_id")
    }

    for issue in issues:
        issue_id = issue.get("id") or ""
        if not issue_id:
            continue
        identifier = issue.get("identifier") or issue_id
        state_type = ((issue.get("state") or {}).get("type") or "").lower()
        closed = state_type in CLOSED
        linked = blocks_by_issue.get(issue_id) or []
        if linked:
            for block in linked:
                if block.get("linear_dirty"):
                    notes.append(
                        f"Kept local changes for {identifier} (newer locally). Push to send them."
                    )
                    continue
                changed = False
                title = issue.get("title") or block.get("title") or ""
                if title and block.get("title") != title:
                    block["title"] = title
                    changed = True
                remote_identifier = issue.get("identifier")
                if remote_identifier and block.get("linear_identifier") != remote_identifier:
                    block["linear_identifier"] = remote_identifier
                    changed = True
                if closed:
                    target = "done" if state_type == "completed" else "skipped"
                    if block.get("status") not in ("done", "skipped", "partial"):
                        block["status"] = target
                        notes.append(
                            f"Marked {identifier} {target} because it is {state_type} in Linear."
                        )
                        changed = True
                elif changed:
                    notes.append(f"Updated {identifier} from Linear.")
                if changed:
                    block["touched"] = True
            continue

        text = _issue_text(issue)
        existing = inbox_by_id.get(issue_id)
        if existing:
            if closed and not existing.get("triaged"):
                existing["triaged"] = True
                existing["touched"] = True
                notes.append(f"Cleared inbox item {identifier} because it is closed in Linear.")
            elif text and existing.get("text") != text and not closed:
                existing["text"] = text
                existing["external_url"] = issue.get("url") or existing.get("external_url") or ""
                existing["touched"] = True
                notes.append(f"Updated inbox item {identifier} from Linear.")
            continue
        if closed:
            continue
        created = {
            "new": True,
            "external_provider": "linear",
            "external_id": issue_id,
            "external_url": issue.get("url") or "",
            "text": text or identifier,
            "triaged": False,
            "touched": True,
        }
        inbox.append(created)
        inbox_by_id[issue_id] = created
        notes.append(f"Added {identifier} to today's inbox.")

    if not notes:
        notes.append("Nothing new from Linear.")
    return {"blocks": blocks, "inbox": inbox, "notes": notes}


def apply_mail_pull(provider: str, messages: list[dict], known_ids: set[str]) -> dict:
    """Dedup by message id. Returns new inbox rows and notes."""
    created: list[dict] = []
    notes: list[str] = []
    label = "Gmail" if provider == "gmail" else "Outlook"
    for message in messages:
        message_id = str(message.get("id") or "")
        if not message_id or message_id in known_ids:
            continue
        subject = (message.get("subject") or "(no subject)").strip()
        sender = (message.get("sender") or "").strip()
        text = f"{subject} — {sender}".strip(" —") if sender else subject
        created.append(
            {
                "new": True,
                "external_provider": provider,
                "external_id": message_id,
                "external_url": message.get("url") or "",
                "text": text[:500],
                "triaged": False,
            }
        )
        known_ids.add(message_id)
        notes.append(f"Added {label} message “{subject}”.")
    if not notes:
        notes.append(f"No new {label} messages.")
    return {"inbox": created, "notes": notes}


def plan_linear_push(rows: list[dict]) -> list[dict]:
    """Collapse the outbox so each issue is pushed once, last write wins.

    Each row needs id, op, external_id, payload (dict), block_id.
    Later rows replace earlier ones for the same op.
    """
    grouped: dict[str, dict] = {}
    order: list[str] = []
    for row in rows:
        issue_id = row.get("external_id") or ""
        if not issue_id:
            continue
        if issue_id not in grouped:
            grouped[issue_id] = {"external_id": issue_id, "ids": [], "ops": {}}
            order.append(issue_id)
        bucket = grouped[issue_id]
        bucket["ids"].append(row["id"])
        bucket["ops"][row["op"]] = {
            "payload": row.get("payload") or {},
            "block_id": row.get("block_id"),
        }
    planned = []
    for issue_id in order:
        bucket = grouped[issue_id]
        steps = []
        for op in ("title", "comment", "complete"):
            if op in bucket["ops"]:
                steps.append({"op": op, **bucket["ops"][op]})
        planned.append(
            {"external_id": issue_id, "ids": bucket["ids"], "steps": steps}
        )
    return planned
