from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session

from app.auth import get_current_user
from app.db import get_session
from app.models import User
from app.routers.params import parse_date_param
from app.schemas import WeekResponse
from app.services.week import build_week

router = APIRouter(prefix="/week", tags=["week"])

MAX_DAYS = 14


@router.get("", response_model=WeekResponse)
def get_week(
    start: str | None = Query(None, description="First date, YYYY-MM-DD (London-local)"),
    # Parsed by hand so a non-integer answers 400 like an out-of-range value.
    days: str = Query("7", description=f"Number of days, 1..{MAX_DAYS}"),
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    start_date = parse_date_param(start, "start")
    try:
        count = int(days)
    except ValueError:
        count = 0
    if not 1 <= count <= MAX_DAYS:
        raise HTTPException(
            status_code=400, detail=f"days must be a whole number from 1 to {MAX_DAYS}"
        )
    try:
        return build_week(session, user.id, start_date, count)
    except OverflowError:
        raise HTTPException(status_code=400, detail="start is out of range") from None
