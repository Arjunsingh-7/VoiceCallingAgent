-- Prepaid wallet: per-workspace balance and rate, a ledger of recharges / call charges / adjustments,
-- what each call was billed, and platform-wide pricing settings.
ALTER TABLE "Organization" ADD COLUMN "walletPaise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "ratePaisePerMin" INTEGER,
ADD COLUMN "creditLimitPaise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "lowBalanceNotifiedAt" TIMESTAMP(3);

ALTER TABLE "Call" ADD COLUMN "billedPaise" INTEGER,
ADD COLUMN "billedSeconds" INTEGER;

CREATE TABLE "WalletTransaction" (
    "id" UUID NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "balanceAfterPaise" INTEGER NOT NULL,
    "callId" INTEGER,
    "billedSeconds" INTEGER,
    "ratePaisePerMin" INTEGER,
    "reference" VARCHAR(120),
    "note" VARCHAR(300),
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WalletTransaction_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WalletTransaction_callId_key" ON "WalletTransaction"("callId");
CREATE UNIQUE INDEX "WalletTransaction_reference_key" ON "WalletTransaction"("reference");
CREATE INDEX "WalletTransaction_organizationId_createdAt_idx" ON "WalletTransaction"("organizationId", "createdAt");
ALTER TABLE "WalletTransaction" ADD CONSTRAINT "WalletTransaction_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PlatformConfig" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "defaultRatePaise" INTEGER NOT NULL DEFAULT 600,
    "billingStepSeconds" INTEGER NOT NULL DEFAULT 60,
    "minRechargePaise" INTEGER NOT NULL DEFAULT 50000,
    "welcomeCreditPaise" INTEGER NOT NULL DEFAULT 5000,
    "lowBalancePaise" INTEGER NOT NULL DEFAULT 20000,
    "billTestCalls" BOOLEAN NOT NULL DEFAULT true,
    "gstPercent" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PlatformConfig_pkey" PRIMARY KEY ("id")
);
