from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session

from app.auth import get_current_user
from app.config import Settings, get_settings
from app.db import get_session
from app.models import User
from app.routers.blocks import _day_locks
from app.routers.day import _build_bundle
from app.routers.params import parse_date_param
from app.schemas import (
    DayTemplateCreate,
    DayTemplateOut,
    TemplateApplyRequest,
    TemplateApplyResponse,
)
from app.services.templates import (
    DuplicateTemplateNameError,
    apply_template,
    create_template_from_day,
    delete_template,
    list_templates,
)

router = APIRouter(prefix="/templates", tags=["templates"])


@router.get("", response_model=list[DayTemplateOut])
def list_day_templates(
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    return list_templates(session, user.id)


@router.post("", response_model=DayTemplateOut, status_code=201)
def create_day_template(
    body: DayTemplateCreate,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    from_date = parse_date_param(body.from_date, "from_date")
    try:
        return create_template_from_day(session, user.id, body.name, from_date)
    except DuplicateTemplateNameError as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


@router.delete("/{template_id}", status_code=204)
def delete_day_template(
    template_id: int,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
):
    try:
        delete_template(session, user.id, template_id)
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    return None


@router.post("/{template_id}/apply", response_model=TemplateApplyResponse)
def apply_day_template(
    template_id: int,
    body: TemplateApplyRequest,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
):
    on_date = parse_date_param(body.date, "date")
    # Same per-(user, day) lock as block creation, so the overlap checks here
    # cannot race a concurrent POST /blocks on that day.
    with _day_locks.acquire(user.id, on_date.isoformat()):
        try:
            result = apply_template(
                session, user.id, template_id, on_date, settings.min_block_seconds
            )
        except LookupError as e:
            raise HTTPException(status_code=404, detail=str(e)) from e
        return TemplateApplyResponse(
            bundle=_build_bundle(session, result.day),
            created=result.created,
            skipped=result.skipped,
        )
