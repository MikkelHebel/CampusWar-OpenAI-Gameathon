CREATE TABLE IF NOT EXISTS player_profiles (
  user_id TEXT PRIMARY KEY NOT NULL,
  username TEXT NOT NULL,
  changed_at INTEGER NOT NULL
);
