import "server-only";
import { after } from "next/server";

/**
 * Run background work after the current response is sent (Next.js `after()`), so pages and webhooks stay
 * fast. Outside a request (cron tick, tests, scripts) the work simply runs as a detached promise.
 * Anything not finished here is picked up again by /api/jobs/tick.
 */
export function runAfterResponse(label: string, work: () => Promise<unknown>) {
  const run = () =>
    work().catch((e) => {
      console.warn(`[${label}]`, e instanceof Error ? e.message : e);
    });
  try {
    after(run);
  } catch {
    void run();
  }
}
