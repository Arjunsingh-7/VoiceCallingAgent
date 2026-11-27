-- AlterTable
ALTER TABLE "Settings" ALTER COLUMN "requireMfa" SET DEFAULT false;
ALTER TABLE "Settings" ADD COLUMN IF NOT EXISTS "allowSignup" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN IF NOT EXISTS "industry" VARCHAR(32) NOT NULL DEFAULT 'GENERAL',
ADD COLUMN IF NOT EXISTS "agentLanguage" VARCHAR(20) NOT NULL DEFAULT 'AUTO';

-- Disable forced MFA on the existing workspace row so Sign In / Sign Up go straight to the CRM
UPDATE "Settings" SET "requireMfa" = false WHERE id = 1;
