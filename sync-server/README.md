# VIREX Sync API

This is a self-hosted Rust/Axum service backed by PostgreSQL. It verifies Google
ID tokens against Google's published RS256 keys, issues revocable VIREX sessions,
and stores per-account sync groups with optimistic revisions. Sync payloads and
account profile fields are encrypted with AES-256-GCM before they reach Postgres.

## Configure and run

1. Register a Google OAuth **Desktop app** client. The desktop client ID must be
   configured in both the VIREX desktop `.env.local` and this service's `.env`.
   No Google client secret is used or stored.
2. Copy `.env.example` to `.env`; set a strong PostgreSQL password, a random
   base64-encoded 32-byte `VIREX_DATA_ENCRYPTION_KEY`, and a DNS name that points
   to this server.
3. Keep the encryption key in a secret manager/backup separate from the database.
   Losing it makes encrypted account and sync data unrecoverable.
4. Run `docker compose up --build -d`. Caddy obtains and renews the HTTPS
   certificate. Do not expose port 3030 or PostgreSQL directly to the internet.
5. Set `VITE_VIREX_SYNC_URL` to the HTTPS origin and rebuild the desktop app.

The service fails at startup if required secrets/configuration are missing. Its
development bind defaults to `127.0.0.1:3030`; the container overrides this to
listen only on its private Docker network behind Caddy.

## API

- `POST /v1/auth/google`: verifies ID token signature, issuer, audience, expiry,
  verified email, and PKCE-bound nonce; returns a 30-day revocable session.
- `GET /v1/auth/me`, `POST /v1/auth/logout`
- `DELETE /v1/account`: cascades deletion of account, sessions, and sync records.
- `GET /v1/sync?groups=bookmarks,history,...`
- `PUT /v1/sync/{group}` with `baseRevision` and `data`; stale revisions receive
  `409` with the current snapshot rather than overwriting it.

Allowed sync group names are `bookmarks`, `history`, `settings`, `tabs`, and
`downloads`. Each group is limited to 5 MiB. The server does not receive or store
downloaded file contents.

## Operational notes

This repository contains deployable service code, but does not deploy it or
provision Google OAuth, DNS, a VPS, backups, monitoring, or a production database.
Production operation still requires TLS, database/volume backups, encryption-key
backup and rotation procedures, rate limiting at the edge, and monitoring.
Account/profile and browser sync JSON is encrypted by the service before storage;
TLS is terminated by Caddy for data in transit.
