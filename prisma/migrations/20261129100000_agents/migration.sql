-- Several agents per organization. Every existing organization gets one default agent that carries the
-- agent settings it had in Settings (industry, voice, language, Vapi assistant, numbers …); then those
-- columns move out of Settings. Data-preserving: no call, contact or document is lost.

-- CreateTable
CREATE TABLE "Agent" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "industry" VARCHAR(30) NOT NULL DEFAULT 'general',
    "agentName" VARCHAR(60) NOT NULL DEFAULT 'Ava',
    "agentInstructions" TEXT,
    "language" VARCHAR(10) NOT NULL DEFAULT 'multi',
    "voiceProvider" VARCHAR(12) NOT NULL DEFAULT 'azure',
    "voiceId" VARCHAR(80) NOT NULL DEFAULT 'hi-IN-SwaraNeural',
    "voiceModel" VARCHAR(40),
    "voiceSpeed" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "llmModel" VARCHAR(40) NOT NULL DEFAULT 'gpt-4o-mini',
    "transferNumber" VARCHAR(20),
    "vapiAssistantId" VARCHAR(80),
    "vapiPhoneNumbers" VARCHAR(400),
    "twilioPhoneNumbers" VARCHAR(400),
    "dograhAgentUuid" VARCHAR(80),
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Agent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Agent_organizationId_idx" ON "Agent"("organizationId");
ALTER TABLE "Agent" ADD CONSTRAINT "Agent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One default agent per organization, from its current settings.
INSERT INTO "Agent" ("organizationId", "name", "industry", "agentName", "agentInstructions", "language",
  "voiceProvider", "voiceId", "voiceModel", "voiceSpeed", "llmModel", "transferNumber", "vapiAssistantId",
  "vapiPhoneNumbers", "twilioPhoneNumbers", "dograhAgentUuid", "isDefault")
SELECT o."id", 'Main agent', o."industry", s."agentName", s."agentInstructions", s."language",
  s."voiceProvider", s."voiceId", s."voiceModel", s."voiceSpeed", s."llmModel", s."transferNumber",
  s."vapiAssistantId", s."vapiPhoneNumbers", s."twilioPhoneNumbers", s."dograhAgentUuid", true
FROM "Organization" o JOIN "Settings" s ON s."organizationId" = o."id";

-- Organizations without a Settings row still get a default agent.
INSERT INTO "Agent" ("organizationId", "name", "industry", "isDefault")
SELECT o."id", 'Main agent', o."industry", true FROM "Organization" o
WHERE NOT EXISTS (SELECT 1 FROM "Agent" a WHERE a."organizationId" = o."id");

-- Link to agents (empty = default agent / shared).
ALTER TABLE "Contact" ADD COLUMN "agentId" INTEGER;
ALTER TABLE "Call" ADD COLUMN "agentId" INTEGER;
ALTER TABLE "KnowledgeDocument" ADD COLUMN "agentId" INTEGER;
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Call" ADD CONSTRAINT "Call_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "KnowledgeDocument" ADD CONSTRAINT "KnowledgeDocument_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Existing calls belong to the default agent.
UPDATE "Call" c SET "agentId" = a."id" FROM "Agent" a WHERE a."organizationId" = c."organizationId" AND a."isDefault";

-- The agent settings now live on Agent.
ALTER TABLE "Settings" DROP COLUMN "agentInstructions",
DROP COLUMN "agentName",
DROP COLUMN "dograhAgentUuid",
DROP COLUMN "language",
DROP COLUMN "llmModel",
DROP COLUMN "transferNumber",
DROP COLUMN "twilioPhoneNumbers",
DROP COLUMN "vapiAssistantId",
DROP COLUMN "vapiPhoneNumbers",
DROP COLUMN "voiceId",
DROP COLUMN "voiceModel",
DROP COLUMN "voiceSpeed",
DROP COLUMN "voiceProvider";
