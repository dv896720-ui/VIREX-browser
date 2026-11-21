CREATE TABLE accounts (
    google_sub TEXT PRIMARY KEY,
    profile_nonce BYTEA NOT NULL,
    profile_ciphertext BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
    token_hash BYTEA PRIMARY KEY,
    google_sub TEXT NOT NULL REFERENCES accounts(google_sub) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX sessions_expiry_idx ON sessions(expires_at);

CREATE TABLE sync_records (
    google_sub TEXT NOT NULL REFERENCES accounts(google_sub) ON DELETE CASCADE,
    group_name TEXT NOT NULL CHECK (group_name IN ('bookmarks', 'history', 'settings', 'tabs', 'downloads')),
    revision BIGINT NOT NULL CHECK (revision > 0),
    nonce BYTEA NOT NULL,
    ciphertext BYTEA NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (google_sub, group_name)
);
