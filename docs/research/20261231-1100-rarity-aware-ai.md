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

Lobby tweak lines cannot do it, because they only change unit definitions. For online rooms the way is a native AI that the host installs. apexearth's Apex is the best base: its script can already read custom parameters, so rarity can be handled in AngelScript without rebuilding the C++. Beyond All Random's `ai_rarity_advisor.lua` gadget is simpler but needs the game files changed.

## Findings

| Finding | State | Source |
|---|---|---|
| `tweakdefs` and `tweakunits` change definitions only and add no gadget | verified | `gamedata/unitdefs_post.lua` |
| Rarity is stored in `customparams.rarity`; cursed units have `customparams.cursed` instead | verified | `mod.lua` of Beyond All Random |
| `ai_rarity_advisor.lua` is a synced gadget: with 50% chance it replaces an engine AI factory's non-builder order with the highest-rarity armed mobile unit of that factory | verified | read of the file |
| That gadget ignores cost and always picks one unit per factory, anti-air and aircraft included | verified | read of the file |
| The upstream BARb AngelScript bindings expose no custom parameters, while the C++ reads them | verified | `src/circuit/script/InitScript.cpp`, branch `barbarian`, e3bebd3 |
$&
| Apex binds `CCircuitDef.GetCustomParam` for its AngelScript | verified | `cpp/src/circuit/script/InitScript.cpp` in apexearth/bar-ai, acc3eaa |
| An Apex release works in hosted multiplayer lobbies with only the host installing it | unverified | stated by its README; hosting one match would settle it |
| The AI sees the values that tweakdefs set, including `rarity` | unverified | logging `GetCustomParam("rarity")` in a match would settle it |

## Sources

- https://github.com/bazilio91/beyond-all-random
- https://github.com/rlcevg/CircuitAI/tree/barbarian
