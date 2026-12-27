/**
 * Tamper-evident, append-only AuditEvent logger (BRD v2.0 Section 7.4).
 * Each record chains its SHA-256 eventHash over the previous record's hash
 * so any modification or deletion breaks verification immediately.
 */

import crypto from 'node:crypto';

export type AuditClassification = 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED_PII';

export interface AuditEventRecord {
  id: string;
  seq: number;
  tenantId: string | null;
  actorUserId: string | null;
  actorAgentId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  classification: AuditClassification;
  payload: Record<string, unknown> | null;
  prevHash: string;
  eventHash: string;
  createdAt: string;
}

export interface AuditAppendInput {
  tenantId: string | null;
  actorUserId?: string | null;
  actorAgentId?: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  classification?: AuditClassification;
  payload?: Record<string, unknown> | null;
}

const GENESIS_HASH = '0'.repeat(64);

function computeEventHash(event: Omit<AuditEventRecord, 'eventHash'>): string {
  const canonical = JSON.stringify({
    id: event.id,
    seq: event.seq,
    tenantId: event.tenantId,
    actorUserId: event.actorUserId,
    actorAgentId: event.actorAgentId,
    action: event.action,
    resourceType: event.resourceType,
    resourceId: event.resourceId,
    classification: event.classification,
    payload: event.payload,
    prevHash: event.prevHash,
    createdAt: event.createdAt,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export class AuditLogger {
  private readonly events: AuditEventRecord[] = [];

  append(input: AuditAppendInput): AuditEventRecord {
    const prevHash = this.events.length > 0 ? this.events[this.events.length - 1].eventHash : GENESIS_HASH;
    const seq = this.events.length + 1;
    const base: Omit<AuditEventRecord, 'eventHash'> = {
      id: `aud_${crypto.randomBytes(6).toString('hex')}`,
      seq,
      tenantId: input.tenantId,
      actorUserId: input.actorUserId ?? null,
      actorAgentId: input.actorAgentId ?? null,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      classification: input.classification ?? 'INTERNAL',
      payload: input.payload ?? null,
      prevHash,
      createdAt: new Date().toISOString(),
    };
    const record: AuditEventRecord = {
      ...base,
      eventHash: computeEventHash(base),
    };
    this.events.push(record);
    return { ...record };
  }

  listForTenant(tenantId: string, limit = 100): AuditEventRecord[] {
    return this.events
      .filter((e) => e.tenantId === tenantId)
      .slice(-Math.min(limit, 500))
      .reverse()
      .map((e) => ({ ...e }));
  }

  listAll(limit = 100): AuditEventRecord[] {
    return this.events
      .slice(-Math.min(limit, 500))
      .reverse()
      .map((e) => ({ ...e }));
  }

  verifyChain(): { valid: boolean; totalEvents: number; brokenAtSeq: number | null; reason: string } {
    let expectedPrev = GENESIS_HASH;
    for (const event of this.events) {
      if (event.prevHash !== expectedPrev) {
        return {
          valid: false,
          totalEvents: this.events.length,
          brokenAtSeq: event.seq,
          reason: `Previous hash mismatch at sequence ${event.seq}.`,
        };
      }
      const { eventHash, ...rest } = event;
      const recomputed = computeEventHash(rest);
      if (recomputed !== eventHash) {
        return {
          valid: false,
          totalEvents: this.events.length,
          brokenAtSeq: event.seq,
          reason: `Content hash mismatch at sequence ${event.seq}.`,
        };
      }
      expectedPrev = eventHash;
    }
    return {
      valid: true,
      totalEvents: this.events.length,
      brokenAtSeq: null,
      reason: this.events.length === 0 ? 'Chain initialized (0 events).' : 'All event hashes verified intact.',
    };
  }
}

export const defaultAuditLogger = new AuditLogger();

// Seed baseline genesis governance event
defaultAuditLogger.append({
  tenantId: null,
  action: 'NETWORK_INITIALIZED',
  resourceType: 'Network',
  resourceId: 'net_worldnews_01',
  classification: 'INTERNAL',
  payload: { milestone: 'M2', note: 'Hash-chained audit ledger initialized' },
});
