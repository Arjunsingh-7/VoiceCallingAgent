-- Backend fault log for the platform owner's Support & Health console (scrubbed, no customer data).
CREATE TABLE "OpsEvent" (
    "id" UUID NOT NULL,
    "organizationId" INTEGER,
    "area" VARCHAR(40) NOT NULL,
    "level" VARCHAR(10) NOT NULL DEFAULT 'error',
    "message" VARCHAR(500) NOT NULL,
    "callId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OpsEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OpsEvent_createdAt_idx" ON "OpsEvent"("createdAt");
CREATE INDEX "OpsEvent_organizationId_createdAt_idx" ON "OpsEvent"("organizationId", "createdAt");
