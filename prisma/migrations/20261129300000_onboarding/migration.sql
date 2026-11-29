-- Sign-up no longer asks for an industry: new workspaces choose their first agent in a welcome step.
-- Existing workspaces have already chosen (setupDone = true).
ALTER TABLE "Organization" ADD COLUMN "setupDone" BOOLEAN NOT NULL DEFAULT true;
