import "server-only";
import { cache } from "react";
import { prisma } from "./db";

/** The organization's business details, calling rules and (encrypted) keys. Cached per request. Agents are in agents.ts. */
export const getSettings = cache(async (organizationId: number) => {
  const existing = await prisma.settings.findUnique({ where: { organizationId } });
  if (existing) return existing;
  return prisma.settings.upsert({ where: { organizationId }, update: {}, create: { organizationId } });
});

export type AppSettings = Awaited<ReturnType<typeof getSettings>>;
