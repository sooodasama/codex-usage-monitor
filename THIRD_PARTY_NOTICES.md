# Third-party notices

## Antigravity Usage & Speed Monitor

This project adapts the panel of [yuhuan-dev/antigravity-usage-monitor](https://github.com/yuhuan-dev/antigravity-usage-monitor), version 1.6.3, [revision 6e8e985](https://github.com/yuhuan-dev/antigravity-usage-monitor/tree/6e8e985bc25d6772db8a943e93248e1d92ffa08e/sidecars/panel). Copyright remains with the respective upstream authors. The [GPL version 3 text](LICENSE) is included at the repository root and in the plugin.

The [vendor directory](plugins/codex-usage-monitor/vendor/) holds a subset of the upstream panel unchanged. [vendor.lock.json](plugins/codex-usage-monitor/vendor.lock.json) lists every included file and SHA-256 hash. On 2026-12-13 the Codex adaptation separated host integration, local data handling, context and cost logic, layouts and Windows packaging from upstream code. The generated bundles incorporate [Codex-specific changes](plugins/codex-usage-monitor/patches/). Their corresponding sources and build scripts accompany both release archives.

## Fonts

[Google Sans Flex](https://github.com/google/fonts/tree/main/ofl/googlesansflex), Latin WOFF2 subset. Copyright 2015 The Google Sans Flex Authors. Distributed under the [SIL Open Font License 1.1](plugins/codex-usage-monitor/assets/GoogleSansFlex-OFL.txt).

## Desktop component

Microsoft.Web.WebView2 1.0.3537.50 © Microsoft Corporation. Its managed libraries and loaders are included in the Windows archive. See the [WebView2 license](plugins/codex-usage-monitor/WebView2-LICENSE.txt) and [third-party notices](plugins/codex-usage-monitor/WebView2-NOTICE.txt). Users supply the WebView2 Runtime, .NET, Node.js and the desktop client separately.

## Data and tooling

- The monitor uses a local reference table based on [OpenAI pricing](https://developers.openai.com/api/docs/pricing). It is independently maintained.
- Public USD rates come from [Frankfurter](https://frankfurter.dev/) and [Rates By Exchange Rate API](https://www.exchangerate-api.com/). Live rate caches are excluded from distribution.
- [fflate](https://github.com/101arrowz/fflate), [Playwright](https://github.com/microsoft/playwright) and [Prettier](https://github.com/prettier/prettier) are development dependencies. See [package-lock.json](package-lock.json) for pinned versions. FFmpeg is used only to regenerate the demonstration GIF.