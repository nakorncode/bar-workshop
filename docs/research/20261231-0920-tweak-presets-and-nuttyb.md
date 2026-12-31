---
id: 20261231-0920-tweak-presets-and-nuttyb
created: 2026-12-31T09:20:00+07:00
work_item: none
status: current
superseded_by: none
---

# How do community tweak presets load, and how is NuttyB built?

## Question

What rules govern stacking tweak mods, and what can we reuse from NuttyB and BAR Tweak Yum Yum?

## Answer

Stacking follows a fixed order: every tweakdefs slot first, then every tweakunits slot, higher numbers later. NuttyB is the reusable source: its tweaks are MIT and its configurator is Apache-2.0.

## Findings

| Finding | State | Source |
|---|---|---|
| Lobby options include `tweakdefs`, `tweakdefs1`-`9`, `tweakunits`, `tweakunits1`-`9` | verified | option dump inside the Yum Yum page source |
| All tweakdefs slots run first in number order, then tweakunits; tweakunits wins; a slot that fails to compile is skipped | unverified | stated by the Yum Yum page; a local test or the game source would settle it |
| Yum Yum builds its library from a player's `optionsPresets.json` and keeps it in an online database; its preset list was not extracted | verified | page source |
| NuttyB presets are JSON: a sparse configuration plus `tweakdefs`/`tweakunits` file paths, with a minifier and a length check | unverified | read through a summarizing fetch of the preset schema and guide |
| NuttyB tweaks are MIT, the configurator is Apache-2.0 | unverified | README of nuttyb-community/nuttyb; reading the two license files would settle it |

## Sources

- https://bar-tweak-yum-yum.vercel.app/
- https://github.com/nuttyb-community/nuttyb
