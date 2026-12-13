# Contributing

Read the [architecture](docs/architecture.md), [metrics](docs/metrics.md) and [privacy guide](PRIVACY.md). Use disposable fixtures for changes involving Codex records. Keep real chat data, local paths and generated downloads outside Git.

## Develop on Windows x64

Use Node 24+, npm, a .NET 10 SDK with Windows Desktop targeting support and PowerShell. Start at the repository root.

```powershell
npm ci --ignore-scripts
npm run verify
npm run build
npm test
npx playwright install chromium
npm run test:ui
```

`npm test` runs data tests and the routing suite. `test:ui` requires Chromium and exercises simulated hosts, including title bar placement, motion, fast navigation, model switching and scaling. These checks cannot prove that a future Store build accepts the embedded launcher. Verify a cold start, chat switching, the tab, hover, overlay fallback and removal in a disposable Windows profile before promoting a release.

Use `npm run format` on project-owned JavaScript. Do not reformat `vendor/`. Run `node scripts/screenshots.mjs --motion` after a UI build to regenerate the bilingual synthetic assets. The optional animation needs FFmpeg on PATH. Set `PWEXE` to use an existing Chromium executable.

## Build the two archives

```powershell
.\scripts\package.ps1
Get-Content .\dist\SHA256SUMS.txt
```

The build verifies manifests and vendor hashes, generates the UI, restores locked NuGet packages, publishes the Windows host to `.artifacts/native`, runs data and route tests, then assembles and checks both ZIPs. Use `-NuGetSource` for a trusted local NuGet feed when offline. Run the complete browser suite separately. Only the Windows archive contains the compiled desktop host. Install from a fresh extraction to test end-user behavior.

## Bind a release feed

The CI job uses `GITHUB_REPOSITORY` for both ZIPs. In a local PowerShell session you can set `$env:CUM_RELEASE_REPOSITORY` to your trusted public repository name in `owner/repo` format, then run `.\scripts\package.ps1`. The checkout is unchanged. Leave the variable unset for a local build without a feed. Review [the release format](docs/updates.md) and both generated archives before distribution.

## Update the upstream panel

Compare with a matching upstream tree before changing the lock.

```powershell
node scripts/verify.mjs --upstream ..\antigravity-usage-monitor
```

Record the exact revision, version, upstream subdirectory and file hashes in `vendor.lock.json`. Copy only the required original files and update notices. Put integration changes in `patches/`, `src/ui/` or a host adapter. Test all three surfaces after replacing upstream code. Keep version-specific selectors and text substitutions out of the statistics engine.

## Prepare a release

1. Update the plugin version in `plugin.json` and `.codex-plugin/plugin.json` under the plugin root. Update both READMEs, example filenames, notices, changelog and metric definitions as needed.
2. Start from a clean checkout. Verify both archives, directory contents, license files, synthetic assets, installation and uninstall. Review the files Git will publish, including history, separately from ZIP checks.
3. A matching `vX.Y.Z` tag triggers the Windows checks and prepares a **draft prerelease** with the two ZIPs and checksums. The release job needs repository contents write access. Review it manually before publication. No signing key is configured.
4. For a stable release, confirm `preview: false` and the expected repository in `assets/channel.json` inside **both** archives. Verify the checksums against the uploaded assets. Clear the draft’s pre-release flag and select Latest only when the stable package is ready. Keep older preview tags and assets intact.

For a native smoke test alongside an active monitor, point `CODEX_HOME` at an isolated fixture with synthetic sessions. Set `CUM_DATA_DIR` and `CUM_DESKTOP_DATA` to separate disposable directories. Run the installed `CodexMonitor.exe --verify`, wait for exit code 0 and check for `Verify PASS` in the test profile’s `desktop.log`. The diagnostic run uses independent process signals when all three variables are set.

Contributions are distributed under the project's [GPL-3.0-only](LICENSE) terms. Preserve upstream notices. For sensitive issues use [private reporting](SECURITY.md).
