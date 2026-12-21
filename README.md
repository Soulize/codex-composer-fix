<div align="center">

# Codex Composer Fix

**Keep writing in Codex Desktop when your custom API provider still has capacity.**

[![Release](https://img.shields.io/github/v/release/Soulize/codex-composer-fix)](https://github.com/Soulize/codex-composer-fix/releases/latest)
[![Runtime](https://img.shields.io/badge/runtime-Codex%20Script%20Loader-111827)](https://github.com/JHees/codex-script-loader)
[![Mode](https://img.shields.io/badge/mode-renderer--only-7c3aed)](#how-it-works)

**English** · [简体中文](README.zh-CN.md)

</div>

Codex Desktop can disable the message composer when your ChatGPT subscription reaches its usage limit, even if you route model requests to a separately billed API. This [Codex Script Loader](https://github.com/JHees/codex-script-loader) plugin handles that case in the desktop renderer.

**Enable it only while using a custom provider.** The plugin applies to the whole renderer, regardless of the selected provider. It can hide genuine quota and spending-limit notices. Disable it before switching back to ChatGPT. Your provider still enforces usage limits and billing on its servers.

## Install

1. Launch Codex Desktop through Codex Script Loader.
2. Open **Settings → Script-Loader → Settings → Install from GitHub** and paste the repository URL.

   ```text
   https://github.com/Soulize/codex-composer-fix
   ```

3. Review the permissions, install the plugin and enable it. If you used **Codex Custom Provider Composer Fix**, confirm replacement of the existing plugin.

For a local install, download the **codex-composer-fix-X.Y.Z.zip** asset from the [latest release](https://github.com/Soulize/codex-composer-fix/releases/latest) and select it in Loader's local ZIP installer. GitHub's automatically generated source archives are for browsing the source.

Loader can check for new releases and offers optional automatic updates. The original plugin ID, `local.codex-custom-provider-composer-fix`, preserves settings across upgrades.

## How it works

At document start, the plugin wraps `JSON.parse` and `Response.prototype.json`. It processes top-level usage responses and Electron usage snapshots in live messages and reconnect batches. When a matching usage object reports `allowed: false`, the renderer receives an allowed state with the reached flags and upgrade prompt cleared, including the local spending-control flag.

The plugin leaves request routing and credentials to Codex. It uses the Loader renderer API and requires no separate process. Its matching rules depend on Codex Desktop's response formats.

If the composer was already locked when you enabled the plugin, wait for the next usage refresh or restart Codex through Loader. Disabling restores the parsing functions still owned by the plugin. A fresh page load clears previously modified in-memory state.

## Diagnostics

Logging is **off by default**. Open **Settings → Script-Loader → Quota diagnostics** and select **Enable diagnostic logging** to investigate a lockout. The setting takes effect immediately and persists across restarts.

| Control | Action |
| --- | --- |
| Refresh | Show recent events |
| Mark quota popup / Mark recovered | Mark when the composer locked or recovered |
| Copy JSONL | Copy the visible event history to the clipboard |
| Clear | Remove saved history |

The plugin retains up to 480 events locally. Entries include selected quota fields, timestamps, object paths and filtered script locations. While enabled, diagnostics also go to the console and Loader logger. Turning logging off stops collection and preserves existing history.

## Permissions

| Permission | Purpose |
| --- | --- |
| `dom` | Render diagnostics and observe window messages while logging |
| `local-storage` | Save the logging preference and recent events |
| `settings` | Register the diagnostics page |

## Credits

Based on [doer.ee's write-up](https://doer.ee/blog/ai/codex-desktop-locked-after-chatgpt-quota-with-a-custom-provider) and the [Codex Script Loader plugin specification](https://github.com/JHees/codex-script-loader/blob/main/docs/PLUGIN_SPEC.md). This is an independent community plugin. See [NOTICE](NOTICE.md) and [LICENSE](LICENSE) for attribution and terms.

## Community

Thanks to the [LINUX DO community](https://linux.do) for supporting open-source sharing.
