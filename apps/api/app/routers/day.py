from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from app.auth import get_current_user
from app.db import get_session
from app.models import (
    Block,
    CaptureInboxItem,
    TopPriority,
    User,
)
from app.schemas import (
    BlockOut,
    DayBundle,
    DayUpdate,
    InboxCreate,
    InboxItemOut,
    ShutdownInfo,
    ShutdownRequest,
    ShutdownResponse,
    TopPriorityCreate,
    TopPriorityOut,
    TopPriorityUpdate,
)
from app.services.shutdown import (
    check_shutdown_warnings,
    compute_shutdown_streak,
    get_or_create_day,
)
from app.timeutils import utc_now

router = APIRouter(tags=["day"])


def _validate_date(date: str) -> None:
    try:
        datetime.strptime(date, "%Y-%m-%d")
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=400, detail="date must be a valid YYYY-MM-DD"
        ) from None


def _previous_date(date: str) -> str:
    return (datetime.strptime(date, "%Y-%m-%d").date() - timedelta(days=1)).isoformat()


def _build_bundle(session: Session, day) -> DayBundle:
    blocks = session.exec(
        select(Block).where(Block.day_id == day.id).order_by(Block.start_utc)
    ).all()
    priorities = session.exec(
        select(TopPriority).where(TopPriority.day_id == day.id).order_by(TopPriority.position)
    ).all()
    inbox = session.exec(
        select(CaptureInboxItem)
        .where(CaptureInboxItem.day_id == day.id)
        .order_by(CaptureInboxItem.created_at)
    ).all()
    return DayBundle(
        date=day.date,
        blocks=[BlockOut.model_validate(b) for b in blocks],
        top_priorities=[TopPriorityOut.model_validate(p) for p in priorities],
        inbox=[InboxItemOut.model_validate(i) for i in inbox],
        notes=day.notes,
        grateful=day.grateful,
        shutdown=ShutdownInfo(done=day.shutdown_done, at=day.shutdown_at),
    )


@router.get("/day/{date}", response_model=DayBundle)
def get_day(
    date: str,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    _validate_date(date)
    day = get_or_create_day(session, user.id, date)
    return _build_bundle(session, day)


@router.put("/day/{date}", response_model=DayBundle)
def update_day(
    date: str,
    body: DayUpdate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    _validate_date(date)
    day = get_or_create_day(session, user.id, date)
    if body.notes is not None:
        day.notes = body.notes
    if body.grateful is not None:
        day.grateful = body.grateful
    session.add(day)
    session.commit()
    session.refresh(day)
    return _build_bundle(session, day)


@router.post("/day/{date}/priorities", response_model=TopPriorityOut, status_code=201)
def create_priority(
    date: str,
    body: TopPriorityCreate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    _validate_date(date)
    day = get_or_create_day(session, user.id, date)
    existing = session.exec(select(TopPriority).where(TopPriority.day_id == day.id)).all()
    if len(existing) >= 3:
        raise HTTPException(status_code=400, detail="Maximum 3 MITs per day")
    position = body.position or (len(existing) + 1)
    if position < 1 or position > 3:
        raise HTTPException(status_code=400, detail="position must be 1-3")
    p = TopPriority(day_id=day.id, position=position, text=body.text)
    session.add(p)
    session.commit()
    session.refresh(p)
    return TopPriorityOut.model_validate(p)


@router.patch("/day/{date}/priorities/{priority_id}", response_model=TopPriorityOut)
def update_priority(
    date: str,
    priority_id: int,
    body: TopPriorityUpdate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    _validate_date(date)
    day = get_or_create_day(session, user.id, date)
    p = session.get(TopPriority, priority_id)
    if not p or p.day_id != day.id:
        raise HTTPException(status_code=404, detail="Priority not found")
    if body.text is not None:
        p.text = body.text
    if body.position is not None:
        p.position = body.position
    if body.done is not None:
        p.done = body.done
        p.completed_at = utc_now() if body.done else None
    session.add(p)
    session.commit()
    session.refresh(p)
    return TopPriorityOut.model_validate(p)


@router.delete("/day/{date}/priorities/{priority_id}", status_code=204)
def delete_priority(
    date: str,
    priority_id: int,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    _validate_date(date)
    day = get_or_create_day(session, user.id, date)
    p = session.get(TopPriority, priority_id)
    if not p or p.day_id != day.id:
        raise HTTPException(status_code=404, detail="Priority not found")
    session.delete(p)
    session.commit()


@router.post("/day/{date}/inbox", response_model=InboxItemOut, status_code=201)
def create_inbox_item(
    date: str,
    body: InboxCreate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    _validate_date(date)
    day = get_or_create_day(session, user.id, date)
    item = CaptureInboxItem(day_id=day.id, text=body.text.strip())
    if not item.text:
        raise HTTPException(status_code=400, detail="text required")
    session.add(item)
    session.commit()
    session.refresh(item)
    return InboxItemOut.model_validate(item)


@router.post("/day/{date}/shutdown", response_model=ShutdownResponse)
def shutdown_day(
    date: str,
    body: ShutdownRequest,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    _validate_date(date)
    day = get_or_create_day(session, user.id, date)
    warnings = check_shutdown_warnings(session, day)
    if warnings and not body.confirmed:
        # Unconfirmed shutdown with open items: report them and record nothing,
        # so the client can ask the user to confirm. The streak shown is the
        # one as it stands, i.e. without counting this (unrecorded) day.
        streak_end = date if day.shutdown_done else _previous_date(date)
        streak = compute_shutdown_streak(session, user.id, streak_end)
        return ShutdownResponse(ok=False, warnings=warnings, streak=streak)
    day.shutdown_done = True
    day.shutdown_at = utc_now()
    streak = compute_shutdown_streak(session, user.id, date)
    day.shutdown_streak_snapshot = streak
    session.add(day)
    session.commit()
    return ShutdownResponse(ok=True, warnings=warnings, streak=streak)
