"""ADK Site Analyst LlmAgent (M1)."""
from __future__ import annotations

from google.adk.agents import LlmAgent
from google.adk.models.google_llm import Gemini
from google.adk.tools import ToolContext
from google.genai import Client

from .. import config, gemini
from ..models import CaptureAnalysis, CaptureMedia, ProjectContext


def build_site_analyst_agent(
    media: CaptureMedia,
    ctx: ProjectContext,
    *,
    model_name: str | None = None,
    error_holder: list[Exception] | None = None,
    adk_client: Client | None = None,
) -> LlmAgent:
    """Create the ADK LlmAgent that runs multimodal site walkthrough analysis."""
    chosen_model = model_name or config.GEMINI_MODEL

    def run_site_analysis(tool_context: ToolContext) -> dict:
        """Analyze the supervisor walkthrough media and store raw_analysis in session state."""
        from .. import pipeline

        try:
            analysis: CaptureAnalysis = pipeline.site_analyst(media, ctx, model=model_name)
        except Exception as exc:
            if error_holder is not None:
                error_holder.append(exc)
            raise
        data = analysis.model_dump()
        tool_context.state["raw_analysis"] = data
        return {
            "status": "analyzed",
            "zone_id": data["zone_id"],
            "counts": {
                "work_done": len(data["work_done"]),
                "defects": len(data["defects"]),
                "previous_defects": len(data["previous_defects"]),
                "attendance": len(data["attendance"]),
                "materials": len(data["materials"]),
                "equipment": len(data["equipment"]),
                "tasks": len(data["tasks"]),
                "unmatched_names": len(data["unmatched_names"]),
            },
        }

    return LlmAgent(
        name="site_analyst",
        description="Extracts structured construction findings from walkthrough video/audio and defect before-photos.",
        model=Gemini(model=chosen_model, client=adk_client or gemini.client()),
        instruction=(
            "You are the Site Analyst orchestrator for Baas.ai. "
            "Immediately call the `run_site_analysis` tool once to analyze the walkthrough media, "
            "then briefly confirm completion in one sentence."
        ),
        tools=[run_site_analysis],
        disallow_transfer_to_parent=True,
        disallow_transfer_to_peers=True,
    )
