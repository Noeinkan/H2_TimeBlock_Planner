from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    admin_username: str = "admin"
    admin_password: str = ""
    recovery_email: str = ""
    recovery_origin: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_pass: SecretStr = SecretStr("")
    email_from: str = ""
    tz: str = "Europe/London"
    cookie_secure: bool = True
    db_path: str = "/data/db.sqlite"
    backup_dir: str = ""
    backup_retention_days: int = 30
    session_days: int = 30
    bcrypt_rounds: int = 12
    rate_limit_max_failures: int = 5
    rate_limit_window_seconds: int = 900
    min_block_seconds: int = 300
    # Personal API key. Stays on the server; never sent to the browser.
    linear_api_key: str = ""
    # Workflow state name used when Push closes a linked issue. Falls back to
    # the team's first completed state when this name is missing.
    linear_done_state: str = "Done"
    linear_sync_comment: bool = True
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = ""
    gmail_sync_query: str = "is:starred"
    ms_client_id: str = ""
    ms_client_secret: str = ""
    ms_tenant: str = "common"
    ms_redirect_uri: str = ""
    outlook_sync_filter: str = "flagged"


@lru_cache
def get_settings() -> Settings:
    return Settings()


def reset_settings_cache() -> None:
    get_settings.cache_clear()


def resolve_db_path(settings: Settings | None = None) -> str:
    s = settings or get_settings()
    path = Path(s.db_path)
    if not path.is_absolute():
        # Resolve relative to repo root (two levels up from apps/api)
        root = Path(__file__).resolve().parents[3]
        path = root / s.db_path
    path.parent.mkdir(parents=True, exist_ok=True)
    return str(path)
