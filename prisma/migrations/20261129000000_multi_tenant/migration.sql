-- Multi-tenancy: every business is an Organization; all customer data is tagged with organizationId.
-- Existing data (single-tenant installs) is moved into one "default" organization, so nothing is lost.
-- MFA columns are dropped (two-factor sign-in removed by product decision).

-- 1. New tables ---------------------------------------------------------------------------------
CREATE TABLE "Organization" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "industry" VARCHAR(30) NOT NULL DEFAULT 'general',
    "publicKey" VARCHAR(40) NOT NULL,
    "usePlatformKeys" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Organization_publicKey_key" ON "Organization"("publicKey");

CREATE TABLE "PasswordResetToken" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PasswordResetToken_tokenHash_key" ON "PasswordResetToken"("tokenHash");

-- 2. A default organization for data that already exists (owner install: may use the server's keys) --
INSERT INTO "Organization" ("name", "industry", "publicKey", "usePlatformKeys")
SELECT COALESCE((SELECT "businessName" FROM "Settings" ORDER BY "id" LIMIT 1), 'My Business'), 'general',
       substr(md5(random()::text || clock_timestamp()::text), 1, 24), true
WHERE EXISTS (SELECT 1 FROM "User") OR EXISTS (SELECT 1 FROM "Settings") OR EXISTS (SELECT 1 FROM "Contact")
   OR EXISTS (SELECT 1 FROM "Call") OR EXISTS (SELECT 1 FROM "KnowledgeDocument");

-- 3. organizationId on every tenant table, filled with the default organization ------------------
ALTER TABLE "User" ADD COLUMN "organizationId" INTEGER;
ALTER TABLE "AuditLog" ADD COLUMN "organizationId" INTEGER;
ALTER TABLE "Contact" ADD COLUMN "organizationId" INTEGER, ADD COLUMN "fields" JSONB;
ALTER TABLE "Call" ADD COLUMN "organizationId" INTEGER;
ALTER TABLE "Task" ADD COLUMN "organizationId" INTEGER;
ALTER TABLE "Appointment" ADD COLUMN "organizationId" INTEGER;
ALTER TABLE "DoNotCall" ADD COLUMN "organizationId" INTEGER;
ALTER TABLE "KnowledgeDocument" ADD COLUMN "organizationId" INTEGER;
ALTER TABLE "KnowledgeChunk" ADD COLUMN "organizationId" INTEGER;
ALTER TABLE "Settings" ADD COLUMN "organizationId" INTEGER;
ALTER TABLE "ProviderState" ADD COLUMN "organizationId" INTEGER;

UPDATE "User" SET "organizationId" = (SELECT min("id") FROM "Organization");
UPDATE "AuditLog" SET "organizationId" = (SELECT min("id") FROM "Organization");
UPDATE "Contact" SET "organizationId" = (SELECT min("id") FROM "Organization");
UPDATE "Call" SET "organizationId" = (SELECT min("id") FROM "Organization");
UPDATE "Task" SET "organizationId" = (SELECT min("id") FROM "Organization");
UPDATE "Appointment" SET "organizationId" = (SELECT min("id") FROM "Organization");
UPDATE "DoNotCall" SET "organizationId" = (SELECT min("id") FROM "Organization");
UPDATE "KnowledgeDocument" SET "organizationId" = (SELECT min("id") FROM "Organization");
UPDATE "KnowledgeChunk" SET "organizationId" = (SELECT min("id") FROM "Organization");
UPDATE "Settings" SET "organizationId" = (SELECT min("id") FROM "Organization");
UPDATE "ProviderState" SET "organizationId" = (SELECT min("id") FROM "Organization");
-- Only one settings row ever existed (id 1); keep it.
DELETE FROM "Settings" WHERE "id" <> (SELECT min("id") FROM "Settings");

ALTER TABLE "User" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Contact" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Call" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Task" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Appointment" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "DoNotCall" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "KnowledgeDocument" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "KnowledgeChunk" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Settings" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "ProviderState" ALTER COLUMN "organizationId" SET NOT NULL;

-- 4. Keys and uniqueness are now per organization -------------------------------------------------
ALTER TABLE "Settings" DROP CONSTRAINT "Settings_pkey", DROP COLUMN "id", ADD CONSTRAINT "Settings_pkey" PRIMARY KEY ("organizationId");
ALTER TABLE "ProviderState" DROP CONSTRAINT "ProviderState_pkey";
ALTER TABLE "ProviderState" RENAME COLUMN "id" TO "provider";
ALTER TABLE "ProviderState" ADD CONSTRAINT "ProviderState_pkey" PRIMARY KEY ("organizationId", "provider");
ALTER TABLE "DoNotCall" DROP CONSTRAINT "DoNotCall_pkey", ADD CONSTRAINT "DoNotCall_pkey" PRIMARY KEY ("organizationId", "phone");

DROP INDEX "Contact_phone_key";
DROP INDEX "Contact_status_idx";
DROP INDEX "Contact_nextCallAt_idx";
DROP INDEX "Contact_createdAt_idx";
DROP INDEX "Call_startedAt_idx";
DROP INDEX "Call_outcome_idx";
DROP INDEX "Call_status_idx";
DROP INDEX "Call_endedAt_idx";
DROP INDEX "Task_status_dueAt_idx";
DROP INDEX "Appointment_startsAt_idx";

CREATE UNIQUE INDEX "Contact_organizationId_phone_key" ON "Contact"("organizationId", "phone");
CREATE INDEX "User_organizationId_idx" ON "User"("organizationId");
CREATE INDEX "AuditLog_organizationId_at_idx" ON "AuditLog"("organizationId", "at");
CREATE INDEX "Contact_organizationId_status_idx" ON "Contact"("organizationId", "status");
CREATE INDEX "Contact_organizationId_nextCallAt_idx" ON "Contact"("organizationId", "nextCallAt");
CREATE INDEX "Contact_organizationId_createdAt_idx" ON "Contact"("organizationId", "createdAt");
CREATE INDEX "Call_organizationId_startedAt_idx" ON "Call"("organizationId", "startedAt");
CREATE INDEX "Call_organizationId_outcome_idx" ON "Call"("organizationId", "outcome");
CREATE INDEX "Call_organizationId_status_idx" ON "Call"("organizationId", "status");
CREATE INDEX "Call_organizationId_endedAt_idx" ON "Call"("organizationId", "endedAt");
CREATE INDEX "Task_organizationId_status_dueAt_idx" ON "Task"("organizationId", "status", "dueAt");
CREATE INDEX "Appointment_organizationId_startsAt_idx" ON "Appointment"("organizationId", "startsAt");
CREATE INDEX "KnowledgeDocument_organizationId_status_idx" ON "KnowledgeDocument"("organizationId", "status");
CREATE INDEX "KnowledgeChunk_organizationId_documentId_position_idx" ON "KnowledgeChunk"("organizationId", "documentId", "position");

-- 5. Settings: agent, voice and encrypted keys per organization -------------------------------------
ALTER TABLE "Settings"
ADD COLUMN "agentInstructions" TEXT,
ADD COLUMN "language" VARCHAR(10) NOT NULL DEFAULT 'multi',
ADD COLUMN "voiceProvider" VARCHAR(12) NOT NULL DEFAULT 'azure',
ADD COLUMN "voiceId" VARCHAR(80) NOT NULL DEFAULT 'hi-IN-SwaraNeural',
ADD COLUMN "voiceModel" VARCHAR(40),
ADD COLUMN "voiceSpeed" DOUBLE PRECISION NOT NULL DEFAULT 1,
ADD COLUMN "llmModel" VARCHAR(40) NOT NULL DEFAULT 'gpt-4o-mini',
ADD COLUMN "transferNumber" VARCHAR(20),
ADD COLUMN "vapiApiKeyEnc" TEXT,
ADD COLUMN "vapiPublicKey" VARCHAR(80),
ADD COLUMN "dograhApiKeyEnc" TEXT,
ADD COLUMN "twilioAccountSid" VARCHAR(60),
ADD COLUMN "twilioAuthTokenEnc" TEXT,
ADD COLUMN "twilioPhoneNumbers" VARCHAR(400),
ADD COLUMN "webhookSecretEnc" TEXT;

-- 6. Two-factor sign-in removed ---------------------------------------------------------------------
ALTER TABLE "User" DROP COLUMN "mfaEnabledAt", DROP COLUMN "mfaLastStep", DROP COLUMN "mfaRecovery", DROP COLUMN "mfaSecret";

-- 7. Foreign keys -----------------------------------------------------------------------------------
ALTER TABLE "User" ADD CONSTRAINT "User_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Call" ADD CONSTRAINT "Call_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DoNotCall" ADD CONSTRAINT "DoNotCall_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KnowledgeDocument" ADD CONSTRAINT "KnowledgeDocument_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KnowledgeChunk" ADD CONSTRAINT "KnowledgeChunk_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Settings" ADD CONSTRAINT "Settings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProviderState" ADD CONSTRAINT "ProviderState_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
