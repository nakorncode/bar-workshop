---
id: 20261231-1000-tools-are-command-line
status: in-force
superseded_by: none
created: 2026-12-31T10:00:00+07:00
work_item: none
---

# Tools in this repository are command line only, with no UI

## Decision

Helper tools are command line programs or scripts that read and write plain text files. No app, web page or other graphical interface is built for them.

## Why

The owner asks the agent to change settings for them and will not set values through a UI. A UI was the rejected option.

## Consequences

Every setting of a tool or mod lives in a file that can be edited and committed, and every action of a tool can be run as one command.
