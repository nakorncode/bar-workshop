---
id: 20261231-1100-content-is-grouped-by-theme
status: in-force
superseded_by: none
created: 2026-12-31T11:00:00+07:00
work_item: none
---

# Content is grouped in one folder per theme, with one paste-ready file per tweak

## Decision

Each theme has a top-level folder (first one: `rarity/`) holding its tweaks and its bot. Each tweak has its own subfolder with one plain `.txt` of lobby lines.

## Why

The owner wants to open the repository, find a theme and copy and paste. Folders by type (`tweaks/`, `ai/`) were the rejected option.

## Consequences

A changed tweak is committed as its regenerated `.txt`. `tools/`, `reference/` and `docs/` stay shared.
