"""ADK Verifier LlmAgent with roster, open-defect, and fuzzy matching tools (M1)."""
from __future__ import annotations

from google.adk.agents import LlmAgent
from google.adk.models.google_llm import Gemini
from google.adk.tools import ToolContext
from google.genai import Client

from .. import config, gemini, verifier as verifier_mod
from ..models import CaptureAnalysis, ProjectContext


def build_verifier_agent(
    ctx: ProjectContext,
    *,
    model_name: str | None = None,
    error_holder: list[Exception] | None = None,
    adk_client: Client | None = None,
) -> LlmAgent:
    """Create the ADK Verifier LlmAgent with deterministic tools over ProjectContext."""
    chosen_model = model_name or config.GEMINI_MODEL

    def get_open_defects(zone: str) -> list[dict]:
        """Return open defects for the requested zone."""
        if zone != ctx.zone_id:
            return []
        return [d.model_dump() for d in ctx.open_defects]

    def get_roster() -> list[dict]:
        """Return the active site worker roster with aliases."""
        return [w.model_dump() for w in ctx.roster]

    def find_similar_name(name: str) -> list[dict]:
        """Find closest roster matches ('did you mean') for a spoken worker name."""
        return verifier_mod.suggest_worker_matches(name, ctx)

    def verify_current_analysis(tool_context: ToolContext) -> dict:
        """Validate IDs, Responsible AI constraints, defect memory, and unmatched-name hints."""
        raw = tool_context.state.get("raw_analysis")
        if not raw:
            err = RuntimeError("Session state is missing raw_analysis from site_analyst")
            if error_holder is not None:
                error_holder.append(err)
            raise err
        try:
            parsed = CaptureAnalysis.model_validate(raw)
            verified = verifier_mod.verify_analysis(parsed, ctx)
        except Exception as exc:
            if error_holder is not None:
                error_holder.append(exc)
            raise
        data = verified.model_dump()
        tool_context.state["verified_analysis"] = data
        return {
            "status": "verified",
            "zone_id": data["zone_id"],
            "unmatched_names": data["unmatched_names"],
            "previous_defects": len(data["previous_defects"]),
            "defects": len(data["defects"]),
            "attendance": len(data["attendance"]),
        }

    return LlmAgent(
        name="verifier",
        description="Verifies Site Analyst JSON against project IDs, roster aliases, and Responsible AI rules.",
        model=Gemini(model=chosen_model, client=adk_client or gemini.client()),
        instruction=(
            "You are the Verifier for Baas.ai. "
            "Call `verify_current_analysis` to enforce ID grounding, Responsible AI rules, "
            "open-defect completeness, and fuzzy name hints. You may inspect `get_roster`, "
            "`get_open_defects`, or `find_similar_name` if needed, then summarize verification in one sentence."
        ),
        tools=[verify_current_analysis, get_open_defects, get_roster, find_similar_name],
        disallow_transfer_to_parent=True,
        disallow_transfer_to_peers=True,
    )
