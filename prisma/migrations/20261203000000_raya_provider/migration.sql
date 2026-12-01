-- Add Raya Voice AI provider fields to Agent and Settings.
ALTER TABLE "Agent" ADD COLUMN "rayaAgentId" VARCHAR(80);

ALTER TABLE "Settings"
  ADD COLUMN "rayaBaseUrl" VARCHAR(200) NOT NULL DEFAULT 'https://v1.getraya.app/api',
  ADD COLUMN "rayaCountryCode" VARCHAR(6) NOT NULL DEFAULT '91',
  ADD COLUMN "rayaApiKeyEnc" TEXT;
