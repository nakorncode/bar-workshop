---
id: 20261231-1100-rarity-aware-ai
created: 2026-12-31T11:00:00+07:00
work_item: none
status: current
superseded_by: none
---

# How can a bot prefer high-rarity units?

## Question

The owner wants a bot that builds high-rarity combat units more often while building factories and economy as usual. Which way of doing this works, and where?

## Answer

Lobby tweak lines cannot do it, because they only change unit definitions. The shortest way is a game gadget that swaps the engine AI's factory orders, which Beyond All Random already ships as `ai_rarity_advisor.lua`; it needs the game files changed. A native AI (BARb fork) is the other way and needs C++ work.

## Findings

| Finding | State | Source |
|---|---|---|
| `tweakdefs` and `tweakunits` change definitions only and add no gadget | verified | `gamedata/unitdefs_post.lua` |
| Rarity is stored in `customparams.rarity`; cursed units have `customparams.cursed` instead | verified | `mod.lua` of Beyond All Random |
| `ai_rarity_advisor.lua` is a synced gadget: with 50% chance it replaces an engine AI factory's non-builder order with the highest-rarity armed mobile unit of that factory | verified | read of the file |
| That gadget ignores cost and always picks one unit per factory, anti-air and aircraft included | verified | read of the file |
| The BARb AngelScript bindings expose no custom parameters, while the C++ reads them | verified | `src/circuit/script/InitScript.cpp`, branch `barbarian`, e3bebd3 |
| The gadget works only where the game is loaded with it (local dev game or mutator), not in normal online rooms | unverified | loading a mutator in a skirmish and in a hosted room would settle it |

## Sources

- https://github.com/bazilio91/beyond-all-random
- https://github.com/rlcevg/CircuitAI/tree/barbarian
