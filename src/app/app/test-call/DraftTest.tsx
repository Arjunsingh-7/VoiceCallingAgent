"use client";

import { startTestCall } from "./actions";
import { TestCall } from "./TestCall";

/** Live browser test of one agent (connected or still a draft). The server builds and starts the call. */
export function AgentTest({ agentId, title, badge }: { agentId: number; title: string; badge: string }) {
  return <TestCall agentId={agentId} start={() => startTestCall({ agentId })} title={title} badge={badge} />;
}
