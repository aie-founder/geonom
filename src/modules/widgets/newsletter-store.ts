/**
 * Tenant-scoped Newsletter Subscription store harvested from Global-News/Entities/Subscription.cs.
 * Enforces explicit reader consent, tenant_id isolation, and audit logging.
 */

import crypto from 'node:crypto';
import { defaultAuditLogger, type AuditLogger } from '../audit/logger';

export interface NewsletterSubscriptionRecord {
  id: string;
  tenantId: string;
  email: string;
  categories: string[];
  subscribeAll: boolean;
  consentGranted: boolean;
  consentAt: string;
  unsubscribedAt: string | null;
  createdAt: string;
}

export class NewsletterStore {
  private readonly records = new Map<string, NewsletterSubscriptionRecord>();
  private readonly audit: AuditLogger;

  constructor(audit: AuditLogger = defaultAuditLogger) {
    this.audit = audit;
  }

  private key(tenantId: string, email: string): string {
    return `${tenantId}::${email.trim().toLowerCase()}`;
  }

  subscribe(params: {
    tenantId: string;
    email: string;
    categories: string[];
    subscribeAll: boolean;
    consentGranted: boolean;
  }): NewsletterSubscriptionRecord {
    if (!params.consentGranted) {
      throw new Error('CONSENT_REQUIRED');
    }
    const email = params.email.trim().toLowerCase();
    const k = this.key(params.tenantId, email);
    const now = new Date().toISOString();
    const existing = this.records.get(k);

    const record: NewsletterSubscriptionRecord = existing
      ? {
          ...existing,
          categories: params.subscribeAll ? [] : Array.from(new Set(params.categories)),
          subscribeAll: params.subscribeAll,
          consentGranted: true,
          consentAt: now,
          unsubscribedAt: null,
        }
      : {
          id: `sub_${crypto.randomBytes(5).toString('hex')}`,
          tenantId: params.tenantId,
          email,
          categories: params.subscribeAll ? [] : Array.from(new Set(params.categories)),
          subscribeAll: params.subscribeAll,
          consentGranted: true,
          consentAt: now,
          unsubscribedAt: null,
          createdAt: now,
        };

    this.records.set(k, record);

    this.audit.append({
      tenantId: params.tenantId,
      action: existing ? 'NEWSLETTER_PREFS_UPDATED' : 'NEWSLETTER_SUBSCRIBED',
      resourceType: 'NewsletterSubscription',
      resourceId: record.id,
      classification: 'RESTRICTED_PII',
      payload: {
        subscribeAll: record.subscribeAll,
        categoryCount: record.categories.length,
        consentGranted: true,
      },
    });

    return { ...record };
  }

  listByTenant(tenantId: string): NewsletterSubscriptionRecord[] {
    return Array.from(this.records.values())
      .filter((r) => r.tenantId === tenantId && r.unsubscribedAt === null)
      .map((r) => ({ ...r }));
  }

  unsubscribe(tenantId: string, emailRaw: string): boolean {
    const k = this.key(tenantId, emailRaw);
    const existing = this.records.get(k);
    if (!existing || existing.unsubscribedAt !== null) return false;
    existing.unsubscribedAt = new Date().toISOString();
    this.audit.append({
      tenantId,
      action: 'NEWSLETTER_UNSUBSCRIBED',
      resourceType: 'NewsletterSubscription',
      resourceId: existing.id,
      classification: 'RESTRICTED_PII',
    });
    return true;
  }
}

export const defaultNewsletterStore = new NewsletterStore();
