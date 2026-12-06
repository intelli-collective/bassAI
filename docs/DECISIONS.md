# Decisions

Append-only. Newest at the bottom. Format: `## YYYY-MM-DD · title` then Decision, Why, Who.

## 2026-12-05 · Track 4 and the site assistant idea
- Decision: build Baas.ai for Track 4 (Future of Work).
- Why: a specific worker (site supervisor) with measurable time saved; strong local fit.
- Who: team

## 2026-12-06 · Vertical slices and contracts first
- Decision: four slices (S1 to S4), each owned end to end; contracts C1 to C6 frozen at I0.
- Why: members can't sync often; slices must build independently on fixtures.
- Who: team

## 2026-12-06 · Three agents, not five
- Decision: Site Analyst, Verifier, Reporter in ADK; records and planning are plain code.
- Why: saving confirmed data and rule-based alerts need no LLM; fewer moving parts.
- Who: team

## 2026-12-06 · Per-slice status files
- Decision: one status file per slice in `docs/status/`, edited only by its owner.
- Why: avoids merge conflicts and agents overwriting each other.
- Who: team

## 2026-12-06 · Rebalanced development split
- Decision: admin setup page S3 → S4; Reporter functions S1 → S4 (`engine/reporter/`); idle-equipment alert route S4 → S2 (`api/routers/alerts.py`).
- Why: even out build effort (M1 ~28 h, M2 ~28 h, M3 ~24 h, M4 ~25 h) and let M1 focus on video understanding.
- Who: team
