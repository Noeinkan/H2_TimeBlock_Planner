from datetime import datetime
from typing import Annotated, Any

from pydantic import AfterValidator, BaseModel, Field, SecretStr, field_validator

from app.models import BlockCategory, BlockStatus
from app.passwords import MIN_PASSWORD_LENGTH
from app.timeutils import ensure_utc

# SQLite hands datetimes back without a timezone. Serialised as-is they read
# "2026-08-22T06:00:00", which browsers parse as *local* time, shifting every
# block by the viewer's UTC offset (an hour during British Summer Time). Every
# datetime the API returns goes through this so it carries an explicit "Z".
UtcDatetime = Annotated[datetime, AfterValidator(ensure_utc)]


def _truncate_to_minute(dt: Any) -> Any:
    """Drop sub-minute seconds so snap-aligned client datetimes (which may carry
    `datetime.now()` noise) round down to whole minutes before overlap/duration
    checks. Returns the value unchanged when it's not a datetime."""
    if isinstance(dt, datetime) and (dt.second != 0 or dt.microsecond != 0):
        return dt.replace(second=0, microsecond=0)
    return dt


class LoginRequest(BaseModel):
    username: str
    password: str


class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=MIN_PASSWORD_LENGTH)


class PasswordResetRequest(BaseModel):
    username: str = Field(max_length=128)


class PasswordResetSubmission(BaseModel):
    token: SecretStr
    new_password: SecretStr


class BlockOut(BaseModel):
    id: int
    day_id: int
    start_utc: UtcDatetime
    end_utc: UtcDatetime
    title: str
    category: BlockCategory
    notes: str
    status: BlockStatus
    linear_issue_id: str = ""
    linear_identifier: str = ""

    model_config = {"from_attributes": True}


class BlockCreate(BaseModel):
    date: str
    start_utc: datetime
    end_utc: datetime
    # Contract: titles are optional. Front-end defaults to "New block" but the
    # server treats empty as a valid (untitled) block. Capped at 200 chars to
    # keep DB rows bounded.
    title: str = Field(default="", max_length=200)
    category: BlockCategory = BlockCategory.shallow
    notes: str = ""
    linear_issue_id: str = Field(default="", max_length=80)
    linear_identifier: str = Field(default="", max_length=40)

    @field_validator("start_utc", "end_utc", mode="after")
    @classmethod
    def _whole_minute(cls, v: Any) -> Any:
        return _truncate_to_minute(v)


class BlockUpdate(BaseModel):
    start_utc: datetime | None = None
    end_utc: datetime | None = None
    title: str | None = Field(default=None, max_length=200)
    category: BlockCategory | None = None
    notes: str | None = None
    status: BlockStatus | None = None
    # Optional cross-day move (B3). Validated by `_validate_date` in routers.
    date: str | None = None

    @field_validator("start_utc", "end_utc", mode="after")
    @classmethod
    def _whole_minute(cls, v: Any) -> Any:
        return _truncate_to_minute(v)


class RedrawRequest(BaseModel):
    date: str
    from_utc: datetime


class TopPriorityOut(BaseModel):
    id: int
    position: int
    text: str
    done: bool
    completed_at: UtcDatetime | None = None

    model_config = {"from_attributes": True}


class TopPriorityCreate(BaseModel):
    text: str
    position: int | None = None


class TopPriorityUpdate(BaseModel):
    text: str | None = None
    done: bool | None = None
    position: int | None = None


class InboxItemOut(BaseModel):
    id: int
    text: str
    created_at: UtcDatetime
    triaged_at: UtcDatetime | None = None
    promoted_block_id: int | None = None
    external_provider: str = ""
    external_id: str = ""
    external_url: str = ""

    model_config = {"from_attributes": True}


class InboxCreate(BaseModel):
    text: str


class InboxPromote(BaseModel):
    start_utc: datetime
    end_utc: datetime
    title: str | None = None
    category: BlockCategory = BlockCategory.shallow


class ShutdownInfo(BaseModel):
    done: bool
    at: UtcDatetime | None = None


class DayBundle(BaseModel):
    date: str
    blocks: list[BlockOut]
    top_priorities: list[TopPriorityOut]
    inbox: list[InboxItemOut]
    notes: str
    grateful: str
    shutdown: ShutdownInfo


class DayUpdate(BaseModel):
    notes: str | None = None
    grateful: str | None = None


class ShutdownRequest(BaseModel):
    confirmed: bool = True


class ShutdownResponse(BaseModel):
    ok: bool
    warnings: list[str]
    streak: int


class TemplateBlockOut(BaseModel):
    start_minute: int
    end_minute: int
    title: str
    category: BlockCategory
    notes: str

    model_config = {"from_attributes": True}


class DayTemplateOut(BaseModel):
    id: int
    name: str
    created_at: UtcDatetime
    blocks: list[TemplateBlockOut]


class DayTemplateCreate(BaseModel):
    name: str
    from_date: str


class TemplateApplyRequest(BaseModel):
    date: str


class TemplateApplyResponse(BaseModel):
    bundle: DayBundle
    created: int
    skipped: int


class WeekDay(BaseModel):
    date: str
    blocks: list[BlockOut]
    shutdown_done: bool
    deep_planned_hours: float
    deep_done_hours: float


class WeekResponse(BaseModel):
    days: list[WeekDay]


class StatsDay(BaseModel):
    date: str
    planned: float
    done: float
    shutdown: bool


class StatsResponse(BaseModel):
    range: str
    deep_hours_planned: float
    deep_hours_done: float
    shutdown_days: int
    streak: int
    by_day: list[StatsDay]


class LinearStateOut(BaseModel):
    id: str = ""
    name: str = ""
    type: str = ""


class LinearIssueOut(BaseModel):
    id: str
    identifier: str
    title: str
    url: str = ""
    state: LinearStateOut = Field(default_factory=LinearStateOut)
    team_id: str = ""
    children: list["LinearIssueOut"] = Field(default_factory=list)


class LinearIssuesResponse(BaseModel):
    configured: bool
    issues: list[LinearIssueOut] = Field(default_factory=list)
    detail: str | None = None


class LinearSubIssueCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    parent_id: str = Field(min_length=1, max_length=80)
    team_id: str = Field(min_length=1, max_length=80)


class LinearParentUpdate(BaseModel):
    parent_id: str = Field(min_length=1, max_length=80)


LinearIssueOut.model_rebuild()
