# Roadmap

This is the public roadmap for `dsh-handoff`. It describes direction, not a delivery promise.

## Current preview (`0.1.0-alpha.11`)

Working and verified on Windows with DSH `0.3.0-rc.2`:

- Native left-navigation entry “交接单” and a main panel.
- A single isolated demo item shown in the panel.
- Read-only display of a configured real handoff directory: `_index.md` rows + each Markdown H1 (seq, name, summary, keywords, updated time).
- Panel editor for real items: title, summary, Markdown body; safe save writes the item file and `_index.md`, updates timestamps, keeps up to three pre-save backups, and rejects stale revisions.
- `/handoff <topic>` for real items: reads the full item, asks the current agent to rewrite title/summary/body via dedicated tools, binds that topic to the session, records the session title, and reuses the same revision/backup-safe save path. Falls back to the isolated demo only when no real library is configured.
- Backup panel for real items: lists up to three pre-save snapshots, previews a snapshot's full content, restores with a pre-restore backup, and offers one-click undo by restoring the newest backup.
- Backup diff view: compares a snapshot with the current title, summary, keywords and body lines.
- Search and tags: full-text search (active bodies + archived metadata), keyword/tag filtering, keyword editing in the editor, and an operation-history panel.
- Tag bars collapse to one line with expand/collapse controls (both global and per-card); initial summaries are normalized to content-area descriptions.
- Index check/rebuild: validates `_index.md` against active files (missing rows, duplicates, archived-in-index, missing files), and rebuilds safely after backing up the old index.
- Archive flow for real items: hourly/startup auto-archive after 30 days without an update, manual archive, archived section in the panel, and restore that keeps the original `updated_at` while recording `reactivatedAt` for a fresh 30-day grace period.
- `/handoff` command → current agent reads the demo item → rewrites title, summary and body → calls `handoff_save`.
- Revision check and one backup of the previous demo version per save.
- Runtime data stored under the user's `~/.dsh/handoff` (override: `DSH_HANDOFF_DATA_DIR`).
- No `AGENTS.md` runtime dependency and no edits to it.

## Next: make it useful for real handoffs

1. **True cross-window/external edit sync** and an operation log API for third-party tools.
2. **Retrieval polish** — source-session jump, quick-continue prompt, saved filters.
3. **Packaging** — npm bundle, tests in the public repo, broader DSH/OS support.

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
