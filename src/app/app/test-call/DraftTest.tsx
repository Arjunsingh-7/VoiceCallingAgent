"use client";

import { buildAgentDraftAssistant } from "./actions";
import { TestCall } from "./TestCall";

/** Live test of an agent that is not connected to Vapi yet: built from its real prompt, voice and knowledge. */
export function DraftTest({ publicKey, agentId, title, variables }: { publicKey: string; agentId: number; title: string; variables: Record<string, string> }) {
  return <TestCall publicKey={publicKey} prepare={() => buildAgentDraftAssistant(agentId)} variables={variables} title={title} badge="Draft · not saved" />;
}
