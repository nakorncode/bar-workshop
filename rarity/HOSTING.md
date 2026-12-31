# Hosting a rarity match

These steps have not been tried in a game by this repository yet.

## Test first

1. Create your own room with a password, so nobody joins while you test.
2. Paste the two lines of one preset, for example [classic](classic/classic.txt), one at a time into the room chat.
3. Add bots, then start the match.
4. Check that unit names show `Mk.N` or `Cursed Mk.N` and that the bots build and fight.

## Host for others

1. Create the room and paste the preset lines.
2. Paste the line from [welcome-message.txt](welcome-message.txt), so players find this page.
3. Add bots and start.

To remove the tweaks: `!bset tweakdefs 0`, `!bset tweakdefs1 0`, `!bset tweakdefs3 0`.

## Bots

A rarity-aware bot of our own does not exist yet. For now use the game's BARbarian, or [Apex](https://github.com/apexearth/bar-ai) by apexearth:

- Only the player hosting the bot installs it. Download `Apex-AI-<version>-INSTALL.zip` from the latest release, close the game, extract it and run `Install.bat`.
- Then choose **Add AI** and pick **Apex**.
- Each release fits one engine version. After a game engine update, install again with a matching release.
- Keep one Apex version installed: a hosted room does not pass on which version you picked.
