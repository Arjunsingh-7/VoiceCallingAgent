-- Conversation Intelligence & Data Automation + subscriptions (14-day trial, Razorpay / Stripe).
-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "billingCustomerId" VARCHAR(80),
ADD COLUMN     "billingCycle" VARCHAR(10),
ADD COLUMN     "billingProvider" VARCHAR(10),
ADD COLUMN     "billingSubscriptionId" VARCHAR(80),
ADD COLUMN     "currentPeriodEnd" TIMESTAMP(3),
ADD COLUMN     "plan" VARCHAR(20) NOT NULL DEFAULT 'trial',
ADD COLUMN     "subscriptionStatus" VARCHAR(20) NOT NULL DEFAULT 'trialing',
ADD COLUMN     "trialEndsAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Agent" ADD COLUMN     "questionnaireId" UUID;

-- AlterTable
ALTER TABLE "Settings" ADD COLUMN     "recordingDisclosure" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "retentionDays" INTEGER NOT NULL DEFAULT 365;

-- CreateTable
CREATE TABLE "Questionnaire" (
    "id" UUID NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" TEXT,
    "isTemplate" BOOLEAN NOT NULL DEFAULT false,
    "scoring" JSONB,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Questionnaire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionnaireField" (
    "id" UUID NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "questionnaireId" UUID NOT NULL,
    "key" VARCHAR(40) NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "prompt" TEXT NOT NULL,
    "type" VARCHAR(20) NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "options" JSONB,
    "validation" JSONB,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "QuestionnaireField_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionCondition" (
    "id" UUID NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "fieldId" UUID NOT NULL,
    "dependsOnFieldId" UUID NOT NULL,
    "operator" VARCHAR(20) NOT NULL,
    "value" VARCHAR(200),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuestionCondition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallEvent" (
    "id" UUID NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "callId" INTEGER NOT NULL,
    "type" VARCHAR(20) NOT NULL,
    "payload" JSONB,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CallEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallAnalysis" (
    "id" UUID NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "callId" INTEGER NOT NULL,
    "questionnaireId" UUID,
    "status" VARCHAR(20) NOT NULL DEFAULT 'live',
    "summary" TEXT,
    "intent" VARCHAR(300),
    "interestLevel" VARCHAR(10),
    "leadStatus" VARCHAR(20),
    "leadScore" INTEGER,
    "scoreReasons" JSONB,
    "objections" JSONB,
    "followUpRequired" BOOLEAN NOT NULL DEFAULT false,
    "appointmentRequired" BOOLEAN NOT NULL DEFAULT false,
    "nextAction" TEXT,
    "requiredAnswered" INTEGER NOT NULL DEFAULT 0,
    "requiredTotal" INTEGER NOT NULL DEFAULT 0,
    "source" VARCHAR(20),
    "error" TEXT,
    "analyzedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CallAnalysis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExtractedAnswer" (
    "id" UUID NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "callId" INTEGER NOT NULL,
    "contactId" INTEGER,
    "questionnaireId" UUID,
    "fieldId" UUID,
    "fieldKey" VARCHAR(40) NOT NULL,
    "originalText" TEXT NOT NULL,
    "normalizedValue" JSONB,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" VARCHAR(24) NOT NULL,
    "source" VARCHAR(12) NOT NULL,
    "evidence" TEXT,
    "note" VARCHAR(300),
    "supersededAt" TIMESTAMP(3),
    "supersededById" UUID,
    "verifiedById" INTEGER,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExtractedAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExportJob" (
    "id" UUID NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "requestedById" INTEGER,
    "status" VARCHAR(12) NOT NULL DEFAULT 'queued',
    "format" VARCHAR(8) NOT NULL,
    "filters" JSONB,
    "rowCount" INTEGER,
    "fileName" VARCHAR(160),
    "file" BYTEA,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),

    CONSTRAINT "ExportJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Integration" (
    "id" UUID NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "type" VARCHAR(20) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "configEnc" TEXT NOT NULL,
    "events" TEXT[],
    "mapping" JSONB,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastSuccessAt" TIMESTAMP(3),
    "lastFailureAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Integration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationLog" (
    "id" UUID NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "integrationId" UUID NOT NULL,
    "event" VARCHAR(40) NOT NULL,
    "idempotencyKey" VARCHAR(160) NOT NULL,
    "status" VARCHAR(12) NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "payload" JSONB NOT NULL,
    "responseCode" INTEGER,
    "error" TEXT,
    "durationMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutomationLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiToken" (
    "id" UUID NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "prefix" VARCHAR(16) NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "scopes" TEXT[],
    "createdById" INTEGER,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "ApiToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingEvent" (
    "id" UUID NOT NULL,
    "organizationId" INTEGER,
    "provider" VARCHAR(10) NOT NULL,
    "eventId" VARCHAR(120) NOT NULL,
    "type" VARCHAR(80) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Questionnaire_organizationId_deletedAt_idx" ON "Questionnaire"("organizationId", "deletedAt");

-- CreateIndex
CREATE INDEX "QuestionnaireField_questionnaireId_position_idx" ON "QuestionnaireField"("questionnaireId", "position");

-- CreateIndex
CREATE INDEX "QuestionnaireField_organizationId_idx" ON "QuestionnaireField"("organizationId");

-- CreateIndex
CREATE INDEX "QuestionCondition_fieldId_idx" ON "QuestionCondition"("fieldId");

-- CreateIndex
CREATE INDEX "CallEvent_callId_at_idx" ON "CallEvent"("callId", "at");

-- CreateIndex
CREATE INDEX "CallEvent_organizationId_at_idx" ON "CallEvent"("organizationId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "CallAnalysis_callId_key" ON "CallAnalysis"("callId");

-- CreateIndex
CREATE INDEX "CallAnalysis_organizationId_leadStatus_idx" ON "CallAnalysis"("organizationId", "leadStatus");

-- CreateIndex
CREATE INDEX "CallAnalysis_organizationId_createdAt_idx" ON "CallAnalysis"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "ExtractedAnswer_callId_fieldKey_idx" ON "ExtractedAnswer"("callId", "fieldKey");

-- CreateIndex
CREATE INDEX "ExtractedAnswer_organizationId_status_idx" ON "ExtractedAnswer"("organizationId", "status");

-- CreateIndex
CREATE INDEX "ExtractedAnswer_organizationId_createdAt_idx" ON "ExtractedAnswer"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "ExportJob_organizationId_createdAt_idx" ON "ExportJob"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "ExportJob_status_idx" ON "ExportJob"("status");

-- CreateIndex
CREATE INDEX "Integration_organizationId_deletedAt_idx" ON "Integration"("organizationId", "deletedAt");

-- CreateIndex
CREATE INDEX "AutomationLog_status_nextAttemptAt_idx" ON "AutomationLog"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "AutomationLog_organizationId_createdAt_idx" ON "AutomationLog"("organizationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationLog_integrationId_idempotencyKey_key" ON "AutomationLog"("integrationId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "ApiToken_tokenHash_key" ON "ApiToken"("tokenHash");

-- CreateIndex
CREATE INDEX "ApiToken_organizationId_idx" ON "ApiToken"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "BillingEvent_provider_eventId_key" ON "BillingEvent"("provider", "eventId");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_billingSubscriptionId_key" ON "Organization"("billingSubscriptionId");

-- AddForeignKey
ALTER TABLE "Agent" ADD CONSTRAINT "Agent_questionnaireId_fkey" FOREIGN KEY ("questionnaireId") REFERENCES "Questionnaire"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Questionnaire" ADD CONSTRAINT "Questionnaire_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionnaireField" ADD CONSTRAINT "QuestionnaireField_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionnaireField" ADD CONSTRAINT "QuestionnaireField_questionnaireId_fkey" FOREIGN KEY ("questionnaireId") REFERENCES "Questionnaire"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionCondition" ADD CONSTRAINT "QuestionCondition_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionCondition" ADD CONSTRAINT "QuestionCondition_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "QuestionnaireField"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionCondition" ADD CONSTRAINT "QuestionCondition_dependsOnFieldId_fkey" FOREIGN KEY ("dependsOnFieldId") REFERENCES "QuestionnaireField"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallEvent" ADD CONSTRAINT "CallEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallEvent" ADD CONSTRAINT "CallEvent_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallAnalysis" ADD CONSTRAINT "CallAnalysis_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallAnalysis" ADD CONSTRAINT "CallAnalysis_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallAnalysis" ADD CONSTRAINT "CallAnalysis_questionnaireId_fkey" FOREIGN KEY ("questionnaireId") REFERENCES "Questionnaire"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtractedAnswer" ADD CONSTRAINT "ExtractedAnswer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtractedAnswer" ADD CONSTRAINT "ExtractedAnswer_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtractedAnswer" ADD CONSTRAINT "ExtractedAnswer_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtractedAnswer" ADD CONSTRAINT "ExtractedAnswer_questionnaireId_fkey" FOREIGN KEY ("questionnaireId") REFERENCES "Questionnaire"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtractedAnswer" ADD CONSTRAINT "ExtractedAnswer_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "QuestionnaireField"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExportJob" ADD CONSTRAINT "ExportJob_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Integration" ADD CONSTRAINT "Integration_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationLog" ADD CONSTRAINT "AutomationLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationLog" ADD CONSTRAINT "AutomationLog_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "Integration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiToken" ADD CONSTRAINT "ApiToken_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Existing workspaces: the platform owner's workspace is complimentary (Pro, active); every other existing
-- workspace starts its 14-day trial now.
UPDATE "Organization" SET "plan" = 'pro', "subscriptionStatus" = 'active' WHERE "usePlatformKeys" = true;
UPDATE "Organization" SET "trialEndsAt" = NOW() + INTERVAL '14 days' WHERE "usePlatformKeys" = false;
