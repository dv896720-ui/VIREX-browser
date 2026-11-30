# VIREX Browser

A modern desktop web browser developed by VIREX.

> **Project status: Discontinued**
>
> VIREX Browser is no longer actively developed. Its source code is publicly available for educational, archival, and community purposes under the Apache License 2.0.

## Version

**Latest release:** 1.1.0

## Download

Download the prebuilt application from the [GitHub Releases](https://github.com/dv896720-ui/VIREX-browser/releases) page.

## Features

- Download Manager with progress, speed reporting, and cancellation.
- VIREX Account and Cloud Sync infrastructure.
- Customizable Quick Access shortcuts.
- Native desktop application powered by Tauri.

## Source Structure

- `src/` – Frontend source code.
- `src-tauri/` – Rust backend and desktop configuration.
- `sync-server/` – Self-hosted synchronization API.
- `tests/` – Project tests.

## Build from Source

Requirements:

- Node.js and npm
- Rust toolchain
- Tauri prerequisites for Windows

Install dependencies:

```bash
npm install
```

Run the development version:

```bash
npm run tauri dev
```

Build the application:

```bash
npm run tauri build
```

Refer to the Tauri documentation for additional platform requirements.

## Download Manager

Open the Downloads button in the toolbar and enter an HTTP or HTTPS URL. Transfers are streamed to a temporary file in the user's Downloads folder, report progress and speed, and can be cancelled.

At most two transfers run at once. Existing files are preserved and a numeric suffix is added to colliding filenames.

The visible download list is held in memory for the current app session.

## VIREX Account and Cloud Sync

The sync API source and self-hosted PostgreSQL/Caddy deployment files are in [`sync-server`](./sync-server/README.md).

See the deployment documentation for environment configuration and server setup.

## Quick Access

The New Tab page lets users add, edit, open, delete, and reorder website shortcuts. Shortcut names and HTTP(S) addresses are stored in local storage on the current device.

## License

This project is licensed under the **Apache License 2.0**. See [LICENSE](./LICENSE).

Copyright © 2026 VIREX.