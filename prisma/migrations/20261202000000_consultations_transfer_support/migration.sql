-- Department transfer targets on agents
ALTER TABLE "Agent" ADD COLUMN "transferTargets" JSONB;

-- Consultations booked live by the AI
CREATE TABLE "Consultation" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "callId" INTEGER,
    "contactId" INTEGER,
    "agentId" INTEGER,
    "name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "email" VARCHAR(160),
    "topic" VARCHAR(300),
    "preferredAt" TIMESTAMP(3),
    "preferredLabel" VARCHAR(80),
    "status" VARCHAR(20) NOT NULL DEFAULT 'interested',
    "isTest" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Consultation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Consultation_callId_key" ON "Consultation"("callId");
CREATE INDEX "Consultation_organizationId_createdAt_idx" ON "Consultation"("organizationId", "createdAt");
CREATE INDEX "Consultation_organizationId_status_idx" ON "Consultation"("organizationId", "status");
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Customer support tickets
CREATE TABLE "SupportTicket" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "userId" INTEGER,
    "category" VARCHAR(20) NOT NULL,
    "subject" VARCHAR(140) NOT NULL,
    "message" VARCHAR(4000) NOT NULL,
    "pagePath" VARCHAR(200),
    "status" VARCHAR(20) NOT NULL DEFAULT 'open',
    "adminReply" VARCHAR(4000),
    "repliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SupportTicket_organizationId_createdAt_idx" ON "SupportTicket"("organizationId", "createdAt");
CREATE INDEX "SupportTicket_status_createdAt_idx" ON "SupportTicket"("status", "createdAt");
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
