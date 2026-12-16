# Roadmap

This is the public roadmap for `dsh-handoff`. It describes direction, not a delivery promise.

## Current preview (`0.1.0-alpha.2`)

Working and verified on Windows with DSH `0.3.0-rc.2`:

- Native left-navigation entry “交接单” and a main panel.
- A single isolated demo item shown in the panel.
- Read-only display of a configured real handoff directory: `_index.md` rows + each Markdown H1 (seq, name, summary, keywords, updated time). The real directory is not written.
- `/handoff` command → current agent reads the demo item → rewrites title, summary and body → calls `handoff_save`.
- Revision check and one backup of the previous demo version per save.
- Runtime data stored under the user's `~/.dsh/handoff` (override: `DSH_HANDOFF_DATA_DIR`).
- No `AGENTS.md` runtime dependency and no edits to it.

## Next: make it useful for real handoffs

1. **Real data write path** — the real library is read-only today; add selected-item full view, save through the Host, stable IDs/metadata, index maintenance, and a verified rollback path.
2. **Editor** — edit content/title/summary from the panel; save through the Host; record actual revision and update source.
3. **Backups** — keep at most three per item, view them, preview a diff, restore with a pre-restore backup, and undo the last action.
4. **Index** — generate/sync `_index.md` from active items; archived items are excluded.
5. **Archive** — after 30 days without update, mark as archived; manual archive/restore; restore grants a new 30-day period without falsifying the last content edit time.
6. **Retrieval and navigation** — search, filters, tags, source-session jump, quick-continue prompt.

## Later

- Native prompt handling without `AGENTS.md` (e.g. `收工` reminders through plugin-owned prompt mechanics).
- Current-session-to-handoff binding.
- Data self-check, export/import, batch actions, cross-window/external-edit sync.
- Packaging for npm and broader DSH version support.

## Non-goals for the first usable release

- Uploading handoff content anywhere by default.
- Rewriting or depending on a user's `AGENTS.md`.
- Storing plugin data inside a DSH workspace or in this repository.

## Design baseline

The plugin is a DSH bundle with a Host half and a Client half:

- canonical data lives outside the repository and outside any workspace;
- routine writes go through the plugin Host;
- every update is revision checked and backed up;
- the model is a caller of plugin tools, not the owner of file writes;
- Markdown remains readable without the plugin.

See the project README for the current, verified scope and installation notes.
