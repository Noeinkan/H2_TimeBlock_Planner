from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session

from app.auth import get_current_user
from app.db import get_session
from app.models import User
from app.schemas import StatsResponse
from app.services.stats import compute_stats

router = APIRouter(prefix="/stats", tags=["stats"])


@router.get("", response_model=StatsResponse)
def get_stats(
    range: str = Query("7d", alias="range"),
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    if range not in ("7d", "30d"):
        raise HTTPException(status_code=400, detail="range must be 7d or 30d")
    return compute_stats(session, user.id, range)
