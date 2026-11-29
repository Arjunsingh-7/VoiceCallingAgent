import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";

/** Audit trail entry for one organization (null organization = platform-level events such as failed logins). */
export async function audit(organizationId: number | null, userId: number | null, action: string, entity?: string, entityId?: string | number, detail?: Prisma.InputJsonValue) {
  await prisma.auditLog.create({ data: { organizationId, userId, action, entity, entityId: entityId === undefined ? undefined : String(entityId), detail } });
}
