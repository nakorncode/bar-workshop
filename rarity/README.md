# Rarity

Everything for playing Beyond All Reason with random unit rarity. Open a folder, open its `.txt`, and paste each line into the game room chat.

| Folder | What you get | Escalate | Cursed | Guaranteed per factory |
| --- | --- | --- | --- | --- |
| [classic](classic/classic.txt) | the shipped defaults | 75% | 20% | Mk.7 or higher |
| [tame](tame/tame.txt) | closer to normal balance | 45% | 10% | Mk.4 or higher |
| [chaos](chaos/chaos.txt) | very high tiers everywhere | 92% | 30% | Mk.12 or higher |
| [trait-hunt](trait-hunt/trait-hunt.txt) | traits almost guaranteed | 60% | 15% | Mk.9 or higher |
| [tier-lock](tier-lock/tier-lock.txt) | add-on: the whole match is one random tech tier | - | - | - |

Pick one of the first four (two lines: `tweakdefs` and `tweakdefs1`). `tier-lock` adds one line (`tweakdefs3`) on top.

Rarity shows as `Mk.0` to `Mk.28`; weaker units show as `Cursed Mk.N`.

To remove them: `!bset tweakdefs 0`, `!bset tweakdefs1 0`, `!bset tweakdefs3 0`.

To host a match, with bots and a welcome message, see [HOSTING.md](HOSTING.md).

## Credit

Built from [Beyond All Random](https://github.com/bazilio91/beyond-all-random) v34 by LoH, which is based on the Random Rarities mod by AMBO and MGGW. This is their work, not covered by this repository's license.
