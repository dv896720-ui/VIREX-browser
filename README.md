# Tauri + Vanilla TS

This template should help get you started developing with Tauri in vanilla HTML, CSS and Typescript.

## Recommended IDE Setup

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)

## Download Manager

Open the Downloads button in the toolbar and enter an HTTP or HTTPS URL. Transfers
are streamed to a temporary file in the user's Downloads folder, report progress
and speed, and can be cancelled. At most two transfers run at once; existing
files are preserved and a numeric suffix is added to colliding filenames.

The visible download list is held in memory for the current app session. Downloads
are currently started from the manager form; automatic interception of links from
web pages is outside this phase.

## VIREX Account and Cloud Sync

The sync API source and self-hosted PostgreSQL/Caddy deployment files are in
[`sync-server`](./sync-server/README.md). Copy the root `.env.example` to
`.env.local`, configure the public Google Desktop OAuth Client ID and HTTPS API
origin, and rebuild the desktop app. The API requires its own `.env` secrets and
must be deployed separately; without both configurations, VIREX reports sync as
unconfigured and does not claim that cloud sync is available.

## Quick Access

The New Tab page lets you add, edit, open, delete, and reorder website shortcuts.
Shortcut names and HTTP(S) addresses are stored in this WebView's local storage on
the current device. Favicons are requested from each shortcut's website; no
third-party favicon service is used. Frequently visited sites are not shown because
the browser does not yet maintain persistent visit history.
