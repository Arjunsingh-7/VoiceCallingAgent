-- More human-sounding agents: Vapi's Indian-accented "Naina" voice becomes the default, agents still on the
-- old default (Azure Swara) move to it, and agents get a soft "office" background on phone calls.
ALTER TABLE "Agent" ALTER COLUMN "voiceProvider" SET DEFAULT 'vapi';
ALTER TABLE "Agent" ALTER COLUMN "voiceId" SET DEFAULT 'Naina';
ALTER TABLE "Agent" ADD COLUMN "backgroundSound" VARCHAR(10) NOT NULL DEFAULT 'office';
UPDATE "Agent" SET "voiceProvider" = 'vapi', "voiceId" = 'Naina'
WHERE "voiceProvider" = 'azure' AND "voiceId" = 'hi-IN-SwaraNeural';
