from datetime import date, datetime

from fastapi import HTTPException


def parse_date_param(value: str | None, field: str) -> date:
    """Parse a YYYY-MM-DD request value, or answer 400 naming the field."""
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=400, detail=f"{field} must be a valid YYYY-MM-DD"
        ) from None
