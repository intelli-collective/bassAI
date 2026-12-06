# ADK agents (M1)

Target structure:

- `site_analyst.py`: ADK `LlmAgent` that calls `pipeline.site_analyst` as a tool (video + context → C2 JSON)
- `verifier.py`: ADK agent with tools `get_open_defects(zone)`, `get_roster()`, `find_similar_name(name)`
- `reporter.py`: ADK agent with tools over confirmed records

Check the current ADK docs for the agent and tool APIs before writing these. Keep `engine/__init__.py` (C1) unchanged: the agents sit behind it.
