from datetime import UTC, datetime
from enum import Enum
from uuid import uuid4

from sqlmodel import Field, Relationship, SQLModel


def _utcnow() -> datetime:
    return datetime.now(UTC)


class BlockCategory(str, Enum):
    deep = "deep"
    shallow = "shallow"
    break_ = "break"
    meeting = "meeting"
    buffer = "buffer"


class BlockStatus(str, Enum):
    planned = "planned"
    in_progress = "in_progress"
    done = "done"
    partial = "partial"
    skipped = "skipped"


class User(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    username: str = Field(unique=True, index=True)
    password_hash: str
    created_at: datetime = Field(default_factory=_utcnow)


class SessionRecord(SQLModel, table=True):
    __tablename__ = "session"

    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True)
    created_at: datetime = Field(default_factory=_utcnow)
    expires_at: datetime
    ip: str = ""
    user_agent: str = ""


class LoginAttempt(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    ip_hash: str = Field(index=True)
    ts: datetime = Field(default_factory=_utcnow)
    success: bool = False


class Day(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True)
    date: str = Field(index=True)  # YYYY-MM-DD London-local
    notes: str = ""
    grateful: str = ""
    shutdown_done: bool = False
    shutdown_at: datetime | None = None
    shutdown_streak_snapshot: int = 0

    blocks: list["Block"] = Relationship(back_populates="day")
    top_priorities: list["TopPriority"] = Relationship(back_populates="day")
    inbox_items: list["CaptureInboxItem"] = Relationship(back_populates="day")


class TopPriority(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    day_id: int = Field(foreign_key="day.id", index=True)
    position: int
    text: str = ""
    done: bool = False
    completed_at: datetime | None = None

    day: Day | None = Relationship(back_populates="top_priorities")


class CaptureInboxItem(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    day_id: int = Field(foreign_key="day.id", index=True)
    text: str
    created_at: datetime = Field(default_factory=_utcnow)
    triaged_at: datetime | None = None
    promoted_block_id: int | None = Field(default=None, foreign_key="block.id")

    day: Day | None = Relationship(back_populates="inbox_items")


class Block(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    day_id: int = Field(foreign_key="day.id", index=True)
    start_utc: datetime
    end_utc: datetime
    title: str = ""
    category: BlockCategory = BlockCategory.shallow
    notes: str = ""
    status: BlockStatus = BlockStatus.planned
    status_history: str = "[]"
    created_at: datetime = Field(default_factory=_utcnow)
    updated_at: datetime = Field(default_factory=_utcnow)

    day: Day | None = Relationship(back_populates="blocks")


class DayTemplate(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True)
    name: str
    created_at: datetime = Field(default_factory=_utcnow)


class DayTemplateBlock(SQLModel, table=True):
    """A block of a saved day, stored as London wall-clock minutes from local
    midnight (0..1440) so it lands at the same local time in any season."""

    id: int | None = Field(default=None, primary_key=True)
    template_id: int = Field(foreign_key="daytemplate.id", index=True)
    start_minute: int
    end_minute: int
    title: str = ""
    category: BlockCategory = BlockCategory.shallow
    notes: str = ""


ALLOWED_STATUS_TRANSITIONS: dict[BlockStatus, set[BlockStatus]] = {
    BlockStatus.planned: {
        BlockStatus.in_progress,
        BlockStatus.done,
        BlockStatus.partial,
        BlockStatus.skipped,
    },
    BlockStatus.in_progress: {BlockStatus.done, BlockStatus.partial, BlockStatus.skipped},
    BlockStatus.done: set(),
    BlockStatus.partial: set(),
    BlockStatus.skipped: set(),
}
