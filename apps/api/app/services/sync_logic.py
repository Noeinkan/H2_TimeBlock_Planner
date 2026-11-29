"""Pure sync decisions. No network and no database.

Conflicts use last-write-wins: a block marked dirty still has a local edit
waiting to push, so Pull keeps it and says so. Otherwise Linear wins.
"""

from __future__ import annotations

CLOSED = {"completed", "canceled"}


def apply_linear_pull(issues: list[dict], blocks: list[dict]) -> dict:
    """Return updated block rows and notes.

    Block dicts need id, linear_issue_id, title, status, linear_dirty,
    linear_identifier. Only issues already scheduled as blocks are touched:
    open issues are listed live in the Linear issues panel, so Pull no longer
    copies them into the Capture Inbox.
    """
    notes: list[str] = []
    blocks_by_issue: dict[str, list[dict]] = {}
    for block in blocks:
        issue_id = block.get("linear_issue_id") or ""
        if issue_id:
            blocks_by_issue.setdefault(issue_id, []).append(block)

    for issue in issues:
        issue_id = issue.get("id") or ""
        if not issue_id:
            continue
        identifier = issue.get("identifier") or issue_id
        state_type = ((issue.get("state") or {}).get("type") or "").lower()
        closed = state_type in CLOSED
        for block in blocks_by_issue.get(issue_id) or []:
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

    if not notes:
        notes.append("Nothing new from Linear.")
    return {"blocks": blocks, "notes": notes}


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
