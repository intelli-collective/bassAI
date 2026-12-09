"""Google ADK SequentialAgent orchestration behind engine.analyze() (M1)."""
from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
import warnings

from google.adk.agents import SequentialAgent
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import Client, types

from .. import gemini
from ..models import CaptureAnalysis, CaptureMedia, EngineError, ProjectContext
from .site_analyst import build_site_analyst_agent
from .verifier import build_verifier_agent

APP_NAME = "baas_ai_engine"


def build_pipeline_agent(
    media: CaptureMedia,
    ctx: ProjectContext,
    *,
    model_name: str | None = None,
    error_holder: list[Exception] | None = None,
    adk_client: Client | None = None,
) -> SequentialAgent:
    """Construct the two-stage SiteAnalyst -> Verifier ADK SequentialAgent."""
    analyst = build_site_analyst_agent(
        media, ctx, model_name=model_name, error_holder=error_holder, adk_client=adk_client
    )
    verifier = build_verifier_agent(
        ctx, model_name=model_name, error_holder=error_holder, adk_client=adk_client
    )
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", DeprecationWarning)
        return SequentialAgent(
            name="baas_site_pipeline",
            description="Two-stage construction site walkthrough analysis and verification pipeline.",
            sub_agents=[analyst, verifier],
        )


async def _run_pipeline_async(
    media: CaptureMedia,
    ctx: ProjectContext,
    *,
    model_name: str | None = None,
) -> CaptureAnalysis:
    error_holder: list[Exception] = []
    adk_client = gemini.new_client()
    try:
        pipeline_agent = build_pipeline_agent(
            media, ctx, model_name=model_name, error_holder=error_holder, adk_client=adk_client
        )
        session_service = InMemorySessionService()
        session = await session_service.create_session(app_name=APP_NAME, user_id="m1_engine")
        runner = Runner(app_name=APP_NAME, agent=pipeline_agent, session_service=session_service)

        user_msg = types.Content(
            role="user",
            parts=[types.Part.from_text(text=f"Analyze and verify walkthrough capture for zone {ctx.zone_id}.")],
        )

        try:
            async for _ in runner.run_async(
                user_id=session.user_id,
                session_id=session.id,
                new_message=user_msg,
            ):
                pass
        except Exception:
            if error_holder:
                for err in error_holder:
                    if isinstance(err, EngineError):
                        raise err
            raise

        if error_holder:
            for err in error_holder:
                if isinstance(err, EngineError):
                    raise err

        updated = await session_service.get_session(
            app_name=APP_NAME,
            user_id=session.user_id,
            session_id=session.id,
        )
        verified_data = updated.state.get("verified_analysis") if updated else None
        if not verified_data:
            raise RuntimeError("ADK pipeline finished without verified_analysis in session state")
        return CaptureAnalysis.model_validate(verified_data)
    finally:
        await adk_client.aio.aclose()


def run_pipeline(
    media: CaptureMedia,
    ctx: ProjectContext,
    *,
    model_name: str | None = None,
) -> CaptureAnalysis:
    """Execute the ADK SequentialAgent synchronously from engine.analyze()."""
    coro = _run_pipeline_async(media, ctx, model_name=model_name)
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coro)

    with ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(asyncio.run, coro).result()
