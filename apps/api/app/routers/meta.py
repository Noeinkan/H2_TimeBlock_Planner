from fastapi import APIRouter

router = APIRouter(tags=["meta"])


@router.get("/healthz")
def healthz():
    return {"ok": True}


@router.get("/version")
def version():
    return {"version": "0.1.0"}
