import "server-only";
import { prisma } from "../db";

/**
 * Retention: for each workspace, transcripts, live events, extracted answers and the recording link of calls
 * older than Settings.retentionDays are deleted (the call record, its outcome and summary stay). Batched so
 * one tick never runs too long; the next tick continues.
 */
export async function applyRetention(now = new Date(), maxBatches = 10, batchSize = 500): Promise<{ calls: number }> {
  const settings = await prisma.settings.findMany({ where: { retentionDays: { gt: 0 }, organization: { active: true } }, select: { organizationId: true, retentionDays: true } });
  let calls = 0;
  let batches = 0;
  for (const s of settings) {
    const cutoff = new Date(now.getTime() - s.retentionDays * 86_400_000);
    while (batches < maxBatches) {
      const ids = (
        await prisma.call.findMany({
          where: {
            organizationId: s.organizationId,
            startedAt: { lt: cutoff },
            OR: [{ messages: { some: {} } }, { events: { some: {} } }, { answers: { some: {} } }, { recordingUrl: { not: null } }],
          },
          select: { id: true },
          take: batchSize,
        })
      ).map((c) => c.id);
      if (!ids.length) break;
      batches++;
      await prisma.$transaction([
        prisma.callMessage.deleteMany({ where: { callId: { in: ids } } }),
        prisma.callEvent.deleteMany({ where: { callId: { in: ids }, organizationId: s.organizationId } }),
        prisma.extractedAnswer.deleteMany({ where: { callId: { in: ids }, organizationId: s.organizationId } }),
        prisma.call.updateMany({ where: { id: { in: ids }, organizationId: s.organizationId }, data: { recordingUrl: null } }),
      ]);
      calls += ids.length;
      if (ids.length < batchSize) break;
    }
    if (batches >= maxBatches) break;
  }
  return { calls };
}
