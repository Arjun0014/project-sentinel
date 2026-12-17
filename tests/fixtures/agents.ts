import type { AgentInfo } from 'claude-code'

/**
 * An agent in Claude Code's list, as any supported version gives it: 2.1.351 declares more of its fields as always there
 * (`kind`, `taskStatus`, `label`, `startTime`, …), which 2.1.289 does not send and the plugin must do without.
 */
export type ListedAgent = Pick<AgentInfo, 'id' | 'type' | 'description' | 'status'> & Partial<AgentInfo>

/** The list as the engine's own type has it. */
export const asListed = (agents: readonly ListedAgent[]): AgentInfo[] => agents as AgentInfo[]
