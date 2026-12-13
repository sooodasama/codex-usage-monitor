# Changelog

## 0.4.2 — 2026-12-13 · First stable Windows release

- Windows x64 packages now use the stable update channel. Checks skip prereleases. New installations default to notifications with manual installation.
- **From the v0.4.1 preview**, [install the stable ZIP manually once](docs/installation.md#from-preview). The previous updater rejects packages from another channel. Managed installation preserves preferences.
- The Windows host can run diagnostics in a disposable profile alongside a running monitor. The optional embedded title bar remains experimental and Windows binaries are unsigned.

## 0.4.1 — 2026-12-13 · Update preview

- Restored the upstream version card, indicators and three update modes. Replaced the hard-coded upstream version with the running Codex plugin version.
- Added GitHub release discovery, independent price sync, bounded downloads, hash checks and managed Windows upgrades that take effect on restart.
- Restored the model selector, portable layout backup, statistics cache rebuild and confirmed reset. Added a read-only local session search and JSON export.
- [Read the update guide](docs/updates.md) before enabling automatic installation.

## 0.4.0 — 2026-12-13 · Public preview candidate

- Established a standalone local marketplace with a source-only chat tab and a Windows x64 package covering the overlay and optional embedded title bar.
- Split log parsing, context reconstruction, agents, totals, prices, FX, settings and SQLite access into separate modules. The three surfaces share one request handler.
- Isolated the upstream 1.6.3 panel from Codex changes. Added per-file checksums and compatible plugin manifests.
- Preserved the animated counters, hover transitions, context ring and checkpoint estimate from the local builds. Added compatibility checks for index variations and for logs rewritten in place.
- Added managed install, upgrade and uninstall scripts, synthetic demos, release checksums, Windows CI and a draft release workflow.

**Migration from 0.3.x** — The marketplace and plugin IDs are unchanged. The plugin now lives under `plugins/codex-usage-monitor`. Follow the [installation guide](docs/installation.md) to replace an older local source. Old manual shortcuts remain under user control.

## 0.3.9 — Local build

Established the Windows title bar, overlay, chat tab and Codex compaction estimate. Local builds and personal test data are excluded from the public source tree.
