ALTER TABLE groups ADD COLUMN join_policy TEXT NOT NULL DEFAULT 'open' CHECK (join_policy IN ('open', 'invite'));
--> statement-breakpoint
ALTER TABLE groups ADD COLUMN invite_hash TEXT;
--> statement-breakpoint
DROP INDEX clans_name;
--> statement-breakpoint
CREATE UNIQUE INDEX clans_name ON groups(lower(name)) WHERE kind = 'clan' AND owner_id <> '';
