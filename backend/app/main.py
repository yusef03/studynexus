from urllib.parse import unquote

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from app.config import settings
from app.routers import auth, beitraege, events, health, importieren, kalender, me, stats, study_plan, tasks, universities
from app.routers.admin import router as admin_router


async def ohne_nullzeichen(request: Request) -> None:
    """Postgres kann das Nullzeichen nicht speichern. Eine Stelle für alle Texte, Pfade und Suchen."""
    ist_json = "json" in request.headers.get("content-type", "")
    if "\x00" in unquote(str(request.url)) or (ist_json and b"\\u0000" in await request.body()):
        raise HTTPException(422, "Der Text enthält ein ungültiges Zeichen.")


app = FastAPI(
    dependencies=[Depends(ohne_nullzeichen)],
    title="StudyNexus API",
    version="0.1.0",
    # Die Beschreibung der Schnittstelle ist nur beim Entwickeln offen
    docs_url=None if settings.ist_produktion else "/api/docs",
    redoc_url=None if settings.ist_produktion else "/api/redoc",
    openapi_url=None if settings.ist_produktion else "/api/openapi.json",
)


@app.exception_handler(RequestValidationError)
async def eingabe_ungueltig(_: Request, fehler: RequestValidationError) -> JSONResponse:
    """Ohne die Eingabe selbst, sonst stünde zum Beispiel ein Passwort in der Antwort."""
    return JSONResponse({"detail": [{"loc": f["loc"], "msg": f["msg"], "type": f["type"]} for f in fehler.errors()]}, 422)


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-Admin-Token"],
)

app.include_router(health.router, prefix="/api/v1")
app.include_router(auth.router, prefix="/api/v1")
app.include_router(universities.router, prefix="/api/v1")
app.include_router(study_plan.router, prefix="/api/v1")
app.include_router(stats.router, prefix="/api/v1")
app.include_router(me.router, prefix="/api/v1")
app.include_router(tasks.router, prefix="/api/v1")
app.include_router(events.router, prefix="/api/v1")
app.include_router(kalender.router, prefix="/api/v1")
app.include_router(beitraege.router, prefix="/api/v1")
app.include_router(importieren.router, prefix="/api/v1")
app.include_router(admin_router, prefix="/api/v1")
