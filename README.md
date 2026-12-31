# bar-workshop

Mods, tweaks and AI bots for [Beyond All Reason](https://www.beyondallreason.info/), made for fun.

Folders are added as work appears:

| Folder | Holds |
| --- | --- |
| `tweaks/` | tweakdefs and tweakunits snippets |
| `mods/` | mutators, one `<name>.sdd` folder each |
| `ai/` | bots |
| `widgets/` | LuaUI widgets |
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
