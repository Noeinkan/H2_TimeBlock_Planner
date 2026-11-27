from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse

from app.auth import get_current_user
from app.config import Settings, get_settings
from app.models import User
from app.schemas import (
    LinearIssueOut,
    LinearIssuesResponse,
    LinearParentUpdate,
    LinearSubIssueCreate,
)
from app.services.linear import (
    LinearAPIError,
    LinearNotConfigured,
    close_issue,
    create_subissue,
    fetch_assigned_tree,
    fetch_issue_url,
    move_subissue,
)

router = APIRouter(prefix="/linear", tags=["linear"])

_MISSING = "LINEAR_API_KEY is not set. The planner still works without Linear."


def _failure(exc: Exception) -> HTTPException:
    if isinstance(exc, LinearNotConfigured):
        return HTTPException(status_code=400, detail=_MISSING)
    if isinstance(exc, LinearAPIError):
        return HTTPException(status_code=502, detail=str(exc))
    return HTTPException(status_code=502, detail="Linear returned an error")


@router.get("/issues", response_model=LinearIssuesResponse)
def list_issues(
    _: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
):
    try:
        issues = fetch_assigned_tree(settings)
    except LinearNotConfigured:
        return LinearIssuesResponse(configured=False, issues=[], detail=_MISSING)
    except LinearAPIError as exc:
        return LinearIssuesResponse(configured=True, issues=[], detail=str(exc))
    return LinearIssuesResponse(
        configured=True,
        issues=[LinearIssueOut.model_validate(issue) for issue in issues],
    )


@router.post("/issues", response_model=LinearIssueOut, status_code=201)
def add_subissue(
    body: LinearSubIssueCreate,
    _: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
):
    try:
        created = create_subissue(body.title, body.parent_id, body.team_id, settings)
    except (LinearNotConfigured, LinearAPIError) as exc:
        raise _failure(exc) from exc
    return LinearIssueOut.model_validate(
        {
            "id": created.get("id") or "",
            "identifier": created.get("identifier") or "",
            "title": created.get("title") or body.title,
            "url": created.get("url") or "",
            "state": created.get("state") or {},
            "team_id": (created.get("team") or {}).get("id") or body.team_id,
            "children": [],
        }
    )


@router.get("/issues/{issue_id}/open", response_class=RedirectResponse)
def open_issue(
    issue_id: str,
    _: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
):
    try:
        url = fetch_issue_url(issue_id, settings)
    except (LinearNotConfigured, LinearAPIError) as exc:
        raise _failure(exc) from exc
    if not url:
        raise HTTPException(status_code=404, detail="Linear issue link unavailable")
    return RedirectResponse(url, headers={"Cache-Control": "no-store"})


@router.post("/issues/{issue_id}/parent", response_model=LinearIssueOut)
def reparent_issue(
    issue_id: str,
    body: LinearParentUpdate,
    _: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
):
    if issue_id == body.parent_id:
        raise HTTPException(status_code=400, detail="An issue cannot be its own parent")
    try:
        updated = move_subissue(issue_id, body.parent_id, settings)
    except (LinearNotConfigured, LinearAPIError) as exc:
        raise _failure(exc) from exc
    return LinearIssueOut.model_validate(
        {
            "id": updated.get("id") or issue_id,
            "identifier": updated.get("identifier") or "",
            "title": updated.get("title") or "",
            "url": updated.get("url") or "",
            "state": updated.get("state") or {},
            "team_id": (updated.get("team") or {}).get("id") or "",
            "children": [],
        }
    )


@router.post("/issues/{issue_id}/close", response_model=LinearIssueOut)
def complete_issue(
    issue_id: str,
    _: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
):
    try:
        updated = close_issue(issue_id, settings)
    except (LinearNotConfigured, LinearAPIError) as exc:
        raise _failure(exc) from exc
    return LinearIssueOut.model_validate(
        {
            "id": updated.get("id") or issue_id,
            "identifier": updated.get("identifier") or "",
            "title": updated.get("title") or "",
            "url": updated.get("url") or "",
            "state": updated.get("state") or {},
            "team_id": (updated.get("team") or {}).get("id") or "",
            "children": [],
        }
    )
