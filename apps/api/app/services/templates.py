"""Day templates: snapshot a day's blocks as London wall-clock minutes and
replay them onto another date.

Minutes are counted from London-local midnight (0..1440), so a template saved
in winter and applied in summer lands at the same local times; the UTC instants
are recomputed for the target date, DST included.
"""

from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

from sqlmodel import Session, select

from app.models import Block, BlockStatus, Day, DayTemplate, DayTemplateBlock
from app.schemas import DayTemplateOut, TemplateBlockOut
from app.services.overlap import has_overlap, validate_duration_seconds
from app.services.shutdown import get_or_create_day
from app.timeutils import LONDON, to_london

MAX_NAME_LENGTH = 80
MINUTES_PER_DAY = 1440


class DuplicateTemplateNameError(Exception):
    """The user already has a template with this name (case-insensitive)."""


@dataclass
class ApplyResult:
    day: Day
    created: int
    skipped: int


def normalize_name(name: str) -> str:
    cleaned = name.strip()
    if not cleaned:
        raise ValueError("Template name is required")
    if len(cleaned) > MAX_NAME_LENGTH:
        raise ValueError(f"Template name must be at most {MAX_NAME_LENGTH} characters")
    return cleaned


def utc_to_local_minute(dt: datetime, on_date: date) -> int:
    """Wall-clock minutes from London midnight of `on_date` to `dt`, clamped to
    0..1440 (a block ending exactly at the next midnight gives 1440)."""
    local = to_london(dt)
    minute = (local.date() - on_date).days * MINUTES_PER_DAY + local.hour * 60 + local.minute
    return max(0, min(MINUTES_PER_DAY, minute))


def local_minute_to_utc(on_date: date, minute: int) -> datetime:
    """UTC instant of London wall-clock `minute` on `on_date`.

    A local time skipped by the spring-forward change gets zoneinfo's default
    (fold=0) offset, i.e. the pre-transition one; it never raises.
    """
    naive = datetime(on_date.year, on_date.month, on_date.day) + timedelta(minutes=minute)
    return naive.replace(tzinfo=LONDON).astimezone(UTC)


def _block_order(block: DayTemplateBlock) -> tuple[int, int, int]:
    return (block.start_minute, block.end_minute, block.id or 0)


def _load_blocks(session: Session, template_ids: list[int]) -> dict[int, list[DayTemplateBlock]]:
    grouped: dict[int, list[DayTemplateBlock]] = defaultdict(list)
    if not template_ids:
        return grouped
    rows = session.exec(
        select(DayTemplateBlock).where(DayTemplateBlock.template_id.in_(template_ids))
    ).all()
    for row in rows:
        grouped[row.template_id].append(row)
    for blocks in grouped.values():
        blocks.sort(key=_block_order)
    return grouped


def _to_out(template: DayTemplate, blocks: list[DayTemplateBlock]) -> DayTemplateOut:
    return DayTemplateOut(
        id=template.id,
        name=template.name,
        created_at=template.created_at,
        blocks=[TemplateBlockOut.model_validate(b) for b in blocks],
    )


def _get_owned_template(session: Session, user_id: int, template_id: int) -> DayTemplate:
    template = session.get(DayTemplate, template_id)
    if template is None or template.user_id != user_id:
        raise LookupError("Template not found")
    return template


def list_templates(session: Session, user_id: int) -> list[DayTemplateOut]:
    templates = list(session.exec(select(DayTemplate).where(DayTemplate.user_id == user_id)).all())
    templates.sort(key=lambda t: (t.name.casefold(), t.id))
    blocks = _load_blocks(session, [t.id for t in templates])
    return [_to_out(t, blocks[t.id]) for t in templates]


def create_template_from_day(
    session: Session, user_id: int, name: str, from_date: date
) -> DayTemplateOut:
    """Save every block of the user's `from_date` as a new template.

    Raises ValueError (bad name, no blocks) or DuplicateTemplateNameError.
    Reads the day without creating it.
    """
    cleaned = normalize_name(name)

    day = session.exec(
        select(Day)
        .where(Day.user_id == user_id, Day.date == from_date.isoformat())
        .order_by(Day.id)
    ).first()
    blocks: list[Block] = []
    if day is not None:
        blocks = list(
            session.exec(
                select(Block).where(Block.day_id == day.id).order_by(Block.start_utc)
            ).all()
        )
    snapshot: list[DayTemplateBlock] = []
    for block in blocks:
        start = utc_to_local_minute(block.start_utc, from_date)
        end = utc_to_local_minute(block.end_utc, from_date)
        if end <= start:
            # Entirely outside the local day once clamped: nothing to keep.
            continue
        snapshot.append(
            DayTemplateBlock(
                start_minute=start,
                end_minute=end,
                title=block.title,
                category=block.category,
                notes=block.notes,
            )
        )
    if not snapshot:
        raise ValueError("That day has no blocks to save")

    existing_names = session.exec(
        select(DayTemplate.name).where(DayTemplate.user_id == user_id)
    ).all()
    if any(existing.casefold() == cleaned.casefold() for existing in existing_names):
        raise DuplicateTemplateNameError("A template with that name already exists")

    template = DayTemplate(user_id=user_id, name=cleaned)
    session.add(template)
    session.flush()
    for row in snapshot:
        row.template_id = template.id
        session.add(row)
    session.commit()
    session.refresh(template)
    return _to_out(template, _load_blocks(session, [template.id])[template.id])


def delete_template(session: Session, user_id: int, template_id: int) -> None:
    """Delete a template and its blocks. Raises LookupError if not the user's."""
    template = _get_owned_template(session, user_id, template_id)
    for row in _load_blocks(session, [template.id])[template.id]:
        session.delete(row)
    # Children first, so the template row is never referenced once it is gone.
    session.flush()
    session.delete(template)
    session.commit()


def apply_template(
    session: Session,
    user_id: int,
    template_id: int,
    on_date: date,
    min_block_seconds: int,
) -> ApplyResult:
    """Create planned blocks on `on_date` from the template.

    A template block is skipped when it overlaps an existing block of that day
    or one created earlier in this apply, or when the DST change on that date
    squeezes it below the minimum block length.
    """
    template = _get_owned_template(session, user_id, template_id)
    template_blocks = _load_blocks(session, [template.id])[template.id]
    day = get_or_create_day(session, user_id, on_date.isoformat())
    occupied = list(session.exec(select(Block).where(Block.day_id == day.id)).all())

    created = 0
    skipped = 0
    for tb in template_blocks:
        start = local_minute_to_utc(on_date, tb.start_minute)
        end = local_minute_to_utc(on_date, tb.end_minute)
        try:
            validate_duration_seconds(start, end, min_block_seconds)
        except ValueError:
            skipped += 1
            continue
        if has_overlap(occupied, start, end):
            skipped += 1
            continue
        block = Block(
            day_id=day.id,
            start_utc=start,
            end_utc=end,
            title=tb.title,
            category=tb.category,
            notes=tb.notes,
            status=BlockStatus.planned,
        )
        session.add(block)
        occupied.append(block)
        created += 1

    session.commit()
    session.refresh(day)
    return ApplyResult(day=day, created=created, skipped=skipped)
