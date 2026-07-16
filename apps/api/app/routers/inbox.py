from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session

from app.auth import get_current_user
from app.config import Settings, get_settings
from app.db import get_session
from app.models import Block, CaptureInboxItem, User
from app.routers.day import _validate_date
from app.schemas import BlockOut, InboxItemOut, InboxPromote
from app.services.overlap import has_overlap, validate_duration_seconds
from app.services.shutdown import get_or_create_day
from app.timeutils import utc_now

router = APIRouter(prefix="/inbox", tags=["inbox"])


def _ensure_aware(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


@router.post("/{item_id}/triage", response_model=InboxItemOut)
def triage_item(
    item_id: int,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    item = session.get(CaptureInboxItem, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Inbox item not found")
    from app.models import Day

    day = session.get(Day, item.day_id)
    if not day or day.user_id != user.id:
        raise HTTPException(status_code=404, detail="Inbox item not found")
    item.triaged_at = utc_now()
    session.add(item)
    session.commit()
    session.refresh(item)
    return InboxItemOut.model_validate(item)


@router.post("/{item_id}/promote", response_model=BlockOut, status_code=201)
def promote_item(
    item_id: int,
    body: InboxPromote,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
):
    item = session.get(CaptureInboxItem, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Inbox item not found")
    from app.models import Day
    from sqlmodel import select

    day = session.get(Day, item.day_id)
    if not day or day.user_id != user.id:
        raise HTTPException(status_code=404, detail="Inbox item not found")

    start = _ensure_aware(body.start_utc)
    end = _ensure_aware(body.end_utc)
    try:
        validate_duration_seconds(start, end, settings.min_block_seconds)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    blocks = list(session.exec(select(Block).where(Block.day_id == day.id)).all())
    conflict = has_overlap(blocks, start, end)
    if conflict:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Overlaps with block '{conflict.title or 'Untitled'}'",
        )

    block = Block(
        day_id=day.id,
        start_utc=start,
        end_utc=end,
        title=body.title or item.text,
        category=body.category,
    )
    session.add(block)
    session.flush()
    item.triaged_at = utc_now()
    item.promoted_block_id = block.id
    session.add(item)
    session.commit()
    session.refresh(block)
    return BlockOut.model_validate(block)
