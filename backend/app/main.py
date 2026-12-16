import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from .config import CORS_ORIGINS, SEED_DEMO
from .database import Base, engine
from .routers import admissions, appointments, auth, beds, billing, dashboard, doctors, patients
from .seed import seed

log = logging.getLogger("hims")


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    if SEED_DEMO:
        seed()
    yield


app = FastAPI(
    title="HIMS API",
    version="1.0.0",
    description="Hospital Information Management System - MVP. Authorize with the JWT from POST /api/auth/login.",
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_credentials=False,
                   allow_methods=["*"], allow_headers=["*"])

for r in (auth.router, patients.router, doctors.router, appointments.router, beds.router,
          admissions.router, billing.router, dashboard.router):
    app.include_router(r, prefix="/api")


@app.get("/health", tags=["Health"])
def health():
    return {"status": "ok"}


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    msgs = []
    for e in exc.errors():
        loc = [str(x) for x in e["loc"] if x not in ("body", "query", "path")]
        msg = e["msg"].replace("Value error, ", "")
        msgs.append(f"{'.'.join(loc)}: {msg}" if loc else msg)
    return JSONResponse(status_code=422, content={"detail": "; ".join(msgs)})


@app.exception_handler(StarletteHTTPException)
async def http_handler(request: Request, exc: StarletteHTTPException):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.exception("Unhandled error on %s", request.url.path)  # details go to logs, never to the client
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})
