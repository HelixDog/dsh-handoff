# Roadmap

This is the public roadmap for `dsh-handoff`. It describes direction, not a delivery promise.

## Current preview (`0.1.0-beta.9`)

Working and verified on Windows with DSH `0.4.0-rc.2` (the current supported runtime; isolated web-profile acceptance with synthetic data: load, panel, tools, prompt section, `/handoff` read→save loop, data flows, restart, actual plugin-manager disable/enable; beta.8 adds on-demand folder-picker resolution; beta.9 adds source-conversation jump, continue-topic draft, saved filters and operation-log rotation). Earlier acceptance on `0.3.0-rc.2` and the `0.3.0-rc.4` regression belong to beta.6 history; DSH 0.3.x is no longer in this release's support range:

- Native left-navigation entry “交接单” and a main panel; an isolated demo item is used only when no real library is configured.
- Panel configuration guide: choose an existing handoff directory, validate it (`_index.md` + `## 话题清单`), save `settings.json`, and back up the previous settings.
- Plugin-owned system-prompt guidance for on-demand handoff reading at conversation start: tells the model to read the configured `_index.md` and then only the matching topic file; no personal `AGENTS.md` rule is needed. The plugin does not read or inject handoff bodies itself for this guide.
- Real item list, editor (title, summary, keywords, body), revision checks, pre-save backups, backup preview/restore/undo and backup diff.
- Cross-window/external-edit sync: Host file watching plus a long-poll JSON endpoint (`/handoff/api/watch`) wakes every open panel; an editor whose item changed elsewhere shows a conflict notice and an explicit “load latest” button instead of overwriting.
- Host API registration waits for the optional `webServer` service with `ctx.inject`; this fixed the DSH `0.3.0-rc.4` startup 404 in the panel and is verified again on 0.4.0-rc.2 (re-registers if the service restarts).
- `/handoff` follow-up messages carry a non-empty `id` and `role: 'user'`, matching the DSH 0.4 `UserMessage` contract used by inbox projections and session-log validation.
- 30-day auto-archive, manual archive, archived section, and restore with a fresh grace period.
- Full-text search (active bodies + archived metadata), tag filtering, collapsible global and per-card tag rows, and operation history.
- Retrieval boost: clickable source-conversation title (from `lastSessionId`) opens the session that last updated the handoff; “继续这个话题” opens a new conversation with a handoff-reading prompt prefilled in the composer (never auto-sent; an existing draft is appended to); search text and active tag persist locally, restore after reload, re-run the search, and clear together with “清除筛选”.
- Operation-log rotation: `host-events.jsonl` rotates to `.1` at 2 MB; operation history reads both files.
- First-open token-cost notice for `/handoff` with “do not show again” and a footer link to show it again; native folder picker for the configuration path, resolved when clicked so a late `uiWorkspace` service is usable on DSH 0.4, with manual-path fallback.
- Configuration card shows the current directory and an explicit “更改目录” action; the edit state includes the native picker and manual path input.
- Index validation and safe rebuild with backups of old indexes.
- `/handoff <topic>` for real items: target binding, session-title recording, and the same revision/backup-safe save path. Falls back to the isolated demo only when no real library is configured.
- Repository tests (`npm test`, 18 tests) on synthetic temp data (including folder-picker lazy resolution, source-session fields, continue-topic/source-jump callbacks, saved-filter storage and operation-log rotation), plus GitHub Actions on Ubuntu and Windows.
- Host compatibility smoke script (`npm run smoke:host`): a throwaway DSH_HOME/web profile, synthetic library and real DSH 0.4 web instance covering load, auth, reads/writes, conflicts, backups, archive, index, search, history, live sync and restart without a model call.
- Security boundaries: safe library filenames only, single-line index fields, backup/archive record validation, same-origin API checks, 2 MB request limit.
- Runtime data stored under the user's `~/.dsh/handoff` (override: `DSH_HANDOFF_DATA_DIR`).
- No `AGENTS.md` runtime dependency and no edits to it.

## Next

1. **Release engineering** — GitHub Actions green on the 0.1.0-beta.8 commit and ZIP contents link-loaded in a fresh profile; the official pnpm installer/upgrade flow still needs a machine with a working pnpm; npm publishing not started.
2. **Operation log API for third-party tools.**
3. **Polish** — compact summary diff display, auto-hide expand buttons when tags fit one line, configurable archive age.

## Later

- Remaining native prompt handling without `AGENTS.md` (e.g. `收工` update reminders through plugin-owned prompt mechanics).
- Export/import and batch actions for handoffs.
- npm packaging and broader DSH version/OS support.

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
