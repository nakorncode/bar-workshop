# bar-workshop

Mods, tweaks and AI bots for [Beyond All Reason](https://www.beyondallreason.info/), made for fun.

One folder per theme. Open a tweak folder and copy the lines from its `.txt`.

| Folder | Holds |
| --- | --- |
| [`rarity/`](rarity/README.md) | random unit rarity: paste-ready tweaks, later a bot for it |
| `reference/` | other people's work kept for study |
| `tools/` | helper scripts |
| `docs/` | goal, plan and research notes |

## Tweak tool

Needs Node 24. Edit the Lua, then build the lobby lines and paste them into the game room.

```sh
node tools/tweak.ts decode <lines.txt> <dir>
node tools/tweak.ts encode <dir> -o <lines.txt>
```

Files are named `tweakdefs.lua`, `tweakdefs1.lua` to `tweakdefs29.lua`, and the same for `tweakunits`. A slot over 16384 characters is refused; `--max` changes the limit.

## License

GPL-2.0-or-later, see [LICENSE](LICENSE). Third-party material keeps its own license.
