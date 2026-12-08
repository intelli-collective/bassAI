"""Live Gemini + ADK smoke check for M1 (MOCK_AI=false).

Usage:
    MOCK_AI=false .venv/bin/python -m engine.eval.smoke
    MOCK_AI=false .venv/bin/python -m engine.eval.smoke --video engine/eval/videos/z01_clip.mp4 --zone Z-01
"""
from __future__ import annotations

import argparse
import json
import sys

from engine import analyze, config, gemini, schema_builder
from engine.eval.run_eval import ctx_for
from engine.models import CaptureAnalysis, CaptureMedia, EngineError


def run_smoke(video_path: str | None = None, zone_id: str = "Z-01") -> int:
    print(f"Backend={config.GEMINI_BACKEND} Model={config.GEMINI_MODEL} USE_ADK={config.USE_ADK}")
    ctx = ctx_for(zone_id)
    schema = schema_builder.build(ctx)

    try:
        raw = gemini.generate_json(
            config.GEMINI_MODEL,
            ["Return an empty CaptureAnalysis JSON for zone Z-01 with previous_defects marked not_visible."],
            schema,
            "You output strict JSON matching the schema.",
            temperature=0.0,
        )
        parsed = CaptureAnalysis.model_validate(json.loads(raw))
        print(f"1. Structured JSON check OK (zone={parsed.zone_id})")
    except EngineError as exc:
        print(f"1. Structured JSON check FAILED ({exc.code}): {exc.message}", file=sys.stderr)
        return 1

    if video_path:
        try:
            out = analyze(CaptureMedia(video_uri=video_path), ctx)
            print("2. Full video analyze() OK:")
            print(out.model_dump_json(indent=2))
        except EngineError as exc:
            print(f"2. Full video analyze() FAILED ({exc.code}): {exc.message}", file=sys.stderr)
            return 1

    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Smoke-test live Gemini credentials and M1 pipeline.")
    parser.add_argument("--video", help="Optional local .mp4 walkthrough clip to analyze end-to-end.")
    parser.add_argument("--zone", default="Z-01", help="Zone ID from demo-project.json (default: Z-01).")
    args = parser.parse_args(argv)
    return run_smoke(video_path=args.video, zone_id=args.zone)


if __name__ == "__main__":
    raise SystemExit(main())
