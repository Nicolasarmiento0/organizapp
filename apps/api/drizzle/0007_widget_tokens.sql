-- Migración V8: Tokens personales de larga duración para Widgets iPhone (Scriptable + Atajos de iOS)

CREATE TABLE IF NOT EXISTS widget_tokens (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'iPhone Widgets',
  token_hash TEXT NOT NULL UNIQUE,
  token_prefix TEXT NOT NULL,
  scopes TEXT NOT NULL DEFAULT 'calendar:read,habits:write,notes:write',
  last_used_at INTEGER,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_widget_tokens_user_revoked
  ON widget_tokens(user_id, revoked_at);
