"""Cloud Run service (shell owned by M2). Each slice owns one router."""
import os

from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI, Request  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402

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


@app.get("/health")
def health():
    return ok({"mock_ai": engine.MOCK_AI})


app.include_router(process.router)   # S2
app.include_router(records.router)   # S3
app.include_router(outputs.router)   # S4
app.include_router(alerts.router)    # S2
