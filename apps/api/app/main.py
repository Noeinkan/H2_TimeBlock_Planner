from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.db import init_db
from app.routers import auth, blocks, day, inbox, linear, meta, stats, sync, templates, week


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


def create_app(*, lifespan_context=lifespan) -> FastAPI:
    app = FastAPI(title="H2 TimeBlock Planner API", lifespan=lifespan_context)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(meta.router, prefix="/api")
    app.include_router(auth.router, prefix="/api")
    app.include_router(day.router, prefix="/api")
    app.include_router(blocks.router, prefix="/api")
    app.include_router(inbox.router, prefix="/api")
    app.include_router(stats.router, prefix="/api")
    app.include_router(templates.router, prefix="/api")
    app.include_router(week.router, prefix="/api")
    app.include_router(linear.router, prefix="/api")
    app.include_router(sync.router, prefix="/api")
    return app


app = create_app()
