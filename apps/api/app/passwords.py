import bcrypt

from app.config import get_settings

MIN_PASSWORD_LENGTH = 12


def hash_password(password: str, rounds: int | None = None) -> str:
    settings = get_settings()
    r = rounds or settings.bcrypt_rounds
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt(r)).decode()


def verify_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode(), password_hash.encode())
