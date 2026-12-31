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

Stacking follows a fixed order in the game source: every tweakunits slot first, then every tweakdefs slot, each by rising number. NuttyB is the reusable source: its tweaks are MIT and its configurator is Apache-2.0.

## Findings

| Finding | State | Source |
|---|---|---|
| Lobby options are `tweakdefs` and `tweakunits`, each unnumbered plus slots 1 to 29 (slots 1 to 29 are hidden options) | verified | `modoptions.lua` in beyond-all-reason/Beyond-All-Reason |
| All tweakunits slots run before all tweakdefs slots, each by rising number; a slot that fails is reported and skipped. The Yum Yum page states the opposite order | verified | `preProcessTweakOptions` in `gamedata/unitdefs_post.lua` |
| Yum Yum builds its library from a player's `optionsPresets.json` and keeps it in an online database; its preset list was not extracted | verified | page source |
| NuttyB presets are JSON: a sparse configuration plus `tweakdefs`/`tweakunits` file paths, with a minifier and a length check | unverified | read through a summarizing fetch of the preset schema and guide |
| NuttyB tweaks are MIT, the configurator is Apache-2.0 | unverified | README of nuttyb-community/nuttyb; reading the two license files would settle it |

## Sources

- https://bar-tweak-yum-yum.vercel.app/
- https://github.com/beyond-all-reason/Beyond-All-Reason (`modoptions.lua`, `gamedata/unitdefs_post.lua`)
- https://github.com/nuttyb-community/nuttyb
