import json
import threading
from collections import OrderedDict
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, select

from app.auth import get_current_user
from app.config import Settings, get_settings
from app.db import get_session
from app.models import ALLOWED_STATUS_TRANSITIONS, Block, BlockStatus, Day, User
from app.routers.day import _build_bundle, _validate_date
from app.schemas import BlockCreate, BlockOut, BlockUpdate, DayBundle, RedrawRequest
from app.services.overlap import has_overlap, validate_duration_seconds
from app.services.shutdown import get_or_create_day
from app.timeutils import ensure_utc, utc_now

router = APIRouter(prefix="/blocks", tags=["blocks"])


# Per-(user, day) lock used to make the overlap check + insert atomic. SQLite
# has no SELECT ... FOR UPDATE, so we serialize overlapping requests in-process.
# Bounded LRU avoids unbounded growth from many distinct (user_id, date) keys.
class _DayLockPool:
    def __init__(self, max_keys: int = 1024) -> None:
        self._max = max_keys
        self._lock = threading.Lock()
        self._keys: OrderedDict[tuple[int, str], threading.Lock] = OrderedDict()

    def acquire(self, user_id: int, date: str) -> threading.Lock:
        key = (user_id, date)
        with self._lock:
            lock = self._keys.get(key)
            if lock is None:
                lock = threading.Lock()
                self._keys[key] = lock
            else:
                self._keys.move_to_end(key)
            while len(self._keys) > self._max:
                self._keys.popitem(last=False)
            return lock


_day_locks = _DayLockPool()


def _ensure_aware(dt: datetime) -> datetime:
    return ensure_utc(dt)


def _get_day_blocks(session: Session, day_id: int) -> list[Block]:
    return list(session.exec(select(Block).where(Block.day_id == day_id)).all())


def _append_status_history(block: Block, old: BlockStatus, new: BlockStatus) -> None:
    try:
        history = json.loads(block.status_history or "[]")
    except json.JSONDecodeError:
        history = []
    history.append({"from": old.value, "to": new.value, "at": utc_now().isoformat()})
    block.status_history = json.dumps(history)


def _conflict_response(conflict: Block):
    from starlette.responses import JSONResponse

    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={
            "error": "overlap",
            "detail": f"Overlaps with block '{conflict.title or 'Untitled'}' "
            f"({ensure_utc(conflict.start_utc).isoformat()} - "
            f"{ensure_utc(conflict.end_utc).isoformat()})",
            "conflicting_block_id": conflict.id,
        },
    )


def _acquire_two(user_id: int, date_a: str, date_b: str) -> tuple[threading.Lock, ...]:
    """Acquire two (user, date) locks in a stable order to avoid deadlock.

    Returns the locks in the same order they were acquired. If both keys are
    equal, returns a single lock so callers can use `with lock:`.
    """
    if date_a == date_b:
        return (_day_locks.acquire(user_id, date_a),)
    first_key, second_key = sorted([(user_id, date_a), (user_id, date_b)])
    return (_day_locks.acquire(*first_key), _day_locks.acquire(*second_key))


def _release_locks(locks: tuple[threading.Lock, ...]) -> None:
    for lock in reversed(locks):
        try:
            lock.release()
        except RuntimeError:
            # Already released; shouldn't happen but be defensive.
            pass


@router.post("", response_model=BlockOut, status_code=201)
def create_block(
    body: BlockCreate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
):
    _validate_date(body.date)
    start = _ensure_aware(body.start_utc)
    end = _ensure_aware(body.end_utc)
    try:
        validate_duration_seconds(start, end, settings.min_block_seconds)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    locks = _acquire_two(user.id, body.date, body.date)
    acquired = False
    try:
        for lock in locks:
            lock.acquire()
        acquired = True
        # Re-check overlap on the server regardless of what the client did.
        day = get_or_create_day(session, user.id, body.date)
        blocks = _get_day_blocks(session, day.id)
        conflict = has_overlap(blocks, start, end)
        if conflict:
            return _conflict_response(conflict)
        block = Block(
            day_id=day.id,
            start_utc=start,
            end_utc=end,
            title=body.title,
            category=body.category,
            notes=body.notes,
            linear_issue_id=body.linear_issue_id,
            linear_identifier=body.linear_identifier,
        )
        session.add(block)
        session.commit()
        session.refresh(block)
        return BlockOut.model_validate(block)
    finally:
        if acquired:
            _release_locks(locks)


@router.patch("/{block_id}", response_model=BlockOut)
def update_block(
    block_id: int,
    body: BlockUpdate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
):
    block = session.get(Block, block_id)
    if not block:
        raise HTTPException(status_code=404, detail="Block not found")
    day = session.get(Day, block.day_id)
    if not day or day.user_id != user.id:
        raise HTTPException(status_code=404, detail="Block not found")

    if body.date is not None:
        _validate_date(body.date)

    start = _ensure_aware(body.start_utc) if body.start_utc else block.start_utc
    end = _ensure_aware(body.end_utc) if body.end_utc else block.end_utc

    target_date = body.date if body.date else day.date
    time_or_day_changed = bool(body.start_utc or body.end_utc or body.date)
    if time_or_day_changed:
        try:
            validate_duration_seconds(start, end, settings.min_block_seconds)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e)) from e

    acquired = False
    locks: tuple[threading.Lock, ...] = ()
    try:
        if time_or_day_changed:
            locks = _acquire_two(user.id, day.date, target_date)
            for lock in locks:
                lock.acquire()
            acquired = True

            target_day = day
            if body.date is not None and body.date != day.date:
                target_day = get_or_create_day(session, user.id, body.date)
            target_blocks = _get_day_blocks(session, target_day.id)
            conflict = has_overlap(target_blocks, start, end, exclude_id=block.id)
            if conflict:
                return _conflict_response(conflict)
            if target_day.id != day.id:
                block.day_id = target_day.id
            block.start_utc = start
            block.end_utc = end

        old_title = block.title
        old_status = block.status
        if body.title is not None:
            block.title = body.title
        if body.category is not None:
            block.category = body.category
        if body.notes is not None:
            block.notes = body.notes
        if body.status is not None:
            allowed = ALLOWED_STATUS_TRANSITIONS.get(block.status, set())
            if body.status != block.status and body.status not in allowed:
                raise HTTPException(
                    status_code=400,
                    detail=f"Cannot transition from {block.status} to {body.status}",
                )
            if body.status != block.status:
                _append_status_history(block, block.status, body.status)
                block.status = body.status

        block.updated_at = utc_now()
        from app.services.sync_run import enqueue_linear_edit

        enqueue_linear_edit(
            session,
            user.id,
            block,
            old_title=old_title,
            old_status=old_status,
            comment=settings.linear_sync_comment,
        )
        session.add(block)
        session.commit()
        session.refresh(block)
        return BlockOut.model_validate(block)
    finally:
        if acquired:
            _release_locks(locks)


@router.delete("/{block_id}", status_code=204)
def delete_block(
    block_id: int,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    block = session.get(Block, block_id)
    if not block:
        raise HTTPException(status_code=404, detail="Block not found")
    day = session.get(Day, block.day_id)
    if not day or day.user_id != user.id:
        raise HTTPException(status_code=404, detail="Block not found")
    session.delete(block)
    session.commit()
    return None


@router.post("/redraw", response_model=DayBundle)
def redraw_from_now(
    body: RedrawRequest,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    _validate_date(body.date)
    from_utc = _ensure_aware(body.from_utc)
    now = utc_now()
    day = get_or_create_day(session, user.id, body.date)
    blocks = _get_day_blocks(session, day.id)

    for block in blocks:
        block_start = ensure_utc(block.start_utc)
        if block_start >= from_utc:
            continue
        if block.status != BlockStatus.planned:
            continue
        start = ensure_utc(block.start_utc)
        end = ensure_utc(block.end_utc)
        new_status = BlockStatus.skipped
        if end <= now:
            new_status = BlockStatus.done
        elif start <= now < end:
            new_status = BlockStatus.partial
        _append_status_history(block, block.status, new_status)
        block.status = new_status
        block.updated_at = now
        session.add(block)

    session.commit()
    return _build_bundle(session, day)