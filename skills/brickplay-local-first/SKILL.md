---
name: brickplay-local-first
description: Build, repair, or review a LEGO set in this Brickplay checkout using local models for implementation and visual checks. Use for local-first work on sets, including playback and minifigure placement issues.
---

# Brickplay Local First

Follow the repository's [Local Model Build workflow](../local-model-build/SKILL.md)
for planning, model selection, retries and reporting. Use the checkout's
[Brickplay import skill](../brickplay-import/SKILL.md) for set conventions and
acceptance checks. Resolve both from the repository's `skills/` directory
even when invoked through `.agents/skills/`.

Use `skills/local-model-build` as the workflow's `$skill` directory for its
[Python controller](../local-model-build/scripts/run.py). Check for a trusted
adapter before launching. Keep model calls sequential and review the compact
run summary. If local execution is blocked, report the specific gap before
taking over implementation or inspecting large logs in Codex.

For figure repairs, include the reported page, the section inspection view
and the finished scene in the local visual review. Check wrist and accessory
attachment, alternate headwear and visibility during playback. Run `npm test`
and report what was actually verified.
