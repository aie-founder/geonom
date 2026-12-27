/**
 * Policy-bounded autonomous AI governance engine (BRD v2.0 D2.0-3, Section 4.8).
 * Enforces GLOBAL > TENANT > AGENT kill-switch hierarchy and mandatory human escalation
 * for high-risk or market-moving claims.
 */

import type { RiskClassification } from '../editorial/state-machine';

export type KillSwitchScope = 'GLOBAL' | 'TENANT' | 'AGENT';

export interface KillSwitchRecord {
  id: string;
  networkId: string;
  tenantId: string | null;
  agentId: string | null;
  scope: KillSwitchScope;
  engaged: boolean;
  reason: string | null;
  changedBy: string | null;
  updatedAt: string;
}

export interface AiPolicyRule {
  id: string;
  tenantId: string;
  contentClass: string;
  maxRiskLevel: RiskClassification;
  allowAutoPublish: boolean;
  requireHumanReview: boolean;
  minEvidenceSources: number;
  rateLimitPerHour: number;
}

export interface AiAgentRecord {
  id: string;
  tenantId: string;
  code: string;
  displayName: string;
  capability: string;
  allowedTools: string[];
  maxRiskAllowed: RiskClassification;
  active: boolean;
}

export interface PolicyEvaluationInput {
  tenantId: string;
  agentId: string;
  contentClass: string;
  riskLevel: RiskClassification;
  evidenceSourceCount: number;
  isMarketMoving: boolean;
  policy: AiPolicyRule | null;
  killSwitches: KillSwitchRecord[];
}

export interface PolicyEvaluationResult {
  decision: 'ALLOW_AUTO_PUBLISH' | 'ESCALATE_TO_HUMAN' | 'BLOCK_KILL_SWITCH' | 'BLOCK_POLICY';
  reason: string;
  blockingSwitchScope?: KillSwitchScope;
}

const RISK_RANK: Record<RiskClassification, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  MARKET_MOVING: 4,
};

export function evaluateAiPublishPolicy(input: PolicyEvaluationInput): PolicyEvaluationResult {
  // 1. Hierarchical kill-switch check: GLOBAL -> TENANT -> AGENT
  const globalSwitch = input.killSwitches.find((s) => s.scope === 'GLOBAL' && s.engaged);
  if (globalSwitch) {
    return {
      decision: 'BLOCK_KILL_SWITCH',
      blockingSwitchScope: 'GLOBAL',
      reason: `Global kill switch engaged: ${globalSwitch.reason ?? 'Network pause active'}.`,
    };
  }

  const tenantSwitch = input.killSwitches.find(
    (s) => s.scope === 'TENANT' && s.tenantId === input.tenantId && s.engaged,
  );
  if (tenantSwitch) {
    return {
      decision: 'BLOCK_KILL_SWITCH',
      blockingSwitchScope: 'TENANT',
      reason: `Tenant kill switch engaged: ${tenantSwitch.reason ?? 'Publication pause active'}.`,
    };
  }

  const agentSwitch = input.killSwitches.find(
    (s) =>
      s.scope === 'AGENT' &&
      s.tenantId === input.tenantId &&
      s.agentId === input.agentId &&
      s.engaged,
  );
  if (agentSwitch) {
    return {
      decision: 'BLOCK_KILL_SWITCH',
      blockingSwitchScope: 'AGENT',
      reason: `Agent kill switch engaged: ${agentSwitch.reason ?? 'Agent suspended'}.`,
    };
  }

  // 2. Deny-by-default when no explicit tenant policy exists
  if (!input.policy) {
    return {
      decision: 'BLOCK_POLICY',
      reason: `No active AI policy found for content class "${input.contentClass}".`,
    };
  }

  // 3. Mandatory escalation for high-risk or market-moving claims (D2.0-3 & D2.0-5)
  if (input.isMarketMoving || input.riskLevel === 'HIGH' || input.riskLevel === 'MARKET_MOVING') {
    return {
      decision: 'ESCALATE_TO_HUMAN',
      reason: 'High-risk or market-moving content requires qualified human editorial review before publication.',
    };
  }

  if (RISK_RANK[input.riskLevel] > RISK_RANK[input.policy.maxRiskLevel]) {
    return {
      decision: 'ESCALATE_TO_HUMAN',
      reason: `Risk level ${input.riskLevel} exceeds policy ceiling ${input.policy.maxRiskLevel}.`,
    };
  }

  if (input.evidenceSourceCount < input.policy.minEvidenceSources) {
    return {
      decision: 'ESCALATE_TO_HUMAN',
      reason: `Evidence count (${input.evidenceSourceCount}) is below required minimum (${input.policy.minEvidenceSources}).`,
    };
  }

  if (!input.policy.allowAutoPublish || input.policy.requireHumanReview) {
    return {
      decision: 'ESCALATE_TO_HUMAN',
      reason: 'Policy mandates human approval prior to publication for this content class.',
    };
  }

  return {
    decision: 'ALLOW_AUTO_PUBLISH',
    reason: 'Low-risk, sufficiently evidenced content class explicitly authorized by policy.',
  };
}
