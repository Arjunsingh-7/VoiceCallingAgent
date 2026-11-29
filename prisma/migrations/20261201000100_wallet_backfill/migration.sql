-- Calls that finished before the wallet existed are never charged afterwards.
UPDATE "Call" SET "billedPaise" = 0, "billedSeconds" = 0 WHERE "endedAt" IS NOT NULL AND "billedPaise" IS NULL;
-- The platform pricing row exists from the start.
INSERT INTO "PlatformConfig" ("id", "updatedAt") VALUES (1, CURRENT_TIMESTAMP) ON CONFLICT ("id") DO NOTHING;
