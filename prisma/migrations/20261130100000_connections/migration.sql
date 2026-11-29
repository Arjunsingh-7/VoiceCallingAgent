-- Bring-your-own provider keys (AI models, voices, telephony), agent AI provider, custom-service agents, phone numbers.
-- AlterTable
ALTER TABLE "Agent" ADD COLUMN     "customBooking" VARCHAR(60),
ADD COLUMN     "customGoals" TEXT,
ADD COLUMN     "customRole" TEXT,
ADD COLUMN     "llmProvider" VARCHAR(20) NOT NULL DEFAULT 'openai',
ALTER COLUMN "llmModel" SET DEFAULT 'gpt-4.1-mini',
ALTER COLUMN "llmModel" SET DATA TYPE VARCHAR(80);

-- AlterTable
ALTER TABLE "Settings" ADD COLUMN     "analysisProvider" VARCHAR(20),
ADD COLUMN     "anthropicKeyEnc" TEXT,
ADD COLUMN     "cartesiaKeyEnc" TEXT,
ADD COLUMN     "deepgramKeyEnc" TEXT,
ADD COLUMN     "deepseekKeyEnc" TEXT,
ADD COLUMN     "elevenlabsKeyEnc" TEXT,
ADD COLUMN     "geminiKeyEnc" TEXT,
ADD COLUMN     "groqKeyEnc" TEXT,
ADD COLUMN     "openaiKeyEnc" TEXT,
ADD COLUMN     "openrouterKeyEnc" TEXT,
ADD COLUMN     "sarvamKeyEnc" TEXT,
ADD COLUMN     "telnyxKeyEnc" TEXT,
ADD COLUMN     "vapiCredentials" JSONB,
ADD COLUMN     "vonageApiKey" VARCHAR(80),
ADD COLUMN     "vonageApiSecretEnc" TEXT;

-- CreateTable
CREATE TABLE "PhoneNumber" (
    "id" UUID NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "agentId" INTEGER,
    "provider" VARCHAR(12) NOT NULL,
    "number" VARCHAR(40),
    "label" VARCHAR(80),
    "carrier" VARCHAR(30),
    "vapiPhoneNumberId" VARCHAR(80),
    "vapiCredentialId" VARCHAR(80),
    "configEnc" TEXT,
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PhoneNumber_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PhoneNumber_organizationId_idx" ON "PhoneNumber"("organizationId");

-- AddForeignKey
ALTER TABLE "PhoneNumber" ADD CONSTRAINT "PhoneNumber_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhoneNumber" ADD CONSTRAINT "PhoneNumber_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- gpt-4o-mini is no longer in the voice platform model list; move agents to its successor.
UPDATE "Agent" SET "llmModel" = 'gpt-4.1-mini' WHERE "llmModel" = 'gpt-4o-mini';
