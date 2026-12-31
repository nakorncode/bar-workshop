---
id: 20261231-0930-community-bar-ais
created: 2026-12-31T09:30:00+07:00
work_item: none
status: current
superseded_by: none
---

# How are community BAR AIs built?

## Question

Which base should our own AI start from?

## Answer

Both are forks in the CircuitAI family. apexearth/bar-ai is the better one to study, with JSON config, AngelScript logic and a headless match harness, It has no license file, but its author, a friend of the owner, allows the owner to copy from it, with credit. CircuitAI and the S3K fork are GPL-2.0, the same family as this repository.

## Findings

| Finding | State | Source |
|---|---|---|
| S3KCentrifugal/CircuitAI is a GPL-2.0 C++ fork of rlcevg/CircuitAI, pushed 2026-12-30; its own changes are not documented in the README | verified | `gh repo view`, repository README |
| apexearth/bar-ai has no license; pushed 2026-12-30 | verified | `gh repo view apexearth/bar-ai` |
| Its author allows the owner to copy from it | verified | the owner, 2026-12-31 (verbal permission) |
| bar-ai layers JSON config, AngelScript logic and a C++ DLL, forked from BARb | unverified | README summary; reading the tree would settle it |
| It installs under `<BAR>\data\engine\<engine>\AI\Skirmish\`, each build tied to one engine version; only the host needs it online | unverified | README summary; a local install would settle it |
| It has headless match and tournament scripts | unverified | README summary; running `run_match.py` would settle it |

## Sources

- https://github.com/S3KCentrifugal/CircuitAI
- https://github.com/apexearth/bar-ai
- https://github.com/rlcevg/CircuitAI
