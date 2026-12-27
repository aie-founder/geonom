/**
 * Editorial workflow state machine, verification taxonomy, content labels,
 * and upgraded TypeScript deduplication helper harvested from worldnew_story/src/utils/index.ts.
 */

export type EditorialStatus =
  | 'IDEA'
  | 'ASSIGNED'
  | 'RESEARCHING'
  | 'DRAFT'
  | 'SUBMITTED'
  | 'FACT_CHECK'
  | 'EDITOR_REVIEW'
  | 'APPROVED'
  | 'SCHEDULED'
  | 'PUBLISHED'
  | 'UPDATED'
  | 'CORRECTED'
  | 'RETRACTED'
  | 'ARCHIVED';

export type ContentTypeLabel =
  | 'ORIGINAL'
  | 'ANALYSIS'
  | 'OPINION'
  | 'PRESS_RELEASE'
  | 'SPONSORED'
  | 'SYNDICATED'
  | 'DATA_BULLETIN';

export type RiskClassification = 'LOW' | 'MEDIUM' | 'HIGH' | 'MARKET_MOVING';

export type VerificationStatus =
  | 'UNASSESSED'
  | 'NEEDS_EVIDENCE'
  | 'PARTIALLY_VERIFIED'
  | 'VERIFIED'
  | 'DISPUTED'
  | 'UNVERIFIABLE'
  | 'FALSE'
  | 'MISLEADING'
  | 'OUTDATED';

export const ALLOWED_EDITORIAL_TRANSITIONS: Record<EditorialStatus, EditorialStatus[]> = {
  IDEA: ['ASSIGNED', 'ARCHIVED'],
  ASSIGNED: ['RESEARCHING', 'DRAFT', 'ARCHIVED'],
  RESEARCHING: ['DRAFT', 'ARCHIVED'],
  DRAFT: ['SUBMITTED', 'ARCHIVED'],
  SUBMITTED: ['FACT_CHECK', 'DRAFT', 'EDITOR_REVIEW'],
  FACT_CHECK: ['EDITOR_REVIEW', 'DRAFT'],
  EDITOR_REVIEW: ['APPROVED', 'DRAFT', 'FACT_CHECK'],
  APPROVED: ['SCHEDULED', 'PUBLISHED', 'EDITOR_REVIEW'],
  SCHEDULED: ['PUBLISHED', 'APPROVED'],
  PUBLISHED: ['UPDATED', 'CORRECTED', 'RETRACTED', 'ARCHIVED'],
  UPDATED: ['CORRECTED', 'RETRACTED', 'ARCHIVED'],
  CORRECTED: ['UPDATED', 'RETRACTED', 'ARCHIVED'],
  RETRACTED: ['ARCHIVED'],
  ARCHIVED: [],
};

export function canTransitionEditorialStatus(
  from: EditorialStatus,
  to: EditorialStatus,
): boolean {
  return ALLOWED_EDITORIAL_TRANSITIONS[from].includes(to);
}

export interface ArticleSummary {
  id: string;
  tenantId: string;
  storyGroupId: string;
  slug: string;
  categorySlug: string;
  categoryName: string;
  title: string;
  deck: string;
  language: string;
  locale: string;
  direction: 'LTR' | 'RTL';
  status: EditorialStatus;
  contentType: ContentTypeLabel;
  riskLevel: RiskClassification;
  verificationStatus: VerificationStatus;
  authorName: string;
  authorRole: string;
  conflictDisclosure: string | null;
  dataDelayNotice: string | null;
  aiAssisted: boolean;
  aiDisclosureNote: string | null;
  heroImageUrl: string | null;
  heroImageAlt: string | null;
  readTimeMinutes: number;
  publishedAt: string | null;
  sourceAttribution: string;
}

export interface RawFeedCandidate {
  externalUrl: string;
  headline: string;
  sourceId: string | null;
}

/**
 * Upgraded replacement for worldnew_story/src/utils/index.ts#removeDuplicateData.
 * Filters null source IDs and deduplicates by normalized external URL and headline.
 */
export function deduplicateSourceItems<T extends RawFeedCandidate>(items: T[]): T[] {
  const seenUrls = new Set<string>();
  const seenHeadlines = new Set<string>();
  const output: T[] = [];

  for (const item of items) {
    if (!item.sourceId || !item.externalUrl?.trim() || !item.headline?.trim()) {
      continue;
    }
    const normalizedUrl = item.externalUrl.trim().toLowerCase().replace(/\/+$/, '');
    const normalizedHeadline = item.headline.trim().toLowerCase().replace(/\s+/g, ' ');
    if (seenUrls.has(normalizedUrl) || seenHeadlines.has(normalizedHeadline)) {
      continue;
    }
    seenUrls.add(normalizedUrl);
    seenHeadlines.add(normalizedHeadline);
    output.push(item);
  }

  return output;
}
