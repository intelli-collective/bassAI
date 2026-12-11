"""Cloud Run service (shell owned by M2). Each slice owns one router."""
import os

from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI, Request  # noqa: E402
from fastapi.exceptions import RequestValidationError  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from starlette.exceptions import HTTPException  # noqa: E402

import engine  # noqa: E402
from api.common.db import err, ok  # noqa: E402
from api.routers import alerts, outputs, process, records  # noqa: E402

app = FastAPI(title="Baas.ai API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:5173").split(","),
    allow_methods=["*"], allow_headers=["*"],
)


@app.exception_handler(engine.EngineError)
async def engine_error(_: Request, e: engine.EngineError):
    return JSONResponse(status_code=502, content=err(e.code, e.message))


# C5: every error uses the { ok, data, error } envelope, not FastAPI's { detail }.
HTTP_CODES = {
    400: "bad_request", 401: "unauthenticated", 403: "forbidden", 404: "not_found",
    405: "method_not_allowed", 409: "conflict", 422: "invalid_request", 429: "rate_limited",
}


@app.exception_handler(HTTPException)
async def http_error(_: Request, e: HTTPException):
    code = HTTP_CODES.get(e.status_code, "http_error")
    message = e.detail if isinstance(e.detail, str) else code.replace("_", " ")
    return JSONResponse(status_code=e.status_code, content=err(code, message), headers=e.headers)


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, e: RequestValidationError):
    first = e.errors()[0] if e.errors() else {}
    where = ".".join(str(p) for p in first.get("loc", ()) if p != "body")
    message = f"{where}: {first.get('msg')}" if where else "The request body is not valid."
    return JSONResponse(status_code=422, content=err("invalid_request", message))


@app.get("/health")
def health():
    return ok({"mock_ai": engine.MOCK_AI})


app.include_router(process.router)   # S2
app.include_router(records.router)   # S3
app.include_router(outputs.router)   # S4
app.include_router(alerts.router)    # S2
