#!/usr/bin/env bash
set -euo pipefail
# Runs inside the API container; updates the stored password hash for `admin`
# to match $ADMIN_PASSWORD from the container env (which Docker populates
# from /opt/tb/.env on the host).
python - <<'PY'
import os, sys
from sqlmodel import Session, select
from app.models import User
from app.passwords import hash_password, verify_password

username = os.environ.get("ADMIN_USERNAME", "admin")
password = os.environ.get("ADMIN_PASSWORD", "")

if len(password) < 16:
    print(f"REFUSED: ADMIN_PASSWORD length={len(password)} (<16)", file=sys.stderr)
    sys.exit(2)

from app.db import get_engine
eng = get_engine()
with Session(eng) as s:
    user = s.exec(select(User).where(User.username == username)).first()
    if not user:
        print(f"REFUSED: no user named {username!r} in DB", file=sys.stderr)
        sys.exit(3)
    if verify_password(password, user.password_hash):
        print(f"NOOP: hash for {username!r} already matches ADMIN_PASSWORD")
        sys.exit(0)
    user.password_hash = hash_password(password)
    s.add(user)
    s.commit()
    print(f"OK: updated password_hash for {username!r}")
PY